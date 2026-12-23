import { Dressing } from './biome'
import { NpcSpec } from './npc'

export const TEXTURE_SIZE: number
export const MAX_ENEMIES: number
export const PROP_ASSETS: readonly string[]

export type PropAsset =
    | 'CommonTree_1'
    | 'CommonTree_5'
    | 'Rock_Medium_1'
    | 'Rock_Medium_3'
    | 'Flower_4_Single'
    | 'Flower_3_Single'
    | 'Grass_Common_Short'
    | 'Clover_1'

export type Biome = 'meadow' | 'desert' | 'snow' | 'swamp' | 'volcanic' | 'beach'
export type Accessory = 'none' | 'hat' | 'cape' | 'horns' | 'halo' | 'scarf' | 'pack'
export type WeaponType = 'sword' | 'staff' | 'bow' | 'blaster'
export type EnemyBehavior = 'wander' | 'chase' | 'ranged'
export type EnemyModel = 'character' | 'procedural' | 'rock'
export type Temperament = 'calm' | 'wary' | 'loyal' | 'pack'
export type GearSlot = 'head' | 'body' | 'weapon' | 'offhand' | 'accessory'

export type AssetInfo = {
    minR: number
    maxR: number
    gap: number
    collide: number
    targetHeight: number
    castShadow: boolean
}

export const ASSET_INFO: Record<PropAsset, AssetInfo>

export type Palette = { low: string, high: string, rock: string, fog: string }
export type SkyColors = { top: string, horizon: string, ground: string }

export type PropGroup = { asset: PropAsset, count: number, scale: number }

export type PlayerSpec = {
    model: 'character'
    tint: string
    scale: number
    accessory: Accessory
}

export type WeaponSpec = {
    type: WeaponType
    damage: number
    range: number
    color: string
}

export type EnemySpec = {
    name: string
    count: number
    health: number
    speed: number
    behavior: EnemyBehavior
    model: EnemyModel
    tint: string
    scale: number
    damage: number
    temperament: Temperament
    group: string
    dialogue: string[]
    loot: string
    npcId?: string
    x?: number
    z?: number
}

export type ItemSpec = { id: string, name: string, stack: number, hp: number }

export type EquipSpec = {
    id: string
    name: string
    slot: GearSlot
    attack: number
    defense: number
    speed: number
    hp: number
}

export type PickupSpec = { item: string, x: number, z: number }

export type LandmarkKind = 'grove' | 'pond' | 'rock' | 'ruin' | 'well' | 'camp' | 'shrine' | 'dock' | 'bridge'

export type Landmark = {
    id: string
    name: string
    kind: LandmarkKind
    x: number
    z: number
    r: number
    hero?: boolean
}

export type GemSpawn = { id: string, x: number, z: number, value: 1 | 3 | 5 }

export type ChestSpawn = { id: string, x: number, z: number, kind: 'chest' | 'relic', gems: number }

export type PathSpline = { id: string, points: { x: number, z: number }[] }

export type WorldSpec = {
    name: string
    biome: Biome
    palette: Palette
    sky: SkyColors
    hills: number
    props: PropGroup[]
    player: PlayerSpec
    weapon: WeaponSpec
    enemies: EnemySpec[]
    items: ItemSpec[]
    equipables: EquipSpec[]
    pickups: PickupSpec[]
    landmarks?: Landmark[]
    gems?: GemSpawn[]
    chests?: ChestSpawn[]
    paths?: PathSpline[]
    npcs?: NpcSpec[]
    seed?: number
    dressing?: Dressing
    quests?: import('./quests').Quest[]
    itemDefs?: import('./items').ItemDef[]
    traderStock?: { id: string, price: number }[]
}

export type Placement = {
    asset: PropAsset
    x: number
    z: number
    yaw: number
    scale: number
}

export type WorldSkeleton = {
    biome: Biome
    landmarkIds: string[]
    npcIds: string[]
    archetypes: string[]
    itemIds: string[]
}

export type NpcLookAccessory = 'none' | 'hat' | 'cape' | 'horns' | 'halo' | 'scarf' | 'pack'

export type WorldLayerNpc = {
    id: string
    name: string
    role: string
    tint: string
    accessory: NpcLookAccessory
    lines: string[]
    barks: string[]
}

export type WorldLayerV2 = {
    schemaVersion: 2
    name?: string
    palette: Palette
    npcs: WorldLayerNpc[]
    landmarks?: { id: string, name: string }[]
    items?: { id: string, name: string }[]
    quests: import('./quests').Quest[]
}

export function sanitizeWorld(raw: unknown): WorldSpec
export function buildWorldChatRequest(idea: string): unknown
export function buildWorldLayerRequest(idea: string, skeleton: WorldSkeleton): unknown
export function skeletonOf(raw: unknown): WorldSkeleton
export const WORLD_LAYER_SCHEMA: unknown
export function practiceWorlds(): WorldSpec[]
export function practiceWorldFor(idea: string): WorldSpec
export function seededWorld(idea: string): WorldSpec
export function acceptGenerated(raw: unknown, seed: string): { world: WorldSpec, fallback: boolean, reason: string }
export function buildPlacements(spec: WorldSpec): Placement[]
export function sanitizePlacements(raw: unknown, spec: WorldSpec): Placement[]
export function buildGrassPixels(palette: Palette, seed: number, biome?: string): Uint8Array
export function textureSeed(spec: WorldSpec): number
export function hashString(text: string): number
