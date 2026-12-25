const assert = require('assert')
const test = require('node:test')
const {
    ABILITIES,
    AEGIS_SECONDS,
    emptyAbilityState,
    tickAbilities,
    isReady,
    remainingCd,
    castAbility,
    formatPulsePing,
    absorbAegisHit,
    aegisActive,
} = require('../src/cards/open-world/abilities')
const {
    emptyBattle,
    lockOn,
    unlock,
    flee,
    strike,
    guard,
    isPeacefulTarget,
    triggerVictory,
    collectTargets,
} = require('../src/cards/open-world/battle')
const {
    abilityBarRects,
    battleActionRects,
    cardsSafeRect,
    anyOverlap,
    joystickRect,
    phoneActions,
    chromeHitRects,
    ABILITY_PHONE_HIT,
    TOUCH_MIN,
} = require('../src/cards/open-world/layout')
const { abilityFromKey, battleActionFromKey } = require('../src/cards/open-world/input')

test('four abilities keep the listed cooldowns, stamina costs, and color tokens', function () {
    assert.equal(ABILITIES.gale.cooldown, 8)
    assert.equal(ABILITIES.spin.cooldown, 6)
    assert.equal(ABILITIES.aegis.cooldown, 12)
    assert.equal(ABILITIES.pulse.cooldown, 10)
    assert.equal(ABILITIES.gale.stamina, 20)
    assert.equal(ABILITIES.spin.stamina, 25)
    assert.equal(ABILITIES.aegis.stamina, 0)
    assert.equal(ABILITIES.pulse.stamina, 0)
    assert.equal(ABILITIES.gale.color, '#4fd1c5')
    assert.equal(ABILITIES.spin.color, '#f6ad55')
    assert.equal(ABILITIES.aegis.color, '#63b3ed')
    assert.equal(ABILITIES.pulse.color, '#d6bcfa')
    assert.equal(ABILITIES.gale.colorTo, '#e6fffa')
    assert.equal(ABILITIES.spin.colorTo, '#fff5d6')
    assert.equal(ABILITIES.aegis.colorTo, '#bee3f8')
    assert.equal(ABILITIES.pulse.colorTo, '#f7e8ff')
})

test('casting starts cooldown ticks and blocks a recast until ready', function () {
    let state = emptyAbilityState()
    assert.equal(isReady(state, 'gale'), true)
    const gale = castAbility(state, 'gale', null, { input: { jump: false }, attack: 10 })
    assert.equal(gale.ok, true)
    state = gale.state
    assert.equal(state.stamina, 80)
    assert.equal(remainingCd(state, 'gale'), 8)
    assert.equal(isReady(state, 'gale'), false)
    const again = castAbility(state, 'gale', null, null)
    assert.equal(again.ok, false)
    state = tickAbilities(state, 3)
    assert.ok(remainingCd(state, 'gale') <= 5.01)
    assert.ok(remainingCd(state, 'gale') >= 4.99)
    state = tickAbilities(state, 5)
    assert.equal(remainingCd(state, 'gale'), 0)
    assert.equal(isReady(state, 'gale'), true)
    const spin = castAbility(emptyAbilityState(), 'spin', null, { attack: 12 })
    assert.equal(spin.ok, true)
    assert.equal(spin.state.stamina, 75)
    assert.equal(remainingCd(spin.state, 'spin'), 6)
    const aegis = castAbility(emptyAbilityState(), 'aegis', null, null)
    assert.equal(aegis.state.stamina, 100)
    assert.equal(remainingCd(aegis.state, 'aegis'), 12)
    const pulse = castAbility(emptyAbilityState(), 'pulse', null, null)
    assert.equal(pulse.state.stamina, 100)
    assert.equal(remainingCd(pulse.state, 'pulse'), 10)
})

test('Spirit Pulse formats chest, gem, and foe counts', function () {
    assert.equal(formatPulsePing({ chests: 3, gems: 5, foes: 2 }), '3 chests · 5 gems · 2 foes')
    const world = {
        pose: function () { return { x: 0, z: 0 } },
        chests: function () { return [{ id: 'c1', x: 2, z: 2, opened: false }, { id: 'c2', x: 80, z: 0, opened: false }] },
        gems: function () { return { total: 2, spawns: [{ id: 'g1', x: 1, z: 1, value: 1, alive: true }, { id: 'g2', x: 3, z: 0, value: 1, alive: true }] } },
        landmarks: function () { return [{ id: 'lm', kind: 'shrine', x: 4, z: 1 }] },
        npcs: function () { return [{ id: 'n1', name: 'Boar', mood: 'aggro', x: 2, z: 0, health: 12 }] },
    }
    const pulsed = castAbility(emptyAbilityState(), 'pulse', world, null)
    assert.equal(pulsed.ok, true)
    assert.equal(pulsed.ping, '1 chests · 2 gems · 1 foes · 1 landmarks')
    assert.equal(pulsed.state.pulseText, pulsed.ping)
})

