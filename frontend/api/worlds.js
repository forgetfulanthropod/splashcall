/**
 * Vercel worlds directory. Same REST contract as call-signal:
 * GET/POST /worlds, plus join / heartbeat / leave / claim-host.
 * This file also answers /api/worlds for the static frontend host.
 */

const { applyCors } = require('../server/cors')
const { sharedDirectory } = require('../server/worlds-directory')

function readBody(req) {
    const body = req.body
    if (body == null || body === '') return {}
    if (typeof body === 'string') {
        try { return JSON.parse(body) } catch (err) { return {} }
    }
    if (typeof body === 'object') return body
    return {}
}

module.exports = async function handler(req, res) {
    applyCors(req, res)
    res.setHeader('Cache-Control', 'no-store')
    const method = req.method || 'GET'
    if (method === 'OPTIONS') {
        res.status(204).end()
        return
    }
    const url = req.url || '/api/worlds'
    const path = url.split('?')[0]
    const result = sharedDirectory().handle(method, path, readBody(req))
    if (result == null) {
        res.status(404).json({ error: 'Not found.' })
        return
    }
    res.status(result.status).json(result.body)
}

module.exports.config = { api: { bodyParser: true } }
