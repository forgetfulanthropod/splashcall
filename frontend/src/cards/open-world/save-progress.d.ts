import { Bag, Loadout } from './game'

export function normalizeBag(bag: unknown): Bag | null
export function normalizeLoadout(loadout: unknown): Loadout | null
export function restoreKit(progress: unknown): { bag: Bag, loadout: Loadout }
export function normalizeOpenedChests(value: unknown): string[]
export function mergeCollectedWithChests(collected: unknown, opened: unknown): string[]
export function chestAlreadyOpen(opened: unknown, collected: unknown, id: string): boolean
