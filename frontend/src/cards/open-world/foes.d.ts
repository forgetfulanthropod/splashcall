export type WildFoeKind = 'moss-slime' | 'ruin-construct' | 'training-golem'

export type WildFoe = {
    id: string
    kind: WildFoeKind
    name: string
    biome: string
    x: number
    z: number
    y: number
    homeX: number
    homeZ: number
    hp: number
    maxHp: number
    atk: number
    level: number
    aggroRadius: number
    stagger: number
    maxStagger: number
    state: string
    defeated: boolean
}

export type FoeHit = {
    id: string
    name: string
    damage: number
    x: number
    y: number
    z: number
    defeated: boolean
    stagger: number
    gems?: number
}

export const FOE_KINDS: readonly WildFoeKind[]

export function placeWildFoes(biome?: string): WildFoe[]
export function seatFoes(foes: WildFoe[], heightAt: (x: number, z: number) => number): WildFoe[]
export function cloneFoes(foes: WildFoe[]): WildFoe[]
export function gemReward(foe: WildFoe): number
export function applyFoeHit(
    foe: WildFoe,
    damage: number,
    stagger: number,
    knockback?: number,
    fromX?: number,
    fromZ?: number
): { foe: WildFoe, hit: FoeHit | null }
export function hitNearbyFoes(
    foes: WildFoe[],
    villagers: { id?: string, npcId?: string, name?: string, x?: number, y?: number, z?: number, hostile?: boolean, mood?: string, disposition?: string }[],
    origin: { x: number, z: number },
    radius: number,
    damage: number,
    knockback?: number
): { foes: WildFoe[], hits: FoeHit[], peacefulUntouched: string[] }
export function interactFoe(
    foes: WildFoe[],
    id: string,
    opts?: { damage?: number, stagger?: number, knockback?: number },
    origin?: { x: number, z: number }
): { foes: WildFoe[], hit: FoeHit | null }
export function respawnFoe(foe: WildFoe, heightAt?: (x: number, z: number) => number): WildFoe
export function scanNearby(
    origin: { x: number, z: number },
    radius: number,
    bags: {
        chests?: { id: string, x: number, z: number }[]
        gems?: { id: string, x: number, z: number }[]
        shrines?: { id: string, x: number, z: number }[]
        foes?: { id: string, x: number, z: number }[]
        quests?: { id: string, x: number, z: number }[]
    }
): {
    chests: { id: string, kind: string, x: number, z: number, distance: number }[]
    gems: { id: string, kind: string, x: number, z: number, distance: number }[]
    shrines: { id: string, kind: string, x: number, z: number, distance: number }[]
    foes: { id: string, kind: string, x: number, z: number, distance: number }[]
    quests: { id: string, kind: string, x: number, z: number, distance: number }[]
}
