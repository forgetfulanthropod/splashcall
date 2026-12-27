import { AidynBattle } from './aidyn-combat'

export type BattleMode = 'idle' | 'player-turn' | 'enemy-turn' | 'victory' | 'defeat' | 'fled' | 'locked' | 'flurry'

export type BattleTarget = {
    id: string
    name?: string
    x?: number
    z?: number
    y?: number
    facing?: number
    health?: number
    hp?: number
    mood?: string
    hostile?: boolean
    struck?: boolean
}

export type BattleState = {
    mode: BattleMode | string
    targetId: string | null
    targetName: string
    enemyHp: number
    enemyMaxHp: number
    stagger: number
    combo: number
    telegraph: boolean
    playerHp: number
    playerMaxHp: number
    stamina: number
    pops: { id: string, text: string, kind?: string, age?: number }[]
    victory: { name: string, gems: number, xp?: number, left?: number } | null
    aidyn: AidynBattle | null
    turnOrder?: string[]
}

export const LOCK_RANGE: number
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
export function strike(state: BattleState, attack: number, world?: unknown): BattleState
export function guard(state: BattleState): BattleState
export function dodge(state: BattleState): BattleState
export function act(state: BattleState, action: { type: string, spell?: string, item?: string, ranged?: boolean, targetId?: string, roll?: number }, world?: unknown): BattleState
export function maybeEngage(state: BattleState, world: unknown, range?: number): BattleState
export function triggerVictory(state: BattleState, name?: string): BattleState
export function dismissVictory(state: BattleState, world?: unknown): BattleState
export function tickBattle(state: BattleState, dt?: number, extras?: unknown): BattleState
export function heartsRow(hp: number, maxHp: number): string
export function train(state: BattleState, key: string): BattleState
export function snapshot(aidynState: AidynBattle | null): BattleState
export function selectTarget(state: BattleState, targetId: string, mode?: string): BattleState
export function cycleTarget(state: BattleState): BattleState
