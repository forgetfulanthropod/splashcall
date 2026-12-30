import { generateWorld } from './worldgen'
import { practiceWorlds, WorldSpec } from './spec'
import { biomeOf, ideaForBiome, normalizeWdl, proceduralWdl, specBiome, WdlV1, worldCodeFor } from './wdl'
import { decodeWorldQuery, encodeWorldQuery } from './world-host'

export type SavedWorld = {
    id: string
    code: string
    name: string
    biome: string
    prompt: string
    seed: number
    wdl: WdlV1
    savedAt: number
}

const KEY = 'ow-worlds-v1'

export function backendConfigured(): boolean {
    const raw = process.env.REACT_APP_BACKEND_URL
    return typeof raw === 'string' && raw.trim() !== '' && raw.trim() !== 'localhost'
}

export function worldsBackendBase(): string {
    const raw = (process.env.REACT_APP_BACKEND_URL || '').trim()
    if (raw.length === 0 || raw === 'localhost') return ''
    if (/^https?:\/\//i.test(raw)) return raw.replace(/\/$/, '')
    const secure = typeof window !== 'undefined' && window.location.protocol === 'https:'
    return (secure ? 'https://' : 'http://') + raw.replace(/\/$/, '')
}

export function listSavedWorlds(): SavedWorld[] {
    try {
        const raw = window.localStorage.getItem(KEY)
        if (raw == null) return []
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed : []
    } catch (err) {
        return []
    }
}

export function saveWorldRecord(record: SavedWorld): SavedWorld[] {
    const list = listSavedWorlds().filter(item => item.id !== record.id && item.code !== record.code)
    list.unshift(record)
    try {
        window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, 24)))
    } catch (err) {
        // Private mode still plays the world for this session.
    }
    return listSavedWorlds()
}

export function findSavedWorld(idOrCode: string): SavedWorld | null {
    const key = String(idOrCode || '').trim()
    if (key.length === 0) return null
    const upper = key.toUpperCase()
    const list = listSavedWorlds()
    for (let i = 0; i < list.length; i++) {
        if (list[i].id === key || list[i].code === upper) return list[i]
    }
    return null
}

export function makeWorldId(name: string, biome: string, seed: number): string {
    return 'w-' + biomeOf(biome) + '-' + (seed >>> 0).toString(16) + '-' + String(name || 'world').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12)
}

export function createLocalWorld(input: { name: string, biome: string, prompt?: string, seed?: number }): SavedWorld {
    const biome = biomeOf(input.biome)
    const name = (input.name || biome).trim().slice(0, 40) || 'World'
    const prompt = (input.prompt || '').trim()
    const seed = input.seed != null ? input.seed >>> 0 : Math.abs(hashText(name + ':' + biome + ':' + prompt))
    const wdl = proceduralWdl({ name, biome, prompt, seed })
    const record: SavedWorld = {
        id: wdl.meta.id || makeWorldId(name, biome, seed),
        code: wdl.meta.code || worldCodeFor({ biome, seed, name }),
        name,
        biome,
        prompt,
        seed,
        wdl,
        savedAt: Date.now(),
    }
    saveWorldRecord(record)
    return record
}

export function specFromSaved(record: { name: string, biome: string, prompt?: string }): WorldSpec {
    const idea = ideaForBiome(record.biome, record.prompt || record.name)
    const practices = practiceWorlds()
    if (!record.prompt) {
        if (record.biome === 'meadow' || record.name === 'Meadow') return practices[0]
        if (record.biome === 'dunes' || record.name === 'Dunes') return practices[1]
        if (record.biome === 'frost' || record.name === 'Frost') return practices[2]
    }
    const world = generateWorld(idea)
    return Object.assign({}, world, { name: record.name || world.name, biome: specBiome(record.biome) as WorldSpec['biome'] })
}

export function shareUrlFor(record: { id: string, code: string, name: string, biome: string, seed: number, prompt?: string }): { url: string, query: string, code: string } {
    const query = encodeWorldQuery({
        id: record.id,
        code: record.code,
        name: record.name,
        biome: record.biome,
        seed: record.seed,
        prompt: record.prompt || '',
    })
    const origin = typeof window === 'undefined' ? '' : (window.location.origin + window.location.pathname)
    return {
        url: origin + '?world=' + encodeURIComponent(query),
        query,
        code: record.code,
    }
}

export function resolveWorldRef(raw: string): SavedWorld | null {
    const text = String(raw || '').trim()
    if (text.length === 0) return null
    const saved = findSavedWorld(text)
    if (saved != null) return saved
    const decoded = decodeWorldQuery(text)
    if (decoded == null) return null
    if (decoded.code) {
        const byCode = findSavedWorld(decoded.code)
        if (byCode != null) return byCode
    }
    if (decoded.id) {
        const byId = findSavedWorld(decoded.id)
        if (byId != null) return byId
    }
    if (decoded.name || decoded.biome) {
        return createLocalWorld({
            name: decoded.name || decoded.code || 'Shared world',
            biome: decoded.biome || 'meadow',
            prompt: decoded.prompt,
            seed: decoded.seed,
        })
    }
    if (/^[A-Z]{4}-[0-9A-F]{4}$/i.test(text)) {
        const prefix = text.slice(0, 4).toUpperCase()
        const biome = prefix === 'BEAH' ? 'beach' : prefix === 'DUNE' ? 'dunes' : prefix === 'FROS' ? 'frost' : prefix === 'EMBR' ? 'ember' : 'meadow'
        const seed = parseInt(text.slice(5), 16) || 1
        return createLocalWorld({ name: biome.charAt(0).toUpperCase() + biome.slice(1), biome, seed })
    }
    return null
}

export function rememberCapturedWorld(): string | null {
    if (typeof window === 'undefined') return null
    const host = window as Window & { __owWorld?: string }
    if (typeof host.__owWorld === 'string' && host.__owWorld.length > 0) return host.__owWorld
    return null
}

export function wdlFromUnknown(raw: unknown): WdlV1 {
    return normalizeWdl(raw)
}

function hashText(text: string): number {
    let hash = 2166136261
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i)
        hash = Math.imul(hash, 16777619)
    }
    return hash >>> 0
}

export async function registerWorldOnline(record: SavedWorld): Promise<boolean> {
    const base = worldsBackendBase()
    if (base.length === 0) return false
    try {
        const response = await fetch(base + '/worlds', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: record.id,
                code: record.code,
                name: record.name,
                biome: record.biome,
                prompt: record.prompt,
                seed: record.seed,
            }),
        })
        return response.ok
    } catch (err) {
        return false
    }
}

export async function fetchOnlineWorlds(): Promise<{ worlds: Array<{ id: string, code?: string, name: string, biome: string, players?: number, online?: number, hostStatus?: string, hostPeerId?: string, creator?: string, visits?: number, likes?: number, featured?: boolean, createdAt?: number }>, offline: boolean }> {
    const urls = []
    const base = worldsBackendBase()
    if (base.length > 0) urls.push(base + '/worlds')
    urls.push('/api/worlds')
    for (let i = 0; i < urls.length; i++) {
        try {
            const response = await fetch(urls[i], { cache: 'no-store' })
            if (!response.ok) continue
            const type = response.headers.get('content-type') || ''
            if (type.indexOf('json') < 0) continue
            const data = await response.json()
            const worlds = Array.isArray(data) ? data : (data && Array.isArray(data.worlds) ? data.worlds : null)
            if (worlds == null) continue
            return { worlds, offline: false }
        } catch (err) {
            // Try the next directory.
        }
    }
    return { worlds: [], offline: true }
}
