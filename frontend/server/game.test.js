const assert = require('assert')
const test = require('node:test')
const { mulberry32 } = require('../src/cards/open-world/rng')
const {
    addItem,
    calmAll,
    countItem,
    emptyBag,
    emptyLoadout,
    equip,
    hitNpc,
    homeMood,
    offlineNotice,
    removeItem,
    spawnNpc,
    statTotals,
    stepNpc,
    strikeDamage,
    consumeItem,
    unequip,
    nearestStrike,
    gearBonus,
    weaponEquipped,
    catalogFrom,
    baseStats,
} = require('../src/cards/open-world/game')
const { collectGem, emptyWallet } = require('../src/cards/open-world/gems')
const { applyEvent, initRelations } = require('../src/cards/open-world/relations')
const {
    acceptGenerated,
    practiceWorlds,
    sanitizeWorld,
    seededWorld,
} = require('../src/cards/open-world/spec')

const zero = { attack: 0, defense: 0, speed: 0, hp: 0 }
const base = { attack: 12, defense: 0, speed: 0, hp: 100 }

function berry(id, stack) {
    return { id: id || 'berry', name: 'Berry', kind: 'item', stack: stack || 8, stats: { attack: 0, defense: 0, speed: 0, hp: 8 } }
}

function gear(id, slot, stats) {
    return {
        id,
        name: id,
        kind: 'equipable',
        slot,
        stack: 1,
        stats: Object.assign({}, zero, stats || {}),
    }
}

test('people start peaceful or neutral and never swing until they are hit', function () {
    const calm = spawnNpc({ id: 'lina', temperament: 'calm', mood: 'aggro', x: 1, z: 0 })
    const wary = spawnNpc({ id: 'pip', temperament: 'wary', x: 2, z: 0 })
    assert.equal(homeMood('calm'), 'peaceful')
    assert.equal(homeMood('loyal'), 'peaceful')
    assert.equal(homeMood('wary'), 'neutral')
    assert.equal(homeMood('pack'), 'neutral')
    assert.equal(calm.mood, 'peaceful')
    assert.equal(wary.mood, 'neutral')

    let state = calm
    for (let t = 0; t < 20; t += 0.5) {
        const before = Object.assign({}, state)
        const stepped = stepNpc(state, 0.5, { x: 0, z: 0 })
        assert.deepEqual(state, before)
        state = stepped.npc
        assert.equal(stepped.wantsAttack, false)
        assert.equal(stepped.wantsRanged, false)
        assert.equal(stepped.wantsChase, false)
        assert.ok(state.mood === 'peaceful' || state.mood === 'neutral')
    }
})

test('a hit provokes only that person, then they fight, and distance cools them off', function () {
    const player = { x: 0, z: 0 }
    let alone = [
        spawnNpc({ id: 'lina', temperament: 'calm', group: 'lina', x: 1, z: 0 }),
        spawnNpc({ id: 'bram', temperament: 'loyal', group: 'grove', x: 1.2, z: 0 }),
    ]
    const before = alone.map(npc => Object.assign({}, npc))
    alone = hitNpc(alone, 'lina')
    assert.deepEqual(before[1], alone[1])
    assert.equal(alone[0].mood, 'provoked')
    assert.equal(alone[1].mood, 'peaceful')
    assert.equal(stepNpc(alone[0], 0.1, player).wantsAttack, false)

    let fought = stepNpc(alone[0], 1, player)
    assert.equal(fought.npc.mood, 'aggro')
    assert.equal(fought.wantsAttack, true)
    fought = stepNpc(fought.npc, 0.1, player)
    assert.equal(fought.npc.mood, 'aggro')

    let cooled = fought.npc
    let guard = 0
    while (cooled.mood === 'aggro' && guard < 20) {
        cooled = stepNpc(cooled, 0.5, { x: 40, z: 0 }).npc
        guard += 1
    }
    assert.equal(cooled.mood, 'peaceful')
    assert.ok(guard < 20)

    let staying = stepNpc(alone[0], 1, player).npc
    for (let i = 0; i < 16; i++) staying = stepNpc(staying, 0.5, player).npc
    assert.equal(staying.mood, 'aggro')

    const downed = Object.assign({}, spawnNpc({ id: 'nap', temperament: 'calm', x: 1, z: 0 }), { down: true })
    const slept = stepNpc(downed, 1, player)
    assert.equal(slept.wantsAttack, false)
    assert.equal(slept.npc.mood, 'peaceful')
})

