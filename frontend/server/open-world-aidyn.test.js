const assert = require('assert')
const test = require('node:test')
const {
    AIDYN_SPELLS,
    computeMaxHp,
    createCombatant,
    applyDamage,
    applyHealing,
    spendStamina,
    computeMoveRadius,
    computeTurnOrder,
    computeBackstabBonus,
    computeHighGroundBonus,
    computeRangedCover,
    resolveAttack,
    resolveSpell,
    resolvePotion,
    spendXpOnStat,
    trainCost,
    createBattleState,
    stepTurn,
    isPeacefulTarget,
    chestReward,
} = require('../src/cards/open-world/aidyn-combat')
const {
    normalizeOpenedChests,
    mergeCollectedWithChests,
    chestAlreadyOpen,
} = require('../src/cards/open-world/save-progress')
const { lockOn, emptyBattle } = require('../src/cards/open-world/battle')

test('Aidyn HP is END + STA + level with no separate MP pool', function () {
    const caps = computeMaxHp({ level: 3, STA: 10, END: 14 })
    assert.equal(caps.maxBonusHp, 3)
    assert.equal(caps.maxStamina, 10)
    assert.equal(caps.maxEndurance, 14)
    assert.equal(caps.maxTotalHp, 27)
    const hero = createCombatant({ level: 3, STA: 10, END: 14 })
    assert.equal(hero.bonusHp, 3)
    assert.equal(hero.stamina, 10)
    assert.equal(hero.endurance, 14)
})

test('damage drains level bonus, then stamina, then endurance', function () {
    const hero = createCombatant({ level: 2, STA: 5, END: 8 })
    const first = applyDamage(hero, 3)
    assert.deepEqual(first.order, ['bonusHp', 'stamina'])
    assert.equal(first.unit.bonusHp, 0)
    assert.equal(first.unit.stamina, 4)
    assert.equal(first.unit.endurance, 8)
    const second = applyDamage(first.unit, 6)
    assert.deepEqual(second.order, ['stamina', 'endurance'])
    assert.equal(second.unit.stamina, 0)
    assert.equal(second.unit.endurance, 6)
    const down = applyDamage(second.unit, 6)
    assert.equal(down.unit.endurance, 0)
    assert.equal(down.defeated, true)
})

test('healing restores endurance, then stamina, then level bonus', function () {
    let hero = createCombatant({ level: 2, STA: 5, END: 8 })
    hero = applyDamage(hero, 12).unit
    assert.equal(hero.endurance, 3)
    const healed = applyHealing(hero, 11)
    assert.deepEqual(healed.order, ['endurance', 'stamina', 'bonusHp'])
    assert.equal(healed.unit.endurance, 8)
    assert.equal(healed.unit.stamina, 5)
    assert.equal(healed.unit.bonusHp, 1)
})

test('spells spend stamina HP and disable at zero stamina', function () {
    assert.equal(AIDYN_SPELLS.fireball.staminaCost, 6)
    assert.equal(AIDYN_SPELLS.lightning.staminaCost, 7)
    assert.equal(AIDYN_SPELLS['air-shield'].staminaCost, 5)
    assert.equal(AIDYN_SPELLS.weakness.staminaCost, 4)
    assert.equal(AIDYN_SPELLS.haste.staminaCost, 5)
    assert.equal(AIDYN_SPELLS['sense-aura'].staminaCost, 3)
    assert.equal(AIDYN_SPELLS.heal.staminaCost, 4)
    const caster = createCombatant({ STA: 6, INT: 10 })
    const foe = createCombatant({ id: 'foe', side: 'foe', END: 20, WIL: 4 })
    const cast = resolveSpell(caster, foe, 'fireball')
    assert.equal(cast.ok, true)
    assert.equal(cast.caster.stamina, 0)
    assert.ok(cast.damage >= 1)
    const blocked = resolveSpell(cast.caster, cast.target, 'heal')
    assert.equal(blocked.ok, false)
    assert.equal(blocked.reason, 'stamina')
    const empty = spendStamina(createCombatant({ STA: 4, stamina: 0 }), 3)
    assert.equal(empty.ok, false)
})

test('DEX sets turn order and the movement pylon shrinks in close combat', function () {
    const slow = createCombatant({ id: 'slow', DEX: 4 })
    const fast = createCombatant({ id: 'fast', DEX: 12 })
    assert.deepEqual(computeTurnOrder([slow, fast]), ['fast', 'slow'])
    const open = computeMoveRadius(createCombatant({ DEX: 10, armor: 'light' }), false)
    const heavy = computeMoveRadius(createCombatant({ DEX: 10, armor: 'heavy' }), false)
    assert.ok(open > heavy)
    assert.ok(open >= 2.2 && open <= 12)
    assert.equal(computeMoveRadius(createCombatant({ DEX: 10 }), true), 2.4)
})

