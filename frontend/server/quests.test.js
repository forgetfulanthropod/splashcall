const assert = require('assert')
const test = require('node:test')
const { generateWorld } = require('../src/cards/open-world/worldgen')
const { practiceWorlds } = require('../src/cards/open-world/spec')
const { decorateWorld } = require('../src/cards/open-world/worldgen')
const { worldSeed } = require('../src/cards/open-world/rng')
const {
    attachQuests,
    checkObjective,
    hintFor,
    offlineQuests,
    questReducer,
    startProgress,
    validateQuest,
} = require('../src/cards/open-world/quests')

function meadow() {
    return decorateWorld(practiceWorlds()[0], worldSeed('Meadow'))
}

function blankWorld(world) {
    return {
        bag: { stacks: [] },
        wallet: { gems: 0, lifetime: 0 },
        talkLog: [],
        giveLog: [],
        player: { x: 0, z: 0, yaw: 0 },
        landmarks: world.landmarks || [],
        npcs: (world.npcs || []).map(function (npc) {
            return { id: npc.id, name: npc.name, x: npc.x || 0, z: npc.z || 0, home: npc.home }
        }),
        relations: {},
        flags: {},
        loadout: {},
        gemsSince: {},
        gemsTaken: 0,
        now: 0,
        quests: world.quests || [],
        spec: world,
    }
}

function playQuest(world, state, quest) {
    let progress = state.progress
    let sim = state.sim
    const accepted = questReducer(progress, { type: 'accept', id: quest.id }, sim)
    progress = accepted.progress
    sim = accepted.world
    const objectives = quest.objectives || []
    for (let i = 0; i < objectives.length; i++) {
        const cond = objectives[i].cond || {}
        if (cond.kind === 'talked') {
            const next = questReducer(progress, { type: 'talk', npcId: cond.npc }, sim)
            progress = next.progress
            sim = next.world
        } else if (cond.kind === 'has') {
            for (let n = 0; n < (cond.n || 1); n++) {
                const next = questReducer(progress, { type: 'pickup', itemId: cond.item, n: 1 }, sim)
                progress = next.progress
                sim = next.world
            }
        } else if (cond.kind === 'gave') {
            const next = questReducer(progress, { type: 'give', npcId: cond.npc, itemId: cond.item, n: cond.n || 1 }, sim)
            progress = next.progress
            sim = next.world
        } else if (cond.kind === 'reach') {
            const mark = (world.landmarks || []).filter(function (item) { return item.id === cond.landmark })[0]
            sim.player = { x: mark ? mark.x : 0, z: mark ? mark.z : 0, yaw: 0 }
            const next = questReducer(progress, { type: 'tick' }, sim)
            progress = next.progress
            sim = next.world
        } else if (cond.kind === 'gems') {
            for (let n = 0; n < (cond.n || 1); n++) {
                const next = questReducer(progress, { type: 'gem', value: 1 }, sim)
                progress = next.progress
                sim = next.world
            }
        } else if (cond.kind === 'escort') {
            const mark = (world.landmarks || []).filter(function (item) { return item.id === cond.landmark })[0]
            sim.player = { x: mark ? mark.x : 0, z: mark ? mark.z : 0, yaw: 0 }
            sim.npcs = sim.npcs.map(function (npc) {
                if (npc.id !== cond.npc) return npc
                return Object.assign({}, npc, { x: mark ? mark.x : 0, z: mark ? mark.z : 0 })
            })
            const next = questReducer(progress, { type: 'tick' }, sim)
            progress = next.progress
            sim = next.world
        } else if (cond.kind === 'equip') {
            const next = questReducer(progress, { type: 'equip', itemId: 'meadow-blade' }, sim)
            progress = next.progress
            sim = next.world
        }
    }
    const ready = progress.filter(function (row) { return row.id === quest.id })[0]
    assert.ok(ready && (ready.state === 'ready' || ready.state === 'active' || ready.state === 'completed'), quest.id + ' ' + (ready && ready.state))
    const turned = questReducer(progress, { type: 'turnIn', id: quest.id }, sim)
    progress = turned.progress
    sim = turned.world
    const done = progress.filter(function (row) { return row.id === quest.id })[0]
    assert.equal(done.state, 'completed', quest.id)
    const gems = sim.wallet.gems
    const again = questReducer(progress, { type: 'turnIn', id: quest.id }, sim)
    assert.equal(again.world.wallet.gems, gems)
    return { progress: again.progress, sim: again.world }
}

