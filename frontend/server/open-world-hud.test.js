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
    DESKTOP_BUTTON,
    HINT_MAX,
    HP_HEIGHT,
    HP_WIDTH,
    IMAGINE_DISABLED_OPACITY,
    JOYSTICK_SIZE,
    NOTICE_MS,
    PHONE_BTN,
    PHONE_PLACEHOLDER,
    TOP_STRIP,
    TOUCH_MIN,
    TRACKER_HEIGHT,
    anyOverlap,
    bagRect,
    box,
    cardsSafeRect,
    coverageRatio,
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
    hpRect,
    joystickRect,
    panelOutOfReach,
    phoneActions,
    sheetRect,
    topStripRect,
    trackerRect,
    unionArea,
} = require('../src/cards/open-world/layout')

const WIDE_CHROME = [44, 48, 52]
const PHONE_CHROME = [40, 40, 40]

test('desktop micro-dock sits clear of Mic, Sound, Reload, and Cards', function () {
    const actions = desktopActions()
    assert.equal(actions[0].id, 'help')
    assert.equal(actions[0].left, 176)
    assert.equal(actions[0].bottom, 16)
    assert.equal(actions[0].width, DESKTOP_BUTTON)
    assert.equal(actions[1].left, 176 + DESKTOP_BUTTON + 8)
    assert.equal(actions[1].id, 'attack')
    assert.equal(actions[2].id, 'interact')
    assert.equal(actions[3].id, 'bag')
    assert.equal(actions[4].id, 'quests')
    assert.equal(anyOverlap(actions, chromeButtons(false, WIDE_CHROME)), false)
    const right = Math.max.apply(null, actions.map(action => action.right))
    assert.ok(right < 1280 - SWITCHER_INSET)
    const safe = cardsSafeRect(1280, 800, false)
    assert.equal(anyOverlap(actions, [safe]), false)
})

test('phone action row clears the joystick, chrome, and Cards safe area', function () {
    const actions = phoneActions()
    assert.equal(actions[0].id, 'attack')
    assert.equal(actions[1].id, 'interact')
    assert.equal(actions[2].id, 'jump')
    assert.equal(actions[0].width, PHONE_BTN)
    assert.ok(PHONE_BTN >= 44)
    assert.equal(actions[0].left, 118)
    assert.equal(actions[0].bottom, 28)
    const right = Math.max.apply(null, actions.map(action => action.right))
    assert.equal(right, 266)
    for (const width of [390, 412]) {
        assert.ok(right <= width - SWITCHER_INSET)
        assert.equal(anyOverlap(actions, chromeButtons(true, PHONE_CHROME)), false)
        assert.equal(anyOverlap(actions, [joystickRect()]), false)
        assert.equal(anyOverlap(chromeButtons(true, PHONE_CHROME), [joystickRect()]), false)
        assert.equal(anyOverlap(actions, [cardsSafeRect(width, 915, true)]), false)
        assert.equal(anyOverlap([joystickRect()], [cardsSafeRect(width, 915, true)]), false)
    }
    assert.equal(JOYSTICK_SIZE, 72)
    assert.ok(JOYSTICK_SIZE >= 72 && JOYSTICK_SIZE <= 80)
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
    assert.equal(desk.left, 16)
    assert.equal(desk.bottom, 68)
    assert.ok(desk.right <= 1280 - BAG_GUTTER)
    assert.equal(anyOverlap([box(desk.left, desk.bottom, desk.width, 160)], chromeButtons(false, WIDE_CHROME)), false)
})

test('the desktop hint is centred between the controls and the switcher', function () {
    const hint = hintRect(1280)
    assert.equal(hint.leftInset, 216)
    assert.equal(hint.rightInset, 140)
    assert.equal(hint.maxWidth, HINT_MAX)
    assert.equal(hint.width, 640)
    const areaCenter = (216 + (1280 - 140)) / 2
    assert.ok(Math.abs((hint.left + hint.right) / 2 - areaCenter) < 1)
    assert.ok(hint.right <= 1280 - 140)
})

test('collapsed HUD geometry stays slim and under the coverage budget', function () {
    assert.equal(TOP_STRIP, 36)
    assert.ok(TOP_STRIP <= 36)
    assert.equal(TRACKER_HEIGHT, 28)
    assert.equal(HP_WIDTH, 96)
    assert.ok(HP_HEIGHT >= 4 && HP_HEIGHT <= 6)
    const phoneStrip = topStripRect(412)
    assert.equal(phoneStrip.height, 36)
    const phoneTracker = trackerRect(412, true, 915)
    assert.ok(phoneTracker.width <= 180)
    assert.equal(phoneTracker.height, 28)
    assert.ok(phoneTracker.top >= 96)
    const deskTracker = trackerRect(1280, false, 800)
    assert.ok(deskTracker.width <= 210)
    const phoneIdle = [
        { left: phoneStrip.left, top: phoneStrip.top, right: phoneStrip.right, bottom: phoneStrip.top + phoneStrip.height },
        { left: phoneTracker.left, top: phoneTracker.top, right: phoneTracker.right, bottom: phoneTracker.top + phoneTracker.height },
        { left: 16, top: 915 - 16 - 72, right: 16 + 72, bottom: 915 - 16 },
        { left: 118, top: 915 - 28 - 44, right: 266, bottom: 915 - 28 },
        { left: 12, top: 915 - 100 - 44, right: 12 + 128, bottom: 915 - 100 },
    ]
    const phonePct = coverageRatio(phoneIdle, 412, 915)
    assert.ok(phonePct <= 0.15, 'phone idle coverage ' + phonePct)
    const deskStrip = topStripRect(1280)
    const deskIdle = [
        { left: deskStrip.left, top: deskStrip.top, right: deskStrip.right, bottom: deskStrip.top + deskStrip.height },
        { left: deskTracker.left, top: deskTracker.top, right: deskTracker.right, bottom: deskTracker.top + deskTracker.height },
        { left: 176, top: 800 - 16 - 40, right: 176 + 40, bottom: 800 - 16 },
    ]
    const deskPct = coverageRatio(deskIdle, 1280, 800)
    assert.ok(deskPct <= 0.10, 'desktop idle coverage ' + deskPct)
    assert.equal(unionArea([{ left: 0, top: 0, right: 10, bottom: 10 }, { left: 5, top: 0, right: 15, bottom: 10 }]), 150)
    const hp = hpRect()
    assert.equal(hp.width, 96)
    assert.equal(hp.height, HP_HEIGHT)
})

test('dialogue stays readable and closes once the speaker is out of reach', function () {
    assert.equal(DIALOGUE_MS, 4000)
    assert.equal(DIALOGUE_PER_CHAR_MS, 60)
    assert.equal(dialogueMs(''), 4000)
    assert.equal(dialogueMs('Hi'), 4000 + 2 * 60)
    assert.equal(dialogueMs('x'.repeat(49)), 4000 + 49 * 60)
    const lina = 'The meadow is quiet. Nobody here swings first.'
    assert.equal(dialogueMs(lina), 4000 + lina.length * 60)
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
        assert.equal(anyOverlap([rect], chromeButtons(true, PHONE_CHROME)), false)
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
    assert.equal(anyOverlap([sheet], chromeButtons(true, PHONE_CHROME)), false)
})

test('coarse touch targets and the disabled imagine button stay readable', function () {
    assert.ok(TOUCH_MIN >= 44)
    assert.equal(IMAGINE_DISABLED_OPACITY, 0.5)
    assert.equal(PHONE_PLACEHOLDER, 'Imagine a world…')
    assert.equal(NOTICE_MS, 3000)
    assert.equal(BUTTON, 48)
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
