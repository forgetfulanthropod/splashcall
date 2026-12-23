/**
 * Open World HUD geometry. The card switcher owns the lower right.
 * Play controls stay on the left. Sheets stay 112px clear of the right edge.
 */

const BUTTON = 48
const DESKTOP_BUTTON = 40
const STACK_GAP = 8

const DESKTOP_STACK_LEFT = 176
const DESKTOP_STACK_BOTTOM = 16
const DESKTOP_DOCK_GAP = 8

const PHONE_BTN = 44
const PHONE_ACTION_LEFT = 118
const PHONE_ACTION_BOTTOM = 28
const PHONE_ACTION_GAP = 8
const PHONE_COL_A = PHONE_ACTION_LEFT
const PHONE_COL_B = PHONE_ACTION_LEFT + PHONE_BTN + PHONE_ACTION_GAP
const PHONE_ROW_LOW = PHONE_ACTION_BOTTOM
const PHONE_ROW_HIGH = PHONE_ACTION_BOTTOM
const PHONE_COL_GAP = PHONE_ACTION_GAP
const PHONE_ROW_GAP = 0

const PHONE_CHROME_BOTTOM = 100
const CHROME_DESKTOP_BOTTOM = 12
const CHROME_HEIGHT = 44
const PHONE_CHROME_HEIGHT = 44
const CHROME_LEFT = 12
const CHROME_GAP = 8
const PHONE_CHROME_GAP = 4

const JOYSTICK_LEFT = 16
const JOYSTICK_BOTTOM = 16
const JOYSTICK_SIZE = 72

const BAG_GUTTER = 112
const DESKTOP_BAG_LEFT = 16
const DESKTOP_BAG_BOTTOM = 68
const DESKTOP_BAG_MAX_WIDTH = 300
const PHONE_BAG_LEFT = 12
const PHONE_BAG_BOTTOM = 240
const PHONE_BAG_MAX_VH = 40

const HINT_LEFT = 216
const HINT_RIGHT = 140
const HINT_MAX = 640
const HINT_BOTTOM = 22

const TOP_STRIP = 36
const TRACKER_TOP = 96
const TRACKER_HEIGHT = 28
const HP_WIDTH = 96
const HP_HEIGHT = 6
const CARDS_SAFE_PHONE_RIGHT = 84
const CARDS_SAFE_PHONE_BOTTOM = 104
const CARDS_SAFE_DESKTOP_RIGHT = 96
const CARDS_SAFE_DESKTOP_BOTTOM = 112

const ABILITY_PHONE_HIT = 44
const ABILITY_PHONE_VISUAL = 26
const ABILITY_PHONE_LEFT = 12
const ABILITY_PHONE_BOTTOM = 148
const ABILITY_PHONE_GAP = 4
const ABILITY_DESKTOP_HIT = 30
const ABILITY_DESKTOP_VISUAL = 28
const ABILITY_DESKTOP_LEFT = 14
const ABILITY_DESKTOP_BOTTOM = 64
const ABILITY_DESKTOP_GAP = 4
const BATTLE_STRIKE = 60
const BATTLE_SIDE = 46
const BATTLE_PHONE_STRIKE_RIGHT = 86
const BATTLE_PHONE_STRIKE_BOTTOM = 20
const CHROME_PHONE_HIT = 44

const NOTICE_MS = 3000
const NOTE_FLASH_MS = 2500
const HP_HOLD_MS = 4000
const HINT_MS = 5000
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
    const ids = ['help', 'attack', 'interact', 'bag', 'quests']
    return ids.map(function (id, index) {
        return Object.assign({ id: id }, box(
            DESKTOP_STACK_LEFT + index * (DESKTOP_BUTTON + DESKTOP_DOCK_GAP),
            DESKTOP_STACK_BOTTOM,
            DESKTOP_BUTTON,
            DESKTOP_BUTTON
        ))
    })
}

function phoneActions() {
    return [
        Object.assign({ id: 'attack' }, box(PHONE_ACTION_LEFT, PHONE_ACTION_BOTTOM, PHONE_BTN, PHONE_BTN)),
        Object.assign({ id: 'interact' }, box(PHONE_ACTION_LEFT + PHONE_BTN + PHONE_ACTION_GAP, PHONE_ACTION_BOTTOM, PHONE_BTN, PHONE_BTN)),
        Object.assign({ id: 'jump' }, box(PHONE_ACTION_LEFT + 2 * (PHONE_BTN + PHONE_ACTION_GAP), PHONE_ACTION_BOTTOM, PHONE_BTN, PHONE_BTN)),
    ]
}

