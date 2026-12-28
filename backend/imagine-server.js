/**
 * Card Creator HTTP server.
 *
 * The peer program in this folder is only a signaling server. It has no
 * place to add a route, so this is a second small process. Run it beside
 * peer, or on any host the phones can reach:
 *
 *   XAI_API_KEY='...' node imagine-server.js
 *
 * Leave XAI_API_KEY unset and the server returns canned toys (mock mode).
 * The key is read from the environment only. It is never written to a
 * response, a log line, or the phone app.
 *
 * Listens on port 8787 unless IMAGINE_PORT is set.
 * Behind a reverse proxy, set TRUST_PROXY=1 so rate limits use the
 * forwarded client address.
 */

const http = require('http')
const { allowedOrigin } = require('../frontend/server/cors')
const { MODEL, createFromIdea, createRateLimiter } = require('./imagine')
const { MODEL: WORLD_MODEL, capability, createWorldFromIdea } = require('../frontend/server/world')
const { createTalkReply } = require('../frontend/server/talk')

const MAX_BODY = 8 * 1024

function clientIp(req) {
    if (process.env.TRUST_PROXY === '1') {
        const forwarded = req.headers['x-forwarded-for']
        if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
            return forwarded.split(',')[0].trim()
        }
    }
    return (req.socket && req.socket.remoteAddress) || 'unknown'
}

function readBody(req) {
    return new Promise(function (resolve, reject) {
        const chunks = []
        let size = 0
        req.on('data', function (chunk) {
            size += chunk.length
            if (size > MAX_BODY) {
                reject(Object.assign(new Error('body too big'), { code: 'TOO_BIG' }))
                req.destroy()
                return
            }
            chunks.push(chunk)
        })
        req.on('end', function () {
            resolve(Buffer.concat(chunks).toString('utf8'))
        })
        req.on('error', reject)
    })
}

function send(req, res, status, body, extra) {
    const json = body == null ? '' : JSON.stringify(body)
    const headers = Object.assign({
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
    }, extra || {})
    const allowed = allowedOrigin(req.headers && req.headers.origin)
    if (allowed) {
        headers['Access-Control-Allow-Origin'] = allowed
        headers.Vary = 'Origin'
    }
    if (json.length > 0) {
        headers['Content-Type'] = 'application/json; charset=utf-8'
        headers['Content-Length'] = Buffer.byteLength(json)
    }
    res.writeHead(status, headers)
    res.end(json)
}

function createImagineServer(options) {
    const settings = options || {}
    const limiter = settings.limiter || createRateLimiter()
    const worldLimiter = settings.worldLimiter || createRateLimiter()
    const getApiKey = settings.getApiKey || function () {
        return (process.env.XAI_API_KEY || '').trim()
    }
    const fetchImpl = settings.fetchImpl

    return http.createServer(async function (req, res) {
        const url = new URL(req.url || '/', 'http://127.0.0.1')
        const worldRoute = url.pathname === '/api/imagine-world'
        const cardRoute = url.pathname === '/api/imagine'
        const talkRoute = url.pathname === '/api/world-talk'
        const worldsRoute = url.pathname === '/worlds' || url.pathname.indexOf('/worlds/') === 0 || url.pathname === '/api/worlds' || url.pathname.indexOf('/api/worlds/') === 0
        if (worldsRoute) {
            if (req.method === 'OPTIONS') {
                send(req, res, 204, null)
                return
            }
            let payload = {}
            if (req.method === 'POST') {
                try {
                    payload = JSON.parse(await readBody(req) || '{}')
                } catch (err) {
                    send(req, res, 400, { error: 'Send the world as JSON.' })
                    return
                }
            }
            const directory = require('../frontend/server/worlds-directory').sharedDirectory()
            const result = directory.handle(req.method, url.pathname, payload)
            if (result == null) send(req, res, 404, { error: 'Not found.' })
            else send(req, res, result.status, result.body)
            return
        }
        if (!worldRoute && !cardRoute && !talkRoute) {
            send(req, res, 404, { error: 'Not found.' })
            return
        }
        if (req.method === 'OPTIONS') {
            send(req, res, 204, null)
            return
        }
        if (req.method === 'GET') {
            const apiKey = getApiKey()
            if (worldRoute) {
                send(req, res, 200, capability(apiKey, process.env))
                return
            }
            send(req, res, 200, { ok: true, mock: apiKey.length === 0, model: talkRoute ? WORLD_MODEL : MODEL })
            return
        }
        if (req.method !== 'POST') {
            send(req, res, 405, { error: 'Send the idea with POST.' })
            return
        }
        let raw = ''
        try {
            raw = await readBody(req)
        } catch (err) {
            if (err && err.code === 'TOO_BIG') {
                send(req, res, 413, { error: 'That idea is too long. Keep it to a sentence or two.' })
                return
            }
            send(req, res, 400, { error: 'Send the idea as JSON.' })
            return
        }
        let payload
        try {
            payload = JSON.parse(raw || '{}')
        } catch (err) {
            send(req, res, 400, { error: 'Send the idea as JSON.' })
            return
        }
        const idea = payload && typeof payload.idea === 'string' ? payload.idea : payload && payload.idea
        let result
        if (talkRoute) {
            result = await createTalkReply(payload, {
                apiKey: getApiKey(),
                limiter: worldLimiter,
                ip: clientIp(req),
                fetchImpl,
            })
        } else if (worldRoute) {
            result = await createWorldFromIdea(idea, {
                apiKey: getApiKey(),
                limiter: worldLimiter,
                ip: clientIp(req),
                fetchImpl,
                payload,
            })
        } else {
            result = await createFromIdea(idea, {
                apiKey: getApiKey(),
                limiter,
                ip: clientIp(req),
                fetchImpl,
                payload,
            })
        }
        const extra = result.status === 429 ? { 'Retry-After': '30' } : null
        send(req, res, result.status, result.body, extra)
    })
}

function main() {
    const server = createImagineServer()
    const port = Number(process.env.IMAGINE_PORT || 8787)
    const host = process.env.IMAGINE_HOST || '0.0.0.0'
    server.listen(port, host, function () {
        const live = (process.env.XAI_API_KEY || '').trim().length > 0
        const mode = live ? 'live, model ' + MODEL : 'mock, XAI_API_KEY is not set'
        console.log('Card creator on http://' + host + ':' + port + '/api/imagine, /api/imagine-world, and /api/world-talk (' + mode + ')')
    })
}

if (require.main === module) main()

module.exports = { createImagineServer }
