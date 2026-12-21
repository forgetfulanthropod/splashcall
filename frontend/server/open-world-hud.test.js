const assert = require('assert')
const test = require('node:test')
const { SWITCHER_INSET } = require('../src/cards/voice-looper/layout')
const { jumpPressed } = require('../src/cards/open-world/input')
const {
    CAM_MIN,
    CAM_PULL_MIN,
    FADE_OPACITY,
    betweenCamera,
    fadeOpacity,
    pullCamera,
    segmentHitsSphere,
    shouldFadeKind,
} = require('../src/cards/open-world/camera')
const {
    BAG_GUTTER,
    BUTTON,
    HINT_MAX,
    IMAGINE_DISABLED_OPACITY,
    NOTICE_MS,
    PHONE_PLACEHOLDER,
    TOUCH_MIN,
    anyOverlap,
    bagRect,
    box,
    DIALOGUE_MS,
    DIALOGUE_PER_CHAR_MS,
    dialogueCanClose,
    dialogueMs,
    movedAway,
    showTalkCue,
    speakerFar,
    chromeButtons,
    desktopActions,
    dialogueRect,
    hintRect,
    joystickRect,
    panelOutOfReach,
    phoneActions,
    sheetRect,
} = require('../src/cards/open-world/layout')

const WIDE_CHROME = [44, 64, 72]

test('desktop action stack sits clear of Mic, Sound, and Reload', function () {
    const actions = desktopActions()
    assert.equal(actions[0].id, 'attack')
    assert.equal(actions[0].left, 16)
    assert.equal(actions[0].bottom, 76)
    assert.equal(actions[1].bottom, 76 + BUTTON + 12)
    assert.equal(actions[2].id, 'bag')
    assert.equal(actions[3].id, 'quests')
    assert.equal(anyOverlap(actions, chromeButtons(false, WIDE_CHROME)), false)
    const right = Math.max.apply(null, actions.map(action => action.right))
    assert.ok(right < 1280 - SWITCHER_INSET)
})

test('phone action grid is 2 by 2 and clears the joystick and chrome', function () {
    const actions = phoneActions()
    const columns = actions.map(action => action.left).sort(function (a, b) { return a - b })
    const rows = actions.map(action => action.bottom).sort(function (a, b) { return a - b })
    assert.deepEqual([columns[0], columns[2]], [150, 230])
    assert.deepEqual([rows[0], rows[2]], [24, 108])
    const right = Math.max.apply(null, actions.map(action => action.right))
    assert.equal(right, 302)
    for (const width of [390, 412]) {
        assert.ok(right <= width - SWITCHER_INSET)
        assert.equal(anyOverlap(actions, chromeButtons(true, WIDE_CHROME)), false)
        assert.equal(anyOverlap(actions, [joystickRect()]), false)
        assert.equal(anyOverlap(chromeButtons(true, WIDE_CHROME), [joystickRect()]), false)
    }
})

test('the phone bag stays inside the 112px gutter and above the controls', function () {
    for (const size of [{ width: 390, height: 844, limit: 278 }, { width: 412, height: 915, limit: 300 }]) {
        const bag = bagRect(size.width, size.height, true)
        assert.ok(bag.right <= size.width - BAG_GUTTER)
        assert.equal(bag.right, size.limit)
        assert.equal(bag.fitsContent, true)
        assert.equal(bag.maxHeightVh, 40)
        assert.equal(bag.aboveMic, true)
        assert.equal(bag.bottom, 240)
    }
    const desk = bagRect(1280, 800, false)
    assert.equal(desk.left, 108)
    assert.equal(desk.bottom, 68)
    assert.ok(desk.left >= 16 + BUTTON)
    assert.ok(desk.right <= 1280 - BAG_GUTTER)
    assert.equal(anyOverlap([box(desk.left, desk.bottom, desk.width, 160)], chromeButtons(false, WIDE_CHROME)), false)
})

