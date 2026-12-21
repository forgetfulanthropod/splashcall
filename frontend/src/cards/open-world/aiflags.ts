export type AiCapability = {
    ok: boolean
    mock: boolean
    model: string
    ai: boolean
    art: boolean
    schemaVersions: number[]
}

const STORE_KEY = 'splashcall.ow.ai'

export function localAiFlag(): boolean {
    if (typeof window === 'undefined') return true
    const remembered = (window as Window & { __owAi?: string }).__owAi
    if (remembered === '0') return false
    if (remembered === '1') return true
    const search = window.location.search || ''
    if (/(?:\?|&)ai=0(?:&|$)/.test(search)) return false
    if (/(?:\?|&)ai=1(?:&|$)/.test(search)) return true
    try {
        const stored = window.localStorage.getItem(STORE_KEY)
        if (stored === '0') return false
        if (stored === '1') return true
    } catch (err) {
        return true
    }
    return true
}

export function aiAllowed(capability: AiCapability | null): boolean {
    if (!localAiFlag()) return false
    if (capability == null) return false
    return capability.ai === true
}

export function artWanted(capability: AiCapability | null): boolean {
    if (!aiAllowed(capability)) return false
    return capability != null && capability.art === true
}
