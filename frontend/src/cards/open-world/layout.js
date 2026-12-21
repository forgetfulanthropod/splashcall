/**
 * Open World HUD geometry. The card switcher owns the lower right.
 * Play controls stay on the left. Phone bag stays 112px clear of the right edge.
 */

const BUTTON = 72
const STACK_GAP = 12

const DESKTOP_STACK_LEFT = 16
const DESKTOP_STACK_BOTTOM = 76

const PHONE_COL_A = 150
const PHONE_COL_B = 230
const PHONE_ROW_LOW = 24
const PHONE_ROW_HIGH = 108
const PHONE_COL_GAP = PHONE_COL_B - PHONE_COL_A - BUTTON
const PHONE_ROW_GAP = PHONE_ROW_HIGH - PHONE_ROW_LOW - BUTTON

const PHONE_CHROME_BOTTOM = 188
const CHROME_DESKTOP_BOTTOM = 12
const CHROME_HEIGHT = 44
const CHROME_LEFT = 12
const CHROME_GAP = 8

const JOYSTICK_LEFT = 18
const JOYSTICK_BOTTOM = 58
const JOYSTICK_SIZE = 120

const BAG_GUTTER = 112
const DESKTOP_BAG_LEFT = 108
// Chrome buttons sit at bottom 12px and are 44px tall, so a panel at 24px covers Reload.
// 68px keeps the panel just above that cluster and still clear of Talk and Bag (x 16–88).
const DESKTOP_BAG_BOTTOM = 68
const DESKTOP_BAG_MAX_WIDTH = 300
const PHONE_BAG_LEFT = 12
// Mic row is bottom 188 and 44 tall, so its top is 232. The sheet sits just above that.
const PHONE_BAG_BOTTOM = 240
const PHONE_BAG_MAX_VH = 40

const HINT_LEFT = 176
const HINT_RIGHT = 140
const HINT_MAX = 640
const HINT_BOTTOM = 22

const NOTICE_MS = 3000
const DIALOGUE_MS = 4000
const DIALOGUE_PER_CHAR_MS = 60
const TOUCH_MIN = 44
const IMAGINE_DISABLED_OPACITY = 0.5
const PHONE_PLACEHOLDER = 'Imagine a world…'

function box(left, bottom, width, height) {
    return {
        left: left,
        bottom: bottom,
        width: width,
        height: height,
        right: left + width,
        top: bottom + height,
    }
}

function overlaps(a, b) {
    return a.left < b.right && a.right > b.left && a.bottom < b.top && a.top > b.bottom
}

function desktopActions() {
    const ids = ['attack', 'interact', 'bag', 'quests']
    return ids.map(function (id, index) {
        return Object.assign({ id: id }, box(
            DESKTOP_STACK_LEFT,
            DESKTOP_STACK_BOTTOM + index * (BUTTON + STACK_GAP),
            BUTTON,
            BUTTON
        ))
    })
}

function phoneActions() {
    return [
        Object.assign({ id: 'jump' }, box(PHONE_COL_A, PHONE_ROW_HIGH, BUTTON, BUTTON)),
        Object.assign({ id: 'bag' }, box(PHONE_COL_B, PHONE_ROW_HIGH, BUTTON, BUTTON)),
        Object.assign({ id: 'attack' }, box(PHONE_COL_A, PHONE_ROW_LOW, BUTTON, BUTTON)),
        Object.assign({ id: 'interact' }, box(PHONE_COL_B, PHONE_ROW_LOW, BUTTON, BUTTON)),
    ]
}

function chromeButtons(touch, widths) {
    const list = widths == null ? [48, 56, 64] : widths
    const bottom = touch === true ? PHONE_CHROME_BOTTOM : CHROME_DESKTOP_BOTTOM
    let left = CHROME_LEFT
    return list.map(function (width) {
        const rect = box(left, bottom, Math.max(TOUCH_MIN, width), CHROME_HEIGHT)
        left = rect.right + CHROME_GAP
        return rect
    })
}

function joystickRect() {
    return box(JOYSTICK_LEFT, JOYSTICK_BOTTOM, JOYSTICK_SIZE, JOYSTICK_SIZE)
}

function bagRect(viewportWidth, _viewportHeight, touch) {
    if (touch !== true) {
        const width = Math.min(DESKTOP_BAG_MAX_WIDTH, Math.max(0, viewportWidth - DESKTOP_BAG_LEFT - BAG_GUTTER))
        return {
            left: DESKTOP_BAG_LEFT,
            bottom: DESKTOP_BAG_BOTTOM,
            width: width,
            right: DESKTOP_BAG_LEFT + width,
            topFromTop: null,
            height: null,
        }
    }
    const right = viewportWidth - BAG_GUTTER
    return {
        left: PHONE_BAG_LEFT,
        right: right,
        width: Math.max(0, right - PHONE_BAG_LEFT),
        bottom: PHONE_BAG_BOTTOM,
        maxHeightVh: PHONE_BAG_MAX_VH,
        fitsContent: true,
        aboveMic: PHONE_BAG_BOTTOM >= PHONE_CHROME_BOTTOM + CHROME_HEIGHT,
    }
}

function showTalkCue(dialogueOpen, label) {
    if (dialogueOpen === true && typeof label === 'string' && label.indexOf('Talk') === 0) return false
    return true
}

// Reading time before a tap or a walk-away may close the bubble.
// 4s plus 60ms per character, with no upper cap.
function dialogueMs(line) {
    const text = typeof line === 'string' ? line : ''
    return DIALOGUE_MS + text.length * DIALOGUE_PER_CHAR_MS
}

function dialogueCanClose(elapsedMs, line) {
    const elapsed = typeof elapsedMs === 'number' && Number.isFinite(elapsedMs) ? elapsedMs : 0
    return elapsed >= dialogueMs(line)
}

