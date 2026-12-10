/**
 * Voice Looper auto-tune ("Tune") and key-change tests on offline-rendered
 * synthetic audio. The tuner under test is the real splash-tuner AudioWorklet
 * (src/cards/voice-looper/workletSource.js) with the key mask from theory.js.
 * Pitch is read back with an independent autocorrelation detector
 * (server/tune-audio.js). Expected notes come from equal temperament,
 * A4 = 440 Hz, and the scale interval tables written out below.
 */
const assert = require('assert')
const test = require('node:test')
const { RATE, buzz, cents, detectPitch, glide, health, noteHz, renderTuner, sine, steadyPitch } = require('./tune-audio')

const A4 = 69
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
// Spec literals, independent of theory.js SCALES.
const INTERVALS = {
    Major: [0, 2, 4, 5, 7, 9, 11],
    Minor: [0, 2, 3, 5, 7, 8, 10],
    Pentatonic: [0, 2, 4, 7, 9],
}
const SNAP_CENTS = 10
const PASS_CENTS = 3
const SHIFT_CENTS = 8

function name(midi) {
    return NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1)
}

/** Nearest note in the key, by the spec. Ties are avoided by the inputs. */
function expectedSnap(hz, root, scale) {
    const midi = 69 + 12 * Math.log2(hz / 440)
    let best = null
    for (let n = Math.floor(midi) - 6; n <= Math.ceil(midi) + 6; n++) {
        if (!INTERVALS[scale].includes((((n - root) % 12) + 12) % 12)) continue
        if (best == null || Math.abs(n - midi) < Math.abs(best - midi)) best = n
    }
    return best
}

function assertHealthy(samples, label, inputLength) {
    const h = health(samples)
    assert.equal(h.nan, 0, label + ': ' + h.nan + ' NaN/Infinity samples')
    if (inputLength != null) assert.equal(h.length, inputLength, label + ': length ' + h.length + ', expected ' + inputLength)
    assert.ok(h.rms > 0.2, label + ': RMS ' + h.rms.toFixed(3) + ' is too quiet (silent output?)')
    assert.ok(h.peak < 1, label + ': peak ' + h.peak.toFixed(3) + ' clips (>= 1.0)')
}

function assertPitch(samples, wantHz, tolerance, label) {
    const got = steadyPitch(samples, 0.35, 1.0)
    assert.ok(got > 0, label + ': no pitch detected')
    const off = cents(got, wantHz)
    assert.ok(Math.abs(off) <= tolerance, label + ': got ' + got.toFixed(2) + ' Hz, want ' + wantHz.toFixed(2) + ' Hz (' + off.toFixed(1) + ' cents)')
    return got
}

function tuneOn(root, scale) {
    return { root, scale, strength: 100, bypass: false }
}

test('the pitch detector reads the synthetic tones it is given', function () {
    for (const hz of [110, 277.18, 435, 440, 452, 880]) {
        const got = steadyPitch(sine(hz, 1), 0.1, 1.0)
        assert.ok(Math.abs(cents(got, hz)) < 1, hz + ' Hz read as ' + got)
    }
    const voiced = steadyPitch(buzz(452, 1), 0.1, 1.0)
    assert.ok(Math.abs(cents(voiced, 452)) < 1, 'buzz 452 Hz read as ' + voiced)
    assert.equal(detectPitch(new Float32Array(4096), RATE).hz, 0)
})

test('Tune on: 435 Hz and 452 Hz snap to A4 in C major, live and in the recorded take', function () {
    for (const hz of [435, 452]) {
        const input = sine(hz, 1)
        const { live, take } = renderTuner(input, tuneOn(0, 'Major'))
        assertPitch(live, noteHz(A4), SNAP_CENTS, hz + ' Hz live')
        assertPitch(take, noteHz(A4), SNAP_CENTS, hz + ' Hz take')
        assertHealthy(live, hz + ' Hz live', input.length)
        assertHealthy(take, hz + ' Hz take', input.length)
    }
})

test('Tune on: a voice-like 452 Hz buzz snaps to A4 too', function () {
    const { live, take } = renderTuner(buzz(452, 1), tuneOn(0, 'Major'))
    assertPitch(live, noteHz(A4), SNAP_CENTS, 'buzz live')
    assertPitch(take, noteHz(A4), SNAP_CENTS, 'buzz take')
    assert.equal(health(live).nan, 0)
    assert.ok(health(live).rms > 0.1)
})

