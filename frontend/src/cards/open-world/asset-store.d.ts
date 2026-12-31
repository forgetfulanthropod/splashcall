export type AssetKind = 'spec' | 'texture' | 'placement' | 'bytes'

export type AssetRecord = {
    hash: string
    size: number
    kind: AssetKind | string
    data: string | Uint8Array
    createdAt: number
}

export type WorldProgress = {
    wallet: {
        gems: number
        lifetime: number
    }
    collectedGems: string[]
    relations?: import('./relations').RelationMap | null
    quests?: import('./quests').QuestProgress[] | {
        progress: import('./quests').QuestProgress[]
        talkLog?: { npcId: string }[]
        giveLog?: { npcId: string, itemId: string, n: number }[]
        gemsSince?: { [id: string]: number }
        gemsTaken?: number
    } | null
    bag?: import('./game').Bag | null
    loadout?: import('./game').Loadout | null
    openedChests?: string[]
    avatar?: import('./avatar-look').AvatarLook | null
}

export type WorldSave = {
    id: string
    name: string
    savedAt: number
    specHash: string
    textureHash: string
    placementHash: string
    player: {
        x: number
        y: number
        z: number
        yaw: number
        health: number
    }
    progress?: WorldProgress
}

export type AssetStore = {
    putAsset(data: string | Uint8Array, kind: string): Promise<string>
    getAsset(hash: string): Promise<AssetRecord | null>
    totalBytes(): Promise<number>
    listSaves(): Promise<WorldSave[]>
    writeSave(save: WorldSave): Promise<unknown>
    deleteSave(id: string): Promise<unknown>
    getKv(key: string): Promise<{ key: string, value: string } | null>
    putKv(key: string, value: string): Promise<unknown>
    deleteKv(key: string): Promise<unknown>
}

export function deviceStore(): Promise<AssetStore>
export function createAssetStore(db: unknown): AssetStore
export function memoryDb(): unknown