// The player has walked about 4m from where the line opened.
function movedAway(x0, z0, x1, z1) {
    const x = Number(x1) - Number(x0)
    const z = Number(z1) - Number(z0)
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false
    return Math.hypot(x, z) >= 4
}

// True when this speaker is on the radar and every copy is at least 4m away.
function speakerFar(radar, name) {
    if (typeof radar !== 'string' || typeof name !== 'string' || name.length === 0) return false
    const bits = radar.split(' ')
    let seen = false
    for (let i = 0; i < bits.length; i++) {
        if (bits[i].length === 0) continue
        const parts = bits[i].split(':')
        if (parts[0] !== name) continue
        seen = true
        const dist = Number(parts[2])
        if (!(dist >= 4)) return false
    }
    return seen
}

// Phone: a short sheet above the Mic row, never taller than 38% of the screen.
// Desktop: the lower-left third, beside the play stack, so the speaker stays clear.
function dialogueRect(viewportWidth, viewportHeight, touch) {
    const vw = Number(viewportWidth) || 0
    const vh = Number(viewportHeight) || 0
    if (touch === true) {
        const left = PHONE_BAG_LEFT
        const width = Math.max(0, vw - BAG_GUTTER - left)
        const cap = Math.max(TOUCH_MIN, Math.round(vh * 0.38))
        const height = Math.min(210, cap)
        return box(left, PHONE_BAG_BOTTOM, width, Math.max(TOUCH_MIN, height))
    }
    const left = DESKTOP_BAG_LEFT
    const width = Math.min(340, Math.max(0, vw * 0.33 - 80))
    const height = Math.min(220, Math.max(TOUCH_MIN * 3, Math.round(vh * 0.28)))
    return box(left, DESKTOP_STACK_BOTTOM, width, height)
}

// The panel closes once the player has walked 4m, or the speaker is that far on the radar.
function panelOutOfReach(x0, z0, x1, z1, radar, name) {
    if (movedAway(x0, z0, x1, z1)) return true
    return speakerFar(radar, name)
}

function trackerRect(viewportWidth, touch) {
    const vw = Number(viewportWidth) || 0
    const left = touch === true ? 12 : DESKTOP_BAG_LEFT
    const width = Math.min(240, Math.max(TOUCH_MIN * 3, vw - BAG_GUTTER - left))
    const bottom = touch === true ? 292 : 248
    return box(left, bottom, Math.min(width, Math.max(0, vw - BAG_GUTTER - left)), touch === true ? 78 : 72)
}

function sheetRect(viewportWidth, viewportHeight, touch) {
    const vw = Number(viewportWidth) || 0
    const vh = Number(viewportHeight) || 0
    if (touch === true) {
        const left = PHONE_BAG_LEFT
        const width = Math.max(0, vw - BAG_GUTTER - left)
        const height = Math.min(Math.round(vh * 0.46), Math.max(TOUCH_MIN * 4, 280))
        return box(left, PHONE_BAG_BOTTOM, width, height)
    }
    const left = DESKTOP_BAG_LEFT
    const width = Math.min(360, Math.max(0, vw - left - BAG_GUTTER))
    const height = Math.min(420, Math.max(TOUCH_MIN * 5, Math.round(vh * 0.52)))
    return box(left, DESKTOP_BAG_BOTTOM, width, height)
}

function hintRect(viewportWidth) {
    const room = Math.max(0, viewportWidth - HINT_LEFT - HINT_RIGHT)
    const width = Math.min(HINT_MAX, room)
    const left = HINT_LEFT + (room - width) / 2
    return {
        left: left,
        width: width,
        right: left + width,
        bottom: HINT_BOTTOM,
        maxWidth: HINT_MAX,
        leftInset: HINT_LEFT,
        rightInset: HINT_RIGHT,
    }
}

function anyOverlap(list, others) {
    for (let i = 0; i < list.length; i++) {
        for (let j = 0; j < others.length; j++) {
            if (overlaps(list[i], others[j])) return true
        }
    }
    return false
}

module.exports = {
    BUTTON,
    STACK_GAP,
    DESKTOP_STACK_LEFT,
    DESKTOP_STACK_BOTTOM,
    PHONE_COL_A,
    PHONE_COL_B,
    PHONE_ROW_LOW,
    PHONE_ROW_HIGH,
    PHONE_COL_GAP,
    PHONE_ROW_GAP,
    PHONE_CHROME_BOTTOM,
    CHROME_DESKTOP_BOTTOM,
    JOYSTICK_LEFT,
    JOYSTICK_BOTTOM,
    JOYSTICK_SIZE,
    BAG_GUTTER,
    DESKTOP_BAG_LEFT,
    DESKTOP_BAG_BOTTOM,
    DESKTOP_BAG_MAX_WIDTH,
    PHONE_BAG_LEFT,
    PHONE_BAG_BOTTOM,
    PHONE_BAG_MAX_VH,
    HINT_LEFT,
    HINT_RIGHT,
    HINT_MAX,
    HINT_BOTTOM,
    NOTICE_MS,
    DIALOGUE_MS,
    DIALOGUE_PER_CHAR_MS,
    TOUCH_MIN,
    IMAGINE_DISABLED_OPACITY,
    PHONE_PLACEHOLDER,
    box,
    overlaps,
    desktopActions,
    phoneActions,
    chromeButtons,
    joystickRect,
    bagRect,
    trackerRect,
    sheetRect,
    hintRect,
    dialogueRect,
    panelOutOfReach,
    anyOverlap,
    showTalkCue,
    dialogueMs,
    dialogueCanClose,
    movedAway,
    speakerFar,
}
