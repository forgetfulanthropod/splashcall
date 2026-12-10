/**
 * Synthetic audio and an independent pitch detector for the auto-tune tests.
 * The tuner itself is the real AudioWorklet source (workletSource.js), run
 * offline in Node with a tiny AudioWorkletProcessor shim. Nothing here comes
 * from the app's own pitch code, so a bug there cannot hide a bug in the test.
 */
const { TUNER_SOURCE } = require('../src/cards/voice-looper/workletSource')
const { scalePitchClasses } = require('../src/cards/voice-looper/theory')

const RATE = 48000
const BLOCK = 128

/** Equal-tempered note, A4 = 440 Hz, as a literal formula (the spec). */
function noteHz(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12)
}

function cents(hz, ref) {
    return 1200 * Math.log2(hz / ref)
}

function sine(hz, seconds, amp, rate) {
    const r = rate || RATE
    const out = new Float32Array(Math.floor(r * seconds))
    for (let i = 0; i < out.length; i++) out[i] = (amp == null ? 0.5 : amp) * Math.sin(2 * Math.PI * hz * i / r)
    return out
}

/** Linear glide from f0 to f1, phase-continuous. */
function glide(f0, f1, seconds, amp, rate) {
    const r = rate || RATE
    const out = new Float32Array(Math.floor(r * seconds))
    let phase = 0
    for (let i = 0; i < out.length; i++) {
        phase += 2 * Math.PI * (f0 + (f1 - f0) * i / out.length) / r
        out[i] = (amp == null ? 0.5 : amp) * Math.sin(phase)
    }
    return out
}

/** A voice-like tone: six harmonics falling off as 1/h. */
function buzz(hz, seconds, amp, rate) {
    const r = rate || RATE
    const out = new Float32Array(Math.floor(r * seconds))
    for (let i = 0; i < out.length; i++) {
        let sum = 0
        for (let h = 1; h <= 6; h++) sum += Math.sin(2 * Math.PI * hz * h * i / r) / h
        out[i] = (amp == null ? 0.4 : amp) * sum / 1.6
    }
    return out
}

/**
 * Normalised autocorrelation pitch, 60 to 1000 Hz, with parabolic
 * interpolation. Takes the first peak within 90% of the best one so a
 * strong sub-harmonic does not win.
 */
function detectPitch(samples, rate) {
    const r = rate || RATE
    const n = samples.length
    const minLag = Math.floor(r / 1000)
    const maxLag = Math.min(Math.ceil(r / 60), n - 2)
    let mean = 0
    for (let i = 0; i < n; i++) mean += samples[i]
    mean /= n
    const corr = new Float64Array(maxLag + 2)
    for (let lag = 0; lag <= maxLag + 1; lag++) {
        let sum = 0
        let ea = 0
        let eb = 0
        for (let i = 0; i + lag < n; i++) {
            const a = samples[i] - mean
            const b = samples[i + lag] - mean
            sum += a * b
            ea += a * a
            eb += b * b
        }
        corr[lag] = ea > 0 && eb > 0 ? sum / Math.sqrt(ea * eb) : 0
    }
    let best = -1
    for (let lag = minLag; lag <= maxLag; lag++) {
        if (corr[lag] > corr[lag - 1] && corr[lag] >= corr[lag + 1] && corr[lag] > best) best = corr[lag]
    }
    if (!(best > 0.5)) return { hz: 0, clarity: best }
    let pick = 0
    for (let lag = minLag; lag <= maxLag; lag++) {
        if (corr[lag] > corr[lag - 1] && corr[lag] >= corr[lag + 1] && corr[lag] >= best * 0.9) { pick = lag; break }
    }
    const y0 = corr[pick - 1]
    const y1 = corr[pick]
    const y2 = corr[pick + 1]
    const denom = y0 - 2 * y1 + y2
    const shift = denom === 0 ? 0 : 0.5 * (y0 - y2) / denom
    return { hz: r / (pick + shift), clarity: best }
}

