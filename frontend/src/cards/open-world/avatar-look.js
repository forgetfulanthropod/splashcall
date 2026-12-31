/**
 * Avatar look contract for Track 5.
 * normalizeAvatarLook(raw) -> { color, accent, parts }
 * Cartoon, Everyone-rated options only. Unknown values fall back to defaults.
 */

const STORAGE_KEY = 'ow-avatar-look-v1'

const BODY_COLORS = [
    { id: 'peach', hex: '#e8b892', label: 'Peach' },
    { id: 'porcelain', hex: '#f3d1b0', label: 'Porcelain' },
    { id: 'honey', hex: '#c68642', label: 'Honey' },
    { id: 'umber', hex: '#8d5524', label: 'Umber' },
    { id: 'clay', hex: '#a86b3c', label: 'Clay' },
    { id: 'rose', hex: '#e7a3a0', label: 'Rose' },
]

const ACCENTS = [
    { id: 'midnight', hex: '#1b2438', cloak: '#121826', label: 'Midnight' },
    { id: 'meadow', hex: '#5e8a4a', cloak: '#3d5a48', label: 'Meadow' },
    { id: 'sunset', hex: '#c46a4a', cloak: '#8a4a32', label: 'Sunset' },
    { id: 'sky', hex: '#3d6fd4', cloak: '#2a4a8a', label: 'Sky' },
]

const HATS = [
    { id: 'leaf', label: 'Leaf hat' },
    { id: 'cap', label: 'Soft cap' },
    { id: 'brim', label: 'Sun brim' },
]

const TUNICS = ACCENTS

const FACES = [
    { id: 'smile', label: 'Smile' },
    { id: 'wink', label: 'Wink' },
    { id: 'happy', label: 'Happy' },
    { id: 'calm', label: 'Calm' },
]

const DEFAULT_LOOK = {
    color: '#e8b892',
    accent: '#1b2438',
    parts: { hat: 'leaf', face: 'smile', tunic: 'midnight' },
}

function isHex(value) {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())
}

function hexOf(value, fallback) {
    if (!isHex(value)) return fallback
    return value.trim().toLowerCase()
}

function oneOf(list, value, fallback) {
    if (typeof value !== 'string') return fallback
    for (let i = 0; i < list.length; i++) {
        if (list[i].id === value) return value
    }
    return fallback
}

function colorFromLegacy(raw) {
    if (raw == null || typeof raw !== 'object') return null
    if (isHex(raw.color)) return raw.color
    if (typeof raw.body === 'string') {
        for (let i = 0; i < BODY_COLORS.length; i++) {
            if (BODY_COLORS[i].id === raw.body) return BODY_COLORS[i].hex
        }
    }
    return null
}

function accentFromLegacy(raw) {
    if (raw == null || typeof raw !== 'object') return null
    if (isHex(raw.accent)) return raw.accent
    const tunic = raw.tunic || (raw.parts && raw.parts.tunic)
    if (typeof tunic === 'string') {
        for (let i = 0; i < ACCENTS.length; i++) {
            if (ACCENTS[i].id === tunic) return ACCENTS[i].hex
        }
    }
    return null
}

function normalizeAvatarLook(raw) {
    try {
        const src = raw != null && typeof raw === 'object' ? raw : {}
        const partsSrc = src.parts != null && typeof src.parts === 'object' && !Array.isArray(src.parts) ? src.parts : {}
        const color = hexOf(colorFromLegacy(src) || src.color, DEFAULT_LOOK.color)
        const accent = hexOf(accentFromLegacy(src) || src.accent, DEFAULT_LOOK.accent)
        const hat = oneOf(HATS, partsSrc.hat || src.hat, DEFAULT_LOOK.parts.hat)
        const face = oneOf(FACES, partsSrc.face || src.face, DEFAULT_LOOK.parts.face)
        let tunic = oneOf(ACCENTS, partsSrc.tunic || src.tunic, '')
        if (tunic === '') {
            tunic = DEFAULT_LOOK.parts.tunic
            for (let i = 0; i < ACCENTS.length; i++) {
                if (ACCENTS[i].hex === accent) tunic = ACCENTS[i].id
            }
        }
        return {
            color: color,
            accent: accent,
            parts: { hat: hat, face: face, tunic: tunic },
        }
    } catch (err) {
        return {
            color: DEFAULT_LOOK.color,
            accent: DEFAULT_LOOK.accent,
            parts: { hat: DEFAULT_LOOK.parts.hat, face: DEFAULT_LOOK.parts.face, tunic: DEFAULT_LOOK.parts.tunic },
        }
    }
}

function sanitizeLook(raw) {
    return normalizeAvatarLook(raw)
}

function lookEquals(a, b) {
    if (a == null && b == null) return true
    if (a == null || b == null) return false
    const left = normalizeAvatarLook(a)
    const right = normalizeAvatarLook(b)
    return left.color === right.color
        && left.accent === right.accent
        && left.parts.hat === right.parts.hat
        && left.parts.face === right.parts.face
        && left.parts.tunic === right.parts.tunic
}

function bodyHex(id) {
    if (isHex(id)) return id.trim().toLowerCase()
    for (let i = 0; i < BODY_COLORS.length; i++) {
        if (BODY_COLORS[i].id === id) return BODY_COLORS[i].hex
    }
    return DEFAULT_LOOK.color
}

function tunicPaint(id) {
    if (isHex(id)) {
        const hex = id.trim().toLowerCase()
        for (let i = 0; i < ACCENTS.length; i++) {
            if (ACCENTS[i].hex === hex) return ACCENTS[i]
        }
        return { id: 'custom', hex: hex, cloak: hex, label: 'Custom' }
    }
    for (let i = 0; i < ACCENTS.length; i++) {
        if (ACCENTS[i].id === id) return ACCENTS[i]
    }
    return ACCENTS[0]
}

function loadLook() {
    if (typeof localStorage === 'undefined') return normalizeAvatarLook(DEFAULT_LOOK)
    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (raw == null || raw.length === 0) return normalizeAvatarLook(DEFAULT_LOOK)
        return normalizeAvatarLook(JSON.parse(raw))
    } catch (err) {
        return normalizeAvatarLook(DEFAULT_LOOK)
    }
}

function saveLook(raw) {
    const look = normalizeAvatarLook(raw)
    if (typeof localStorage !== 'undefined') {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(look))
        } catch (err) {
            // Private mode still keeps the look for this session.
        }
    }
    return look
}

function lookFromPresence(player) {
    if (player == null || typeof player !== 'object') return null
    if (player.avatar != null && typeof player.avatar === 'object') return normalizeAvatarLook(player.avatar)
    if (player.look != null && typeof player.look === 'object') return normalizeAvatarLook(player.look)
    if (player.color || player.accent || player.parts || player.body || player.hat || player.tunic || player.face) {
        return normalizeAvatarLook(player)
    }
    return null
}

function previewKey(raw) {
    return JSON.stringify(normalizeAvatarLook(raw))
}

module.exports = {
    STORAGE_KEY,
    BODY_COLORS,
    ACCENTS,
    HATS,
    TUNICS,
    FACES,
    DEFAULT_LOOK,
    normalizeAvatarLook,
    sanitizeLook,
    lookEquals,
    bodyHex,
    tunicPaint,
    loadLook,
    saveLook,
    lookFromPresence,
    previewKey,
}
