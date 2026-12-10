export const ARCHETYPES: readonly string[]
export const TRAITS: readonly string[]
export const TINTS: readonly string[]

export type Archetype =
    | 'keeper' | 'guard' | 'herbalist' | 'trader' | 'fisher'
    | 'smith' | 'bard' | 'elder' | 'child' | 'wanderer'

export type Trait =
    | 'kind' | 'shy' | 'proud' | 'curious' | 'grumpy' | 'cheerful'
    | 'anxious' | 'brave' | 'lazy' | 'generous' | 'greedy' | 'dreamy'

export type SpeechStyle = {
    register: 'plain' | 'formal' | 'folksy' | 'poetic' | 'terse'
    quirk?: string
    catchphrase?: string
}

export type Relationship = {
    npcId: string
    kind: 'friend' | 'family' | 'rival' | 'crush'
    strength: number
}

export type NpcLook = {
    model: 'character' | 'procedural'
    tint: string
    accessory: 'none' | 'hat' | 'cape' | 'horns' | 'halo' | 'scarf' | 'pack'
    scale: number
}

export type NpcSpec = {
    id: string
    name: string
    archetype: Archetype
    role: string
    traits: Trait[]
    voice: SpeechStyle
    goals: string[]
    likes: string[]
    dislikes: string[]
    schedule: { from: number, to: number, at: string, doing: string }[]
    home: string
    relationships: Relationship[]
    temperament: 'calm' | 'wary' | 'loyal' | 'pack'
    fight: 'chase' | 'ranged'
    look: NpcLook
    stats: { health: number, speed: number, damage: number }
    inventory: { item: string, qty: number }[]
    questHooks: string[]
    barks: string[]
    affinity?: number
    x?: number
    z?: number
}

export type CastLandmark = { id: string, name?: string, kind?: string, x?: number, z?: number }

export type EnemyDraft = {
    name: string
    count: number
    health: number
    speed: number
    behavior: 'chase' | 'ranged'
    model: 'character' | 'procedural'
    tint: string
    scale: number
    damage: number
    temperament: 'calm' | 'wary' | 'loyal' | 'pack'
    group: string
    dialogue: string[]
    loot: string
    npcId: string
    x?: number
    z?: number
}

export function generateCast(seed: number, biome: string, landmarks: CastLandmark[]): NpcSpec[]
export function practicePersonas(worldName: string, landmarks: CastLandmark[]): NpcSpec[] | null
export function sanitizeCast(value: unknown, landmarks?: CastLandmark[] | null): NpcSpec[] | null
export function toEnemySpec(npc: NpcSpec, cast?: NpcSpec[]): EnemyDraft