test('Tune on: out-of-scale tones in C major go to the nearest C-major note', function () {
    const cases = [
        { hz: 280, want: 62, why: 'C#4 + 17 cents -> D4' },
        { hz: 274, want: 60, why: 'C#4 - 20 cents -> C4' },
        { hz: 375, want: 67, why: 'F#4 + 23 cents -> G4' },
        { hz: 425, want: 69, why: 'Ab4 + 40 cents -> A4' },
        { hz: 112.2, want: 45, why: 'A2 + 34 cents -> A2' },
        { hz: 224.4, want: 57, why: 'A3 + 34 cents -> A3' },
        { hz: 673.2, want: 76, why: 'E5 + 37 cents -> E5' },
        { hz: 897.6, want: 81, why: 'A5 + 34 cents -> A5' },
    ]
    for (const item of cases) {
        assert.equal(expectedSnap(item.hz, 0, 'Major'), item.want, 'spec table for ' + item.why)
        const input = sine(item.hz, 1)
        const { live } = renderTuner(input, tuneOn(0, 'Major'))
        assertPitch(live, noteHz(item.want), SNAP_CENTS, item.why + ' (' + name(item.want) + ')')
        assertHealthy(live, item.why, input.length)
    }
})

test('Tune off: bypass and strength 0 pass the pitch through unchanged', function () {
    for (const hz of [435, 452, 280]) {
        const input = sine(hz, 1)
        for (const settings of [{ root: 0, scale: 'Major', strength: 100, bypass: true }, { root: 0, scale: 'Major', strength: 0, bypass: false }]) {
            const label = hz + ' Hz ' + (settings.bypass ? 'bypass' : 'strength 0')
            const { live, take } = renderTuner(input, settings)
            const first = live.findIndex((value, i) => value !== input[i])
            assert.equal(first, -1, label + ': live output differs from the dry input at sample ' + first)
            assertPitch(take, hz, PASS_CENTS, label + ' take')
            assertHealthy(take, label + ' take', input.length)
        }
    }
})

test('Tune at 50% pulls 452 Hz part of the way toward A4', function () {
    const { live } = renderTuner(sine(452, 1), { root: 0, scale: 'Major', strength: 50, bypass: false })
    const got = steadyPitch(live, 0.35, 1.0)
    assert.ok(got > 440.5 && got < 451.5, '50% tune landed on ' + got.toFixed(2) + ' Hz')
    assert.equal(health(live).nan, 0)
    assert.ok(health(live).rms > 0.1)
})

test('changing the key moves the snap target, including notes outside the old scale', function () {
    const cases = [
        { hz: 280, root: 0, scale: 'Major', want: 62, why: 'C major: C# is out, 280 -> D4' },
        { hz: 280, root: 2, scale: 'Major', want: 61, why: 'D major: C# is in, 280 -> C#4' },
        { hz: 452, root: 9, scale: 'Major', want: 69, why: 'A major: 452 -> A4' },
        { hz: 452, root: 8, scale: 'Major', want: 70, why: 'Ab major: A is out, 452 -> Bb4' },
        { hz: 452, root: 0, scale: 'Minor', want: 70, why: 'C minor: A is out, 452 -> Bb4' },
        { hz: 375, root: 7, scale: 'Major', want: 66, why: 'G major: F# is in, 375 -> F#4' },
        { hz: 349.23, root: 0, scale: 'Pentatonic', want: 64, why: 'C pentatonic: F is out, F4 -> E4' },
    ]
    for (const item of cases) {
        assert.equal(expectedSnap(item.hz, item.root, item.scale), item.want, 'spec table for ' + item.why)
        const { live } = renderTuner(sine(item.hz, 1), tuneOn(item.root, item.scale))
        assertPitch(live, noteHz(item.want), SNAP_CENTS, item.why)
    }
})

test('every key and scale snaps 452 Hz to its own nearest note', function () {
    for (const scale of Object.keys(INTERVALS)) {
        for (let root = 0; root < 12; root++) {
            const want = expectedSnap(452, root, scale)
            const { live } = renderTuner(sine(452, 0.8), tuneOn(root, scale))
            const got = steadyPitch(live, 0.35, 0.8)
            const off = cents(got, noteHz(want))
            assert.ok(Math.abs(off) <= SNAP_CENTS, NAMES[root] + ' ' + scale + ': got ' + got.toFixed(2) + ' Hz, want ' + name(want) + ' ' + noteHz(want).toFixed(2) + ' Hz')
        }
    }
})

test('moving the key by n semitones moves the tuned pitch by 2^(n/12)', function () {
    const { live: home } = renderTuner(sine(452, 1), tuneOn(9, 'Major'))
    const base = assertPitch(home, noteHz(A4), SNAP_CENTS, 'A major home')
    for (let n = -5; n <= 6; n++) {
        if (n === 0) continue
        const root = (((9 + n) % 12) + 12) % 12
        const { live } = renderTuner(sine(452 * Math.pow(2, n / 12), 1), tuneOn(root, 'Major'))
        const got = assertPitch(live, noteHz(A4 + n), SNAP_CENTS, 'key ' + NAMES[root] + ' major')
        const ratioCents = cents(got / base, Math.pow(2, n / 12))
        assert.ok(Math.abs(ratioCents) <= SHIFT_CENTS, 'shift ' + n + ': ratio is ' + ratioCents.toFixed(1) + ' cents off 2^(' + n + '/12)')
    }
})

