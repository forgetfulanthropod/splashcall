import { imagineWorldApiUrl, worldTalkApiUrl } from '../../environment'
import { readCachedLayer, writeCachedLayer } from './ai-cache'
import { aiAllowed, AiCapability, artWanted, localAiFlag } from './aiflags'
import { offlineNotice } from './game'
import { mergeLayer, skeletonFromWorld } from './merge'
import { acceptArt, WorldArt } from './paint'
import { acceptGenerated, WorldLayerV2, WorldSpec } from './spec'
import { applyDressing, generateWorld } from './worldgen'

export type ImagineWorldResult = {
    world: WorldSpec
    mock: boolean
    offline: boolean
    art: WorldArt | null
    notice?: string
    source?: 'offline' | 'ai' | 'ai-cached'
    lastError?: string
    layer?: WorldLayerV2 | null
}

export type AiRuntime = {
    flag: boolean
    capability: AiCapability | null
    source: 'offline' | 'ai' | 'ai-cached'
    lastError: string
}

const WORLD_TIMEOUT_MS = 12000
const TALK_TIMEOUT_MS = 6000

let lastRuntime: AiRuntime = {
    flag: true,
    capability: null,
    source: 'offline',
    lastError: '',
}

export function aiState(): AiRuntime {
    return {
        flag: lastRuntime.flag,
        capability: lastRuntime.capability,
        source: lastRuntime.source,
        lastError: lastRuntime.lastError,
    }
}

function remember(partial: Partial<AiRuntime>): void {
    lastRuntime = Object.assign({}, lastRuntime, partial)
}

function messageFrom(status: number, data: unknown): string {
    const fallback = status === 429
        ? 'The creator is busy. Wait a moment and try again.'
        : 'The creator could not finish that world. Try again.'
    if (data != null && typeof data === 'object' && 'error' in data) {
        const error = (data as { error: unknown }).error
        if (typeof error === 'string' && error.length > 0 && error.length < 180 && !/api[_-]?key/i.test(error)) {
            return error
        }
    }
    return fallback
}

async function fetchJson(url: string, init: RequestInit, timeoutMs: number): Promise<{ status: number, data: unknown }> {
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    const timer = window.setTimeout(() => {
        if (controller) controller.abort()
    }, timeoutMs)
    try {
        const response = await fetch(url, Object.assign({}, init, {
            cache: 'no-store' as RequestCache,
            signal: controller ? controller.signal : undefined,
        }))
        let data: unknown = null
        try {
            data = await response.json()
        } catch (err) {
            data = null
        }
        return { status: response.status, data }
    } finally {
        window.clearTimeout(timer)
    }
}

export async function probeWorldCapability(): Promise<AiCapability | null> {
    try {
        const result = await fetchJson(imagineWorldApiUrl(), { method: 'GET' }, WORLD_TIMEOUT_MS)
        if (result.status !== 200 || result.data == null || typeof result.data !== 'object') return null
        const raw = result.data as Record<string, unknown>
        return {
            ok: raw.ok === true,
            mock: raw.mock === true,
            model: typeof raw.model === 'string' ? raw.model : 'grok-4.7',
            ai: raw.ai === true,
            art: raw.art === true,
            schemaVersions: Array.isArray(raw.schemaVersions) ? raw.schemaVersions as number[] : [1],
        }
    } catch (err) {
        return null
    }
}

function asLayer(value: unknown): WorldLayerV2 | null {
    if (value == null || typeof value !== 'object') return null
    const raw = value as WorldLayerV2
    if (raw.schemaVersion !== 2 || !Array.isArray(raw.npcs)) return null
    return raw
}

