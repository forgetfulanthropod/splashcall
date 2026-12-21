export const QUEST_TYPES: readonly string[]
export const QUEST_STATES: readonly string[]
export const TEMPLATES: readonly string[]
export const PLAY_RADIUS: number

export type QuestState = 'locked' | 'available' | 'active' | 'ready' | 'completed' | 'failed' | 'abandoned'

export type QuestProgress = {
    id: string
    state: QuestState
    acceptedAt?: number
    counters: { [id: string]: { done: boolean, have: number, need: number } }
    tracked: boolean
    gemsAtAccept?: number
    rewarded?: boolean
    title?: string
}

export type QuestObjective = {
    id: string
    text: string
    optional?: boolean
    cond: {
        kind: string
        item?: string
        n?: number
        npc?: string
        landmark?: string
        questId?: string
    }
    spawn?: { item: string, n?: number, x?: number, z?: number, hand?: boolean }
    spawnGems?: { x: number, z: number, value: number }[]
}

export type Quest = {
    id: string
    title: string
    type: string
    giver: string
    turnIn: string
    summary: string
    objectives: QuestObjective[]
    ordered: boolean
    prerequisites: string[]
    rewards: {
        gems?: number
        items?: { id: string, n: number }[]
        affinity?: { npc: string, delta: number }[]
        clearGrudge?: boolean
    }
    failIf?: unknown
    timeLimit?: number
    source: 'template' | 'ai'
    template?: string
}

export type GameSnapshot = {
    bag?: { stacks: { id: string, qty: number }[] }
    wallet?: { gems: number, lifetime: number }
    talkLog?: ({ npcId: string } | string)[]
    giveLog?: { npcId: string, itemId: string, n: number }[]
    player?: { x: number, z: number, yaw?: number }
    landmarks?: { id: string, x: number, z: number, r?: number, name?: string }[]
    npcs?: { id: string, x: number, z: number, name?: string }[]
    relations?: { [id: string]: { affinity?: number, grudge?: boolean, disposition?: string } }
    flags?: { equipped?: boolean }
    loadout?: { [slot: string]: string | null }
    gemsSince?: { [id: string]: number }
    gemsTaken?: number
    now?: number
}

export function checkObjective(cond: unknown, snapshot: GameSnapshot): { done: boolean, have: number, need: number }
export function questReducer(
    progress: QuestProgress[],
    event: { type: string, id?: string, npcId?: string, itemId?: string, n?: number, value?: number, slot?: string },
    world: GameSnapshot & { quests?: Quest[], spec?: { quests?: Quest[], landmarks?: GameSnapshot['landmarks'] } }
): { progress: QuestProgress[], world: GameSnapshot, effects: { type: string, [key: string]: unknown }[] }
export function validateQuest(q: unknown, world: unknown): { ok: boolean, errors: string[], repaired: Quest }
export function offlineQuests(world: unknown, rand: () => number): Quest[]
export function attachQuests(world: unknown, rand: () => number): { quests: Quest[] }
export function startProgress(quests: Quest[]): QuestProgress[]
export function hintFor(quest: Quest | null, row: QuestProgress | null, snapshot: GameSnapshot): string
export function trackerRows(quest: Quest | null, row: QuestProgress | null): { id: string, text: string, progress: string, have: number, need: number }[]
export function offersFor(npcId: string, quests: Quest[], progress: QuestProgress[]): {
    offer: Quest | null
    turnIn: Quest | null
    give: { quest: Quest, item: string, n: number } | null
}
export function snapshotOf(world: unknown): GameSnapshot
export function evaluateQuest(quest: Quest, row: QuestProgress, snapshot: GameSnapshot): { counters: QuestProgress['counters'], ready: boolean }
export function ensureQuestGoods<T>(world: T): T
export function meadowQuests(world: unknown): Quest[]
