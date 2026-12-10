export type Disposition = 'hostile' | 'wary' | 'neutral' | 'friendly' | 'trusted'

export type MemoryNote = { kind: string, text: string, weight: number }

export type Relation = {
    affinity: number
    baseline: number
    disposition: Disposition
    grudge: boolean
    notes: MemoryNote[]
    summary: string
    lastHit: number
    recent: { delta: number, hop: number, spread: boolean }[]
    talks?: boolean
}

export type RelationMap = { [id: string]: Relation }

export function initRelations(npcs: { id?: string, archetype?: string, affinity?: number }[]): RelationMap

export function restoreRelations(npcs: { id?: string, archetype?: string, affinity?: number }[], saved: RelationMap | null | undefined): RelationMap

export function applyEvent(state: RelationMap, npcs: unknown[], event: { type: string, npcId?: string, allyIds?: string[], now?: number, seconds?: number, delta?: number, reaction?: string, text?: string }): RelationMap

export function gossip(state: RelationMap, npcs: unknown[]): void

export function decay(state: RelationMap, seconds: number): void

export function compact(rel: Relation): Relation

export function dispositionOf(affinity: number): Disposition
