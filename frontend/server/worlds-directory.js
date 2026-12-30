/**
 * In-memory Open World directory matching the call-signal REST contract.
 * Lives on the imagine/backend process. No keys, no disk writes.
 */

const { worldCodeFor, biomeOf } = require('../src/cards/open-world/wdl')
const { rankPeers } = require('../src/cards/open-world/world-host')

const HEARTBEAT_MS = 20000

function createWorldsDirectory(options) {
    const opts = options || {}
    const clock = typeof opts.now === 'function' ? opts.now : function () { return Date.now() }
    const worlds = new Map()
    let seq = 1

    function prune(world) {
        const now = clock()
        const ids = Object.keys(world.peers)
        for (let i = 0; i < ids.length; i++) {
            const peer = world.peers[ids[i]]
            if (now - peer.seenAt > HEARTBEAT_MS) delete world.peers[ids[i]]
        }
        if (world.hostPeerId && world.peers[world.hostPeerId] == null) {
            world.hostPeerId = ''
            world.hostStatus = 'missing'
            offerHost(world)
        }
    }

    function publicWorld(world) {
        prune(world)
        const players = Object.keys(world.peers).length
        return {
            id: world.id,
            code: world.code,
            name: world.name,
            biome: world.biome,
            prompt: world.prompt,
            seed: world.seed,
            players: players,
            online: players,
            hostPeerId: world.hostPeerId || '',
            hostStatus: world.hostPeerId ? 'live' : (world.offer ? 'offering' : 'idle'),
            hostCandidate: world.offer ? world.offer.peerId : '',
            visits: Math.max(0, Math.round(Number(world.visits) || 0)),
            likes: Math.max(0, Math.round(Number(world.likes) || 0)),
            featured: world.featured === true,
            createdAt: Number(world.createdAt) || 0,
        }
    }

    function find(idOrCode) {
        const key = String(idOrCode || '')
        if (worlds.has(key)) return worlds.get(key)
        const upper = key.toUpperCase()
        let found = null
        worlds.forEach(function (world) {
            if (world.code === upper || world.id === key) found = world
        })
        return found
    }

    function offerHost(world) {
        const guests = Object.keys(world.peers).map(function (id) { return world.peers[id] })
            .filter(function (peer) { return world.declined[peer.peerId] !== true })
        const ranked = rankPeers(guests)
        if (ranked.length === 0) {
            world.offer = null
            world.hostStatus = 'idle'
            return null
        }
        world.offer = { peerId: ranked[0].peerId, rttMs: ranked[0].rttMs, offeredAt: clock() }
        world.hostStatus = 'offering'
        return world.offer
    }

    function handle(method, pathname, body) {
        const path = String(pathname || '')
        const verb = String(method || 'GET').toUpperCase()
        if (path === '/worlds' || path === '/api/worlds') {
            if (verb === 'GET') {
                const list = []
                worlds.forEach(function (world) { list.push(publicWorld(world)) })
                return { status: 200, body: { worlds: list } }
            }
            if (verb === 'POST') {
                const src = body && typeof body === 'object' ? body : {}
                const name = String(src.name || 'World').slice(0, 40) || 'World'
                const biome = biomeOf(src.biome)
                const seed = Number(src.seed) || 0
                const id = String(src.id || ('w' + seq++ + '-' + Date.now().toString(16)))
                const world = {
                    id: id,
                    code: String(src.code || worldCodeFor({ biome: biome, seed: seed, name: name })).toUpperCase(),
                    name: name,
                    biome: biome,
                    prompt: String(src.prompt || src.idea || '').slice(0, 240),
                    seed: seed,
                    wdl: src.wdl || null,
                    peers: {},
                    hostPeerId: '',
                    hostStatus: 'idle',
                    offer: null,
                    declined: {},
                    createdAt: clock(),
                }
                world.visits = 0
                world.likes = Number(src.likes) || 0
                world.featured = src.featured === true
                worlds.set(id, world)
                return { status: 200, body: publicWorld(world) }
            }
            return { status: 405, body: { error: 'Use GET or POST.' } }
        }

        const match = path.match(/^\/(?:api\/)?worlds\/([^/]+)(?:\/(join|heartbeat|leave|claim-host|host-candidate))?$/)
        if (!match) return null
        const world = find(decodeURIComponent(match[1]))
        if (world == null) return { status: 404, body: { error: 'World not found.' } }
        const action = match[2] || ''
        prune(world)

        if (action === '' && verb === 'GET') return { status: 200, body: publicWorld(world) }

        const src = body && typeof body === 'object' ? body : {}
        const peerId = String(src.peerId || '').trim()

        if (action === 'join' && verb === 'POST') {
            if (!peerId) return { status: 400, body: { error: 'peerId is required.' } }
            const already = world.peers[peerId] != null
            world.peers[peerId] = {
                peerId: peerId,
                name: String(src.name || 'Traveler').slice(0, 24),
                rttMs: Number(src.rttMs) || 40,
                joinOrder: world.peers[peerId] ? world.peers[peerId].joinOrder : Object.keys(world.peers).length + 1,
                seenAt: clock(),
            }
            if (!already) world.visits = Math.max(0, Math.round(Number(world.visits) || 0)) + 1
            let role = 'guest'
            if (!world.hostPeerId) {
                world.hostPeerId = peerId
                world.hostStatus = 'live'
                world.offer = null
                role = 'host'
            }
            return {
                status: 200,
                body: Object.assign(publicWorld(world), {
                    role: role,
                    hostPeerId: world.hostPeerId,
                    youAreHost: role === 'host',
                }),
            }
        }

        if (action === 'heartbeat' && verb === 'POST') {
            if (!peerId) return { status: 400, body: { error: 'peerId is required.' } }
            if (world.peers[peerId] == null) {
                world.peers[peerId] = { peerId: peerId, name: String(src.name || 'Traveler').slice(0, 24), rttMs: 40, joinOrder: Object.keys(world.peers).length + 1, seenAt: clock() }
            }
            world.peers[peerId].seenAt = clock()
            if (src.rttMs != null) world.peers[peerId].rttMs = Number(src.rttMs) || world.peers[peerId].rttMs
            if (src.name) world.peers[peerId].name = String(src.name).slice(0, 24)
            return { status: 200, body: publicWorld(world) }
        }

        if (action === 'leave' && verb === 'POST') {
            if (peerId && world.peers[peerId]) delete world.peers[peerId]
            if (peerId && peerId === world.hostPeerId) {
                world.hostPeerId = ''
                world.declined = {}
                offerHost(world)
            }
            return { status: 200, body: publicWorld(world) }
        }

        if (action === 'host-candidate' && verb === 'GET') {
            if (!world.hostPeerId) offerHost(world)
            return { status: 200, body: { candidate: world.offer, hostPeerId: world.hostPeerId } }
        }

        if (action === 'claim-host' && verb === 'POST') {
            if (!peerId) return { status: 400, body: { error: 'peerId is required.' } }
            const accepted = src.accepted === true
            if (accepted) {
                world.hostPeerId = peerId
                world.hostStatus = 'live'
                world.offer = null
                world.declined = {}
                if (world.peers[peerId] == null) {
                    world.peers[peerId] = { peerId: peerId, name: String(src.name || 'Traveler').slice(0, 24), rttMs: 20, joinOrder: 1, seenAt: clock() }
                }
                return { status: 200, body: Object.assign(publicWorld(world), { role: 'host', hostPeerId: peerId }) }
            }
            world.declined[peerId] = true
            world.offer = null
            offerHost(world)
            return { status: 200, body: Object.assign(publicWorld(world), { declined: true, candidate: world.offer }) }
        }

        return { status: 405, body: { error: 'Unsupported worlds route.' } }
    }

    return { handle: handle, find: find, list: function () {
        const list = []
        worlds.forEach(function (world) { list.push(publicWorld(world)) })
        return list
    } }
}

let singleton = null
function sharedDirectory() {
    if (singleton == null) singleton = createWorldsDirectory()
    return singleton
}

module.exports = {
    HEARTBEAT_MS,
    createWorldsDirectory,
    sharedDirectory,
}
