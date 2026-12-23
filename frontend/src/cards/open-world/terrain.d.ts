import { WorldSpec } from './spec'

export const PAD_KINDS: { [kind: string]: boolean }
export const POND_DEPTH: number
export function bindTerrainLayout(spec: WorldSpec): void
export function terrainHeight(x: number, z: number, hills?: number): number
export function pathWeight(x: number, z: number): number
export function pondReach(mark: { r: number }): number
export function pondRimY(mark: { x: number, z: number, r: number }, hills?: number): number
export function pondWaterY(mark: { x: number, z: number, r: number }, hills?: number): number
export function slopeGradient(x: number, z: number, hills?: number): { dx: number, dz: number }
export function rawHeight(x: number, z: number, hills: number): number
export function slopeDegrees(x: number, z: number, hills?: number): number