test('loyal and pack tempers pull nearby groupmates, and wary people stay angry longer', function () {
    function pull(temperament, allyX, allyGroup) {
        const npcs = hitNpc([
            spawnNpc({ id: 'a', temperament, group: 'grove', x: 0, z: 0 }),
            spawnNpc({ id: 'b', temperament: 'calm', group: allyGroup || 'grove', x: allyX, z: 0 }),
        ], 'a')
        return npcs[1].mood
    }
    assert.equal(pull('calm', 2), 'peaceful')
    assert.equal(pull('loyal', 6), 'provoked')
    assert.equal(pull('loyal', 10), 'peaceful')
    assert.equal(pull('loyal', 2, 'road'), 'peaceful')
    assert.equal(pull('pack', 10), 'provoked')
    assert.equal(pull('pack', 16), 'peaceful')

    const downAlly = Object.assign({}, spawnNpc({ id: 'b', temperament: 'calm', group: 'grove', x: 2, z: 0 }), { down: true })
    const after = hitNpc([
        spawnNpc({ id: 'a', temperament: 'loyal', group: 'grove', x: 0, z: 0 }),
        downAlly,
    ], 'a')
    assert.equal(after[1].down, true)
    assert.equal(after[1].mood, 'peaceful')

    function moodAfter(temperament, seconds) {
        let npc = spawnNpc({ id: 'a', temperament, x: 0, z: 0 })
        npc = hitNpc([npc], 'a')[0]
        npc = stepNpc(npc, 1, { x: 0, z: 0 }).npc
        assert.equal(npc.mood, 'aggro')
        const steps = Math.round(seconds / 0.5)
        for (let i = 0; i < steps; i++) npc = stepNpc(npc, 0.5, { x: 30, z: 0 }).npc
        return npc.mood
    }
    assert.equal(moodAfter('calm', 4), 'peaceful')
    assert.equal(moodAfter('wary', 4), 'aggro')
    assert.equal(moodAfter('wary', 6.5), 'neutral')

    let aggro = spawnNpc({ id: 'a', temperament: 'calm', x: 1, z: 0 })
    aggro = hitNpc([aggro], 'a')[0]
    aggro = stepNpc(aggro, 1, { x: 0, z: 0 }).npc
    aggro = hitNpc([aggro], 'a')[0]
    assert.equal(aggro.mood, 'aggro')

    const ranged = spawnNpc({ id: 'pip', temperament: 'wary', fight: 'ranged', x: 5, z: 0 })
    let state = hitNpc([ranged], 'pip')[0]
    state = stepNpc(state, 1, { x: 0, z: 0 }).npc
    const shot = stepNpc(state, 0.1, { x: 0, z: 0 })
    assert.equal(shot.wantsAttack, false)
    assert.equal(shot.wantsRanged, true)

    const calmed = calmAll([state])
    assert.equal(calmed[0].mood, 'neutral')
    assert.equal(calmed[0].provoke, 0)
})

test('the bag stacks, removes, and refuses a seventeenth pile', function () {
    const food = berry('berry', 3)
    const start = emptyBag()
    const first = addItem(start, food, 2)
    assert.equal(start.stacks.length, 0)
    assert.equal(first.added, 2)
    assert.equal(first.leftover, 0)
    assert.equal(first.bag.stacks[0].qty, 2)

    const second = addItem(first.bag, food, 3)
    assert.equal(second.added, 3)
    assert.equal(second.leftover, 0)
    assert.equal(second.bag.stacks[0].qty, 3)
    assert.equal(second.bag.stacks[1].qty, 2)
    assert.equal(countItem(second.bag, 'berry'), 5)

    const removed = removeItem(second.bag, 'berry', 4)
    assert.equal(removed.removed, 4)
    assert.equal(countItem(removed.bag, 'berry'), 1)
    const missing = removeItem(removed.bag, 'nope', 2)
    assert.equal(missing.removed, 0)
    assert.equal(countItem(missing.bag, 'berry'), 1)

    const sword = gear('oak', 'weapon', { attack: 4 })
    let piles = emptyBag()
    piles = addItem(piles, sword, 1).bag
    piles = addItem(piles, sword, 1).bag
    assert.equal(piles.stacks.length, 2)
    assert.equal(piles.stacks[0].qty, 1)

    let full = emptyBag()
    for (let i = 0; i < 16; i++) full = addItem(full, berry('b' + i, 1), 1).bag
    const overflow = addItem(full, berry('extra', 1), 1)
    assert.equal(overflow.added, 0)
    assert.equal(overflow.leftover, 1)
    assert.equal(overflow.bag.stacks.length, 16)
})

