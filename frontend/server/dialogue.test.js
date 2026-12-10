const assert = require('assert')
const test = require('node:test')
const {
    ARCHETYPES,
    TOPICS,
    bankFor,
    choose,
    lintLine,
    speakLine,
    startTurn,
} = require('../src/cards/open-world/dialogue')
const { generateWorld } = require('../src/cards/open-world/worldgen')

const SLOTS = {
    landmark: 'Willow grove',
    place: 'Willow grove',
    name: 'Sirocco',
    timeOfDay: 'in the morning',
}

function words(line) {
    return line.split(/\s+/).filter(function (word) { return word.length > 0 }).length
}

function sampleNpc(archetype) {
    return {
        id: 'npc-' + archetype,
        name: 'Sirocco',
        archetype: archetype,
        role: 'Grove keeper',
        traits: ['kind', 'cheerful'],
        voice: { register: 'plain', catchphrase: 'The grove keeps us.' },
        goals: ['Keep the grove tidy'],
        likes: [],
        dislikes: [],
        schedule: [],
        home: 'lm-grove',
        relationships: [],
        temperament: 'calm',
        fight: 'chase',
        look: { model: 'character', tint: '#6ea2e0', accessory: 'hat', scale: 1 },
        stats: { health: 22, speed: 1.5, damage: 5 },
        inventory: [],
        questHooks: [],
        barks: ['The day is quiet.'],
        affinity: 10,
    }
}

test('every archetype and topic stays short, brace-free, and deterministic', function () {
    for (let a = 0; a < ARCHETYPES.length; a++) {
        const archetype = ARCHETYPES[a]
        const npc = sampleNpc(archetype)
        const bank = bankFor(archetype)
        assert.ok(bank.length >= 15 && bank.length <= 20)
        for (let t = 0; t < TOPICS.length; t++) {
            const topic = TOPICS[t]
            for (const turn of [0, 1, 2, 4]) {
                for (const seed of [1, 99, 123456, 0x5ad7c1e2]) {
                    const line = speakLine(npc, topic, seed, turn, SLOTS)
                    const again = speakLine(npc, topic, seed, turn, SLOTS)
                    assert.equal(again, line)
                    assert.equal(line.indexOf('{'), -1)
                    assert.equal(line.indexOf('}'), -1)
                    assert.ok(line.length <= 160, line)
                    const count = words(line)
                    assert.ok(count >= 4 && count <= 16, archetype + ' ' + topic + ' ' + count + ' ' + line)
                }
            }
        }
    }
})

test('filled lines read as speech, not archetype narration', function () {
    for (let a = 0; a < ARCHETYPES.length; a++) {
        const archetype = ARCHETYPES[a]
        const bank = bankFor(archetype)
        for (let i = 0; i < bank.length; i++) {
            const line = bank[i]
                .replace(/\{name\}/g, 'Sirocco')
                .replace(/\{place\}/g, 'Willow grove')
                .replace(/\{timeOfDay\}/g, 'in the morning')
            assert.equal(lintLine(line, archetype), '', line)
            assert.equal(line.toLowerCase().indexOf('at sun'), -1)
            assert.equal(new RegExp('\\bthis\\s+' + archetype + '\\b', 'i').test(line), false)
            assert.equal(new RegExp('\\bthe\\s+' + archetype + '\\b', 'i').test(line), false)
        }
        const npc = sampleNpc(archetype)
        for (let seed = 1; seed <= 12; seed++) {
            const line = speakLine(npc, 'smalltalk', seed, seed % 3, SLOTS)
            assert.equal(lintLine(line, archetype), '', line)
        }
    }
    assert.equal(lintLine('The keeper greets the gate at sun.', 'keeper'), 'at sun')
    assert.notEqual(lintLine('I see the the grove today.', 'keeper'), '')
    assert.equal(lintLine('The keeper greets the gate.', 'keeper'), 'narration')
    assert.equal(lintLine('This keeper offers a quiet hello.', 'keeper'), 'this archetype')
    assert.equal(lintLine('I left a {place} here.', 'keeper'), 'brace')
})

test('a turn offers two or three replies plus Bye, and Bye closes', function () {
    const npc = sampleNpc('keeper')
    const ctx = { seed: 5, turn: 0, landmark: 'Willow grove', place: 'Willow grove', timeOfDay: 'at dawn' }
    const turn = startTurn(npc, ctx)
    assert.deepEqual(startTurn(npc, ctx), turn)
    assert.equal(lintLine(turn.line, 'keeper'), '')
    assert.ok(turn.choices.length >= 3 && turn.choices.length <= 4)
    const asks = turn.choices.filter(choice => choice.kind !== 'bye')
    assert.ok(asks.length >= 2 && asks.length <= 3)
    assert.equal(turn.choices[turn.choices.length - 1].kind, 'bye')
    const bye = choose(npc, ctx, turn.choices.length - 1)
    assert.equal(bye.closed, true)
    const next = choose(npc, ctx, 0)
    assert.equal(next.closed, false)
    assert.equal(next.turn, 1)
    assert.equal(lintLine(next.line, 'keeper'), '')
    assert.equal(next.line, speakLine(npc, turn.choices[0].ref, ctx.seed, 1, Object.assign({}, ctx, { turn: 1, topic: turn.choices[0].ref })))
})

test('opening lines do not repeat inside one world across 300 seeds', function () {
    for (let n = 0; n < 300; n++) {
        const world = generateWorld('greeting walk ' + n)
        const seen = {}
        const people = world.npcs
        for (let i = 0; i < people.length; i++) {
            const npc = Object.assign({}, people[i], { index: i })
            const line = speakLine(npc, 'greeting', world.seed, 0, {
                landmark: 'Willow grove',
                place: 'Willow grove',
                name: npc.name,
            })
            assert.equal(seen[line], undefined, world.name + ' ' + line)
            seen[line] = npc.id
        }
    }
})
