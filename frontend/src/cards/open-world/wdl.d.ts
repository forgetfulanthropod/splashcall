export type WdlBiome = 'meadow' | 'beach' | 'dunes' | 'frost' | 'ember'
export type WdlTimeOfDay = 'dawn' | 'day' | 'golden' | 'dusk' | 'night'
export type WdlEntityKind = 'tree' | 'building' | 'landmark' | 'chest' | 'npc' | 'portal' | 'spawn-pad' | 'collectible' | 'prop' | 'sign'
export type WdlAssetKind = 'texture' | 'sprite' | 'model'
export type WdlMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'model/gltf-binary' | 'model/gltf+json'
export type WdlAttach = 'prop' | 'sign' | 'sky' | 'terrain'

export interface WdlV1 {
    wdlVersion: 1
    meta: {
        id?: string
        code?: string
        name: string
        description?: string
        creator?: string
        tags?: string[]
        spawn: { x: number, y?: number, z: number, yaw?: number }
    }
    atmosphere: {
        sky?: string
        timeOfDay?: WdlTimeOfDay
        fog?: string
        sun?: string
        mood?: string
    }
    terrain: {
        biome: WdlBiome
        seed?: number
        elevation?: number
        waterLevel?: number
        paths?: Array<{ from: [number, number], to: [number, number], style?: string }>
    }
    entities: Array<{
        id: string
        kind: WdlEntityKind
        name?: string
        x: number
        y?: number
        z: number
        yaw?: number
        scale?: number
        assetId?: string
        targetWorld?: string
        trigger?: { on: 'enter' | 'interact', action: 'portal' | 'message' | 'reward', value?: string }
    }>
    assets: Array<{
        id: string
        name: string
        kind: WdlAssetKind
        mimeType: WdlMime
        attachTo?: WdlAttach
        source: 'upload' | 'ai'
        dataUrl?: string
        url?: string
        sizeBytes?: number
    }>
}

export const WDL_VERSION: 1
export const BIOMES: WdlBiome[]
export function emptyWdl(partial?: unknown): WdlV1
export function validateWdl(raw: unknown): { ok: boolean, errors: string[] }
export function normalizeWdl(raw: unknown): WdlV1
export function parseWdl(text: unknown): { ok: boolean, errors: string[], wdl: WdlV1 }
export function serializeWdl(wdl: unknown): string
export function proceduralWdl(input?: unknown): WdlV1
export function worldCodeFor(input: unknown): string
export function portalsOf(wdl: unknown): Array<{
    id: string
    kind: string
    name: string
    x: number
    y?: number
    z: number
    yaw: number
    targetWorld: string
    trigger: { on: string, action: string, value?: string }
}>
export function biomeOf(value: unknown): WdlBiome
export function specBiome(biome: string): string
export function ideaForBiome(biome: string, prompt?: string): string