test('equip respects slots, swaps the old piece, and totals the stats', function () {
    const sword = gear('oak', 'weapon', { attack: 4 })
    const axe = gear('axe', 'weapon', { attack: 6 })
    const cap = gear('cap', 'head', { defense: 3, speed: 1, hp: 5 })
    const jet = gear('jet', 'jetpack', { attack: 9 })
    const food = berry()
    const catalog = { oak: sword, axe, cap, jet, berry: food }

    let bag = emptyBag()
    bag = addItem(bag, sword, 1).bag
    bag = addItem(bag, axe, 1).bag
    bag = addItem(bag, cap, 1).bag
    bag = addItem(bag, food, 2).bag
    let load = emptyLoadout()

    const wrong = equip(bag, load, catalog, 'jet')
    assert.equal(wrong.ok, false)
    assert.equal(wrong.loadout.weapon, null)
    const eaten = equip(bag, load, catalog, 'berry')
    assert.equal(eaten.ok, false)
    const absent = equip(bag, load, catalog, 'missing')
    assert.equal(absent.ok, false)

    let worn = equip(bag, load, catalog, 'oak')
    assert.equal(worn.ok, true)
    assert.equal(worn.loadout.weapon, 'oak')
    assert.equal(countItem(worn.bag, 'oak'), 0)
    worn = equip(worn.bag, worn.loadout, catalog, 'cap')
    assert.equal(worn.loadout.head, 'cap')
    let totals = statTotals(base, worn.loadout, catalog)
    assert.equal(totals.attack, 16)
    assert.equal(totals.defense, 3)
    assert.equal(totals.speed, 1)
    assert.equal(totals.hp, 105)

    worn = equip(worn.bag, worn.loadout, catalog, 'axe')
    assert.equal(worn.ok, true)
    assert.equal(worn.loadout.weapon, 'axe')
    assert.equal(countItem(worn.bag, 'oak'), 1)
    assert.equal(countItem(worn.bag, 'axe'), 0)
    assert.equal(statTotals(base, worn.loadout, catalog).attack, 18)

    const bare = unequip(worn.bag, worn.loadout, catalog, 'weapon')
    assert.equal(bare.ok, true)
    assert.equal(bare.loadout.weapon, null)
    assert.equal(countItem(bare.bag, 'axe'), 1)
    assert.equal(statTotals(base, bare.loadout, catalog).attack, 12)
    assert.equal(unequip(emptyBag(), emptyLoadout(), catalog, 'head').ok, false)

    const huge = gear('huge', 'weapon', { attack: 100 })
    const clamped = statTotals(base, Object.assign(emptyLoadout(), { weapon: 'huge' }), { huge })
    assert.equal(clamped.attack, 42)

    const used = consumeItem(bag, catalog, 'berry')
    assert.equal(used.ok, true)
    assert.equal(used.heal, 8)
    assert.equal(countItem(used.bag, 'berry'), 1)
    assert.equal(consumeItem(used.bag, catalog, 'oak').ok, false)

    assert.equal(strikeDamage(12, 0), 12)
    assert.equal(strikeDamage(12, 5), 7)
    assert.equal(strikeDamage(4, 9), 1)
})

