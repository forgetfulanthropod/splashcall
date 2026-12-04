/**
 * Browser calls from the public site are same-origin and do not need CORS.
 * A phone build loads from the Capacitor origin and calls this host, so only
 * those origins are reflected. Other sites get no allow-origin header.
 */

const ALLOWED_ORIGINS = [
    'https://splashcall.vercel.app',
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
]

function allowedOrigin(origin) {
    if (typeof origin !== 'string') return ''
    const value = origin.trim()
    return ALLOWED_ORIGINS.indexOf(value) >= 0 ? value : ''
}

function applyCors(req, res) {
    const headers = req && req.headers ? req.headers : {}
    const origin = headers.origin || headers.Origin
    const allowed = allowedOrigin(origin)
    if (allowed) {
        res.setHeader('Access-Control-Allow-Origin', allowed)
        res.setHeader('Vary', 'Origin')
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    return allowed
}

module.exports = {
    ALLOWED_ORIGINS,
    allowedOrigin,
    applyCors,
}
