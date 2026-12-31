/**
 * Worlds Hub thumbnail cache helpers. Hash WDL, keep memory + IndexedDB,
 * and fall back to a biome placeholder when WebGL is missing.
 */

const DB_NAME = 'ow-wdl-thumbs-v1'
const STORE = 'thumbs'
const memory = {}

const BIOME_PLACEHOLDER = {
    meadow: { sky: '#8ec8f0', ground: '#6aaa4a', accent: '#b5563b' },
    beach: { sky: '#8fd4ea', ground: '#e2c98a', accent: '#3ca6a6' },
    dunes: { sky: '#f0d7a0', ground: '#d2a45a', accent: '#c46a32' },
    frost: { sky: '#c5d8ea', ground: '#dce6ee', accent: '#3e5063' },
    ember: { sky: '#6a4038', ground: '#4c3830', accent: '#e87a2e' },
}

function hashWdl(wdl) {
    const text = typeof wdl === 'string' ? wdl : JSON.stringify(wdl == null ? {} : wdl)
    let h = 2166136261
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
    return ('00000000' + (h >>> 0).toString(16)).slice(-8)
}

function biomeOf(wdl) {
    const biome = wdl && wdl.terrain && typeof wdl.terrain.biome === 'string' ? wdl.terrain.biome : 'meadow'
    return BIOME_PLACEHOLDER[biome] ? biome : 'meadow'
}

function placeholderDataUrl(wdl) {
    const pal = BIOME_PLACEHOLDER[biomeOf(wdl)]
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">'
        + '<rect width="160" height="90" fill="' + pal.sky + '"/>'
        + '<ellipse cx="80" cy="78" rx="90" ry="28" fill="' + pal.ground + '"/>'
        + '<polygon points="28,62 48,34 68,62" fill="' + pal.accent + '"/>'
        + '<rect x="108" y="48" width="18" height="16" fill="' + pal.accent + '"/>'
        + '</svg>'
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

function memoryGet(hash) {
    return memory[hash] || null
}

function memorySet(hash, dataUrl) {
    if (typeof hash === 'string' && typeof dataUrl === 'string' && dataUrl.length > 0) memory[hash] = dataUrl
    return dataUrl
}

function openDb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null)
    return new Promise(function (resolve) {
        try {
            const req = indexedDB.open(DB_NAME, 1)
            req.onupgradeneeded = function () {
                const db = req.result
                if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
            }
            req.onsuccess = function () { resolve(req.result) }
            req.onerror = function () { resolve(null) }
        } catch (err) {
            resolve(null)
        }
    })
}

function idbGet(hash) {
    return openDb().then(function (db) {
        if (db == null) return null
        return new Promise(function (resolve) {
            try {
                const tx = db.transaction(STORE, 'readonly')
                const req = tx.objectStore(STORE).get(hash)
                req.onsuccess = function () { resolve(typeof req.result === 'string' ? req.result : null) }
                req.onerror = function () { resolve(null) }
            } catch (err) {
                resolve(null)
            }
        })
    })
}

function idbSet(hash, dataUrl) {
    return openDb().then(function (db) {
        if (db == null) return dataUrl
        return new Promise(function (resolve) {
            try {
                const tx = db.transaction(STORE, 'readwrite')
                tx.objectStore(STORE).put(dataUrl, hash)
                tx.oncomplete = function () { resolve(dataUrl) }
                tx.onerror = function () { resolve(dataUrl) }
            } catch (err) {
                resolve(dataUrl)
            }
        })
    })
}

function readCachedThumb(hash) {
    const hit = memoryGet(hash)
    if (hit != null) return Promise.resolve(hit)
    return idbGet(hash).then(function (stored) {
        if (stored != null) memorySet(hash, stored)
        return stored
    })
}

function writeCachedThumb(hash, dataUrl) {
    memorySet(hash, dataUrl)
    return idbSet(hash, dataUrl)
}

function webglAvailable() {
    if (typeof document === 'undefined') return false
    try {
        const canvas = document.createElement('canvas')
        return !!(canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    } catch (err) {
        return false
    }
}

module.exports = {
    DB_NAME,
    hashWdl,
    biomeOf,
    placeholderDataUrl,
    memoryGet,
    memorySet,
    readCachedThumb,
    writeCachedThumb,
    webglAvailable,
    BIOME_PLACEHOLDER,
}