/** Ask for a world. Offline play starts first. AI details never block it. */
export async function imagineWorld(idea: string): Promise<ImagineWorldResult> {
    const offline = generateWorld(idea)
    remember({ flag: localAiFlag(), source: 'offline', lastError: '' })
    const seed = typeof offline.seed === 'number' ? offline.seed : 1
    if (localAiFlag()) {
        const cached = await Promise.race([
            readCachedLayer(seed),
            new Promise<null>(resolve => window.setTimeout(() => resolve(null), 400)),
        ])
        if (cached != null && typeof cached === 'object') {
            const packed = cached as { layer?: unknown, art?: unknown }
            const layer = asLayer(packed.layer != null ? packed.layer : cached)
            if (layer != null) {
                remember({ source: 'ai-cached' })
                return {
                    world: mergeLayer(offline, layer),
                    mock: false,
                    offline: false,
                    art: acceptArt(packed.art),
                    source: 'ai-cached',
                    layer: layer,
                }
            }
        }
    }
    let capability: AiCapability | null = null
    try {
        const probe = await fetchJson(imagineWorldApiUrl(), { method: 'GET' }, WORLD_TIMEOUT_MS)
        if (probe.status !== 200) {
            const message = messageFrom(probe.status, probe.data)
            remember({ lastError: message, capability: null })
            return {
                world: offline,
                mock: true,
                offline: true,
                art: null,
                notice: offlineNotice(probe.status, message),
                source: 'offline',
                lastError: message,
            }
        }
        const raw = probe.data != null && typeof probe.data === 'object' ? probe.data as Record<string, unknown> : {}
        capability = {
            ok: raw.ok === true,
            mock: raw.mock === true,
            model: typeof raw.model === 'string' ? raw.model : 'grok-4.7',
            ai: raw.ai === true,
            art: raw.art === true,
            schemaVersions: Array.isArray(raw.schemaVersions) ? raw.schemaVersions as number[] : [1],
        }
        remember({ capability })
    } catch (err) {
        remember({ lastError: 'offline', capability: null })
        return {
            world: offline,
            mock: true,
            offline: true,
            art: null,
            notice: offlineNotice(0, ''),
            source: 'offline',
            lastError: 'offline',
        }
    }

    if (!aiAllowed(capability)) {
        remember({ source: 'offline' })
        return { world: offline, mock: true, offline: true, art: null, source: 'offline' }
    }

    const skeleton = skeletonFromWorld(offline)
    const body: Record<string, unknown> = {
        idea: idea.trim().slice(0, 400),
        schemaVersion: 2,
        seed: seed,
        skeleton: skeleton,
    }
    if (artWanted(capability)) body.art = true

    let posted: { status: number, data: unknown }
    try {
        posted = await fetchJson(imagineWorldApiUrl(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        }, WORLD_TIMEOUT_MS)
    } catch (err) {
        remember({ lastError: 'timeout', source: 'offline' })
        return {
            world: offline,
            mock: true,
            offline: true,
            art: null,
            notice: offlineNotice(0, ''),
            source: 'offline',
            lastError: 'timeout',
        }
    }
    if (posted.status !== 200) {
        const message = messageFrom(posted.status, posted.data)
        remember({ lastError: message, source: 'offline' })
        return {
            world: offline,
            mock: true,
            offline: true,
            art: null,
            notice: offlineNotice(posted.status, message),
            source: 'offline',
            lastError: message,
        }
    }
    const data = posted.data != null && typeof posted.data === 'object' ? posted.data as Record<string, unknown> : {}
    if (data.reason === 'layer-invalid' || data.world == null) {
        remember({ lastError: 'layer-invalid', source: 'offline' })
        return {
            world: offline,
            mock: true,
            offline: true,
            art: null,
            notice: offlineNotice(200, ''),
            source: 'offline',
            lastError: 'layer-invalid',
        }
    }
    const layer = asLayer(data.world)
    if (layer == null) {
        const accepted = acceptGenerated(data.world, idea)
        if (accepted.fallback) {
            remember({ lastError: 'invalid', source: 'offline' })
            return {
                world: offline,
                mock: true,
                offline: true,
                art: null,
                notice: offlineNotice(200, ''),
                source: 'offline',
                lastError: 'invalid',
            }
        }
        remember({ source: 'ai' })
        return {
            world: applyDressing(accepted.world, idea),
            mock: data.mock === true,
            offline: false,
            art: acceptArt(data.art),
            source: 'ai',
        }
    }
    const art = acceptArt(data.art)
    await writeCachedLayer(seed, { layer: layer, art: art })
    remember({ source: 'ai' })
    return {
        world: mergeLayer(offline, layer),
        mock: data.mock === true,
        offline: false,
        art: art,
        source: 'ai',
        layer: layer,
    }
}

export async function prefetchTalk(payload: {
    npcId: string
    name: string
    role?: string
    idea?: string
    memory?: string
}): Promise<string[] | null> {
    try {
        const posted = await fetchJson(worldTalkApiUrl(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        }, TALK_TIMEOUT_MS)
        if (posted.status !== 200 || posted.data == null || typeof posted.data !== 'object') return null
        const lines = (posted.data as { lines?: unknown }).lines
        if (!Array.isArray(lines)) return null
        return lines.filter(line => typeof line === 'string').slice(0, 3) as string[]
    } catch (err) {
        return null
    }
}
