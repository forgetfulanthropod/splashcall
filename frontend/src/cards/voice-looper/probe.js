/**
 * The in-app Test button records into this id, never into a track the
 * person already has. recordingsHeld is the promise that Test kept every
 * take's audio, tune strength, bypass, and length.
 */

const PROBE_ID = 'voice-looper-test-probe'

function probeId(tracks) {
    const used = {}
    ;(tracks || []).forEach(function (track) {
        if (track && track.id) used[track.id] = true
    })
    if (!used[PROBE_ID]) return PROBE_ID
    let n = 2
    while (used[PROBE_ID + '-' + n]) n += 1
    return PROBE_ID + '-' + n
}

function recordingsHeld(before, after) {
    if (!Array.isArray(before) || !Array.isArray(after)) return false
    if (before.length !== after.length) return false
    for (let i = 0; i < before.length; i++) {
        const left = before[i]
        const right = after[i]
        if (left.id !== right.id) return false
        if ((left.audioId || '') !== (right.audioId || '')) return false
        if (left.strength !== right.strength) return false
        if (Boolean(left.bypass) !== Boolean(right.bypass)) return false
        if (left.bars !== right.bars) return false
    }
    return true
}

module.exports = {
    PROBE_ID,
    probeId,
    recordingsHeld,
}
