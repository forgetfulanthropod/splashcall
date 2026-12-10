import { imagineWorldApiUrl } from '../../environment'
import { offlineNotice } from './game'
import { acceptArt, WorldArt } from './paint'
import { acceptGenerated, WorldSpec } from './spec'
import { applyDressing, generateWorld } from './worldgen'

export type ImagineWorldResult = {
    world: WorldSpec
    mock: boolean
    offline: boolean
    art: WorldArt | null
    notice?: string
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

/** Ask for a world. If the server is missing, use a built-in practice spec. */
export async function imagineWorld(idea: string): Promise<ImagineWorldResult> {
    let response: Response
    try {
        response = await fetch(imagineWorldApiUrl(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idea }),
            cache: 'no-store',
        })
    } catch (err) {
        return { world: generateWorld(idea), mock: true, offline: true, art: null, notice: offlineNotice(0, '') }
    }
    if (response.status === 404) {
        return { world: generateWorld(idea), mock: true, offline: true, art: null, notice: offlineNotice(404, '') }
    }
    let data: unknown = null
    try {
        data = await response.json()
    } catch (err) {
        data = null
    }
    if (!response.ok) {
        const message = messageFrom(response.status, data)
        if (response.status === 403 || response.status >= 500) {
            return {
                world: generateWorld(idea),
                mock: true,
                offline: true,
                art: null,
                notice: offlineNotice(response.status, message),
            }
        }
        throw new Error(message)
    }
    const raw = data != null && typeof data === 'object' && 'world' in data
        ? (data as { world: unknown, mock?: unknown }).world
        : null
    const accepted = acceptGenerated(raw, idea)
    const mock = data != null && typeof data === 'object' && 'mock' in data
        ? Boolean((data as { mock?: unknown }).mock)
        : false
    const art = data != null && typeof data === 'object' && 'art' in data
        ? acceptArt((data as { art?: unknown }).art)
        : null
    if (accepted.fallback) {
        return {
            world: accepted.world,
            mock: true,
            offline: true,
            art: null,
            notice: offlineNotice(200, ''),
        }
    }
    return { world: applyDressing(accepted.world, idea), mock, offline: false, art }
}
