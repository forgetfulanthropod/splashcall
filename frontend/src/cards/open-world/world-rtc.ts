/**
 * Star-topology world sync. PeerJS loads only when a world actually goes online.
 * Solo Meadow never constructs a peer, so offline startup stays inside the budget.
 */

import { backendUrl, isLocal, platform } from '../../environment'
import { createWorldHost, WorldHost, WorldHostState } from './world-host'
import { worldsBackendBase } from './worlds-store'

export type RemotePlayerInput = {
    id: string
    name?: string
    color?: string | number
    x: number
    y?: number
    z: number
    yaw: number
    anim?: number
    moving?: boolean
    emote?: string | null
    emoteAt?: number
    chat?: string | null
    isHost?: boolean
    look?: { color?: string, accent?: string, parts?: { hat?: string, face?: string, tunic?: string }, body?: string, hat?: string, tunic?: string, face?: string } | null
    avatar?: { color?: string, accent?: string, parts?: { hat?: string, face?: string, tunic?: string } } | null
}

type Handlers = {
    onRemote?: (player: RemotePlayerInput) => void
    onRemoteGone?: (id: string) => void
    onChat?: (entry: unknown) => void
    onOffer?: (offer: unknown) => void
    onHost?: (hostPeerId: string) => void
}

let hostApi: WorldHost | null = null
let peer: { destroy: () => void, id?: string } | null = null
let connections: { send: (data: unknown) => void, close: () => void }[] = []
let handlers: Handlers = {}
let heartbeatTimer = 0
let poseTimer = 0
let lastPose: RemotePlayerInput | null = null
const forgottenRemotes: { [id: string]: boolean } = {}

function localPeerId(): string {
    return 'ow-' + Math.random().toString(36).slice(2, 10)
}

export function getWorldNet(): WorldHost {
    if (hostApi == null) {
        hostApi = createWorldHost({
            peerId: localPeerId(),
            name: 'You',
            offerTimeoutMs: typeof window !== 'undefined' && (window as Window & { __owOfferMs?: number }).__owOfferMs
                ? (window as Window & { __owOfferMs?: number }).__owOfferMs
                : 15000,
        })
    }
    return hostApi
}

export function setWorldNetHandlers(next: Handlers): void {
    handlers = next || {}
}

function applyRemotePlayers(state: WorldHostState): void {
    const local = state.localPeerId
    for (let i = 0; i < state.peers.length; i++) {
        const peerState = state.peers[i] as RemotePlayerInput & { peerId?: string }
        const id = peerState.id || peerState.peerId || ''
        if (!id || id === local) continue
        if (forgottenRemotes[id] === true) continue
        handlers.onRemote && handlers.onRemote({
            id,
            name: peerState.name,
            x: Number(peerState.x) || 0,
            y: peerState.y,
            z: Number(peerState.z) || 0,
            yaw: Number(peerState.yaw) || 0,
            anim: peerState.anim,
            moving: peerState.moving,
            emote: peerState.emote,
            emoteAt: peerState.emoteAt,
            chat: peerState.chat,
            isHost: peerState.isHost,
            look: peerState.look,
            avatar: peerState.avatar || peerState.look,
        })
    }
}

let sessionRoutesDown = false

async function postJson(path: string, body: unknown): Promise<unknown> {
    const base = worldsBackendBase()
    // Same-origin /api/worlds lists worlds, but /api/worlds/:id/join and
    // heartbeat are unpublished on production and 404. Skip those session
    // posts unless a call-signal backend URL is configured.
    if (base.length === 0 || sessionRoutesDown) return null
    try {
        const response = await fetch(base + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        })
        if (response.status === 404) {
            sessionRoutesDown = true
            return null
        }
        if (!response.ok) return null
        return await response.json()
    } catch (err) {
        return null
    }
}

async function ensurePeer(hostPeerId: string, asHost: boolean): Promise<void> {
    if (typeof window === 'undefined') return
    if ((window as Window & { __owSkipPeer?: boolean }).__owSkipPeer === true) return
    const configured = typeof process.env.REACT_APP_BACKEND_URL === 'string' && process.env.REACT_APP_BACKEND_URL.trim() !== ''
    if (!configured && !isLocal) return
    const PeerMod = await import('peerjs')
    const Peer = PeerMod.default
    const id = asHost ? hostPeerId : localPeerId()
    const useLocal = isLocal || (platform === 'web' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))
    const host = typeof backendUrl === 'string' && backendUrl !== '' ? backendUrl : 'localhost'
    const next = useLocal
        ? new Peer(id, { host, port: 9000, path: '/call', secure: false })
        : new Peer(id, { host, port: 443, path: '/call', secure: window.location.protocol === 'https:' })
    peer = next
    next.on('connection', (conn: { on: (ev: string, fn: (data?: unknown) => void) => void, send: (data: unknown) => void, close: () => void }) => {
        connections.push(conn)
        conn.on('data', (data?: unknown) => onWire(data))
        conn.on('close', () => {
            getWorldNet().hostLeft()
            handlers.onOffer && handlers.onOffer(getWorldNet().getState().offer)
        })
    })
    if (!asHost && hostPeerId) {
        const conn = next.connect(hostPeerId, { label: 'worldChannel' }) as unknown as { on: (ev: string, fn: (data?: unknown) => void) => void, send: (data: unknown) => void, close: () => void }
        connections.push(conn)
        conn.on('data', (data?: unknown) => onWire(data))
        conn.on('close', () => {
            getWorldNet().hostLeft()
            handlers.onOffer && handlers.onOffer(getWorldNet().getState().offer)
        })
    }
}

