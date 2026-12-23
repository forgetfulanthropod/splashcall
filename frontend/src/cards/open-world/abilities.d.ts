export type AbilityId = 'gale' | 'spin' | 'aegis' | 'pulse'

export type AbilityDef = {
    id: AbilityId
    name: string
    key: string
    cooldown: number
    stamina: number
    color: string
    colorTo: string
    aria: string
}

export type AbilityState = {
    stamina: number
    cds: { gale: number, spin: number, aegis: number, pulse: number }
    aegisLeft: number
    aegisHits: number
    pulseLeft: number
    pulseText: string
    galeStun: number
    lastCast: string
}

export type PulseCounts = {
    chests: number
    gems: number
    landmarks: number
    foes: number
}

export const ABILITY_IDS: AbilityId[]
export const ABILITIES: { [id in AbilityId]: AbilityDef }
export const AEGIS_SECONDS: number
export const PULSE_SECONDS: number
export const STAMINA_MAX: number
export const STAMINA_REGEN: number
export const GALE_STUN: number
export const SPIN_RADIUS: number
export const SPIN_KNOCKBACK: number
export const PULSE_RADIUS: number

export function emptyAbilityState(): AbilityState
export function abilityDef(id: string): AbilityDef | null
export function remainingCd(state: AbilityState | null, id: string): number
export function isReady(state: AbilityState | null, id: string): boolean
export function tickAbilities(state: AbilityState, dt: number): AbilityState
export function spendStamina(state: AbilityState, amount: number): AbilityState
export function formatPulsePing(counts: { chests?: number, gems?: number, foes?: number, landmarks?: number, shrines?: number } | null): string
export function isHostileMood(mood: string): boolean
export function scanFromWorld(world: unknown, radius?: number): PulseCounts
export function castAbility(
    state: AbilityState,
    id: string,
    world?: unknown,
    extras?: { input?: { jump?: boolean }, attack?: number } | null
): {
    state: AbilityState
    ok: boolean
    reason?: string
    id?: string
    pops?: string[]
    hits?: number
    damage?: number
    scan?: PulseCounts
    ping?: string
    motion?: string
}
export function aegisActive(state: AbilityState | null): boolean
export function absorbAegisHit(state: AbilityState): { state: AbilityState, blocked: boolean, pop?: string }
export function snapshotAbilities(state: AbilityState | null): {
    stamina: number
    aegis: boolean
    aegisLeft: number
    pulse: string
    pulseLeft: number
    abilities: {
        [id: string]: {
            id: string
            name: string
            cooldown: number
            remaining: number
            ready: boolean
            stamina: number
            color: string
            colorTo: string
        }
    }
}
