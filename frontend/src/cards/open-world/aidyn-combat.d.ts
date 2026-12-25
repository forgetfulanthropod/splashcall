export type AidynSpellId = 'fireball' | 'lightning' | 'air-shield' | 'weakness' | 'haste' | 'sense-aura' | 'heal'
export type AidynArmorId = 'light' | 'medium' | 'heavy'
export type AidynMode = 'player-turn' | 'enemy-turn' | 'victory' | 'defeat' | 'fled'

export type AidynSkills = {
    sword: number
    bow: number
    shield: number
    stealth: number
    healer: number
    wizard: number
}

export type AidynCombatant = {
    id: string
    name: string
    side: 'player' | 'foe'
    INT: number
    WIL: number
    DEX: number
    END: number
    STR: number
    STA: number
    level: number
    xp: number
    skills: AidynSkills
    bonusHp: number
    stamina: number
    endurance: number
    x: number
    z: number
    y: number
    facing: number
    armor: AidynArmorId
    defense: number
    guarding: boolean
    hasteTurns: number
    shieldTurns: number
    weaknessTurns: number
    defeated: boolean
    weapon: 'sword' | 'bow'
}

export type AidynBattle = {
    mode: AidynMode
    player: AidynCombatant
    foes: AidynCombatant[]
    order: string[]
    activeId: string
    targetId: string | null
    ringCenter: { x: number, z: number }
    ringRadius: number
    closeCombat: boolean
    targetMode: 'melee' | 'ranged' | 'magic'
    log: string[]
    pops: { id: string, text: string }[]
    badges: string[]
    sense: { [key: string]: string | number } | null
    victory: { name: string, gems: number, xp: number } | null
    fled: boolean
    acted: boolean
}

export const AIDYN_SPELLS: { [id in AidynSpellId]: { id: AidynSpellId, name: string, school: string, staminaCost: number, power: number, kind: string, turns?: number, pierce?: boolean } }
export const AIDYN_ARMOR_PRESETS: { [id in AidynArmorId]: { id: AidynArmorId, defense: number, weight: number } }
export const AIDYN_POTIONS: { [id: string]: { id: string, name: string, heal: number, stamina: number } }
export const MELEE_REACH: number
export const BOW_REACH: number
export const CLOSE_ENTER: number
export const CLOSE_RING: number
export const VICTORY_XP: number
export const VICTORY_GEMS: number

export function computeMaxHp(combatant: { level?: number, STA?: number, END?: number } | null): { maxBonusHp: number, maxStamina: number, maxEndurance: number, maxTotalHp: number }
export function createCombatant(input?: Partial<AidynCombatant> & { skills?: Partial<AidynSkills>, armor?: AidynArmorId | string } | null): AidynCombatant
export function applyDamage(unit: AidynCombatant, amount: number): { unit: AidynCombatant, dealt: number, order: string[], defeated: boolean }
export function applyHealing(unit: AidynCombatant, amount: number): { unit: AidynCombatant, healed: number, order: string[] }
export function spendStamina(unit: AidynCombatant, cost: number): { unit: AidynCombatant, ok: boolean, reason?: string, spent?: number }
export function computeMoveRadius(unit: AidynCombatant, closeCombat?: boolean): number
export function computeTurnOrder(units: AidynCombatant[]): string[]
export function computeBackstabBonus(attacker: AidynCombatant, target: AidynCombatant): { backstab: boolean, ignoreShield: boolean, accuracy: number, damageMult: number, cosine: number }
export function computeHighGroundBonus(attacker: AidynCombatant, target: AidynCombatant): { highGround: boolean, accuracy: number, damageMult: number, rise: number }
export function computeRangedCover(hasCover: boolean, ranged: boolean): { cover: boolean, hitMult: number, damageMult: number }
export function resolveAttack(attacker: AidynCombatant, target: AidynCombatant, options?: { ranged?: boolean, melee?: boolean, hasCover?: boolean, roll?: number } | null): {
    hit: boolean
    damage: number
    reason?: string
    badges: string[]
    target: AidynCombatant
    attacker: AidynCombatant
    pop?: string
    bonusAttack?: boolean
    order?: string[]
}
export function resolveSpell(caster: AidynCombatant, target: AidynCombatant, spellId: string, options?: { now?: number } | null): {
    ok: boolean
    reason?: string
    caster: AidynCombatant
    target: AidynCombatant
    damage?: number
    healed?: number
    pop?: string
    sense?: AidynBattle['sense']
    log?: string
    badges?: string[]
}
export function resolvePotion(unit: AidynCombatant, potionId: string): { ok: boolean, reason?: string, unit: AidynCombatant, order?: string[], pop?: string }
export function spendXpOnStat(unit: AidynCombatant, key: string): { ok: boolean, reason?: string, cost?: number, unit: AidynCombatant, rank?: number }
export function trainCost(base: number, currentRank: number): number
export function createBattleState(player: Partial<AidynCombatant> | null, foes: Array<Partial<AidynCombatant>>): AidynBattle
export function stepTurn(state: AidynBattle, action: { type: string, targetId?: string, spell?: string, item?: string, ranged?: boolean, hasCover?: boolean, roll?: number, x?: number, z?: number } | null): AidynBattle
export function beginTurnRing(state: AidynBattle): AidynBattle
export function isPeacefulTarget(target: { hostile?: boolean, struck?: boolean, mood?: string } | null): boolean
export function chestReward(chestId: string): { gems: number, item: string, itemName: string }
export function totalHp(unit: AidynCombatant): number
export function effectiveDex(unit: AidynCombatant): number
