import { NpcSpec } from './npc'

export const ARCHETYPES: readonly string[]
export const TOPICS: readonly string[]

export type DialogueChoice = { label: string, kind: string, ref: string }

export type DialogueTurn = {
    line: string
    choices: DialogueChoice[]
    effects: { type?: string }[]
    topic: string
    turn: number
    closed: boolean
}

export type DialogueContext = {
    seed: number
    turn?: number
    topic?: string
    playerTitle?: string
    landmark?: string
    friend?: string
    item?: string
    itemPlural?: string
    n?: string
    catchphrase?: string
    pet?: string
    victim?: string
}

export type DialogueSlots = Record<string, string>

export function acceptable(line: string): boolean
export function corpusFor(archetype: string): string[]
export function markovAccept(line: string, corpus: string[]): boolean
export function speakLine(npc: NpcSpec | { id?: string, archetype?: string, name?: string, voice?: { catchphrase?: string }, role?: string }, topic: string, seed: number, turn: number, slots?: DialogueSlots): string
export function startTurn(npc: NpcSpec, ctx: DialogueContext): DialogueTurn
export function choose(npc: NpcSpec, ctx: DialogueContext, index: number): DialogueTurn
