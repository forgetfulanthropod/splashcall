/**
 * Client-side world asset checks. PNG / JPEG / WebP up to 2 MB,
 * GLB / GLTF up to 5 MB. Failures stay local and never mention a key.
 */

const IMAGE_MAX = 2 * 1024 * 1024
const MODEL_MAX = 5 * 1024 * 1024

const IMAGE_MIME = {
    'image/png': true,
    'image/jpeg': true,
    'image/jpg': true,
    'image/webp': true,
}
const MODEL_MIME = {
    'model/gltf-binary': true,
    'model/gltf+json': true,
    'model/gltf': true,
    'application/octet-stream': true,
}

function extOf(name) {
    const text = String(name || '').toLowerCase()
    const dot = text.lastIndexOf('.')
    return dot >= 0 ? text.slice(dot) : ''
}

function kindOf(mime, ext) {
    if (IMAGE_MIME[mime] || ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp') return 'image'
    if (MODEL_MIME[mime] || ext === '.glb' || ext === '.gltf') return 'model'
    return ''
}

function normalizeMime(mime, ext) {
    if (mime === 'image/jpg') return 'image/jpeg'
    if (IMAGE_MIME[mime]) return mime === 'image/jpg' ? 'image/jpeg' : mime
    if (ext === '.png') return 'image/png'
    if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
    if (ext === '.webp') return 'image/webp'
    if (ext === '.glb' || mime === 'model/gltf-binary') return 'model/gltf-binary'
    if (ext === '.gltf' || mime === 'model/gltf+json' || mime === 'model/gltf') return 'model/gltf+json'
    return mime || ''
}

function validateWorldAsset(file) {
    const src = file && typeof file === 'object' ? file : {}
    const name = String(src.name || '')
    const mime = String(src.type || src.mimeType || '').toLowerCase()
    const size = Number(src.size != null ? src.size : src.sizeBytes) || 0
    const ext = extOf(name)
    const kind = kindOf(mime, ext)
    if (kind === '') {
        return { ok: false, error: 'Use a PNG, JPEG, WebP, GLB, or GLTF file.' }
    }
    if (kind === 'image' && ext && ext !== '.png' && ext !== '.jpg' && ext !== '.jpeg' && ext !== '.webp') {
        return { ok: false, error: 'Image files must end in .png, .jpg, .jpeg, or .webp.' }
    }
    if (kind === 'model' && ext && ext !== '.glb' && ext !== '.gltf') {
        return { ok: false, error: 'Model files must end in .glb or .gltf.' }
    }
    if (kind === 'image' && mime && !IMAGE_MIME[mime]) {
        return { ok: false, error: 'That image type is not allowed.' }
    }
    if (kind === 'model' && mime && !MODEL_MIME[mime] && mime !== '') {
        return { ok: false, error: 'That model type is not allowed.' }
    }
    const cap = kind === 'image' ? IMAGE_MAX : MODEL_MAX
    if (!(size > 0)) return { ok: false, error: 'That file is empty.' }
    if (size > cap) {
        return { ok: false, error: kind === 'image' ? 'Images must be 2 MB or smaller.' : 'Models must be 5 MB or smaller.' }
    }
    return {
        ok: true,
        kind: kind === 'image' ? (src.kind === 'sprite' ? 'sprite' : 'texture') : 'model',
        mimeType: normalizeMime(mime, ext),
        sizeBytes: size,
        maxBytes: cap,
    }
}

function proceduralAssetDataUrl(prompt) {
    const text = String(prompt || 'World').replace(/[<>&]/g, '').slice(0, 24) || 'World'
    const hue = Math.abs(hashLite(text)) % 360
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">'
        + '<rect width="256" height="256" fill="hsl(' + hue + ',42%,42%)"/>'
        + '<circle cx="128" cy="108" r="46" fill="hsl(' + ((hue + 40) % 360) + ',55%,68%)"/>'
        + '<text x="128" y="210" text-anchor="middle" font-size="22" fill="#f7f1e4" font-family="sans-serif">' + text + '</text>'
        + '</svg>'
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg)
}

function hashLite(text) {
    let hash = 2166136261
    const value = String(text)
    for (let i = 0; i < value.length; i++) {
        hash ^= value.charCodeAt(i)
        hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
}

module.exports = {
    IMAGE_MAX,
    MODEL_MAX,
    validateWorldAsset,
    proceduralAssetDataUrl,
}