test('the desktop hint is centred between the controls and the switcher', function () {
    const hint = hintRect(1280)
    assert.equal(hint.leftInset, 176)
    assert.equal(hint.rightInset, 140)
    assert.equal(hint.maxWidth, HINT_MAX)
    assert.equal(hint.width, 640)
    const areaCenter = (176 + (1280 - 140)) / 2
    assert.ok(Math.abs((hint.left + hint.right) / 2 - areaCenter) < 1)
    assert.ok(hint.left > 16 + BUTTON)
    assert.ok(hint.right <= 1280 - 140)
})

test('dialogue stays readable and closes once the speaker is out of reach', function () {
    assert.equal(DIALOGUE_MS, 4000)
    assert.equal(DIALOGUE_PER_CHAR_MS, 60)
    assert.equal(dialogueMs(''), 4000)
    assert.equal(dialogueMs('Hi'), 4000 + 2 * 60)
    assert.equal(dialogueMs('x'.repeat(49)), 4000 + 49 * 60)
    const lina = 'The meadow is quiet. Nobody here swings first.'
    assert.equal(dialogueMs(lina), 4000 + lina.length * 60)
    // The old 6s cap would have closed this line early. There is no upper cap.
    assert.equal(dialogueMs('x'.repeat(34)), 4000 + 34 * 60)
    assert.ok(dialogueMs('x'.repeat(34)) > 6000)
    assert.equal(dialogueMs('x'.repeat(200)), 4000 + 200 * 60)
    assert.equal(dialogueCanClose(dialogueMs(lina) - 1, lina), false)
    assert.equal(dialogueCanClose(dialogueMs(lina), lina), true)
    assert.equal(dialogueCanClose(0, 'Hi'), false)
    assert.equal(speakerFar('', 'Lina'), false)
    assert.equal(speakerFar('Lina:peaceful:1', 'Lina'), false)
    assert.equal(speakerFar('Lina:peaceful:2 Bram:peaceful:9', 'Lina'), false)
    assert.equal(speakerFar('Lina:peaceful:4 Bram:peaceful:1', 'Lina'), true)
    assert.equal(speakerFar('Lina:peaceful:5 Lina:peaceful:2', 'Lina'), false)
    assert.equal(movedAway(0, 0, 3.9, 0), false)
    assert.equal(movedAway(1, 2, 1, 6), true)
    assert.equal(movedAway(0, 0, 2.9, 2.9), true)
})

test('dialogueRect clears the gutter, the Mic row, and the action grid', function () {
    for (const width of [360, 390, 430]) {
        const rect = dialogueRect(width, 844, true)
        assert.equal(rect.left, 12)
        assert.ok(rect.width > 0)
        assert.ok(rect.right <= width - BAG_GUTTER)
        assert.equal(rect.bottom, 240)
        assert.ok(rect.height >= TOUCH_MIN)
        assert.equal(anyOverlap([rect], phoneActions()), false)
        assert.equal(anyOverlap([rect], chromeButtons(true, WIDE_CHROME)), false)
    }
    const desk = dialogueRect(1280, 800, false)
    assert.ok(desk.width <= 640)
    assert.ok(desk.width > 0)
    assert.ok(desk.right <= 1280 - BAG_GUTTER)
    assert.equal(anyOverlap([desk], desktopActions()), false)
    assert.equal(anyOverlap([desk], chromeButtons(false, WIDE_CHROME)), false)
})

test('walking more than 4 m, or a far speaker, closes the dialogue panel', function () {
    assert.equal(panelOutOfReach(0, 0, 3.9, 0, 'Lina:peaceful:2', 'Lina'), false)
    assert.equal(panelOutOfReach(0, 0, 4, 0, 'Lina:peaceful:1', 'Lina'), true)
    assert.equal(panelOutOfReach(1, 2, 1, 2, 'Lina:peaceful:4 Bram:peaceful:1', 'Lina'), true)
    assert.equal(panelOutOfReach(1, 2, 1, 2, 'Lina:peaceful:5 Lina:peaceful:2', 'Lina'), false)
    assert.equal(panelOutOfReach(0, 0, 0, 0, '', 'Lina'), false)
})