function chromeButtons(touch, widths) {
    const compact = touch === true
    const list = widths == null ? (compact ? [36, 36, 36] : [48, 56, 64]) : widths
    const bottom = compact ? PHONE_CHROME_BOTTOM : CHROME_DESKTOP_BOTTOM
    const height = compact ? PHONE_CHROME_HEIGHT : CHROME_HEIGHT
    const gap = compact ? PHONE_CHROME_GAP : CHROME_GAP
    const minWidth = compact ? 32 : TOUCH_MIN
    let left = CHROME_LEFT
    return list.map(function (width) {
        const rect = box(left, bottom, Math.max(minWidth, width), height)
        left = rect.right + gap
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
        aboveMic: PHONE_BAG_BOTTOM >= PHONE_CHROME_BOTTOM + PHONE_CHROME_HEIGHT,
    }
}

function showTalkCue(dialogueOpen, label) {
    if (dialogueOpen === true && typeof label === 'string' && label.indexOf('Talk') === 0) return false
    return true
}

function dialogueMs(line) {
    const text = typeof line === 'string' ? line : ''
    return DIALOGUE_MS + text.length * DIALOGUE_PER_CHAR_MS
}

function dialogueCanClose(elapsedMs, line) {
    const elapsed = typeof elapsedMs === 'number' && Number.isFinite(elapsedMs) ? elapsedMs : 0
    return elapsed >= dialogueMs(line)
}

function movedAway(x0, z0, x1, z1) {
    const x = Number(x1) - Number(x0)
    const z = Number(z1) - Number(z0)
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false
    return Math.hypot(x, z) >= 4
}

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
    return box(left, DESKTOP_BAG_BOTTOM, width, height)
}

function panelOutOfReach(x0, z0, x1, z1, radar, name) {
    if (movedAway(x0, z0, x1, z1)) return true
    return speakerFar(radar, name)
}

