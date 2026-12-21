const assert = require('assert')
const test = require('node:test')
const { mulberry32, worldSeed } = require('../src/cards/open-world/rng')
const {
    RARITY,
    budgetPoints,
    buyFromTrader,
    clampToBudget,
    fitsBudget,
    legacyToItemDefs,
    rollGear,
    sanitizeItemDef,
} = require('../src/cards/open-world/items')
const { addItem, catalogFrom, emptyBag } = require('../src/cards/open-world/game')
const { choose, startTurn } = require('../src/cards/open-world/dialogue')
const { decorateWorld, generateWorld } = require('../src/cards/open-world/worldgen')
const { practiceWorlds, sanitizeWorld } = require('../src/cards/open-world/spec')

function randomDef(rand) {
    const rarities = ['common', 'uncommon', 'rare', 'epic', 'legendary']
    const slots = ['head', 'body', 'weapon', 'offhand', 'accessory']
    return {
        id: 'rnd-' + Math.floor(rand() * 9000 + 1000),
        name: 'Random piece',
        kind: 'gear',
        rarity: rarities[Math.floor(rand() * rarities.length)],
        slot: slots[Math.floor(rand() * slots.length)],
        mods: {
            attack: Math.floor(rand() * 30) - 4,
            defense: Math.floor(rand() * 24) - 4,
            speed: Math.floor(rand() * 12) - 3,
            hp: Math.floor(rand() * 50) - 4,
        },
        stack: 1,
        value: Math.floor(rand() * 50),
        icon: { shape: 'sword', color: '#6ea2e0' },
        desc: 'A random test piece.',
    }
}

test('clamp keeps 10,000 random defs inside rarity budgets and per-stat caps', function () {
    const rand = mulberry32(20261221)
    for (let i = 0; i < 10000; i++) {
        const raw = randomDef(rand)
        const clamped = clampToBudget(raw)
        assert.equal(fitsBudget(clamped), true, JSON.stringify(clamped))
        const caps = RARITY[clamped.rarity]
        assert.ok(budgetPoints(clamped.mods) <= caps.budget + 1e-6)
        assert.ok(clamped.mods.attack <= caps.attack)
        assert.ok(clamped.mods.defense <= caps.defense)
        assert.ok(clamped.mods.speed <= caps.speed)
        assert.ok(clamped.mods.hp <= caps.hp)
        assert.ok(clamped.mods.attack >= Math.min(0, raw.mods.attack) || clamped.mods.attack <= raw.mods.attack)
        if (raw.mods.attack > 0) assert.ok(clamped.mods.attack <= raw.mods.attack)
        if (raw.mods.defense > 0) assert.ok(clamped.mods.defense <= raw.mods.defense)
        if (raw.mods.speed > 0) assert.ok(clamped.mods.speed <= raw.mods.speed)
        if (raw.mods.hp > 0) assert.ok(clamped.mods.hp <= raw.mods.hp)
        const again = clampToBudget(clamped)
        assert.deepEqual(again.mods, clamped.mods)
    }
})

test('generated worlds keep every item inside its rarity budget', function () {
    const ideas = ['', 'meadow', 'quiet glen', 'ash dunes', 'frost', 'a misty fishing village']
    for (let i = 0; i < ideas.length; i++) {
        const world = generateWorld(ideas[i])
        assert.ok(Array.isArray(world.itemDefs) && world.itemDefs.length >= 2)
        for (let d = 0; d < world.itemDefs.length; d++) {
            assert.equal(fitsBudget(world.itemDefs[d]), true, world.itemDefs[d].id)
        }
        assert.deepEqual(sanitizeWorld(world).itemDefs, world.itemDefs)
    }
    const meadow = decorateWorld(practiceWorlds()[0], worldSeed('Meadow'))
    const cap = meadow.itemDefs.filter(item => item.id === 'leaf-cap')[0]
    const blade = meadow.itemDefs.filter(item => item.id === 'meadow-blade')[0]
    assert.equal(cap.slot, 'head')
    assert.equal(cap.mods.defense, 3)
    assert.equal(blade.mods.attack, 4)
    assert.ok(meadow.traderStock.length >= 1)
    const catalog = catalogFrom(meadow)
    assert.equal(catalog['leaf-cap'].stats.defense, 3)
    assert.equal(catalog['meadow-blade'].stats.attack, 4)
})

