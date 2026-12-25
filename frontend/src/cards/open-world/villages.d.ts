export type BuildingKind =
    | 'hall' | 'inn' | 'smithy' | 'cottage' | 'windmill'
    | 'stall' | 'tower' | 'shrine' | 'well' | 'dock'

export type BuildingSpec = {
    id: string
    kind: BuildingKind
    biome: string
    x: number
    z: number
    y: number
    yaw: number
    width: number
    depth: number
    height: number
    hubId: string
}

export type ForestZone = {
    id: string
    kind: 'copse' | 'pine-grove' | 'oasis' | 'orchard' | 'wildwood'
    biome: string
    x: number
    z: number
    radius: number
    density: number
    trees?: number
}

export const HUB_KINDS: readonly string[]
export const FOOTPRINT: { [kind: string]: { width: number, depth: number, height: number } }
export const FOREST_BUDGET: { [biome: string]: { min: number, max: number, kind: ForestZone['kind'] } }

export function biomeKey(biome: string | null | undefined): string
export function footprintOf(kind: string): { width: number, depth: number, height: number }
export function overlaps(
    a: { x: number, z: number, width: number, depth: number },
    b: { x: number, z: number, width: number, depth: number },
    gap?: number
): boolean
export function placeBuildings(biome?: string): BuildingSpec[]
export function forestZones(biome?: string): ForestZone[]
export function villagePaths(buildings: BuildingSpec[]): { id: string, points: { x: number, z: number }[] }[]
export function plazaSpots(count: number): { x: number, z: number }[]
export function seatBuildings(buildings: BuildingSpec[], heightAt: (x: number, z: number) => number): BuildingSpec[]
export function foundationCorners(bld: BuildingSpec): { x: number, z: number }[]
