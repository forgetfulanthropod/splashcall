/**
 * Deterministic WDL thumbnail. Same WDL always returns the same SVG data URL.
 * Malformed input returns a default image and never throws.
 * Works in Node (unit tests) and the browser. No WebGL required.
 */

const BIOME = {
    meadow: { sky: '#8ec8f0', ground: '#6aaa4a', hill: '#4e8a38', accent: '#b5563b', water: '#3d8fbf' },
    beach: { sky: '#8fd4ea', ground: '#e2c98a', hill: '#d2b56a', accent: '#3ca6a6', water: '#2f8fbf' },
    dunes: { sky: '#f0d7a0', ground: '#d2a45a', hill: '#c49248', accent: '#c46a32', water: '#c9a15a' },
    frost: { sky: '#c5d8ea', ground: '#dce6ee', hill: '#b7c6d4', accent: '#3e5063', water: '#8fb4cc' },
    ember: { sky: '#6a4038', ground: '#4c3830', hill: '#3a2a26', accent: '#e87a2e', water: '#8a4030' },
}

const DEFAULT_SVG_W = 160
const DEFAULT_SVG_H = 90

function hashText(text) {
    let h = 2166136261
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
    return h >>> 0
}

function asObject(wdl) {
    if (wdl == null) return null
    if (typeof wdl === 'string') {
        const trimmed = wdl.trim()
        if (trimmed.length === 0) return null
        if (trimmed.charAt(0) !== '{' && trimmed.charAt(0) !== '[') return null
        return JSON.parse(trimmed)
    }
    if (typeof wdl === 'object') return wdl
    return null
}

function biomeOf(doc) {
    const biome = doc && doc.terrain && typeof doc.terrain.biome === 'string'
        ? doc.terrain.biome
        : (doc && doc.meta && typeof doc.meta.biome === 'string' ? doc.meta.biome : 'meadow')
    return BIOME[biome] ? biome : 'meadow'
}

function seedOf(doc) {
    if (doc && doc.terrain && Number.isFinite(Number(doc.terrain.seed))) return Number(doc.terrain.seed) >>> 0
    if (doc && doc.meta && Number.isFinite(Number(doc.meta.seed))) return Number(doc.meta.seed) >>> 0
    return 1
}

function stableText(doc) {
    try {
        return JSON.stringify(doc)
    } catch (err) {
        return ''
    }
}

function svgFor(doc, width, height) {
    const biome = biomeOf(doc)
    const pal = BIOME[biome]
    const seed = seedOf(doc)
    const text = stableText(doc)
    const mix = hashText(text || biome + ':' + seed)
    const hill = 18 + (mix % 17)
    const peak = 28 + ((mix >>> 5) % 22)
    const houseX = 96 + ((mix >>> 9) % 28)
    const treeX = 22 + ((mix >>> 13) % 36)
    const pond = biome === 'beach' || biome === 'meadow'
    const entities = doc && Array.isArray(doc.entities) ? doc.entities.length : 0
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 160 90">'
        + '<rect width="160" height="90" fill="' + pal.sky + '"/>'
        + '<ellipse cx="80" cy="' + (70 + (seed % 5)) + '" rx="96" ry="' + hill + '" fill="' + pal.ground + '"/>'
        + '<polygon points="' + treeX + ',64 ' + (treeX + 16) + ',' + (64 - peak) + ' ' + (treeX + 32) + ',64" fill="' + pal.hill + '"/>'
        + '<polygon points="' + (treeX + 28) + ',66 ' + (treeX + 46) + ',' + (66 - Math.round(peak * 0.7)) + ' ' + (treeX + 64) + ',66" fill="' + pal.accent + '"/>'
        + (pond ? '<ellipse cx="58" cy="74" rx="22" ry="7" fill="' + pal.water + '"/>' : '')
        + '<rect x="' + houseX + '" y="50" width="16" height="14" fill="' + pal.accent + '"/>'
        + '<polygon points="' + houseX + ',50 ' + (houseX + 8) + ',40 ' + (houseX + 16) + ',50" fill="' + pal.hill + '"/>'
        + '<text x="6" y="12" font-size="8" fill="#1b2430">' + biome + ' ' + seed + ' ' + entities + '</text>'
        + '</svg>'
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

function defaultThumb(width, height) {
    return svgFor({ terrain: { biome: 'meadow', seed: 1 }, entities: [], meta: { name: 'Meadow' } }, width, height)
}

function wdlThumbnail(wdl, opts) {
    const width = opts && Number(opts.width) > 0 ? Math.round(Number(opts.width)) : DEFAULT_SVG_W
    const height = opts && Number(opts.height) > 0 ? Math.round(Number(opts.height)) : DEFAULT_SVG_H
    try {
        const doc = asObject(wdl)
        if (doc == null || typeof doc !== 'object') return defaultThumb(width, height)
        return svgFor(doc, width, height)
    } catch (err) {
        return defaultThumb(width, height)
    }
}

module.exports = {
    wdlThumbnail,
}
