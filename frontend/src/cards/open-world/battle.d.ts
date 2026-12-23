export type BattleMode = 'idle' | 'locked' | 'flurry' | 'victory' | 'defeat'

export type BattlePop = { id: string, text: string, kind: string, age: number }

export type BattleTarget = {
    id: string
    name?: string
    x?: number
    z?: number
    health?: number
    maxHealth?: number
    mood?: string
    hostile?: boolean
    temperament?: string
}

export type BattleState = {
    mode: BattleMode
    targetId: string | null
    targetName: string
    enemyHp: number
    enemyMaxHp: number
    stagger: number
    combo: number
    comboWait: number
    telegraph: boolean
    telegraphLeft: number
    telegraphAge: number
    flurryLeft: number
    guarding: boolean
    playerHp: number
    playerMaxHp: number
    stamina: number
    pops: BattlePop[]
    victory: { name: string, gems: number, left: number } | null
    hitStop: number
    shake: number
    flash: number
    foeWait: number
    lastAction: string
}

export const TELEGRAPH_SECONDS: number
export const PERFECT_WINDOW: number
export const FLURRY_SECONDS: number
export const HIT_STOP: number
export const COMBO_MULT: number[]
export const DODGE_STAMINA: number
export const STRIKE_STAMINA: number
export const LOCK_RANGE: number
export const BASE_FOE_HP: number
export const VICTORY_GEMS: number
export const VICTORY_MS: number

export function emptyBattle(): BattleState
export function isPeacefulTarget(target: BattleTarget | null): boolean
export function isHostileMood(mood: string): boolean
export function collectTargets(world: unknown): BattleTarget[]
export function nearestHostile(world: unknown, range?: number): BattleTarget | null
export function lockOn(state: BattleState, target: BattleTarget | null, world?: unknown): BattleState
export function unlock(state: BattleState, world?: unknown): BattleState
export function flee(state: BattleState, world?: unknown): BattleState
export function comboMultiplier(comboIndex: number): number
export function strike(state: BattleState, attack: number, world?: unknown): BattleState
export function guard(state: BattleState): BattleState
export function releaseGuard(state: BattleState): BattleState
export function dodge(state: BattleState): BattleState
export function startTelegraph(state: BattleState): BattleState
export function resolveTelegraph(state: BattleState, aegisBlock?: boolean): BattleState
export function beginVictory(state: BattleState, world?: unknown): BattleState
export function triggerVictory(state: BattleState, name?: string): BattleState
export function dismissVictory(state: BattleState): BattleState
export function tickBattle(state: BattleState, dt: number, extras?: { playerHp?: number, playerMaxHp?: number, aegis?: boolean } | null): BattleState
export function maybeEngage(state: BattleState, world: unknown, range?: number): BattleState
export function heartsRow(hp: number, maxHp: number): string
