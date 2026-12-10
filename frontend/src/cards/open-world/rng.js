/**
 * Shared seed math for Open World. One FNV-1a and one mulberry32,
 * so spec.js and game.js no longer keep their own copies.
 */

const MAX_IDEA_CHARS = 400

function fnv1a32(text) {
    let hash = 2166136261
    const value = String(text)
    for (let i = 0; i < value.length; i++) {
        hash ^= value.charCodeAt(i)
        hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
}

function hashString(text) {
    return fnv1a32(text)
}

function mulberry32(seed) {
    let state = seed >>> 0
    return function rand() {
        state |= 0
        state = state + 0x6D2B79F5 | 0
        let t = Math.imul(state ^ state >>> 15, 1 | state)
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
}

function fork(seed, label) {
    return mulberry32(seed ^ fnv1a32(label))
}

function isEdgeMark(ch) {
    if (ch === '') return false
    return /[\p{P}\p{S}]/u.test(ch)
}

function normalizeIdea(text) {
    let value = String(text == null ? '' : text)
    if (typeof value.normalize === 'function') value = value.normalize('NFKC')
    value = value.toLowerCase().replace(/\s+/g, ' ').trim()
    let start = 0
    let end = value.length
    while (start < end && isEdgeMark(value.charAt(start))) start += 1
    while (end > start && isEdgeMark(value.charAt(end - 1))) end -= 1
    value = value.slice(start, end).trim()
    if (value.length > MAX_IDEA_CHARS) value = value.slice(0, MAX_IDEA_CHARS).trim()
    return value
}

function worldSeed(idea) {
    return fnv1a32(normalizeIdea(idea)) || 1
}

module.exports = {
    MAX_IDEA_CHARS,
    fnv1a32,
    hashString,
    mulberry32,
    fork,
    normalizeIdea,
    worldSeed,
}