/** Pitch of a steady stretch: the median of several windows. */
function steadyPitch(samples, fromSec, toSec, rate) {
    const r = rate || RATE
    const win = 4096
    const found = []
    for (let at = Math.floor(fromSec * r); at + win <= Math.min(samples.length, Math.floor(toSec * r)); at += win) {
        const p = detectPitch(samples.subarray(at, at + win), r)
        if (p.hz > 0) found.push(p.hz)
    }
    if (found.length === 0) return 0
    found.sort((a, b) => a - b)
    return found[Math.floor(found.length / 2)]
}

function health(samples) {
    let sum = 0
    let peak = 0
    let nan = 0
    for (let i = 0; i < samples.length; i++) {
        const v = samples[i]
        if (!Number.isFinite(v)) { nan++; continue }
        sum += v * v
        const a = Math.abs(v)
        if (a > peak) peak = a
    }
    return { rms: samples.length ? Math.sqrt(sum / samples.length) : 0, peak, nan, length: samples.length }
}

/**
 * The config message engine.setTune() posts (engine.ts setTune): strength is
 * 0-100 in the UI and 0-1 in the worklet, bypass forces strength 0, and the
 * mask is the key's pitch classes.
 */
function tuneConfig(settings) {
    return {
        type: 'config',
        strength: settings.bypass ? 0 : settings.strength / 100,
        bypass: !!settings.bypass,
        mask: settings.mask || scalePitchClasses(settings.root, settings.scale),
    }
}

/**
 * Run the real splash-tuner worklet over `input`, 128 frames per block like
 * an AudioContext. Returns the live output (what the worklet sends on) and
 * the recorded take (what it posts back while recording).
 * Options mirror the app: `before` is the tune config while the mic is open
 * but not recording, `startAt` is the sample where engine.record() posts the
 * take's config and starts recording, and `delaySamples` is its latency skip.
 */
function renderTuner(input, settings, options) {
    const opts = options || {}
    const r = opts.rate || RATE
    const startAt = opts.startAt || 0
    let Processor = null
    class ProcessorBase {
        constructor() {
            const posted = []
            this.port = { onmessage: null, posted, postMessage(message) { posted.push(message) } }
        }
    }
    // eslint-disable-next-line no-new-func
    new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', TUNER_SOURCE)(
        ProcessorBase,
        (_name, cls) => { Processor = cls },
        r,
    )
    const node = new Processor()
    const begin = () => {
        node.port.onmessage({ data: tuneConfig(settings) })
        node.port.onmessage({ data: { type: 'record', on: true, delaySamples: opts.delaySamples || 0 } })
    }
    if (opts.before) node.port.onmessage({ data: tuneConfig(opts.before) })
    if (startAt === 0) begin()
    const live = new Float32Array(input.length)
    const chunks = []
    const block = new Float32Array(BLOCK)
    for (let at = 0; at < input.length; at += BLOCK) {
        if (startAt > 0 && at === startAt) begin()
        block.fill(0)
        block.set(input.subarray(at, at + BLOCK))
        const out = new Float32Array(BLOCK)
        node.process([[block]], [[out]])
        live.set(out.subarray(0, Math.min(BLOCK, input.length - at)), at)
        node.port.posted.forEach((message) => { if (message && message.samples) chunks.push(message.samples) })
        node.port.posted.length = 0
    }
    const take = new Float32Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
    let offset = 0
    chunks.forEach((chunk) => { take.set(chunk, offset); offset += chunk.length })
    return { live, take }
}

function wavBytes(samples, rate) {
    const r = rate || RATE
    const n = samples.length
    const data = Buffer.alloc(44 + n * 2)
    data.write('RIFF', 0)
    data.writeUInt32LE(36 + n * 2, 4)
    data.write('WAVE', 8)
    data.write('fmt ', 12)
    data.writeUInt32LE(16, 16)
    data.writeUInt16LE(1, 20)
    data.writeUInt16LE(1, 22)
    data.writeUInt32LE(r, 24)
    data.writeUInt32LE(r * 2, 28)
    data.writeUInt16LE(2, 32)
    data.writeUInt16LE(16, 34)
    data.write('data', 36)
    data.writeUInt32LE(n * 2, 40)
    for (let i = 0; i < n; i++) data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2)
    return data
}

module.exports = { RATE, buzz, cents, detectPitch, glide, health, noteHz, renderTuner, sine, steadyPitch, tuneConfig, wavBytes }
