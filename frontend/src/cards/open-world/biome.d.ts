export type FogDress = { color: string, near: number, far: number, density: number }

export type DressPalette = { ground: string, foliage: string, sky: string, rock: string, fog: string }

export type DressSky = { top: string, horizon: string, ground: string }

export type DressProp = {
    id: string
    kind: string
    x: number
    z: number
    yaw: number
    scale: number
    collide: number
    color: string
    accent: string
}

export type Dressing = {
    kits: string[]
    fog: FogDress
    palette: DressPalette
    sky: DressSky
    props: DressProp[]
}

export const DESERT_GROUND: string
export const COAST_GROUND: string
export const LAND_RING: number

export function meadowFog(): FogDress
export function placeName(idea: string): string

export function dressWorld(idea: string, world: object): {
    landmarks: { id: string, name: string, kind: string, x: number, z: number, r: number }[]
    dressing: Dressing
}