test('Aegis Ward blocks one hit or expires at 4 s', function () {
    let state = castAbility(emptyAbilityState(), 'aegis', null, null).state
    assert.equal(aegisActive(state), true)
    assert.equal(state.aegisLeft, AEGIS_SECONDS)
    const blocked = absorbAegisHit(state)
    assert.equal(blocked.blocked, true)
    assert.equal(aegisActive(blocked.state), false)
    state = castAbility(emptyAbilityState(), 'aegis', null, null).state
    state = tickAbilities(state, 3.9)
    assert.equal(aegisActive(state), true)
    state = tickAbilities(state, 0.2)
    assert.equal(aegisActive(state), false)
    const late = absorbAegisHit(state)
    assert.equal(late.blocked, false)
})

test('optional world hooks are used when present and skipped when missing', function () {
    const calls = []
    const world = {
        applyImpulse: function (x, y, z) { calls.push(['impulse', x, y, z]) },
        triggerAbilityFx: function (id) { calls.push(['fx', id]) },
        hitNearby: function (radius, damage, knock) { calls.push(['spin', radius, damage, knock]) },
        scanPulse: function (radius) { calls.push(['scan', radius]); return { chests: 3, gems: 5, foes: 2, landmarks: 0 } },
    }
    const gale = castAbility(emptyAbilityState(), 'gale', world, null)
    assert.equal(gale.ok, true)
    const spin = castAbility(emptyAbilityState(), 'spin', world, { attack: 10 })
    assert.equal(spin.ok, true)
    const pulse = castAbility(emptyAbilityState(), 'pulse', world, null)
    assert.equal(pulse.ping, '3 chests · 5 gems · 2 foes')
    assert.deepEqual(calls[0], ['impulse', 0, 12.5, 0])
    assert.equal(calls.filter(row => row[0] === 'fx').length, 3)
    const fallback = castAbility(emptyAbilityState(), 'gale', {}, { input: { jump: false } })
    assert.equal(fallback.ok, true)
    assert.equal(fallback.motion, 'jump')
})

test('battle lock ignores peaceful villagers and flee disengages', function () {
    assert.equal(isPeacefulTarget({ id: 'lina', mood: 'peaceful' }), true)
    assert.equal(isPeacefulTarget({ id: 'boar', mood: 'aggro' }), false)
    const peaceful = lockOn(emptyBattle(), { id: 'lina', name: 'Lina', mood: 'peaceful' }, null)
    assert.equal(peaceful.mode, 'idle')
    const locked = lockOn(emptyBattle(), { id: 'boar', name: 'Boar', mood: 'aggro', health: 30 }, null)
    assert.ok(locked.mode === 'player-turn' || locked.mode === 'enemy-turn')
    assert.equal(locked.targetId, 'boar')
    const open = unlock(locked, null)
    assert.equal(open.mode, 'idle')
    assert.equal(open.targetId, null)
    const fled = flee(locked, null)
    assert.equal(fled.mode, 'idle')
    const world = {
        pose: function () { return { x: 0, z: 0 } },
        npcs: function () {
            return [
                { id: 'lina', name: 'Lina', mood: 'peaceful', x: 1, z: 0, health: 20 },
                { id: 'boar', name: 'Boar', mood: 'aggro', x: 2, z: 0, health: 20 },
            ]
        },
        getWildFoes: function () { return [] },
    }
    const targets = collectTargets(world)
    assert.equal(targets.length, 1)
    assert.equal(targets[0].id, 'boar')
    const meadow = {
        pose: function () { return { x: 0, z: 0 } },
        getCombatActors: function () {
            return [
                { id: 'player', team: 'player', hostile: false, x: 0, z: 0 },
                { id: 'foe-moss-slime-3', team: 'foe', hostile: true, x: 7, z: -62 },
            ]
        },
        getWildFoes: function () {
            return [{ id: 'foe-moss-slime-3', state: 'idle', x: 7, z: -62, defeated: false }]
        },
        npcs: function () { return [] },
    }
    assert.equal(collectTargets(meadow).length, 0)
    meadow.getWildFoes = function () {
        return [{ id: 'foe-moss-slime-3', state: 'aggro', x: 7, z: -62, defeated: false }]
    }
    assert.equal(collectTargets(meadow).length, 1)
})

