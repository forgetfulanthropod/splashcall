export type AvatarParts = {
    hat: string
    face: string
    tunic: string
}

export type AvatarLook = {
    color: string
    accent: string
    parts: AvatarParts
}

export type LookOption = { id: string, label: string, hex?: string, cloak?: string }

export const STORAGE_KEY: string
export const BODY_COLORS: LookOption[]
export const ACCENTS: LookOption[]
export const HATS: LookOption[]
export const TUNICS: LookOption[]
export const FACES: LookOption[]
export const DEFAULT_LOOK: AvatarLook
export function normalizeAvatarLook(raw: unknown): AvatarLook
export function sanitizeLook(raw: unknown): AvatarLook
export function lookEquals(a: unknown, b: unknown): boolean
export function bodyHex(id: string): string
export function tunicPaint(id: string): { id: string, hex: string, cloak: string, label: string }
export function loadLook(): AvatarLook
export function saveLook(raw: unknown): AvatarLook
export function lookFromPresence(player: unknown): AvatarLook | null
export function previewKey(raw: unknown): string