test('a one-note key shifts an in-tune A4 by whole semitones, 2^(n/12)', function () {
    for (const n of [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]) {
        const mask = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
        mask[(((9 + n) % 12) + 12) % 12] = 1
        const input = sine(440, 1)
        const { live, take } = renderTuner(input, { strength: 100, bypass: false, mask })
        const want = 440 * Math.pow(2, n / 12)
        assertPitch(live, want, SHIFT_CENTS, 'shift ' + n + ' live')
        assertPitch(take, want, SHIFT_CENTS, 'shift ' + n + ' take')
        assertHealthy(live, 'shift ' + n + ' live', input.length)
    }
})

test('a 400 to 500 Hz glide: Tune on steps G4, A4, B4; Tune off follows the glide', function () {
    const seconds = 4
    const input = glide(400, 500, seconds)
    const on = renderTuner(input, tuneOn(0, 'Major')).live
    const off = renderTuner(input, { root: 0, scale: 'Major', strength: 100, bypass: true }).live
    const win = 2048
    const cMajor = [55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 74]
    let onNote = 0
    let windows = 0
    const seen = []
    for (let at = 4096; at + win <= input.length; at += 2400) {
        const inHz = 400 + 100 * (at + win / 2) / input.length
        const offHz = detectPitch(off.subarray(at, at + win), RATE).hz
        assert.ok(Math.abs(cents(offHz, inHz)) <= 10, 'Tune off at ' + inHz.toFixed(1) + ' Hz read ' + offHz.toFixed(1))
        const onHz = detectPitch(on.subarray(at, at + win), RATE).hz
        windows++
        const midi = Math.round(69 + 12 * Math.log2(onHz / 440))
        if (cMajor.includes(midi) && Math.abs(cents(onHz, noteHz(midi))) <= 15) {
            onNote++
            if (seen[seen.length - 1] !== midi) seen.push(midi)
        }
    }
    assert.ok(onNote / windows >= 0.85, 'only ' + onNote + ' of ' + windows + ' windows sat on a C-major note')
    assert.deepStrictEqual(seen.map(name), ['G4', 'A4', 'B4'])
    assertHealthy(on, 'glide Tune on', input.length)
    assertHealthy(off, 'glide Tune off', input.length)
})

test('silence in gives silence out, with no NaN', function () {
    const { live, take } = renderTuner(new Float32Array(RATE), tuneOn(0, 'Major'))
    assert.equal(health(live).nan, 0)
    assert.equal(health(take).nan, 0)
    assert.equal(health(live).peak, 0)
    assert.equal(take.length, RATE)
})

// BUG (workletSource.js:127-136): the recorded take's make-up "lift"
// (dryEnv / tuneEnv, up to 2.5x) has no ceiling. Its ~1 ms envelopes lag the
// tuned signal, so the take overshoots its input: a 0.5-peak tone records at
// up to 0.91 when Tune switches on as the take starts (1.125 seen in Chromium),
// and a 0.95-peak tone records at 1.06 to 1.17 and clips. makeup() leaves takes
// over 0.45 alone, so nothing clamps it later. Suggested fix: hold the dry peak
// and clamp `kept` to it (and to 0.98). Change these to plain test() once the
// fix lands.
const OVERSHOOT_BUG = 'tuned take overshoots its input peak and can clip (workletSource.js:127-136)'

test('a tuned take never peaks above its input when Tune switches on as the take starts', { todo: OVERSHOOT_BUG }, function () {
    const failures = []
    for (const root of [0, 8]) {
        for (const pre of [0.37, 1.013, 2.2]) {
            for (const delaySamples of [0, 2400]) {
                for (const strengthBefore of [0, 70]) {
                    const input = sine(452, pre + 2, 0.5)
                    const startAt = Math.round(pre * RATE / 128) * 128
                    const { take } = renderTuner(input, tuneOn(root, 'Major'), {
                        before: { root, scale: 'Major', strength: strengthBefore, bypass: strengthBefore === 0 },
                        startAt,
                        delaySamples,
                    })
                    const peak = health(take).peak
                    if (!(peak <= 0.5 * 1.02)) failures.push(NAMES[root] + ' pre ' + pre + 's delay ' + delaySamples + ' before ' + strengthBefore + '%: ' + peak.toFixed(3))
                }
            }
        }
    }
    assert.deepStrictEqual(failures, [], '0.5-peak input, take peaks: ' + failures.join('; '))
})

test('a loud tuned take never reaches full scale', { todo: OVERSHOOT_BUG }, function () {
    for (const hz of [452, 435, 280]) {
        const input = sine(hz, 1, 0.95)
        const { live, take } = renderTuner(input, tuneOn(0, 'Major'))
        assert.ok(health(live).peak < 1, hz + ' Hz live peak ' + health(live).peak)
        assert.ok(health(take).peak < 1, hz + ' Hz take peak ' + health(take).peak.toFixed(3) + ' clips')
        assert.ok(health(take).peak <= 0.95 * 1.02, hz + ' Hz take peak ' + health(take).peak.toFixed(3) + ' is above the 0.95 input')
    }
})
