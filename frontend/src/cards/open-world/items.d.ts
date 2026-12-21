export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'
export type ItemKind = 'food' | 'gear' | 'quest' | 'trinket'
export type Slot = 'head' | 'body' | 'weapon' | 'offhand' | 'accessory'
export type StatMods = { attack: number, defense: number, speed: number, hp: number }
export type IconShape =
    | 'sword' | 'staff' | 'bow' | 'cap' | 'helm' | 'coat' | 'mail' | 'shield'
    | 'band' | 'ring' | 'berry' | 'bread' | 'fish' | 'flask' | 'letter' | 'moss' | 'shell' | 'key'
export type IconSpec = { shape: IconShape, color: string, accent?: string }

export type ItemDef = {
    id: string
    name: string
    kind: ItemKind
    rarity: Rarity
    slot?: Slot
    mods?: StatMods
    heal?: number
    stack: number
    value: number
    icon: IconSpec
    desc: string
    tags?: string[]
}

export type RarityRule = {
    budget: number
    attack: number
    defense: number
    speed: number
    hp: number
    weight: number
    priceMin: number
    priceMax: number
}

export const RARITIES: readonly Rarity[]
export const KINDS: readonly ItemKind[]
export const SLOTS: readonly Slot[]
export const SHAPES: readonly IconShape[]
export const RARITY: Record<Rarity, RarityRule>
export const RARITY_COLOR: Record<Rarity, string>

export function budgetPoints(mods: Partial<StatMods> | null | undefined): number
export function clampToBudget(def: ItemDef | Record<string, unknown>): ItemDef
export function fitsBudget(def: ItemDef | null | undefined): boolean
export function rarityFromPoints(points: number): Rarity
export function priceFor(rarity: Rarity, rand?: () => number): number
export function pickRarity(rand?: () => number, allowLegendary?: boolean): Rarity
export function legacyToItemDefs(world: {
    items?: { id: string, name: string, stack: number, hp: number }[]
    equipables?: { id: string, name: string, slot: Slot, attack: number, defense: number, speed: number, hp: number }[]
    palette?: { low?: string, high?: string, rock?: string, fog?: string }
} | null | undefined): ItemDef[]
export function goodsFromDefs(defs: ItemDef[]): {
    items: { id: string, name: string, stack: number, hp: number }[]
    equipables: { id: string, name: string, slot: Slot, attack: number, defense: number, speed: number, hp: number }[]
}
export function sanitizeItemDef(raw: unknown, palette?: unknown): ItemDef | null
export function sanitizeItemDefs(list: unknown, palette?: unknown): ItemDef[]
export function rollGear(rand: () => number, palette: unknown, rarity: Rarity): ItemDef
export function traderStock(rand: () => number, palette: unknown, count?: number): { id: string, price: number }[]
export function findDef(defs: ItemDef[] | null | undefined, id: string): ItemDef | null
export function buyFromTrader(
    wallet: { gems: number, lifetime: number } | null | undefined,
    bag: { stacks: { id: string, qty: number }[] } | null | undefined,
    def: ItemDef | null | undefined,
    price?: number
): {
    ok: boolean
    reason: string
    cost?: number
    wallet: { gems: number, lifetime: number }
    bag: { stacks: { id: string, qty: number }[] }
    def?: ItemDef
}
export function catalogEntry(def: ItemDef | null | undefined): {
    id: string
    name: string
    kind: 'item' | 'equipable'
    itemKind: ItemKind
    slot?: Slot
    stack: number
    rarity: Rarity
    value: number
    icon: IconSpec
    desc: string
    stats: StatMods
} | null
export function defaultIcon(kind: ItemKind, slot: Slot | null, id: string, palette?: unknown): IconSpec
export function ItemIcon(props: { spec: IconSpec | { shape: string, color: string, accent?: string }, size?: number }): JSX.Element
