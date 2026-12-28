export type WorldChatEntry = {
    id: string
    peerId: string
    name: string
    kind: 'chat' | 'emote'
    text: string
    emote?: string | null
    at: number
}

export type WorldSnapshot = {
    worldMeta: { [key: string]: unknown }
    openedChests: string[]
    collectedGems: string[]
    players: unknown[]
    chat: WorldChatEntry[]
    hostPeerId: string
    revision: number
}

export type HostOffer = {
    peerId: string
    rttMs: number
    status: 'pending-confirmation'
    offeredAt: number
    expiresAt: number
    message: string
}

export type WorldHostState = {
    worldId: string
    localPeerId: string
    role: string
    hostPeerId: string
    peers: unknown[]
    snapshot: WorldSnapshot
    offer: HostOffer | null
    chat: WorldChatEntry[]
    connected: boolean
    pendingConfirmation: boolean
}

export type WorldHost = {
    getState: () => WorldHostState
    join: (input?: unknown) => WorldHostState
    addPeer: (peer: unknown) => WorldHostState
    removePeer: (peerId: string) => WorldHostState
    heartbeat: (peerId: string, rttMs?: number) => WorldHostState
    updateTransform: (peerId: string, transform: unknown) => WorldHostState
    applySnapshot: (snapshot: unknown) => WorldHostState
    getSnapshot: () => WorldSnapshot
    sendChat: (text: string, from?: { peerId?: string, name?: string }) => { ok: boolean, error?: string, entry?: WorldChatEntry, snapshot?: WorldSnapshot }
    hostLeft: (peerId?: string) => WorldHostState
    acceptHostOffer: () => WorldHostState
    declineHostOffer: () => WorldHostState
    tick: (now?: number) => WorldHostState
    hostCandidate: () => unknown
    claimHost: (peerId: string, accepted: boolean) => WorldHostState
}

export const CHAT_KEEP: number
export const DEFAULT_OFFER_MS: number
export function parseChatInput(text: string): { ok: boolean, error?: string, kind?: 'chat' | 'emote', emote?: string, text?: string }
export function encodeWorldQuery(world: unknown): string
export function decodeWorldQuery(value: string): { id: string, code: string, name: string, biome: string, seed: number, prompt: string } | null
export function readWorldParam(search: string): string | null
export function rankPeers(peers: unknown[]): unknown[]
export function emptySnapshot(meta?: unknown): WorldSnapshot
export function createWorldHost(options?: { peerId?: string, name?: string, offerTimeoutMs?: number, now?: () => number, worldMeta?: unknown }): WorldHost
export function worldCodeFor(input: unknown): string