test('legacy conversion marks food common and derives gear rarity from budget points', function () {
    const defs = legacyToItemDefs({
        items: [{ id: 'berry', name: 'Berry', stack: 8, hp: 12 }],
        equipables: [
            { id: 'leaf-cap', name: 'Leaf cap', slot: 'head', attack: 0, defense: 3, speed: 0, hp: 0 },
            { id: 'meadow-blade', name: 'Meadow blade', slot: 'weapon', attack: 4, defense: 0, speed: 0, hp: 0 },
        ],
        palette: { high: '#8bc85a', low: '#4e9a3c' },
    })
    assert.equal(defs[0].kind, 'food')
    assert.equal(defs[0].rarity, 'common')
    assert.equal(defs[0].heal, 12)
    assert.equal(defs[1].rarity, 'common')
    assert.equal(defs[2].rarity, 'uncommon')
    assert.equal(budgetPoints(defs[2].mods), 4)
})

test('rollGear is deterministic and stays inside the asked rarity', function () {
    const palette = { high: '#8bc85a', low: '#4e9a3c', rock: '#c6ae74', fog: '#d7eefc' }
    const a = rollGear(mulberry32(99), palette, 'rare')
    const b = rollGear(mulberry32(99), palette, 'rare')
    assert.deepEqual(a, b)
    assert.equal(a.kind, 'gear')
    assert.equal(a.rarity, 'rare')
    assert.equal(fitsBudget(a), true)
    assert.ok(a.value >= 15 && a.value <= 20)
    const cleaned = sanitizeItemDef(a, palette)
    assert.equal(fitsBudget(cleaned), true)
})

test('trader buy spends gems and refuses when the wallet is short', function () {
    const def = {
        id: 'reed-wrap',
        name: 'Reed wrap',
        kind: 'gear',
        rarity: 'common',
        slot: 'body',
        mods: { attack: 0, defense: 2, speed: 0, hp: 0 },
        stack: 1,
        value: 4,
        icon: { shape: 'coat', color: '#6ea2e0' },
        desc: 'A light wrap.',
    }
    const bag = emptyBag()
    const short = buyFromTrader({ gems: 2, lifetime: 2 }, bag, def, 4)
    assert.equal(short.ok, false)
    assert.equal(short.reason, 'short')
    assert.equal(short.wallet.gems, 2)
    const paid = buyFromTrader({ gems: 9, lifetime: 9 }, bag, def, 4)
    assert.equal(paid.ok, true)
    assert.equal(paid.wallet.gems, 5)
    assert.equal(paid.wallet.lifetime, 9)
    const entry = catalogFrom({ itemDefs: [def] })[def.id]
    const next = addItem(bag, entry, 1)
    assert.equal(next.added, 1)

    const npc = { id: 'npc-tess', name: 'Tess', archetype: 'trader' }
    const ctx = {
        seed: 3,
        turn: 0,
        topic: 'greeting',
        gems: 1,
        stock: [{ id: 'reed-wrap', name: 'Reed wrap', price: 4 }],
        landmark: 'Stone well',
        place: 'Stone well',
        timeOfDay: 'at dawn',
    }
    const turn = startTurn(npc, ctx)
    const buyAt = turn.choices.findIndex(choice => choice.kind === 'buy')
    assert.ok(buyAt >= 0)
    const refused = choose(npc, ctx, buyAt)
    assert.equal(refused.effects.length, 0)
    assert.ok(refused.line.indexOf('gems') >= 0)
    const rich = choose(npc, Object.assign({}, ctx, { gems: 9 }), buyAt)
    assert.equal(rich.effects[0].type, 'buy')
    assert.equal(rich.effects[0].itemId, 'reed-wrap')
})