function onWire(data: unknown): void {
    if (data == null || typeof data !== 'object') return
    const msg = data as { type?: string, snapshot?: unknown, player?: RemotePlayerInput, chat?: unknown, hostPeerId?: string }
    const net = getWorldNet()
    if (msg.type === 'snapshot' && msg.snapshot) net.applySnapshot(msg.snapshot)
    if (msg.type === 'pose' && msg.player) net.updateTransform(msg.player.id, msg.player)
    if (msg.type === 'chat' && msg.chat) {
        const chat = msg.chat as { text?: string, peerId?: string, name?: string }
        if (chat.text) net.sendChat(chat.text, { peerId: chat.peerId, name: chat.name })
        handlers.onChat && handlers.onChat(msg.chat)
    }
    if (msg.type === 'host' && msg.hostPeerId) {
        net.applySnapshot({ hostPeerId: msg.hostPeerId })
        handlers.onHost && handlers.onHost(msg.hostPeerId)
    }
    applyRemotePlayers(net.getState())
    const state = net.getState()
    if (state.pendingConfirmation) handlers.onOffer && handlers.onOffer(state.offer)
}

function broadcast(payload: unknown): void {
    for (let i = 0; i < connections.length; i++) {
        try { connections[i].send(payload) } catch (err) { /* closed channel */ }
    }
}

export async function joinWorldSession(worldId: string, worldMeta: unknown): Promise<WorldHostState> {
    const net = getWorldNet()
    const peerId = net.getState().localPeerId
    const joined = await postJson('/worlds/' + encodeURIComponent(worldId) + '/join', { peerId, name: 'You' }) as { hostPeerId?: string, role?: string } | null
    const hostPeerId = joined && joined.hostPeerId ? joined.hostPeerId : peerId
    net.join({ worldId, worldMeta, hostPeerId: joined && joined.role === 'guest' ? hostPeerId : '' })
    if (!joined || joined.role !== 'guest') net.join({ worldId, worldMeta })
    try {
        await ensurePeer(hostPeerId, net.getState().role === 'host')
    } catch (err) {
        // Solo play continues if signaling is down.
    }
    startLoops(worldId)
    applyRemotePlayers(net.getState())
    return net.getState()
}

function startLoops(worldId: string): void {
    stopLoops()
    heartbeatTimer = window.setInterval(() => {
        const net = getWorldNet()
        const started = Date.now()
        net.heartbeat(net.getState().localPeerId, Math.max(1, Date.now() - started))
        postJson('/worlds/' + encodeURIComponent(worldId) + '/heartbeat', {
            peerId: net.getState().localPeerId,
            rttMs: 20,
            name: 'You',
        })
        net.tick()
        const state = net.getState()
        if (state.pendingConfirmation) handlers.onOffer && handlers.onOffer(state.offer)
        if (state.role === 'host') broadcast({ type: 'snapshot', snapshot: net.getSnapshot() })
    }, 2000)
    poseTimer = window.setInterval(() => {
        if (lastPose == null) return
        const net = getWorldNet()
        net.updateTransform(net.getState().localPeerId, lastPose)
        broadcast({ type: 'pose', player: lastPose })
        if (net.getState().role === 'guest') {
            // guests send pose to host; host relays through snapshots
        }
    }, 120)
}

function stopLoops(): void {
    if (heartbeatTimer) window.clearInterval(heartbeatTimer)
    if (poseTimer) window.clearInterval(poseTimer)
    heartbeatTimer = 0
    poseTimer = 0
}

export function publishLocalPose(pose: RemotePlayerInput): void {
    lastPose = pose
}

export function sendWorldChat(text: string): { ok: boolean, error?: string } {
    const net = getWorldNet()
    const result = net.sendChat(text, { peerId: net.getState().localPeerId, name: 'You' })
    if (result.ok) {
        broadcast({ type: 'chat', chat: result.entry })
        handlers.onChat && handlers.onChat(result.entry)
        applyRemotePlayers(net.getState())
    }
    return { ok: result.ok, error: result.error }
}

export async function leaveWorldSession(worldId: string): Promise<void> {
    const net = getWorldNet()
    await postJson('/worlds/' + encodeURIComponent(worldId) + '/leave', { peerId: net.getState().localPeerId })
    stopLoops()
    for (let i = 0; i < connections.length; i++) {
        try { connections[i].close() } catch (err) { /* already closed */ }
    }
    connections = []
    if (peer != null) {
        try { peer.destroy() } catch (err) { /* already destroyed */ }
        peer = null
    }
}

