export const BUTTON: number
export const STACK_GAP: number
export const DESKTOP_STACK_LEFT: number
export const DESKTOP_STACK_BOTTOM: number
export const PHONE_COL_A: number
export const PHONE_COL_B: number
export const PHONE_ROW_LOW: number
export const PHONE_ROW_HIGH: number
export const PHONE_COL_GAP: number
export const PHONE_ROW_GAP: number
export const PHONE_CHROME_BOTTOM: number
export const BAG_GUTTER: number
export const DESKTOP_BAG_LEFT: number
export const DESKTOP_BAG_BOTTOM: number
export const DESKTOP_BAG_MAX_WIDTH: number
export const PHONE_BAG_LEFT: number
export const PHONE_BAG_BOTTOM: number
export const PHONE_BAG_MAX_VH: number

export function desktopActions(): { id: string, left: number, bottom: number, width: number, height: number, right: number, top: number }[]
export function showTalkCue(dialogueOpen: boolean, label: string): boolean
export function dialogueMs(line: string): number
export function dialogueCanClose(elapsedMs: number, line: string): boolean
export function movedAway(x0: number, z0: number, x1: number, z1: number): boolean
export function speakerFar(radar: string, name: string): boolean
export function trackerRect(viewportWidth: number, touch: boolean): {
    left: number
    bottom: number
    width: number
    height: number
    right: number
    top: number
}
export function sheetRect(viewportWidth: number, viewportHeight: number, touch: boolean): {
    left: number
    bottom: number
    width: number
    height: number
    right: number
    top: number
}
export function dialogueRect(viewportWidth: number, viewportHeight: number, touch: boolean): {
    left: number
    bottom: number
    width: number
    height: number
    right: number
    top: number
}
export function panelOutOfReach(x0: number, z0: number, x1: number, z1: number, radar: string, name: string): boolean
export const HINT_LEFT: number
export const HINT_RIGHT: number
export const HINT_MAX: number
export const HINT_BOTTOM: number
export const NOTICE_MS: number
export const DIALOGUE_MS: number
export const DIALOGUE_PER_CHAR_MS: number
export const TOUCH_MIN: number
export const IMAGINE_DISABLED_OPACITY: number
export const PHONE_PLACEHOLDER: string
