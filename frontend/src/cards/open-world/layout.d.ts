export const BUTTON: number
export const DESKTOP_BUTTON: number
export const STACK_GAP: number
export const DESKTOP_STACK_LEFT: number
export const DESKTOP_STACK_BOTTOM: number
export const PHONE_BTN: number
export const PHONE_ACTION_LEFT: number
export const PHONE_ACTION_BOTTOM: number
export const PHONE_COL_A: number
export const PHONE_COL_B: number
export const PHONE_ROW_LOW: number
export const PHONE_ROW_HIGH: number
export const PHONE_COL_GAP: number
export const PHONE_ROW_GAP: number
export const PHONE_CHROME_BOTTOM: number
export const PHONE_CHROME_HEIGHT: number
export const BAG_GUTTER: number
export const DESKTOP_BAG_LEFT: number
export const DESKTOP_BAG_BOTTOM: number
export const DESKTOP_BAG_MAX_WIDTH: number
export const PHONE_BAG_LEFT: number
export const PHONE_BAG_BOTTOM: number
export const PHONE_BAG_MAX_VH: number

export function desktopActions(): { id: string, left: number, bottom: number, width: number, height: number, right: number, top: number }[]
export function phoneActions(): { id: string, left: number, bottom: number, width: number, height: number, right: number, top: number }[]
export function showTalkCue(dialogueOpen: boolean, label: string): boolean
export function dialogueMs(line: string): number
export function dialogueCanClose(elapsedMs: number, line: string): boolean
export function movedAway(x0: number, z0: number, x1: number, z1: number): boolean
export function speakerFar(radar: string, name: string): boolean
export function trackerRect(viewportWidth: number, touch: boolean, viewportHeight?: number): {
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
export function topStripRect(viewportWidth: number): {
    left: number
    top: number
    width: number
    height: number
    right: number
    bottom: number
}
export function cardsSafeRect(viewportWidth: number, viewportHeight: number, touch: boolean): {
    left: number
    top: number
    width: number
    height: number
    right: number
    bottom: number
}
export function unionArea(rects: { left: number, top: number, right: number, bottom: number }[]): number
export function coverageRatio(rects: { left: number, top: number, right: number, bottom: number }[], viewportWidth: number, viewportHeight: number): number
export function panelOutOfReach(x0: number, z0: number, x1: number, z1: number, radar: string, name: string): boolean
export const HINT_LEFT: number
export const HINT_RIGHT: number
export const HINT_MAX: number
export const HINT_BOTTOM: number
export const TOP_STRIP: number
export const TRACKER_TOP: number
export const TRACKER_HEIGHT: number
export const HP_WIDTH: number
export const HP_HEIGHT: number
export const NOTICE_MS: number
export const NOTE_FLASH_MS: number
export const HP_HOLD_MS: number
export const HINT_MS: number
export const DIALOGUE_MS: number
export const DIALOGUE_PER_CHAR_MS: number
export const TOUCH_MIN: number
export const IMAGINE_DISABLED_OPACITY: number
export const PHONE_PLACEHOLDER: string
export const JOYSTICK_SIZE: number
export const JOYSTICK_LEFT: number
export const JOYSTICK_BOTTOM: number
export const CARDS_SAFE_PHONE_RIGHT: number
export const CARDS_SAFE_PHONE_BOTTOM: number
export const CARDS_SAFE_DESKTOP_RIGHT: number
export const CARDS_SAFE_DESKTOP_BOTTOM: number
export const ABILITY_PHONE_HIT: number
export const ABILITY_PHONE_VISUAL: number
export const ABILITY_PHONE_LEFT: number
export const ABILITY_PHONE_BOTTOM: number
export const ABILITY_DESKTOP_HIT: number
export const ABILITY_DESKTOP_VISUAL: number
export const ABILITY_DESKTOP_LEFT: number
export const ABILITY_DESKTOP_BOTTOM: number
export const BATTLE_STRIKE: number
export const BATTLE_SIDE: number
export const BATTLE_PHONE_STRIKE_RIGHT: number
export const BATTLE_PHONE_STRIKE_BOTTOM: number
export const CHROME_PHONE_HIT: number
export function joystickRect(): { left: number, bottom: number, width: number, height: number, right: number, top: number }
export function chromeButtons(touch: boolean, widths?: number[]): { left: number, bottom: number, width: number, height: number, right: number, top: number }[]
export function abilityBarRects(touch: boolean): { id: string, left: number, bottom: number, width: number, height: number, right: number, top: number }[]
export function battleActionRects(viewportWidth: number, viewportHeight: number, touch: boolean): { id: string, left: number, bottom: number, width: number, height: number, right: number, top: number }[]
export function chromeHitRects(touch: boolean): { left: number, bottom: number, width: number, height: number, right: number, top: number }[]
export function anyOverlap(
    list: { left: number, bottom: number, right: number, top: number }[],
    others: { left: number, bottom: number, right: number, top: number }[]
): boolean
export function overlaps(
    a: { left: number, bottom: number, right: number, top: number },
    b: { left: number, bottom: number, right: number, top: number }
): boolean
