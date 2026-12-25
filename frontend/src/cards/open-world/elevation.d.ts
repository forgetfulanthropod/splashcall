export const SPAWN_HEIGHT: number
export const SPAWN_FLAT_R: number
export const SPAWN_LIP_R: number
export const VILLAGE_ALONG: number
export const VILLAGE_HEIGHT: number
export const VILLAGE_RADIUS: number
export const SHRINE_HEIGHT: number
export const LOOKOUT_HEIGHT: number
export const RIDGE_HEIGHT: number
export const GORGE_FLOOR: number
export const MAX_RAMP_DEG: number
export const MIN_RAMP_DEG: number
export const ESCARPMENT_DEG: number

export type CliffZone = {
    id: string
    kind: 'plateau' | 'mesa' | 'escarpment' | 'gorge'
    x: number
    z: number
    radiusX: number
    radiusZ: number
    baseY: number
    topY: number
    yaw: number
}

export type BridgeSpan = {
    id: string
    kind: 'timber' | 'stone' | 'rope'
    x: number
    z: number
    y: number
    yaw: number
    length: number
    width: number
    startX: number
    startZ: number
    endX: number
    endZ: number
}

export type Updraft = {
    id: string
    x: number
    z: number
    baseY: number
    radius: number
    topY: number
    strength: number
}

export type RampPath = {
    id: string
    kind: string
    points: { x: number, z: number }[]
    width: number
    y0: number
    y1: number
}

export type ElevationLayout = {
    biome: string
    spawnHeight: number
    village: { id: string, x: number, z: number, y: number, radius: number }
    shrine: { x: number, z: number, y: number, radius: number }
    lookout: { x: number, z: number, y: number, radius: number }
    ridge: { x: number, z: number, y: number, radius: number }
    pond: { x: number, z: number, y: number, radius: number }
    cliffZones: CliffZone[]
    ramps: RampPath[]
    bridgeSpans: BridgeSpan[]
    updrafts: Updraft[]
    launches: { id: string, x: number, z: number, yaw: number }[]
}

export function alongLook(x: number, z: number): number
export function latLook(x: number, z: number): number
export function fromLook(along: number, lat: number): { x: number, z: number }
export function slopeDeg(dx: number, dz: number): number
export function inSpawnSightCone(x: number, z: number): boolean
export function villageHub(): { id: string, x: number, z: number, y: number, radius: number }
export function shrinePeak(): { x: number, z: number, y: number, radius: number }
export function lookoutBluff(): { x: number, z: number, y: number, radius: number }
export function southRidge(): { x: number, z: number, y: number, radius: number }
export function pondBasin(): { x: number, z: number, y: number, radius: number }
export function gorgeCenter(t: number): { x: number, z: number }
export function distToGorge(x: number, z: number): { d: number, t: number }
export function layoutRamps(): RampPath[]
export function distToPolyline(x: number, z: number, points: { x: number, z: number }[]): { d: number, t: number }
export function elevationHeight(x: number, z: number, hills?: number): number
export function layoutElevation(biome?: string): ElevationLayout
export function cliffZonesFor(biome?: string): CliffZone[]
export function bridgeSpans(): BridgeSpan[]
export function updrafts(): Updraft[]
export function gliderLaunches(): { id: string, x: number, z: number, yaw: number }[]
export function updraftLift(x: number, y: number, z: number, columns?: Updraft[]): number
