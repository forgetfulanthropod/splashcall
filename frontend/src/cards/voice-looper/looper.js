/**
 * Pure looper. The Web Audio graph calls these functions. Tests drive them
 * with a fake clock and PCM buffers, so a second track can be checked
 * without a microphone.
 */

const { playbackContinues } = require('./song')

function barSamples(bpm, sampleRate) {
    const rate = sampleRate > 0 ? sampleRate : 44100
    const tempo = bpm > 0 ? bpm : 90
    return Math.max(1, Math.round(rate * 4 * (60 / tempo)))
}

/** A free take keeps its own length. A bar count snaps to whole bars. */
function loopLengthSamples(input) {
    const samples = input && input.samples > 0 ? Math.round(input.samples) : 1
    if (!input || input.bars === 'free' || input.bars == null) return samples
    const bars = input.bars > 0 ? Math.round(input.bars) : 1
    return barSamples(input.bpm, input.sampleRate) * bars
}

function freshLooper(opts) {
    const seed = opts || {}
    return {
        sampleRate: seed.sampleRate > 0 ? seed.sampleRate : 44100,
        bpm: seed.bpm > 0 ? seed.bpm : 90,
        position: 0,
        playing: false,
        masterSamples: 0,
        tracks: [],
        micStops: 0,
        contextClosed: false,
        workletRecreated: 0,
    }
}

function copyState(state) {
    return {
        sampleRate: state.sampleRate,
        bpm: state.bpm,
        position: state.position,
        playing: state.playing,
        masterSamples: state.masterSamples,
        micStops: state.micStops,
        contextClosed: state.contextClosed,
        workletRecreated: state.workletRecreated,
        tracks: state.tracks.map((track) => ({
            id: track.id,
            bars: track.bars,
            muted: track.muted,
            buffer: track.buffer,
        })),
    }
}

function fitToLength(pcm, length) {
    const out = new Float32Array(length)
    const source = pcm || new Float32Array(0)
    for (let i = 0; i < length; i++) out[i] = source[i] || 0
    return out
}

/**
 * What to do with the microphone and the audio clock when a take starts
 * or ends. The live stream and the context stay up for every later track.
 * A file recorder, when one is needed, records a clone so stopping it
 * cannot end the tracks the worklet is still reading.
 */
function captureDecision(mode) {
    return {
        resumeContext: true,
        reuseMic: true,
        stopMicTracks: false,
        closeContext: false,
        recreateWorklet: false,
        startFileRecorder: mode === 'file',
        fileRecorderUsesClone: true,
    }
}

function reduceLooper(state, action) {
    const next = copyState(state)
    if (action.type === 'play') {
        next.playing = true
        return next
    }
    if (action.type === 'stop') {
        next.playing = false
        return next
    }
    if (action.type === 'mute') {
        const track = next.tracks.find((item) => item.id === action.id)
        if (track) track.muted = !track.muted
        return next
    }
    if (action.type === 'clear') {
        const track = next.tracks.find((item) => item.id === action.id)
        if (track) track.buffer = null
        return next
    }
    if (action.type === 'tick') {
        next.position = Number(action.time) || 0
        if (!playbackContinues(next.position, next.bpm, 32)) next.playing = false
        return next
    }
    if (action.type === 'record') {
        if (action.at != null && !playbackContinues(action.at, next.bpm, 32)) return next
        const pcm = action.pcm || new Float32Array(0)
        const length = next.masterSamples > 0
            ? next.masterSamples
            : loopLengthSamples({
                samples: pcm.length,
                sampleRate: next.sampleRate,
                bpm: next.bpm,
                bars: action.bars,
            })
        if (!(next.masterSamples > 0)) next.masterSamples = length
        const fitted = fitToLength(pcm, length)
        let track = next.tracks.find((item) => item.id === action.id)
        if (!track) {
            track = { id: action.id, bars: action.bars || 'free', muted: false, buffer: null }
            next.tracks = next.tracks.concat([track])
        }
        if (action.overdub && track.buffer != null) {
            const mixed = new Float32Array(length)
            for (let i = 0; i < length; i++) mixed[i] = (track.buffer[i] || 0) + fitted[i]
            track.buffer = mixed
        } else {
            track.buffer = fitted
        }
        track.bars = action.bars || track.bars
        next.playing = true
        return next
    }
    if (action.type === 'capture') {
        const decision = captureDecision(action.mode)
        if (decision.stopMicTracks) next.micStops += 1
        if (decision.closeContext) next.contextClosed = true
        if (decision.recreateWorklet) next.workletRecreated += 1
        return next
    }
    return next
}

/** Sum every unmuted layer. Each layer loops on the master length. */
function mixdown(state, start, length) {
    const out = new Float32Array(length)
    const master = state.masterSamples > 0 ? state.masterSamples : 1
    state.tracks.forEach((track) => {
        if (track.muted || track.buffer == null || track.buffer.length === 0) return
        const loop = track.buffer.length
        for (let i = 0; i < length; i++) {
            const pos = ((start + i) % master + master) % master
            out[i] += track.buffer[pos % loop]
        }
    })
    return out
}

function latencySamples(timing) {
    const rate = timing && timing.sampleRate > 0 ? timing.sampleRate : 44100
    const seconds = Math.max(0, (timing && timing.outputLatency) || 0) + Math.max(0, (timing && timing.baseLatency) || 0)
    return Math.round(Math.min(seconds, 0.25) * rate)
}

/** Pull a take forward so it lines up with loops that already left the speakers. */
function shiftEarlier(samples, count) {
    const n = count > 0 ? count : 0
    if (n === 0 || samples == null) return samples
    const out = new Float32Array(samples.length)
    for (let i = 0; i < samples.length; i++) {
        const at = i + n
        out[i] = at < samples.length ? samples[at] : 0
    }
    return out
}

function rmsOf(samples) {
    if (samples == null || samples.length === 0) return 0
    let sum = 0
    for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
    return Math.sqrt(sum / samples.length)
}

function sine(rate, freq, samples, amp) {
    const count = samples > 0 ? samples : 0
    const out = new Float32Array(count)
    const level = amp == null ? 0.5 : amp
    for (let i = 0; i < count; i++) out[i] = Math.sin(2 * Math.PI * freq * i / rate) * level
    return out
}

module.exports = {
    barSamples,
    loopLengthSamples,
    freshLooper,
    reduceLooper,
    captureDecision,
    mixdown,
    latencySamples,
    shiftEarlier,
    rmsOf,
    sine,
}
