/**
 * Central WebRTC host lobby. Pure JS so Node can step every transition
 * without a browser, PeerJS, or a live directory.
 *
 * First peer in a world is the host. Guests keep the latest snapshot.
 * When the host leaves, the fastest remaining peer is offered the job
 * and is never promoted until they accept.
 */

const { worldCodeFor, biomeOf } = require('./wdl')

const CHAT_KEEP = 30
const DEFAULT_OFFER_MS = 15000
const EMOTES = { wave: 'Wave', dance: 'Dance', cheer: 'Cheer' }

function nowOf(clock) {
    return typeof clock === 'function' ? clock() : Date.now()
}

function clone(value) {
    return JSON.parse(JSON.stringify(value == null ? null : value))
}

function asId(value) {
    return typeof value === 'string' ? value.trim() : ''
}

function emptySnapshot(meta) {
    const worldMeta = meta && typeof meta === 'object' ? clone(meta) : { name: 'Meadow', biome: 'meadow' }
    return {
        worldMeta: worldMeta,
        openedChests: [],
        collectedGems: [],
        players: [],
        chat: [],
        hostPeerId: '',
        revision: 0,
    }
}

function parseChatInput(text) {
    const raw = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80)
    if (raw.length === 0) return { ok: false, error: 'Type a message first.' }
    const emote = raw.match(/^\/e(?:mote)?\s+([a-z]+)$/i)
    if (emote) {
        const key = emote[1].toLowerCase()
        if (!EMOTES[key]) return { ok: false, error: 'Try /e wave, /e dance, or /e cheer.' }
        return { ok: true, kind: 'emote', emote: key, text: EMOTES[key] }
    }
    if (raw.charAt(0) === '/') return { ok: false, error: 'Unknown command. Try /e wave.' }
    return { ok: true, kind: 'chat', text: raw }
}