test('backstab ignores shield, stealth scales it, and high ground plus cover modify shots', function () {
    const attacker = createCombatant({ id: 'p', x: 0, z: -1, facing: 0, STR: 10, DEX: 10, skills: { stealth: 2, sword: 2 } })
    const target = createCombatant({ id: 'f', side: 'foe', x: 0, z: 0, facing: 0, END: 20, skills: { shield: 3 } })
    const back = computeBackstabBonus(attacker, target)
    assert.equal(back.backstab, true)
    assert.equal(back.ignoreShield, true)
    assert.ok(back.damageMult > 1.25)
    const front = createCombatant({ id: 'p2', x: 0, z: 1, facing: Math.PI })
    assert.equal(computeBackstabBonus(front, target).backstab, false)
    const high = computeHighGroundBonus({ y: 2 }, { y: 1 })
    assert.equal(high.highGround, true)
    assert.equal(high.accuracy, 0.12)
    assert.equal(high.damageMult, 1.15)
    const cover = computeRangedCover(true, true)
    assert.equal(cover.hitMult, 0.75)
    assert.equal(cover.damageMult, 0.8)
    const shot = resolveAttack(
        createCombatant({ id: 'bow', weapon: 'bow', x: 0, z: 0, DEX: 12, STR: 8 }),
        createCombatant({ id: 'far', side: 'foe', x: 0, z: 6, END: 16 }),
        { ranged: true, hasCover: true, roll: 0.1 }
    )
    assert.ok(shot.badges.indexOf('Cover') >= 0)
})

test('armor weight raises defense and potions follow Aidyn heal rules', function () {
    const light = createCombatant({ armor: 'light' })
    const heavy = createCombatant({ armor: 'heavy' })
    assert.ok(heavy.defense > light.defense)
    let hurt = applyDamage(createCombatant({ level: 1, STA: 8, END: 10 }), 12).unit
    const potion = resolvePotion(hurt, 'healing-potion')
    assert.equal(potion.ok, true)
    assert.ok(potion.order[0] === 'endurance')
    const tonic = resolvePotion(createCombatant({ STA: 8, stamina: 2 }), 'stamina-tonic')
    assert.ok(tonic.unit.stamina > 2)
})

test('XP training cost rises with rank', function () {
    assert.equal(trainCost(4, 0), 4)
    assert.equal(trainCost(4, 1), 8)
    assert.equal(trainCost(4, 2), 12)
    const hero = createCombatant({ xp: 40, STR: 8 })
    const trained = spendXpOnStat(hero, 'STR')
    assert.equal(trained.ok, true)
    assert.equal(trained.cost, 36)
    assert.equal(trained.unit.STR, 9)
    const poor = spendXpOnStat(createCombatant({ xp: 3, STR: 8 }), 'STR')
    assert.equal(poor.ok, false)
    const skilled = spendXpOnStat(createCombatant({ xp: 3, skills: { sword: 0 } }), 'sword')
    assert.equal(skilled.ok, true)
    assert.equal(skilled.cost, 3)
})

test('chest loot is deterministic, cannot double-open, and survives save merge', function () {
    const first = chestReward('chest-meadow-1')
    const again = chestReward('chest-meadow-1')
    assert.deepEqual(first, again)
    assert.ok(first.gems >= 3)
    assert.ok(first.item === 'healing-potion' || first.item === 'stamina-tonic')
    assert.equal(chestAlreadyOpen([], [], 'chest-meadow-1'), false)
    assert.equal(chestAlreadyOpen(['chest-meadow-1'], [], 'chest-meadow-1'), true)
    const saved = mergeCollectedWithChests(['gem-1'], ['chest-meadow-1', 'chest-meadow-1'])
    assert.deepEqual(normalizeOpenedChests(['chest-meadow-1', 'chest-meadow-1', 4]), ['chest-meadow-1'])
    assert.ok(saved.indexOf('chest-meadow-1') >= 0)
    assert.ok(saved.indexOf('gem-1') >= 0)
})

test('movement ring stays centered on the turn start and spells name their target', function () {
    const battle = createBattleState({ x: 4, z: 5, DEX: 12 }, [{ id: 'boar', name: 'Boar', x: 5, z: 5, DEX: 3, END: 12 }])
    const startX = battle.ringCenter.x
    const moved = stepTurn(battle, { type: 'move', x: 40, z: 40 })
    assert.equal(moved.ringCenter.x, startX)
    assert.ok(Math.hypot(moved.player.x - startX, moved.player.z - battle.ringCenter.z) <= moved.ringRadius + 0.001)
    assert.equal(AIDYN_SPELLS.fireball.kind, 'damage')
    assert.equal(AIDYN_SPELLS.heal.kind, 'heal')
    const { lockOn, cycleTarget, selectTarget } = require('../src/cards/open-world/battle')
    const calls = []
    const world = {
        pose: function () { return { x: 4, z: 5, yaw: 0 } },
        setCombatMode: function (on, detail) { calls.push({ on: on, detail: detail }) },
        setBattleFocus: function () {},
    }
    const locked = lockOn(null, { id: 'boar', name: 'Boar', health: 12, x: 5, z: 5, mood: 'aggro', hostile: true }, world)
    assert.equal(calls[0].on, true)
    assert.equal(calls[0].detail.ringCenter.x, locked.aidyn.ringCenter.x)
    assert.equal(calls[0].detail.ringRadius, locked.aidyn.ringRadius)
    const aimed = selectTarget(locked, 'boar', 'ranged')
    assert.equal(aimed.aidyn.targetMode, 'ranged')
    assert.equal(cycleTarget(aimed).targetId, 'boar')
})