function trackerRect(viewportWidth, touch, viewportHeight) {
    const vw = Number(viewportWidth) || 0
    const vh = Number(viewportHeight) || 800
    const left = 12
    const width = Math.min(touch === true ? 180 : 210, Math.max(TOUCH_MIN * 3, vw - BAG_GUTTER - left))
    const height = TRACKER_HEIGHT
    const top = TRACKER_TOP
    return {
        left: left,
        top: top,
        width: width,
        height: height,
        right: left + width,
        bottom: Math.max(0, vh - top - height),
    }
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

function topStripRect(viewportWidth) {
    const vw = Number(viewportWidth) || 0
    return {
        left: 8,
        top: 56,
        width: Math.max(0, vw - 16),
        height: TOP_STRIP,
        right: Math.max(8, vw - 8),
        bottom: 56 + TOP_STRIP,
    }
}

function hpRect() {
    return {
        left: 12,
        top: TRACKER_TOP,
        width: HP_WIDTH,
        height: HP_HEIGHT,
        right: 12 + HP_WIDTH,
        bottom: TRACKER_TOP + HP_HEIGHT,
    }
}

function cardsSafeRect(viewportWidth, viewportHeight, touch) {
    const vw = Number(viewportWidth) || 0
    const vh = Number(viewportHeight) || 0
    const right = touch === true ? CARDS_SAFE_PHONE_RIGHT : CARDS_SAFE_DESKTOP_RIGHT
    const bottom = touch === true ? CARDS_SAFE_PHONE_BOTTOM : CARDS_SAFE_DESKTOP_BOTTOM
    return {
        left: Math.max(0, vw - right),
        top: Math.max(0, vh - bottom),
        right: vw,
        bottom: vh,
        width: right,
        height: bottom,
    }
}

function unionArea(rects) {
    const list = Array.isArray(rects) ? rects.filter(function (rect) {
        return rect != null && rect.right > rect.left && rect.bottom > rect.top
    }) : []
    if (list.length === 0) return 0
    const xs = []
    for (let i = 0; i < list.length; i++) {
        xs.push(list[i].left, list[i].right)
    }
    xs.sort(function (a, b) { return a - b })
    let area = 0
    for (let i = 0; i < xs.length - 1; i++) {
        const x1 = xs[i]
        const x2 = xs[i + 1]
        const width = x2 - x1
        if (!(width > 0)) continue
        const spans = []
        for (let j = 0; j < list.length; j++) {
            if (list[j].left < x2 && list[j].right > x1) spans.push([list[j].top, list[j].bottom])
        }
        spans.sort(function (a, b) { return a[0] - b[0] })
        let cover = 0
        let start = null
        let end = null
        for (let k = 0; k < spans.length; k++) {
            if (start == null) {
                start = spans[k][0]
                end = spans[k][1]
                continue
            }
            if (spans[k][0] <= end) end = Math.max(end, spans[k][1])
            else {
                cover += end - start
                start = spans[k][0]
                end = spans[k][1]
            }
        }
        if (start != null) cover += end - start
        area += width * cover
    }
    return area
}

function coverageRatio(rects, viewportWidth, viewportHeight) {
    const area = Math.max(0, Number(viewportWidth) || 0) * Math.max(0, Number(viewportHeight) || 0)
    if (!(area > 0)) return 0
    return unionArea(rects) / area
}

function anyOverlap(list, others) {
    for (let i = 0; i < list.length; i++) {
        for (let j = 0; j < others.length; j++) {
            if (overlaps(list[i], others[j])) return true
        }
    }
    return false
}

function abilityBarRects(touch) {
    const ids = ['gale', 'spin', 'aegis', 'pulse']
    const hit = touch === true ? ABILITY_PHONE_HIT : ABILITY_DESKTOP_HIT
    const left0 = touch === true ? ABILITY_PHONE_LEFT : ABILITY_DESKTOP_LEFT
    const bottom = touch === true ? ABILITY_PHONE_BOTTOM : ABILITY_DESKTOP_BOTTOM
    const gap = touch === true ? ABILITY_PHONE_GAP : ABILITY_DESKTOP_GAP
    return ids.map(function (id, index) {
        return Object.assign({ id: id }, box(left0 + index * (hit + gap), bottom, hit, hit))
    })
}

function battleActionRects(viewportWidth, viewportHeight, touch) {
    const vw = Number(viewportWidth) || (touch === true ? 412 : 1280)
    if (touch === true) {
        const strikeLeft = vw - BATTLE_PHONE_STRIKE_RIGHT - BATTLE_STRIKE
        const strike = Object.assign({ id: 'strike' }, box(strikeLeft, BATTLE_PHONE_STRIKE_BOTTOM, BATTLE_STRIKE, BATTLE_STRIKE))
        const guard = Object.assign({ id: 'guard' }, box(strikeLeft - BATTLE_SIDE - 8, BATTLE_PHONE_STRIKE_BOTTOM + 108, BATTLE_SIDE, BATTLE_SIDE))
        const dodge = Object.assign({ id: 'dodge' }, box(strikeLeft, BATTLE_PHONE_STRIKE_BOTTOM + BATTLE_STRIKE + 56, BATTLE_SIDE, BATTLE_SIDE))
        const flee = Object.assign({ id: 'flee' }, box(Math.max(12, vw / 2 - 36), (Number(viewportHeight) || 915) - 92, 72, 28))
        return [strike, guard, dodge, flee]
    }
    const strike = Object.assign({ id: 'strike' }, box(vw / 2 + 28, 18, BATTLE_STRIKE, BATTLE_STRIKE))
    const guard = Object.assign({ id: 'guard' }, box(vw / 2 - 28 - BATTLE_SIDE, 22, BATTLE_SIDE, BATTLE_SIDE))
    const dodge = Object.assign({ id: 'dodge' }, box(vw / 2 - 28 - BATTLE_SIDE * 2 - 8, 22, BATTLE_SIDE, BATTLE_SIDE))
    const flee = Object.assign({ id: 'flee' }, box(vw / 2 - 36, (Number(viewportHeight) || 800) - 92, 72, 28))
    return [strike, guard, dodge, flee]
}

function chromeHitRects(touch) {
    if (touch === true) {
        return chromeButtons(true, [CHROME_PHONE_HIT, CHROME_PHONE_HIT, CHROME_PHONE_HIT])
    }
    return chromeButtons(false)
}

module.exports = {
    BUTTON,
    DESKTOP_BUTTON,
    STACK_GAP,
    DESKTOP_STACK_LEFT,
    DESKTOP_STACK_BOTTOM,
    PHONE_BTN,
    PHONE_ACTION_LEFT,
    PHONE_ACTION_BOTTOM,
    PHONE_COL_A,
    PHONE_COL_B,
    PHONE_ROW_LOW,
    PHONE_ROW_HIGH,
    PHONE_COL_GAP,
    PHONE_ROW_GAP,
    PHONE_CHROME_BOTTOM,
    PHONE_CHROME_HEIGHT,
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
    TOP_STRIP,
    TRACKER_TOP,
    TRACKER_HEIGHT,
    HP_WIDTH,
    HP_HEIGHT,
    CARDS_SAFE_PHONE_RIGHT,
    CARDS_SAFE_PHONE_BOTTOM,
    CARDS_SAFE_DESKTOP_RIGHT,
    CARDS_SAFE_DESKTOP_BOTTOM,
    ABILITY_PHONE_HIT,
    ABILITY_PHONE_VISUAL,
    ABILITY_PHONE_LEFT,
    ABILITY_PHONE_BOTTOM,
    ABILITY_DESKTOP_HIT,
    ABILITY_DESKTOP_VISUAL,
    ABILITY_DESKTOP_LEFT,
    ABILITY_DESKTOP_BOTTOM,
    BATTLE_STRIKE,
    BATTLE_SIDE,
    BATTLE_PHONE_STRIKE_RIGHT,
    BATTLE_PHONE_STRIKE_BOTTOM,
    CHROME_PHONE_HIT,
    NOTICE_MS,
    NOTE_FLASH_MS,
    HP_HOLD_MS,
    HINT_MS,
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
    topStripRect,
    hpRect,
    cardsSafeRect,
    unionArea,
    coverageRatio,
    dialogueRect,
    panelOutOfReach,
    anyOverlap,
    showTalkCue,
    dialogueMs,
    dialogueCanClose,
    movedAway,
    speakerFar,
    abilityBarRects,
    battleActionRects,
    chromeHitRects,
}