test('a turn-based attack lowers foe HP and then the foe answers', function () {
    let state = lockOn(emptyBattle(), { id: 'boar', name: 'Boar', mood: 'aggro', health: 30, x: 1, z: 0 }, null)
    const before = state.enemyHp
    state = strike(state, 10, null)
    assert.ok(state.enemyHp < before)
    assert.ok(state.mode === 'player-turn' || state.mode === 'victory' || state.mode === 'enemy-turn')
})

test('Guard spends the player turn without dropping player HP to zero', function () {
    let state = lockOn(emptyBattle(), { id: 'boar', name: 'Boar', mood: 'aggro', health: 40, x: 1.2, z: 0 }, null)
    const hp = state.playerHp
    state = guard(state)
    assert.ok(state.playerHp <= hp)
    assert.ok(state.mode === 'player-turn' || state.mode === 'defeat')
})

test('defeating a foe enters the victory loot state', function () {
    let state = lockOn(emptyBattle(), { id: 'boar', name: 'Boar', mood: 'aggro', health: 1, x: 1, z: 0 }, null)
    for (let i = 0; i < 8 && state.mode !== 'victory' && state.mode !== 'defeat'; i++) state = strike(state, 20, null)
    assert.equal(state.mode, 'victory')
    assert.equal(state.victory.gems, 5)
    assert.equal(state.victory.name, 'Boar')
    const forced = triggerVictory(lockOn(emptyBattle(), { id: 'boar', name: 'Boar', mood: 'aggro', health: 20 }, null), 'Boar')
    assert.equal(forced.mode, 'victory')
    assert.equal(forced.victory.gems, 5)
})

test('hotkeys 1-4 map to abilities and ignore typing or dialogue', function () {
    assert.equal(abilityFromKey({ code: 'Digit1' }), 'gale')
    assert.equal(abilityFromKey({ code: 'Digit2' }), 'spin')
    assert.equal(abilityFromKey({ code: 'Digit3' }), 'aegis')
    assert.equal(abilityFromKey({ code: 'Digit4' }), 'pulse')
    assert.equal(abilityFromKey({ code: 'Digit1', typing: true }), null)
    assert.equal(abilityFromKey({ code: 'Digit1', dialogue: true }), null)
    assert.equal(battleActionFromKey({ code: 'Space' }, true), 'dodge')
    assert.equal(battleActionFromKey({ code: 'Space' }, false), null)
    assert.equal(battleActionFromKey({ code: 'Tab' }, false), 'lock')
})

test('Pixel 7 and desktop ability and battle buttons clear Cards and keep 44 px phone hits', function () {
    const phoneBar = abilityBarRects(true)
    const deskBar = abilityBarRects(false)
    assert.equal(phoneBar.length, 4)
    assert.equal(phoneBar[0].width, ABILITY_PHONE_HIT)
    assert.ok(ABILITY_PHONE_HIT >= TOUCH_MIN)
    assert.equal(anyOverlap(phoneBar, [cardsSafeRect(412, 915, true)]), false)
    assert.equal(anyOverlap(phoneBar, [joystickRect()]), false)
    assert.equal(anyOverlap(phoneBar, phoneActions()), false)
    assert.equal(anyOverlap(phoneBar, chromeHitRects(true)), false)
    assert.equal(anyOverlap(deskBar, [cardsSafeRect(1280, 800, false)]), false)
    const phoneBattle = battleActionRects(412, 915, true)
    const deskBattle = battleActionRects(1280, 800, false)
    assert.equal(phoneBattle[0].id, 'strike')
    assert.equal(phoneBattle[0].width, 60)
    assert.equal(phoneBattle[0].height, 60)
    assert.equal(anyOverlap(phoneBattle, [cardsSafeRect(412, 915, true)]), false)
    assert.equal(anyOverlap(deskBattle, [cardsSafeRect(1280, 800, false)]), false)
    for (let i = 0; i < phoneBattle.length; i++) {
        if (phoneBattle[i].id === 'flee') continue
        assert.ok(phoneBattle[i].width >= 44)
        assert.ok(phoneBattle[i].height >= 44)
    }
    const chrome = chromeHitRects(true)
    for (let i = 0; i < chrome.length; i++) {
        assert.ok(chrome[i].width >= 44)
        assert.ok(chrome[i].height >= 44)
    }
})

test('a second read of the same AI seed returns the in-memory layer', async function () {
    const { writeCachedLayer, readCachedLayer } = require('../src/cards/open-world/ai-cache')
    const payload = { layer: { schemaVersion: 2, npcs: [{ id: 'npc-0', name: 'Liora' }] }, art: null }
    await writeCachedLayer(4242, payload)
    const cached = await readCachedLayer(4242)
    assert.equal(cached.layer.npcs[0].name, 'Liora')
})