export async function acceptHostDuty(worldId: string): Promise<WorldHostState> {
    const net = getWorldNet()
    net.acceptHostOffer()
    const state = net.getState()
    if (state.role !== 'host') net.tick(Date.now() + 16000)
    await postJson('/worlds/' + encodeURIComponent(worldId) + '/claim-host', { peerId: net.getState().localPeerId, accepted: true })
    try { await ensurePeer(net.getState().localPeerId, true) } catch (err) { /* solo host */ }
    broadcast({ type: 'host', hostPeerId: net.getState().localPeerId })
    handlers.onHost && handlers.onHost(net.getState().localPeerId)
    return net.getState()
}

export async function declineHostDuty(worldId: string): Promise<WorldHostState> {
    const net = getWorldNet()
    net.declineHostOffer()
    await postJson('/worlds/' + encodeURIComponent(worldId) + '/claim-host', { peerId: net.getState().localPeerId, accepted: false })
    const state = net.getState()
    if (state.pendingConfirmation) handlers.onOffer && handlers.onOffer(state.offer)
    return state
}

export function forgetRemotePlayer(id: string): void {
    if (typeof id !== 'string' || id.length === 0) return
    forgottenRemotes[id] = true
    try { getWorldNet().removePeer(id) } catch (err) { /* solo */ }
}

export function forgetAllRemotePlayers(): void {
    const net = getWorldNet()
    const local = net.getState().localPeerId
    const peers = net.getState().peers
    for (let i = 0; i < peers.length; i++) {
        const id = String((peers[i] as { peerId?: string, id?: string }).peerId || (peers[i] as { id?: string }).id || '')
        if (!id || id === local) continue
        forgetRemotePlayer(id)
    }
}

export function resolveHostOfferTimeout(): WorldHostState {
    const net = getWorldNet()
    const state = net.tick(Date.now() + 16000)
    if (state.pendingConfirmation) handlers.onOffer && handlers.onOffer(state.offer)
    return state
}

export function simulateRemotePlayer(player: RemotePlayerInput): void {
    const net = getWorldNet()
    if (player && player.id) delete forgottenRemotes[player.id]
    if (net.getState().role === 'solo') net.join({ worldId: net.getState().worldId || 'local-world' })
    net.addPeer({
        peerId: player.id,
        name: player.name || 'Traveler',
        x: player.x,
        y: player.y,
        z: player.z,
        yaw: player.yaw,
        anim: player.anim,
        moving: player.moving,
        emote: player.emote,
        emoteAt: player.emoteAt,
        chat: player.chat,
        look: player.look,
        avatar: player.avatar || player.look,
        rttMs: 30,
    })
    handlers.onRemote && handlers.onRemote(player)
}

export function simulateHostDisconnect(): void {
    const net = getWorldNet()
    const local = net.getState().localPeerId
    net.join({ worldId: net.getState().worldId || 'local-world', hostPeerId: 'peer-host' })
    net.addPeer({ peerId: 'peer-host', name: 'Host', rttMs: 12 })
    net.addPeer({ peerId: 'peer-slow', name: 'Slow', rttMs: 90 })
    net.heartbeat(local, 8)
    net.heartbeat('peer-slow', 90)
    net.hostLeft('peer-host')
    const next = net.getState()
    handlers.onOffer && handlers.onOffer(next.offer)
}

export function exposeWorldNetHooks(): void {
    if (typeof window === 'undefined') return
    const host = window as Window & { __openWorldNet?: unknown, __openWorld?: { [key: string]: unknown } }
    const api = {
        state: () => getWorldNet().getState(),
        simulateRemotePlayer,
        simulateEmote: (emote: string) => sendWorldChat('/e ' + emote),
        simulateHostDisconnect,
        acceptHost: () => getWorldNet().acceptHostOffer(),
        declineHost: () => getWorldNet().declineHostOffer(),
        sendChat: sendWorldChat,
        tick: (now?: number) => getWorldNet().tick(now),
    }
    host.__openWorldNet = api
    if (host.__openWorld != null) {
        if (typeof host.__openWorld.upsertRemotePlayer !== 'function') {
            host.__openWorld.upsertRemotePlayer = function (player: RemotePlayerInput) {
                simulateRemotePlayer(player)
            }
        }
        if (typeof host.__openWorld.removeRemotePlayer !== 'function') {
            host.__openWorld.removeRemotePlayer = function (id: string) {
                forgetRemotePlayer(id)
                handlers.onRemoteGone && handlers.onRemoteGone(id)
            }
        }
        if (typeof host.__openWorld.clearRemotePlayers !== 'function') {
            host.__openWorld.clearRemotePlayers = function () {
                forgetAllRemotePlayers()
            }
        }
    }
}
