const assert = require('assert')
const test = require('node:test')
const { applyEvent, compact, decay, dispositionOf, gossip, initRelations, restoreRelations } = require('../src/cards/open-world/relations')
const { decorateWorld } = require('../src/cards/open-world/worldgen')
const { practiceWorlds } = require('../src/cards/open-world/spec')

function cast() {
    return [
        {
            id: 'npc-lina',
            archetype: 'keeper',
            affinity: 10,
            relationships: [{ npcId: 'npc-bram', kind: 'friend', strength: 3 }],
        },
        {
            id: 'npc-bram',
            archetype: 'guard',
            affinity: 0,
            relationships: [{ npcId: 'npc-lina', kind: 'friend', strength: 3 }],
        },
    ]
}

test('a hit drops affinity, sets a grudge, and makes a far friend wary', function () {
    const people = cast()
    const start = initRelations(people)
    const next = applyEvent(start, people, { type: 'hit', npcId: 'npc-bram', allyIds: [], now: 0 })
    assert.equal(next['npc-bram'].affinity, -40)
    assert.equal(next['npc-bram'].grudge, true)
    assert.equal(next['npc-bram'].disposition, 'hostile')
    assert.equal(next['npc-lina'].affinity, -5)
    assert.equal(next['npc-lina'].disposition, 'wary')
    assert.equal(next['npc-lina'].grudge, true)
    assert.equal(dispositionOf(1000), 'trusted')
    assert.equal(dispositionOf(-1000), 'hostile')
    assert.equal(next['npc-bram'].affinity, -40)
    const clamped = applyEvent(next, people, { type: 'down', npcId: 'npc-bram' })
    assert.equal(clamped['npc-bram'].affinity, -100)
})

test('a grudge holds the floor and an apology needs time', function () {
    const people = cast()
    let state = applyEvent(initRelations(people), people, { type: 'hit', npcId: 'npc-bram', allyIds: [], now: 0 })
    decay(state, 600)
    assert.equal(state['npc-lina'].affinity, -5)
    assert.equal(state['npc-lina'].grudge, true)
    const early = applyEvent(state, people, { type: 'apologize', npcId: 'npc-lina', now: 30 })
    assert.equal(early['npc-lina'].grudge, true)
    const later = applyEvent(state, people, { type: 'apologize', npcId: 'npc-lina', now: 600 })
    assert.equal(later['npc-lina'].grudge, false)
    assert.equal(later['npc-lina'].affinity, 5)
    assert.notEqual(later['npc-lina'].disposition, 'wary')
})

test('one evening of gossip gives a friend a third of the help', function () {
    const people = cast()
    let state = initRelations(people)
    state = applyEvent(state, people, { type: 'help', npcId: 'npc-lina', delta: 15, text: 'The player helped Lina.' })
    const before = state['npc-bram'].affinity
    gossip(state, people)
    assert.equal(state['npc-bram'].affinity - before, 5)
    const again = state['npc-bram'].affinity
    gossip(state, people)
    assert.equal(state['npc-bram'].affinity, again)
})

test('notes stay short and a world hit matches the meadow cast', function () {
    const people = cast()
    let state = initRelations(people)
    for (let i = 0; i < 9; i++) {
        state = applyEvent(state, people, { type: 'help', npcId: 'npc-lina', delta: 1, text: 'Note ' + i + ' about a long helpful afternoon in the meadow.' })
    }
    const packed = compact(state['npc-lina'])
    assert.ok(packed.notes.length <= 6)
    assert.ok(packed.summary.length <= 240)
    const meadow = decorateWorld(practiceWorlds()[0], 1)
    const lina = meadow.npcs.filter(function (npc) { return npc.id === 'npc-lina' })[0]
    const bram = meadow.npcs.filter(function (npc) { return npc.id === 'npc-bram' })[0]
    const nia = meadow.npcs.filter(function (npc) { return npc.id === 'npc-nia' })[0]
    assert.ok(Math.hypot(nia.x - bram.x, nia.z - bram.z) < 8)
    assert.equal(lina.temperament, 'calm')
    assert.ok(Math.hypot(lina.x - bram.x, lina.z - bram.z) > 6)
})

test('affinity survives a save round trip and a respawn does not own it', function () {
    const people = cast()
    const fought = applyEvent(initRelations(people), people, { type: 'hit', npcId: 'npc-bram', allyIds: [], now: 4 })
    const saved = JSON.parse(JSON.stringify(fought))
    const loaded = restoreRelations(people, saved)
    assert.equal(loaded['npc-bram'].affinity, -40)
    assert.equal(loaded['npc-bram'].grudge, true)
    assert.equal(loaded['npc-lina'].affinity, -5)
    assert.equal(loaded['npc-lina'].baseline, 10)
    const moods = people.map(function (npc) { return { id: npc.id, mood: 'provoked' } })
    moods.forEach(function (npc) { npc.mood = 'peaceful' })
    assert.equal(loaded['npc-bram'].affinity, -40)
})