function encodeWorldQuery(world) {
    const src = world && typeof world === 'object' ? world : {}
    if (typeof src.id === 'string' && /^[a-z0-9-]{3,64}$/i.test(src.id) && src.compact !== true) {
        if (src.preferId === true) return src.id
    }
    const payload = {
        v: 1,
        n: String(src.name || (src.meta && src.meta.name) || 'World').slice(0, 40),
        b: biomeOf(src.biome || (src.terrain && src.terrain.biome) || 'meadow'),
        s: Number(src.seed != null ? src.seed : (src.terrain && src.terrain.seed)) || 0,
        p: String(src.prompt || src.idea || (src.meta && src.meta.description) || '').slice(0, 80),
        i: String(src.id || (src.meta && src.meta.id) || '').slice(0, 64),
        c: String(src.code || (src.meta && src.meta.code) || worldCodeFor(src)).slice(0, 16),
    }
    const json = JSON.stringify(payload)
    if (typeof Buffer !== 'undefined') return Buffer.from(json, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
    const bytes = unescape(encodeURIComponent(json))
    let bin = ''
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes.charCodeAt(i))
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function decodeWorldQuery(value) {
    const raw = String(value || '').trim()
    if (raw.length === 0) return null
    if (/^[A-Z]{4}-[0-9A-F]{4}$/i.test(raw)) {
        return { code: raw.toUpperCase(), name: '', biome: '', seed: 0, prompt: '', id: '' }
    }
    if (/^[a-z0-9-]{3,64}$/i.test(raw) && raw.indexOf('-') < 0 === false && raw.length <= 24 && raw.indexOf('ey') !== 0) {
        // short ids still decode as ids; compact payloads are longer base64
    }
    try {
        let b64 = raw.replace(/-/g, '+').replace(/_/g, '/')
        while (b64.length % 4 !== 0) b64 += '='
        let json = ''
        if (typeof Buffer !== 'undefined') json = Buffer.from(b64, 'base64').toString('utf8')
        else json = decodeURIComponent(escape(atob(b64)))
        const data = JSON.parse(json)
        if (data == null || typeof data !== 'object') return { id: raw, code: '', name: '', biome: 'meadow', seed: 0, prompt: '' }
        return {
            id: String(data.i || ''),
            code: String(data.c || ''),
            name: String(data.n || 'World'),
            biome: biomeOf(data.b),
            seed: Number(data.s) || 0,
            prompt: String(data.p || ''),
        }
    } catch (err) {
        return { id: raw, code: raw.toUpperCase(), name: '', biome: '', seed: 0, prompt: '' }
    }
}

function readWorldParam(search) {
    const text = String(search || '')
    const match = text.match(/(?:\?|&)world=([^&]*)/)
    if (!match) return null
    try {
        return decodeURIComponent(match[1])
    } catch (err) {
        return match[1]
    }
}

function rankPeers(peers) {
    const list = Array.isArray(peers) ? peers.slice() : []
    list.sort(function (a, b) {
        const ra = Number(a.rttMs)
        const rb = Number(b.rttMs)
        const aRtt = Number.isFinite(ra) ? ra : 1e9
        const bRtt = Number.isFinite(rb) ? rb : 1e9
        if (aRtt !== bRtt) return aRtt - bRtt
        const ja = Number(a.joinOrder) || 0
        const jb = Number(b.joinOrder) || 0
        if (ja !== jb) return ja - jb
        return String(a.peerId || '').localeCompare(String(b.peerId || ''))
    })
    return list
}

function createWorldHost(options) {
    const opts = options || {}
    const offerMs = Number(opts.offerTimeoutMs) > 0 ? Number(opts.offerTimeoutMs) : DEFAULT_OFFER_MS
    const clock = opts.now
    let joinSeq = 0
    const state = {
        worldId: '',
        localPeerId: asId(opts.peerId) || 'local',
        localName: String(opts.name || 'You').slice(0, 24) || 'You',
        role: 'solo',
        hostPeerId: '',
        peers: {},
        snapshot: emptySnapshot(opts.worldMeta),
        offer: null,
        declined: {},
        chat: [],
        connected: false,
    }

    function peerList() {
        return Object.keys(state.peers).map(function (id) { return state.peers[id] })
    }

    function remainingGuests() {
        return peerList().filter(function (peer) { return peer.peerId !== state.hostPeerId })
    }

    function publishPlayers() {
        state.snapshot.players = peerList().map(function (peer) {
            return {
                id: peer.peerId,
                name: peer.name,
                x: peer.x || 0,
                y: peer.y || 0,
                z: peer.z || 0,
                yaw: peer.yaw || 0,
                anim: peer.anim || 0,
                moving: peer.moving === true,
                emote: peer.emote || null,
                emoteAt: peer.emoteAt || 0,
                chat: peer.chat || null,
                look: peer.look || null,
                avatar: peer.avatar || peer.look || null,
                isHost: peer.peerId === state.hostPeerId,
                rttMs: peer.rttMs,
            }
        })
        state.snapshot.hostPeerId = state.hostPeerId
        state.snapshot.chat = state.chat.slice(-CHAT_KEEP)
        state.snapshot.revision += 1
    }

    function pushChat(entry) {
        state.chat.push(entry)
        if (state.chat.length > CHAT_KEEP) state.chat = state.chat.slice(-CHAT_KEEP)
        state.snapshot.chat = state.chat.slice()
    }

    function ensureLocal() {
        if (state.peers[state.localPeerId] == null) {
            joinSeq += 1
            state.peers[state.localPeerId] = {
                peerId: state.localPeerId,
                name: state.localName,
                rttMs: 0,
                joinOrder: joinSeq,
                x: 0, y: 0, z: 0, yaw: 0, anim: 0, moving: false,
            }
        }
    }

    function offerNext(now) {
        const ranked = rankPeers(remainingGuests().filter(function (peer) {
            return state.declined[peer.peerId] !== true
        }))
        if (ranked.length === 0) {
            state.offer = null
            state.role = 'solo'
            state.hostPeerId = state.localPeerId
            ensureLocal()
            publishPlayers()
            return state.offer
        }
        const pick = ranked[0]
        state.offer = {
            peerId: pick.peerId,
            rttMs: pick.rttMs,
            status: 'pending-confirmation',
            offeredAt: now,
            expiresAt: now + offerMs,
            message: 'The world host left. You have the fastest connection — become the new host?',
        }
        return state.offer
    }

    const api = {
        getState: function () {
            return {
                worldId: state.worldId,
                localPeerId: state.localPeerId,
                role: state.role,
                hostPeerId: state.hostPeerId,
                peers: clone(peerList()),
                snapshot: clone(state.snapshot),
                offer: state.offer == null ? null : clone(state.offer),
                chat: clone(state.chat),
                connected: state.connected,
                pendingConfirmation: state.offer != null && state.offer.status === 'pending-confirmation' && state.offer.peerId === state.localPeerId,
            }
        },
        join: function (input) {
            const src = input && typeof input === 'object' ? input : {}
            state.worldId = asId(src.worldId) || state.worldId || 'local-world'
            if (src.worldMeta) state.snapshot.worldMeta = clone(src.worldMeta)
            if (src.snapshot) api.applySnapshot(src.snapshot)
            ensureLocal()
            const activeHost = asId(src.hostPeerId)
            if (!activeHost) {
                state.role = 'host'
                state.hostPeerId = state.localPeerId
                state.connected = true
                publishPlayers()
                return api.getState()
            }
            state.hostPeerId = activeHost
            state.role = activeHost === state.localPeerId ? 'host' : 'guest'
            state.connected = true
            if (src.guest) {
                api.addPeer(src.guest)
            }
            publishPlayers()
            return api.getState()
        },
        addPeer: function (peer) {
            const src = peer && typeof peer === 'object' ? peer : {}
            const id = asId(src.peerId || src.id)
            if (!id) return api.getState()
            if (state.peers[id] == null) joinSeq += 1
            const prev = state.peers[id] || { joinOrder: joinSeq }
            state.peers[id] = {
                peerId: id,
                name: String(src.name || prev.name || 'Traveler').slice(0, 24),
                rttMs: Number.isFinite(Number(src.rttMs)) ? Number(src.rttMs) : (prev.rttMs || 80),
                joinOrder: prev.joinOrder,
                x: Number(src.x) || 0,
                y: Number(src.y) || 0,
                z: Number(src.z) || 0,
                yaw: Number(src.yaw) || 0,
                anim: Number(src.anim) || 0,
                moving: src.moving === true,
                emote: src.emote || null,
                emoteAt: src.emoteAt || 0,
                chat: src.chat || null,
                look: src.look && typeof src.look === 'object' ? src.look : (prev.look || null),
                avatar: src.avatar && typeof src.avatar === 'object' ? src.avatar : (src.look && typeof src.look === 'object' ? src.look : (prev.avatar || prev.look || null)),
            }
            publishPlayers()
            return api.getState()
        },
        removePeer: function (peerId) {
            const id = asId(peerId)
            if (!id || state.peers[id] == null) return api.getState()
            delete state.peers[id]
            if (id === state.hostPeerId) return api.hostLeft(id)
            publishPlayers()
            return api.getState()
        },
        heartbeat: function (peerId, rttMs) {
            const id = asId(peerId) || state.localPeerId
            if (state.peers[id] == null) api.addPeer({ peerId: id, rttMs: rttMs })
            else if (Number.isFinite(Number(rttMs))) state.peers[id].rttMs = Number(rttMs)
            return api.getState()
        },
        updateTransform: function (peerId, transform) {
            const id = asId(peerId)
            if (!id) return api.getState()
            if (state.peers[id] == null) api.addPeer({ peerId: id })
            const peer = state.peers[id]
            const src = transform && typeof transform === 'object' ? transform : {}
            if (src.x != null) peer.x = Number(src.x) || 0
            if (src.y != null) peer.y = Number(src.y) || 0
            if (src.z != null) peer.z = Number(src.z) || 0
            if (src.yaw != null) peer.yaw = Number(src.yaw) || 0
            if (src.anim != null) peer.anim = Number(src.anim) || 0
            if (src.moving != null) peer.moving = src.moving === true
            if (src.emote !== undefined) peer.emote = src.emote
            if (src.emoteAt != null) peer.emoteAt = Number(src.emoteAt) || 0
            if (src.chat !== undefined) peer.chat = src.chat
            if (src.look !== undefined) peer.look = src.look && typeof src.look === 'object' ? src.look : peer.look
            if (src.avatar !== undefined) peer.avatar = src.avatar && typeof src.avatar === 'object' ? src.avatar : peer.avatar
            publishPlayers()
            return api.getState()
        },
        applySnapshot: function (snapshot) {
            const src = snapshot && typeof snapshot === 'object' ? snapshot : {}
            if (src.worldMeta) state.snapshot.worldMeta = clone(src.worldMeta)
            if (Array.isArray(src.openedChests)) state.snapshot.openedChests = src.openedChests.slice()
            if (Array.isArray(src.collectedGems)) state.snapshot.collectedGems = src.collectedGems.slice()
            if (Array.isArray(src.chat)) {
                state.chat = src.chat.slice(-CHAT_KEEP)
                state.snapshot.chat = state.chat.slice()
            }
            if (Array.isArray(src.players)) {
                for (let i = 0; i < src.players.length; i++) api.addPeer(src.players[i])
            }
            if (typeof src.hostPeerId === 'string' && src.hostPeerId) {
                state.hostPeerId = src.hostPeerId
                state.role = state.hostPeerId === state.localPeerId ? 'host' : 'guest'
            }
            state.snapshot.revision = (Number(src.revision) || state.snapshot.revision) + 0
            publishPlayers()
            return api.getState()
        },
        getSnapshot: function () {
            publishPlayers()
            return clone(state.snapshot)
        },
        sendChat: function (text, from) {
            const parsed = parseChatInput(text)
            if (!parsed.ok) return parsed
            const peerId = asId(from && from.peerId) || state.localPeerId
            const name = String((from && from.name) || (state.peers[peerId] && state.peers[peerId].name) || state.localName)
            const entry = {
                id: 'c' + nowOf(clock) + '-' + state.chat.length,
                peerId: peerId,
                name: name,
                kind: parsed.kind,
                text: parsed.text,
                emote: parsed.emote || null,
                at: nowOf(clock),
            }
            pushChat(entry)
            if (state.peers[peerId] == null) api.addPeer({ peerId: peerId, name: name })
            if (parsed.kind === 'emote') {
                state.peers[peerId].emote = parsed.emote
                state.peers[peerId].emoteAt = entry.at
                state.peers[peerId].chat = parsed.text
            } else {
                state.peers[peerId].chat = parsed.text
                state.peers[peerId].emoteAt = entry.at
            }
            publishPlayers()
            return { ok: true, entry: entry, snapshot: api.getSnapshot() }
        },
        hostLeft: function (peerId) {
            const id = asId(peerId) || state.hostPeerId
            if (id && state.peers[id]) delete state.peers[id]
            state.declined = {}
            state.hostPeerId = ''
            state.role = 'electing'
            offerNext(nowOf(clock))
            publishPlayers()
            return api.getState()
        },
        acceptHostOffer: function () {
            if (state.offer == null || state.offer.status !== 'pending-confirmation') return api.getState()
            if (state.offer.peerId !== state.localPeerId) return api.getState()
            state.hostPeerId = state.localPeerId
            state.role = 'host'
            state.offer = null
            state.connected = true
            ensureLocal()
            publishPlayers()
            return api.getState()
        },
        declineHostOffer: function () {
            if (state.offer == null) return api.getState()
            state.declined[state.offer.peerId] = true
            state.offer = null
            offerNext(nowOf(clock))
            return api.getState()
        },
        tick: function (now) {
            const t = Number.isFinite(Number(now)) ? Number(now) : nowOf(clock)
            if (state.offer != null && state.offer.status === 'pending-confirmation' && t >= state.offer.expiresAt) {
                return api.declineHostOffer()
            }
            return api.getState()
        },
        hostCandidate: function () {
            const ranked = rankPeers(remainingGuests().filter(function (peer) { return state.declined[peer.peerId] !== true }))
            return ranked[0] || null
        },
        claimHost: function (peerId, accepted) {
            const id = asId(peerId)
            if (accepted === true) {
                const offerTargetsPeer = state.offer != null
                    && state.offer.status === 'pending-confirmation'
                    && state.offer.peerId === id
                if (!offerTargetsPeer) return api.getState()
                if (id && id !== state.localPeerId) {
                    state.hostPeerId = id
                    state.role = 'guest'
                    state.offer = null
                    publishPlayers()
                    return api.getState()
                }
                return api.acceptHostOffer()
            }
            if (state.offer && state.offer.peerId === id) return api.declineHostOffer()
            state.declined[id] = true
            offerNext(nowOf(clock))
            return api.getState()
        },
    }
    return api
}

module.exports = {
    CHAT_KEEP,
    DEFAULT_OFFER_MS,
    EMOTES,
    parseChatInput,
    encodeWorldQuery,
    decodeWorldQuery,
    readWorldParam,
    rankPeers,
    emptySnapshot,
    createWorldHost,
    worldCodeFor,
}
