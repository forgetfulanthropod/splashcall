import { GemSpawn, Placement, WorldSpec } from './spec'

export const PLAY_RADIUS: number
export const GEM_SPACING: number
export const NEAR_SPAWN: number

export type Wallet = { gems: number, lifetime: number }

export function emptyWallet(): Wallet
export function collectGem(
    wallet: Wallet | null | undefined,
    gem: number | { value?: number }
): { wallet: Wallet, value: number }
export function placeGems(spec: WorldSpec, rand: () => number, placements: Placement[]): GemSpawn[]
