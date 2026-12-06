export const SWITCHER_INSET: number
export const DOCK_LEFT: number
export const DOCK_MAX: number
export const DOCK_PAD: number
export const COLUMN_MAX: number
export const DOCK_SCRIM: number
export const TUNE_PAD: number
export const Z_SCRIM: number
export const Z_SONG: number
export const Z_TUNE: number
export const Z_PLAY: number
export const SONG_CLOSE_LABEL: string
export const SONG_HANDLE_LABEL: string
export const TRACK_NAME_MAX: number
export const TAP_MIN: number
export function tuneChipLabel(track: { bypass?: boolean, strength?: number } | null | undefined): string

export function switcherLeft(viewportWidth: number): number
export function dockFrame(viewportWidth: number): { left: number, width: number, right: number, maxWidth: number }
export function columnFrame(viewportWidth: number): { left: number, width: number, right: number, maxWidth: number }
export function tuneSheetFrame(viewportWidth: number): { left: number, width: number, right: number }
export function headerInner(viewportWidth: number): number
export function headerNeedsSecondRow(viewportWidth: number): boolean
export function nameSlot(viewportWidth: number, keyWidth: number, tuneWidth: number): number
