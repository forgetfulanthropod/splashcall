export function cacheKey(seed: number): string
export function readCachedLayer(seed: number): Promise<unknown>
export function writeCachedLayer(seed: number, payload: unknown): Promise<string>