test('the talk pill hides while a dialogue line is open and returns when it closes', function () {
    assert.equal(showTalkCue(false, 'Talk'), true)
    assert.equal(showTalkCue(false, 'Talk to Lina'), true)
    assert.equal(showTalkCue(true, 'Talk'), false)
    assert.equal(showTalkCue(true, 'Talk to Lina'), false)
    assert.equal(showTalkCue(true, 'Take Meadow blade'), true)
})

test('ground cover does not fade and tree canopies do', function () {
    assert.equal(shouldFadeKind('cover'), false)
    assert.equal(shouldFadeKind('tree'), true)
    assert.equal(shouldFadeKind('solid'), true)
})

test('the gear sheet stays above the phone chrome and keeps 44px actions', function () {
    const sheet = sheetRect(390, 844, true)
    assert.ok(sheet.bottom >= 240)
    assert.ok(sheet.right <= 390 - BAG_GUTTER)
    assert.ok(TOUCH_MIN >= 44)
    assert.equal(anyOverlap([sheet], chromeButtons(true, WIDE_CHROME)), false)
})

test('coarse touch targets and the disabled imagine button stay readable', function () {
    assert.ok(TOUCH_MIN >= 44)
    assert.equal(IMAGINE_DISABLED_OPACITY, 0.5)
    assert.equal(PHONE_PLACEHOLDER, 'Imagine a world…')
    assert.equal(NOTICE_MS, 3000)
})

test('space jumps once, and the camera pulls in without clipping the player', function () {
    assert.equal(jumpPressed({ code: 'Space', repeat: false, typing: false }), true)
    assert.equal(jumpPressed({ code: 'Space', repeat: true, typing: false }), false)
    assert.equal(jumpPressed({ code: 'Space', repeat: false, typing: true }), false)
    assert.equal(jumpPressed({ code: 'KeyW', repeat: false, typing: false }), false)

    const origin = { x: 0, y: 1.3, z: 0 }
    const desired = { x: 0, y: 4, z: 6 }
    const open = pullCamera(origin, desired, null)
    assert.equal(open.pulled, false)
    assert.ok(Math.abs(open.distance - Math.hypot(4 - 1.3, 6)) < 1e-6)

    const blocked = pullCamera(origin, desired, 3)
    assert.equal(blocked.pulled, true)
    assert.ok(Math.abs(blocked.distance - CAM_PULL_MIN) < 1e-6)
    assert.ok(blocked.distance >= 2.5)

    const mild = pullCamera(origin, desired, CAM_PULL_MIN + 1)
    assert.equal(mild.pulled, true)
    assert.ok(Math.abs(mild.distance - (CAM_PULL_MIN + 1 - 0.32)) < 1e-6)

    const tight = pullCamera(origin, desired, 0.4)
    assert.equal(tight.pulled, true)
    assert.ok(Math.abs(tight.distance - CAM_PULL_MIN) < 1e-6)
    assert.ok(tight.distance >= CAM_MIN)
    assert.ok(CAM_PULL_MIN >= 2.5)

    const tucked = pullCamera(origin, { x: 0, y: 1.8, z: 1.1 }, null)
    assert.equal(tucked.pulled, false)

    assert.equal(betweenCamera(2, 5), true)
    assert.equal(betweenCamera(5.2, 5), false)
    assert.equal(fadeOpacity(true), FADE_OPACITY)
    assert.equal(fadeOpacity(true, 1.2), 0.1)
    assert.equal(fadeOpacity(true, 1.5), FADE_OPACITY)
    assert.equal(fadeOpacity(true, 4), FADE_OPACITY)
    assert.ok(FADE_OPACITY <= 0.3)
    assert.ok(FADE_OPACITY >= 0.2)
    assert.equal(fadeOpacity(false), 1)

    const look = { x: 0, y: 1.3, z: 0 }
    const cam = { x: 0, y: 3, z: 6 }
    assert.equal(segmentHitsSphere(look, cam, { x: 0, y: 3.2, z: 3 }, 1.6), true)
    assert.equal(segmentHitsSphere(look, cam, { x: 8, y: 3, z: 0 }, 1.2), false)
})
