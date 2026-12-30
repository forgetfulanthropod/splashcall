export const LIKES_KEY: string
export const VISITS_KEY: string
export const FEATURED_IDS: string[]

export type WorldCard = {
    id: string
    code: string
    name: string
    creator: string
    biome: string
    color: string
    thumbnail: string
    visits: number
    likes: number
    players: number
    featured: boolean
    createdAt: number
    owned: boolean
    saved: boolean
    liked?: boolean
}

export function seededWorlds(): WorldCard[]
export function colorForBiome(biome: string): string
export function asCard(world: unknown, extras?: Partial<WorldCard>): WorldCard
export function savedAsCards(saved: unknown[]): WorldCard[]
export function mergeCards(online: unknown[], saved: unknown[], storage?: Storage | null): WorldCard[]
export function sortFeatured(cards: WorldCard[]): WorldCard[]
export function sortPopular(cards: WorldCard[]): WorldCard[]
export function sortNew(cards: WorldCard[]): WorldCard[]
export function cardsForTab(tab: string, cards: WorldCard[]): WorldCard[]
export function sortWorldCards(list: WorldCard[], tab: string): WorldCard[]
export function isLiked(id: string, storage?: Storage | null): boolean
export function toggleLike(id: string, storage?: Storage | null): { [id: string]: boolean }
export function recordVisit(id: string, storage?: Storage | null): { [id: string]: number }
export function backendConfigured(env?: string): boolean
export function loadDirectory(options?: {
    saved?: unknown[]
    storage?: Storage | null
    backendUrl?: string
    forceFetch?: boolean
    sameOrigin?: boolean
    fetchImpl?: typeof fetch
}): Promise<{ cards: WorldCard[], offline: boolean, fetched: boolean }>
