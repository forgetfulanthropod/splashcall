import { NpcSpec } from './npc'

export const ARCHETYPES: readonly string[]
export const TOPICS: readonly string[]
export const TIMES: readonly string[]

export type DialogueChoice = { label: string, kind: string, ref: string }

export type DialogueTurn = {
    line: string
    choices: DialogueChoice[]
    effects: { type?: string, npcId?: string, questId?: string }[]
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
    place?: string
    name?: string
    disposition?: string
    friend?: string
    timeOfDay?: string
    item?: string
    itemPlural?: string
    n?: string
    catchphrase?: string
    pet?: string
    victim?: string
    offerQuest?: string
    offerTitle?: string
    offerQuestB?: string
    offerTitleB?: string
    offerLine?: string
    turnInQuest?: string
    turnInTitle?: string
    giveQuest?: string
    giveItem?: string
}

export function acceptable(line: string): boolean
export function lintLine(line: string, archetype: string): string
export function bankFor(archetype: string): string[]
export function speakLine(
    npc: NpcSpec | { id?: string, archetype?: string, name?: string },
    topic: string,
    seed: number,
    turn: number,
    slots?: DialogueContext
): string
export function startTurn(npc: NpcSpec, ctx: DialogueContext): DialogueTurn
export function choose(npc: NpcSpec, ctx: DialogueContext, index: number): DialogueTurn
