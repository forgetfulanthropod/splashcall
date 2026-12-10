export const MAX_IDEA_CHARS: number

export function fnv1a32(text: string): number
export function hashString(text: string): number
export function mulberry32(seed: number): () => number
export function fork(seed: number, label: string): () => number
export function normalizeIdea(text: string): string
export function worldSeed(idea: string): number
