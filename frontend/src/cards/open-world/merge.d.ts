import { WorldLayerV2, WorldSkeleton, WorldSpec } from './spec'
import { QuestProgress } from './quests'
import { Bag, Loadout } from './game'

export function mergeLayer(
    offline: WorldSpec,
    layer: WorldLayerV2 | unknown,
    options?: {
        bag?: Bag
        loadout?: Loadout
        held?: string[]
        progress?: QuestProgress[]
    }
): WorldSpec

export function skeletonFromWorld(world: WorldSpec): WorldSkeleton