test('generated JSON is clamped, and garbage falls back to a stable seeded world', function () {
    const wild = acceptGenerated({
        name: '<b>Lava pit</b>',
        biome: 'meadow',
        enemies: [{
            name: 'A',
            temperament: 'berserk',
            damage: 999,
            dialogue: ['<i>hi</i> hello there'],
            loot: 'NOT A SLUG!',
            group: 'Grove Friends',
        }],
        items: [{ id: 'Berry!', name: 'Super Berry', stack: 500, hp: 9999 }],
        equipables: [{ id: 'hat', name: 'Hat', slot: 'crown', attack: 500, defense: -5, speed: 9, hp: 3 }],
        pickups: [{ item: 'hat', x: 100, z: -3 }, { item: 'nope', x: 1, z: 1 }],
    }, 'quiet glen')
    assert.equal(wild.fallback, false)
    assert.equal(wild.world.name, 'Lava pit')
    assert.equal(wild.world.enemies[0].temperament, 'calm')
    assert.ok(wild.world.enemies[0].damage <= 14)
    assert.equal(wild.world.enemies[0].dialogue[0], 'hi hello there')
    assert.equal(wild.world.enemies[0].loot, '')
    assert.equal(wild.world.items[0].id, 'berry')
    assert.ok(wild.world.items[0].stack <= 20)
    assert.ok(wild.world.items[0].hp <= 30)
    assert.equal(wild.world.equipables.length, 0)
    assert.equal(wild.world.pickups.length, 0)
    assert.deepEqual(sanitizeWorld(wild.world), wild.world)

    const bad = acceptGenerated('nope', 'quiet glen')
    assert.equal(bad.fallback, true)
    assert.equal(bad.reason, 'invalid-json')
    assert.deepEqual(bad.world, seededWorld('quiet glen'))
    assert.equal(acceptGenerated([], 'quiet glen').fallback, true)
    assert.equal(acceptGenerated({}, 'quiet glen').fallback, true)
    assert.equal(acceptGenerated({ name: 'Hi' }, 'quiet glen').fallback, false)

    const glen = seededWorld('quiet glen')
    const again = seededWorld('quiet glen')
    assert.deepEqual(glen, again)
    assert.deepEqual(sanitizeWorld(glen), glen)
    assert.notDeepEqual(glen, seededWorld('ash dunes'))
    assert.ok(glen.enemies.length >= 3)
    assert.ok(glen.equipables.length >= 1)
    assert.ok(glen.pickups.length >= 1)
    for (let i = 0; i < glen.enemies.length; i++) {
        const npc = spawnNpc({
            id: 'n' + i,
            temperament: glen.enemies[i].temperament,
            x: 0,
            z: 0,
        })
        assert.ok(npc.mood === 'peaceful' || npc.mood === 'neutral')
    }

    const meadow = practiceWorlds()[0]
    assert.ok(meadow.pickups.length >= 1)
    assert.ok(meadow.equipables.length >= 1)
    for (let i = 0; i < meadow.enemies.length; i++) {
        assert.ok(['calm', 'wary', 'loyal', 'pack'].indexOf(meadow.enemies[i].temperament) >= 0)
    }

    const credits = 'The creator needs xAI credits. Your team 65c1abcd has used all of its credits.'
    assert.equal(offlineNotice(403, credits), 'The creator needs xAI credits. Playing offline instead.')
    assert.equal(offlineNotice(403, credits).includes('65c1abcd'), false)
    assert.equal(offlineNotice(403, credits).includes('team'), false)
    assert.equal(offlineNotice(0, credits).includes('offline'), true)
    assert.equal(offlineNotice(404, '').includes('offline'), true)
    assert.equal(offlineNotice(200, credits).includes('could not use'), true)
})

test('offline notices distinguish network, 404, 500, 403, and bad JSON', function () {
    const credits = 'Your team 65c1abcd has used all of its credits. Buy more at x.ai.'
    assert.equal(offlineNotice(404, ''), 'Practice world. The creator is offline.')
    assert.equal(offlineNotice(0, ''), 'Practice world. The creator is offline.')
    assert.equal(offlineNotice(500, 'internal'), 'The world creator hit an error. Playing an offline world.')
    assert.equal(offlineNotice(503, 'sk-live-secret'), 'The world creator hit an error. Playing an offline world.')
    assert.equal(offlineNotice(500, 'sk-live-secret').includes('sk-'), false)
    assert.equal(offlineNotice(403, credits), 'The creator needs xAI credits. Playing offline instead.')
    assert.equal(offlineNotice(403, credits).includes('credits'), true)
    assert.equal(offlineNotice(403, credits).includes('65c1abcd'), false)
    assert.equal(offlineNotice(403, credits).includes('team'), false)
    assert.equal(offlineNotice(200, ''), 'Practice world. The creator sent a world I could not use.')
    assert.equal(offlineNotice(200, 'not json').includes('could not use'), true)
})

