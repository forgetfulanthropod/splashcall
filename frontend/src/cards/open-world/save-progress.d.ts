import { Bag, Loadout } from './game'

export function normalizeBag(bag: unknown): Bag | null
export function normalizeLoadout(loadout: unknown): Loadout | null
export function restoreKit(progress: unknown): { bag: Bag, loadout: Loadout }
