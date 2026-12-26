export type FaustChoice = { id: string, label: string }

export type FaustBeat = {
    kind: 'scene' | 'choice' | 'loot'
    stage: string
    text: string
    choices: FaustChoice[]
    seize: string
    study: string
}

export type FaustStory = {
    id: string
    title: string
    epigraph: string
    biomes?: string[]
    beats: FaustBeat[]
}

export type ChestLoot = {
    gems: number
    item: string
    itemName: string
}

export type ChestStoryState = {
    chestId: string
    storyId: string
    title: string
    beatIndex: number
    beatCount: number
    kind: string
    stage: string
    text: string
    choices: FaustChoice[]
    choiceId: string
    loot: ChestLoot
    lootLine: string
    done: boolean
    biome: string
    seed: number
}

export const FAUST_CHEST_STORIES: FaustStory[]
export function getChestStory(chestId: string, biome?: string, seed?: number): FaustStory
export function startChestStory(chestId: string, biome: string, seed: number, loot: ChestLoot): ChestStoryState
export function advanceChestStory(state: ChestStoryState, choiceIndex?: number): ChestStoryState
export function skipChestStory(state: ChestStoryState): ChestStoryState
export function lootLine(loot: ChestLoot | null | undefined): string
export function storyIsEveryoneRated(story: FaustStory | string): boolean
export function storyPlainText(story: FaustStory | string): string