test('one swing hits only the nearest person in front, and loyal friends may still join', function () {
    const origin = { x: 0, z: 0 }
    const reach = 2.6
    const bodies = [
        { id: 'far', x: 0, z: 2.2, alive: true },
        { id: 'near', x: 0, z: 1.2, alive: true },
        { id: 'back', x: 0, z: -1.2, alive: true },
        { id: 'down', x: 0, z: 0.4, alive: false },
    ]
    assert.equal(nearestStrike(origin, 0, reach, bodies), 'near')
    assert.equal(nearestStrike(origin, 0, 1, bodies), null)

    const stranger = spawnNpc({ id: 'far', temperament: 'calm', group: 'road', x: 0, z: 2.2 })
    const victim = spawnNpc({ id: 'near', temperament: 'loyal', group: 'grove', x: 0, z: 1.2 })
    const friend = spawnNpc({ id: 'nia', temperament: 'calm', group: 'grove', x: 0.5, z: 2 })
    const id = nearestStrike(origin, 0, reach, [
        { id: stranger.id, x: stranger.x, z: stranger.z, alive: true },
        { id: victim.id, x: victim.x, z: victim.z, alive: true },
        { id: friend.id, x: friend.x, z: friend.z, alive: true },
    ])
    assert.equal(id, 'near')
    const after = hitNpc([stranger, victim, friend], id)
    assert.equal(after[0].mood, 'peaceful')
    assert.equal(after[1].mood, 'provoked')
    assert.equal(after[2].mood, 'provoked')
})

test('a swing hits the faced person inside 2 m and leaves someone 3 m away alone', function () {
    const { STRIKE_REACH, STRIKE_COS } = require('../src/cards/open-world/game')
    assert.ok(Math.abs(STRIKE_REACH - 2) < 1e-6)
    assert.ok(Math.abs(STRIKE_COS - Math.cos(Math.PI / 6)) < 1e-6)
    const origin = { x: 0, z: 0 }
    const bram = { id: 'npc-bram', x: 0, z: 1.6, alive: true }
    const lina = { id: 'npc-lina', x: 0, z: 3, alive: true }
    assert.equal(nearestStrike(origin, 0, STRIKE_REACH, [lina, bram]), 'npc-bram')
    const side = Math.PI / 180 * 40
    const wide = { id: 'wide', x: Math.sin(side) * 1.5, z: Math.cos(side) * 1.5, alive: true }
    assert.equal(nearestStrike(origin, 0, STRIKE_REACH, [wide]), null)
    assert.equal(nearestStrike(origin, 0, STRIKE_REACH, [wide, bram]), 'npc-bram')
    const before = spawnNpc({ id: 'npc-lina', temperament: 'calm', group: 'lina', x: 0, z: 3 })
    const hit = nearestStrike(origin, 0, STRIKE_REACH, [
        { id: before.id, x: before.x, z: before.z, alive: true },
        bram,
    ])
    assert.equal(hit, 'npc-bram')
    const after = hitNpc([before, spawnNpc({ id: 'npc-bram', temperament: 'loyal', group: 'grove', x: 0, z: 1.6 })], hit)
    assert.equal(after[0].mood, 'peaceful')
    assert.equal(after[0].id, 'npc-lina')
})

test('aggro cools off only after the player stays farther than 12 m', function () {
    let npc = spawnNpc({ id: 'lina', temperament: 'calm', x: 0, z: 0 })
    npc = hitNpc([npc], 'lina')[0]
    npc = stepNpc(npc, 1, { x: 0, z: 0 }).npc
    assert.equal(npc.mood, 'aggro')

    for (let i = 0; i < 10; i++) npc = stepNpc(npc, 0.5, { x: 0, z: 11 }).npc
    assert.equal(npc.mood, 'aggro')

    let close = npc
    close = stepNpc(close, 2, { x: 20, z: 0 }).npc
    assert.equal(close.mood, 'aggro')
    close = stepNpc(close, 0.2, { x: 1, z: 0 }).npc
    assert.equal(close.mood, 'aggro')
    assert.equal(close.leash, 0)
    close = stepNpc(close, 2, { x: 20, z: 0 }).npc
    assert.equal(close.mood, 'aggro')
    close = stepNpc(close, 2, { x: 20, z: 0 }).npc
    assert.equal(close.mood, 'peaceful')
})

test('a gem wallet adds 1, 3, and 5 and a blade in the bag does not', function () {
    const start = emptyWallet()
    assert.deepEqual(start, { gems: 0, lifetime: 0 })
    const one = collectGem(start, 1)
    assert.equal(one.value, 1)
    assert.deepEqual(one.wallet, { gems: 1, lifetime: 1 })
    const three = collectGem(one.wallet, { value: 3 })
    assert.equal(three.value, 3)
    assert.deepEqual(three.wallet, { gems: 4, lifetime: 4 })
    const five = collectGem(three.wallet, { value: 5 })
    assert.equal(five.value, 5)
    assert.deepEqual(five.wallet, { gems: 9, lifetime: 9 })

    const blade = {
        id: 'meadow-blade',
        name: 'Meadow blade',
        kind: 'equipable',
        slot: 'weapon',
        stack: 1,
        stats: { attack: 4, defense: 0, speed: 0, hp: 0 },
    }
    const bag = addItem(emptyBag(), blade, 1)
    assert.equal(bag.added, 1)
    assert.equal(countItem(bag.bag, 'meadow-blade'), 1)
    assert.equal(five.wallet.gems, 9)
    assert.equal(five.wallet.lifetime, 9)
})