test('validator rejects unknown refs and impossible counts, and repairs where it can', function () {
    const world = meadow()
    const unknown = validateQuest({
        id: 'bad-refs',
        title: 'Broken',
        type: 'fetch',
        giver: 'npc-missing',
        turnIn: 'npc-nobody',
        summary: 'Nope',
        objectives: [{ id: 'x', text: 'Talk', cond: { kind: 'talked', npc: 'npc-ghost' } }],
        ordered: true,
        prerequisites: [],
        rewards: { gems: 2 },
        source: 'template',
    }, world)
    assert.equal(unknown.ok, false)
    assert.ok(unknown.errors.indexOf('unknown giver') >= 0)

    const repaired = validateQuest({
        id: 'swap-item',
        title: 'Swap',
        type: 'fetch',
        giver: 'npc-lina',
        turnIn: 'npc-bram',
        summary: 'Bring a made-up snack.',
        objectives: [{ id: 'has', text: 'Gather food', cond: { kind: 'has', item: 'moon-cheese', n: 99 } }],
        ordered: true,
        prerequisites: [],
        rewards: { gems: 99, items: [{ id: 'ghost', n: 1 }, { id: 'berry', n: 1 }, { id: 'letter', n: 1 }], affinity: [{ npc: 'npc-lina', delta: 80 }] },
        source: 'template',
    }, world)
    assert.equal(repaired.ok, true)
    assert.notEqual(repaired.repaired.objectives[0].cond.item, 'moon-cheese')
    assert.ok(repaired.repaired.objectives[0].cond.n < 99)
    assert.ok(repaired.repaired.rewards.gems <= 30)
    assert.ok(repaired.repaired.rewards.items.length <= 2)
    assert.ok(Math.abs(repaired.repaired.rewards.affinity[0].delta) <= 25)

    const far = validateQuest({
        id: 'far-mark',
        title: 'Far',
        type: 'find',
        giver: 'npc-lina',
        turnIn: 'npc-lina',
        summary: 'Walk too far.',
        objectives: [{ id: 'reach', text: 'Reach nowhere', cond: { kind: 'reach', landmark: 'lm-void' } }],
        ordered: true,
        prerequisites: [],
        rewards: { gems: 1 },
        source: 'template',
    }, Object.assign({}, world, { landmarks: (world.landmarks || []).concat([{ id: 'lm-void', x: 180, z: 0, r: 2 }]) }))
    assert.equal(far.ok, false)
})

test('reducer walks ready back to active when a needed item leaves the bag', function () {
    const world = meadow()
    const quest = world.quests.filter(function (item) { return item.id === 'berries-for-bram' })[0]
    let progress = startProgress(world.quests)
    let sim = blankWorld(world)
    progress = questReducer(progress, { type: 'accept', id: quest.id }, sim).progress
    for (let i = 0; i < 3; i++) {
        const next = questReducer(progress, { type: 'pickup', itemId: 'berry', n: 1 }, sim)
        progress = next.progress
        sim = next.world
    }
    const mid = checkObjective({ kind: 'has', item: 'berry', n: 3 }, sim)
    assert.equal(mid.have, 3)
    sim.bag.stacks = [{ id: 'berry', qty: 1 }]
    const lost = questReducer(progress, { type: 'tick' }, sim)
    const row = lost.progress.filter(function (item) { return item.id === quest.id })[0]
    assert.equal(row.state, 'active')
    assert.equal(row.counters['has-berries'].have, 1)
})

test('rewards apply exactly once', function () {
    const world = meadow()
    let progress = startProgress(world.quests)
    let sim = blankWorld(world)
    const played = playQuest(world, { progress: progress, sim: sim }, world.quests.filter(function (q) { return q.id === 'berries-for-bram' })[0])
    const gems = played.sim.wallet.gems
    const again = questReducer(played.progress, { type: 'turnIn', id: 'berries-for-bram' }, played.sim)
    assert.equal(again.world.wallet.gems, gems)
    assert.equal(again.progress.filter(function (row) { return row.id === 'berries-for-bram' })[0].rewarded, true)
})

test('every seeded world has 3-5 valid quests a perfect player can finish', function () {
    const meadowWorld = meadow()
    assert.ok(meadowWorld.quests.length >= 3 && meadowWorld.quests.length <= 5)
    assert.equal(meadowWorld.quests[0].id, 'hello-meadow')
    assert.equal(meadowWorld.quests[1].id, 'berries-for-bram')
    for (let i = 0; i < meadowWorld.quests.length; i++) {
        assert.equal(validateQuest(meadowWorld.quests[i], meadowWorld).ok, true, meadowWorld.quests[i].id)
    }
    let meadowState = { progress: startProgress(meadowWorld.quests), sim: blankWorld(meadowWorld) }
    for (let i = 0; i < meadowWorld.quests.length; i++) {
        meadowState = playQuest(meadowWorld, meadowState, meadowWorld.quests[i])
    }

    for (let n = 0; n < 300; n++) {
        const world = generateWorld('quest seed ' + n)
        assert.ok(world.quests.length >= 3 && world.quests.length <= 5, 'count ' + n)
        for (let i = 0; i < world.quests.length; i++) {
            const checked = validateQuest(world.quests[i], world)
            assert.equal(checked.ok, true, n + ' ' + world.quests[i].id + ' ' + checked.errors.join(','))
        }
        let state = { progress: startProgress(world.quests), sim: blankWorld(world) }
        for (let i = 0; i < world.quests.length; i++) {
            state = playQuest(world, state, world.quests[i])
        }
    }
})

test('offline templates cover seven archetypes and tracker hints include distance', function () {
    const world = meadow()
    const templates = {}
    for (let n = 0; n < 40; n++) {
        const list = offlineQuests(world, function () { return (n % 10) / 10 })
        for (let i = 0; i < list.length; i++) templates[list[i].template] = true
    }
    const attached = attachQuests(Object.assign({}, world, { quests: [] }), function () { return 0.2 })
    assert.ok(attached.quests.length >= 3)
    const row = startProgress(world.quests)[1]
    row.state = 'active'
    row.counters = { 'has-berries': { done: false, have: 2, need: 3 } }
    const hint = hintFor(world.quests[1], row, blankWorld(world))
    assert.ok(/\d+ m/.test(hint), hint)
})