test('combat stays E-rated and peaceful villagers are not valid lock targets', function () {
    assert.equal(isPeacefulTarget({ id: 'lina', mood: 'peaceful' }), true)
    assert.equal(isPeacefulTarget({ id: 'boar', mood: 'aggro' }), false)
    const refused = lockOn(emptyBattle(), { id: 'lina', name: 'Lina', mood: 'peaceful' }, null)
    assert.equal(refused.mode, 'idle')
    const battle = createBattleState({ DEX: 12 }, [{ id: 'boar', name: 'Boar', DEX: 4, END: 4, x: 1, z: 0 }])
    const hit = stepTurn(battle, { type: 'attack', roll: 0.05 })
    const text = (hit.pops || []).map(pop => pop.text).join(' ')
    assert.equal(/blood|gore|dismember/i.test(text), false)
    assert.ok(text.indexOf('BONK') >= 0 || text.indexOf('KNOCKED') >= 0 || hit.mode === 'victory' || hit.foes[0].endurance < 4)
})

test('enemy AI deals 0 damage during player-turn and after victory', function () {
    const battleApi = require('../src/cards/open-world/battle')
    let battle = createBattleState({ DEX: 14, END: 12, STA: 10 }, [{ id: 'foe-ruin-construct-1', name: 'Ruin construct', DEX: 4, END: 18, STA: 6, x: 1.2, z: 0 }])
    assert.equal(battle.mode, 'player-turn')
    const hp = battle.player.endurance + battle.player.stamina + battle.player.bonusHp
    const cheated = stepTurn(battle, { type: 'ai' })
    assert.equal(cheated.mode, 'player-turn')
    assert.equal(cheated.player.endurance + cheated.player.stamina + cheated.player.bonusHp, hp)
    const snap = battleApi.snapshot(battle)
    const blocked = battleApi.act(snap, { type: 'ai' }, null)
    assert.equal(blocked.playerHp, snap.playerHp)
    const won = battleApi.triggerVictory(snap, 'Ruin construct')
    assert.equal(won.mode, 'victory')
    const afterVictory = battleApi.act(won, { type: 'ai' }, null)
    assert.equal(afterVictory.mode, 'victory')
    assert.equal(afterVictory.playerHp, won.playerHp)
    const closed = battleApi.dismissVictory(won)
    assert.equal(closed.mode, 'idle')
    const idleAi = stepTurn(won.aidyn, { type: 'ai' })
    assert.equal(idleAi.mode, 'victory')
    assert.equal(idleAi.player.endurance, won.aidyn.player.endurance)
})

test('turn-order strip uses You and foe display names, never raw foe ids', function () {
    const battleApi = require('../src/cards/open-world/battle')
    const locked = battleApi.lockOn(battleApi.emptyBattle(), {
        id: 'foe-ruin-construct-1',
        name: 'Ruin construct',
        hp: 18,
        x: 2,
        z: 0,
        mood: 'aggro',
        hostile: true,
    }, { pose: function () { return { x: 0, z: 0, yaw: 0 } } })
    const labels = locked.turnOrder || []
    assert.ok(labels.indexOf('You') >= 0)
    assert.ok(labels.indexOf('Ruin Construct') >= 0)
    assert.equal(labels.join(' ').indexOf('foe-'), -1)
    assert.equal(locked.aidyn.order.indexOf('foe-ruin-construct-1') >= 0, true)
})

test('world.ts wires Aidyn vfx pylons, tactical cues, melee flash, and all 7 spell triggers', function () {
    const fs = require('fs')
    const path = require('path')
    const world = fs.readFileSync(path.join(__dirname, '../src/cards/open-world/world.ts'), 'utf8')
    for (const token of [
        'setMovementPylons',
        'setTacticalCues',
        'setMeleeRangeFlash',
        'triggerFireball',
        'triggerLightning',
        'triggerAirShield',
        'triggerWeakness',
        'triggerHaste',
        'triggerSenseAura',
        'triggerHeal',
        'createVfxSystem',
    ]) {
        assert.ok(world.indexOf(token) >= 0, 'world.ts missing ' + token)
    }
    const overlay = fs.readFileSync(path.join(__dirname, '../src/cards/open-world/BattleOverlay.tsx'), 'utf8')
    assert.ok(overlay.indexOf('data-victory-continue') >= 0)
    assert.ok(overlay.indexOf('Continue') >= 0)
    assert.ok(overlay.indexOf("mode !== 'victory'") >= 0)
})
