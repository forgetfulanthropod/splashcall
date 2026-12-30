import { WdlV1 } from './wdl'

export const DB_NAME: string
export function hashWdl(wdl: unknown): string
export function biomeOf(wdl: unknown): string
export function placeholderDataUrl(wdl: unknown): string
export function memoryGet(hash: string): string | null
export function memorySet(hash: string, dataUrl: string): string
export function readCachedThumb(hash: string): Promise<string | null>
export function writeCachedThumb(hash: string, dataUrl: string): Promise<string>
export function webglAvailable(): boolean
export const BIOME_PLACEHOLDER: { [biome: string]: { sky: string, ground: string, accent: string } }
export type { WdlV1 }
