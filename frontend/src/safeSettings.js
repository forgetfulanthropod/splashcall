// Saved card settings can predate the current drawer. Repair them before a card reads nested fields.

function isPlainObject(value) {
    return value != null && typeof value === 'object' && !Array.isArray(value)
}

function clone(value) {
    if (value == null || typeof value !== 'object') return value
    return JSON.parse(JSON.stringify(value))
}

function mergeOntoDefaults(defaults, stored) {
    if (Array.isArray(defaults)) {
        if (!Array.isArray(stored) || stored.length < defaults.length) return clone(defaults)
        return clone(stored)
    }
    if (isPlainObject(defaults)) {
        if (!isPlainObject(stored)) return clone(defaults)
        const out = {}
        Object.keys(defaults).forEach(key => {
            if (!Object.prototype.hasOwnProperty.call(stored, key)) out[key] = clone(defaults[key])
            else out[key] = mergeOntoDefaults(defaults[key], stored[key])
        })
        Object.keys(stored).forEach(key => {
            if (!Object.prototype.hasOwnProperty.call(out, key)) out[key] = clone(stored[key])
        })
        return out
    }
    if (stored == null) return defaults
    if (defaults != null && typeof stored !== typeof defaults) return defaults
    return stored
}

/**
 * @template T
 * @param {unknown} stored
 * @param {T | null | undefined} defaults
 * @returns {T | null}
 */
function prepareStoredSettings(stored, defaults) {
    if (defaults == null) return null
    if (!isPlainObject(stored)) return clone(defaults)
    if (stored.id != null && defaults.id != null && stored.id !== defaults.id) return clone(defaults)
    const defaultsVersion = defaults.version
    const storedVersion = stored.version
    if (defaultsVersion !== storedVersion && (defaultsVersion != null || storedVersion != null)) {
        return clone(defaults)
    }
    return mergeOntoDefaults(defaults, stored)
}

module.exports = { prepareStoredSettings }
