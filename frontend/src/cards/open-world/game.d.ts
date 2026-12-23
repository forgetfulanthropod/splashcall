export type Mood = 'peaceful' | 'neutral' | 'provoked' | 'aggro'
export type Slot = 'head' | 'body' | 'weapon' | 'offhand' | 'accessory'

export type NpcState = {
    id: string
    group: string
    temperament: string
    mood: Mood
    fight: 'chase' | 'ranged'
    x: number
    z: number
    provoke: number
    leash: number
    down: boolean
}

export type StepResult = {
    npc: NpcState
    dist: number
    wantsChase: boolean
    wantsAttack: boolean
    wantsRanged: boolean
    wantsKite: boolean
    wantsClose: boolean
}

export type Stats = { attack: number, defense: number, speed: number, hp: number }

export type CatalogEntry = {
    id: string
    name: string
    kind: 'item' | 'equipable'
    slot?: Slot
    stack: number
    stats: Stats
    rarity?: string
    value?: number
    desc?: string
    itemKind?: string
    icon?: import('./items').IconSpec
}

export type Bag = { stacks: { id: string, qty: number }[] }

export type Loadout = {
    head: string | null
    body: string | null
    weapon: string | null
    offhand: string | null
    accessory: string | null
}

export function homeMood(temperament: string): Mood
export function spawnNpc(input: { id: string, temperament?: string, mood?: string, fight?: string, group?: string, x?: number, z?: number }): NpcState
export function stepNpc(npc: NpcState, dt: number, player: { x: number, z: number }): StepResult
export function hitNpc(npcs: NpcState[], id: string, options?: { fastIds?: { [id: string]: boolean } }): NpcState[]
export function strikeReport(npcs: NpcState[], id: string, options?: { fastIds?: { [id: string]: boolean } }): { npcs: NpcState[], victimId: string, allyIds: string[] }
export function calmAll(npcs: NpcState[]): NpcState[]
export const STRIKE_REACH: number
export const STRIKE_COS: number

export function nearestStrike(
    origin: { x: number, z: number },
    yaw: number,
    reach: number,
    bodies: { id: string, x: number, z: number, alive?: boolean }[]
): string | null
export function gearBonus(entry: CatalogEntry | null | undefined): string
export function weaponEquipped(loadout: Loadout | null | undefined): boolean
export function emptyBag(): Bag
export function addItem(bag: Bag, entry: CatalogEntry, qty: number): { bag: Bag, added: number, leftover: number }
export function removeItem(bag: Bag, id: string, qty: number): { bag: Bag, removed: number }
export function countItem(bag: Bag, id: string): number
export function emptyLoadout(): Loadout
export function equip(bag: Bag, loadout: Loadout, catalog: Record<string, CatalogEntry>, id: string): { bag: Bag, loadout: Loadout, ok: boolean }
export function unequip(bag: Bag, loadout: Loadout, catalog: Record<string, CatalogEntry>, slot: Slot): { bag: Bag, loadout: Loadout, ok: boolean }
export function statTotals(base: Stats, loadout: Loadout, catalog: Record<string, CatalogEntry>): Stats
export function consumeItem(bag: Bag, catalog: Record<string, CatalogEntry>, id: string): { bag: Bag, heal: number, ok: boolean }
export function strikeDamage(attack: number, defense: number): number
export function baseStats(weaponDamage: number): Stats
export function catalogFrom(world: {
    items?: { id: string, name: string, stack: number, hp: number }[]
    equipables?: { id: string, name: string, slot: Slot, attack: number, defense: number, speed: number, hp: number }[]
    itemDefs?: import('./items').ItemDef[]
}): Record<string, CatalogEntry>
export function offlineNotice(status: number, serverMessage: string): string
export const WALK_SPEED: number
export const RUN_SPEED: number
export const GRAVITY: number
export const JUMP_SPEED: number
export const GLIDE_GRAVITY: number
export const GLIDE_FORWARD: number
export function glideStep(vy: number, dt: number, holding: boolean, descending?: boolean): { vy: number, gliding: boolean, gravity: number }
