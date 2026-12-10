const assert = require('assert')
const test = require('node:test')
const {
    ARCHETYPES,
    TOPICS,
    choose,
    corpusFor,
    markovAccept,
    speakLine,
    startTurn,
} = require('../src/cards/open-world/dialogue')

const SLOTS = {
    playerTitle: 'traveler',
    landmark: 'Willow grove',
    friend: 'Bram',
    item: 'berries',
    'item.plural': 'berries',
    n: 'three',
    catchphrase: 'The meadow keeps us.',
    pet: 'the lamb',
    victim: 'someone',
    name: 'Lina',
    role: 'Grove keeper',
}

function words(line) {
    return line.split(/\s+/).filter(function (word) { return word.length > 0 }).length
}

function sampleNpc(archetype) {
    return {
        id: 'npc-lina',
        name: 'Lina',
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
        for (let t = 0; t < TOPICS.length; t++) {
            const topic = TOPICS[t]
            for (const turn of [0, 1, 2, 4]) {
                for (const seed of [1, 99, 123456, 0x5ad7c1e2]) {
                    const line = speakLine(npc, topic, seed, turn, SLOTS)
                    const again = speakLine(npc, topic, seed, turn, SLOTS)
                    assert.equal(again, line)
                    assert.equal(line.indexOf('{'), -1)
                    assert.ok(line.length <= 160, line)
                    const count = words(line)
                    assert.ok(count >= 4 && count <= 16, archetype + ' ' + topic + ' ' + count + ' ' + line)
                }
            }
        }
    }
})

test('markov lines are accepted only when they are new, sized, and unbraced', function () {
    const novel = 'Purple rabbits sing loudly under moonlight'
    assert.equal(words(novel), 6)
    for (let a = 0; a < ARCHETYPES.length; a++) {
        const corpus = corpusFor(ARCHETYPES[a])
        assert.ok(corpus.length >= 30 && corpus.length <= 50)
        const seen = {}
        for (let i = 0; i < corpus.length; i++) {
            assert.equal(markovAccept(corpus[i], corpus), false)
            assert.equal(seen[corpus[i]], undefined)
            seen[corpus[i]] = true
            assert.ok(words(corpus[i]) >= 4 && words(corpus[i]) <= 16)
        }
        assert.equal(markovAccept('Hello {friend} today now', corpus), false)
        assert.equal(markovAccept('Too short now', corpus), false)
        assert.equal(markovAccept(novel, corpus), true)
        const npc = sampleNpc(ARCHETYPES[a])
        for (let seed = 1; seed <= 20; seed++) {
            const line = speakLine(npc, 'smalltalk', seed, 1, SLOTS)
            assert.equal(corpus.indexOf(line), -1)
            assert.equal(line.indexOf('{'), -1)
        }
    }
})

test('a turn offers two or three replies plus Bye, and Bye closes', function () {
    const npc = sampleNpc('keeper')
    const ctx = { seed: 5, turn: 0, landmark: 'Willow grove', friend: 'Bram', catchphrase: 'The grove keeps us.' }
    const turn = startTurn(npc, ctx)
    assert.deepEqual(startTurn(npc, ctx), turn)
    assert.equal(turn.line.indexOf('{'), -1)
    assert.ok(turn.choices.length >= 3 && turn.choices.length <= 4)
    const asks = turn.choices.filter(choice => choice.kind !== 'bye')
    assert.ok(asks.length >= 2 && asks.length <= 3)
    assert.equal(turn.choices[turn.choices.length - 1].kind, 'bye')
    const bye = choose(npc, ctx, turn.choices.length - 1)
    assert.equal(bye.closed, true)
    const next = choose(npc, ctx, 0)
    assert.equal(next.closed, false)
    assert.equal(next.turn, 1)
    assert.equal(next.line.indexOf('{'), -1)
    assert.equal(next.line, speakLine(npc, turn.choices[0].ref, ctx.seed, 1, {
        playerTitle: 'traveler',
        landmark: 'Willow grove',
        friend: 'Bram',
        item: 'berries',
        'item.plural': 'berries',
        n: 'three',
        catchphrase: 'The grove keeps us.',
        pet: 'the lamb',
        victim: 'someone',
        name: 'Lina',
        role: 'Grove keeper',
    }))
})