test('the meadow blade adds 4 attack and the sword shows only while that slot is filled', function () {
    const meadow = practiceWorlds()[0]
    const catalog = catalogFrom(meadow)
    assert.equal(gearBonus(catalog['meadow-blade']), '+4 ATK')
    assert.equal(baseStats(meadow.weapon.damage).attack, 12)
    const worn = Object.assign(emptyLoadout(), { weapon: 'meadow-blade' })
    assert.equal(statTotals(baseStats(meadow.weapon.damage), worn, catalog).attack, 16)
    assert.equal(weaponEquipped(emptyLoadout()), false)
    assert.equal(weaponEquipped(worn), true)
})

test('no NPC turns provoked or aggro without a hit across 200 seeds', function () {
    const tempers = ['calm', 'wary', 'loyal', 'pack']
    for (let seed = 1; seed <= 200; seed++) {
        const rand = mulberry32(seed)
        const people = []
        for (let i = 0; i < 4; i++) {
            people.push(spawnNpc({
                id: 'n' + i,
                temperament: tempers[i],
                group: 'grove',
                x: rand() * 16 - 8,
                z: rand() * 16 - 8,
            }))
        }
        let player = { x: 0, z: 0 }
        for (let second = 0; second < 600; second++) {
            player = {
                x: Math.max(-20, Math.min(20, player.x + (rand() - 0.5) * 4)),
                z: Math.max(-20, Math.min(20, player.z + (rand() - 0.5) * 4)),
            }
            for (let i = 0; i < people.length; i++) {
                const step = stepNpc(people[i], 1, player)
                people[i] = step.npc
                assert.notEqual(people[i].mood, 'provoked', 'seed ' + seed)
                assert.notEqual(people[i].mood, 'aggro', 'seed ' + seed)
            }
        }
    }
})

test('global stat caps keep attack, defense, speed, and HP inside the play limits', function () {
    const stacked = {
        weapon: gear('w', 'weapon', { attack: 20 }),
        head: gear('h', 'head', { defense: 10, hp: 25 }),
        body: gear('b', 'body', { defense: 10, hp: 25 }),
        offhand: gear('o', 'offhand', { defense: 10, speed: 4 }),
        accessory: gear('a', 'accessory', { speed: 4, attack: 20 }),
    }
    const catalog = {
        w: stacked.weapon,
        h: stacked.head,
        b: stacked.body,
        o: stacked.offhand,
        a: stacked.accessory,
    }
    const totals = statTotals(base, Object.assign(emptyLoadout(), {
        weapon: 'w', head: 'h', body: 'b', offhand: 'o', accessory: 'a',
    }), catalog)
    assert.equal(totals.attack, 42)
    assert.equal(totals.defense, 24)
    assert.equal(totals.speed, 8)
    assert.equal(totals.hp, 150)
    const overHp = statTotals(base, Object.assign(emptyLoadout(), { body: 'b', head: 'h' }), {
        b: gear('b', 'body', { hp: 80 }),
        h: gear('h', 'head', { hp: 80 }),
    })
    assert.equal(overHp.hp, 160)
})

test('a respawn calms the fight and leaves affinity where it was', function () {
    const people = [
        spawnNpc({ id: 'npc-bram', temperament: 'loyal', group: 'grove', x: 0, z: 1 }),
        spawnNpc({ id: 'npc-nia', temperament: 'loyal', group: 'grove', x: 2, z: 1 }),
    ]
    const specs = people.map(function (npc) {
        return { id: npc.id, archetype: 'guard', affinity: 0, relationships: [] }
    })
    const memory = applyEvent(initRelations(specs), specs, { type: 'hit', npcId: 'npc-bram', allyIds: [], now: 1 })
    const fought = hitNpc(people, 'npc-bram')
    assert.equal(fought[0].mood, 'provoked')
    const calmed = calmAll(fought)
    assert.equal(calmed[0].mood, 'peaceful')
    assert.equal(calmed[1].mood, 'peaceful')
    assert.equal(memory['npc-bram'].affinity, -40)
    assert.equal(memory['npc-bram'].grudge, true)
})
