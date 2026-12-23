const assert = require('assert')
const test = require('node:test')
const { practiceWorldFor, sanitizeWorld } = require('../src/cards/open-world/spec')
const { generateWorld } = require('../src/cards/open-world/worldgen')
const { hashString } = require('../src/cards/open-world/rng')
const { offlineNotice } = require('../src/cards/open-world/game')

function assertPlayable(world) {
    assert.ok(world.landmarks.length >= 2 && world.landmarks.length <= 6)
    assert.ok(world.npcs.length >= 4 && world.npcs.length <= 6)
    assert.ok(world.gems.length >= 8)
    assert.ok(world.itemDefs.length >= 2)
    assert.ok(world.quests.length >= 3 && world.quests.length <= 5)
    assert.equal(world.enemies.filter(enemy => enemy.model === 'character').length, world.enemies.length)
    const tints = {}
    for (let i = 0; i < world.npcs.length; i++) {
        tints[world.npcs[i].look.tint] = true
        assert.equal(world.npcs[i].look.model, 'character')
    }
    assert.ok(Object.keys(tints).length >= 3)
}

test('beach and ember templates generate complete offline worlds', function () {
    const beach = generateWorld('a quiet beach')
    const ember = generateWorld('ember ridge')
    assert.equal(beach.biome, 'beach')
    assert.equal(ember.biome, 'volcanic')
    assert.notEqual(beach.palette.low, ember.palette.low)
    assert.notEqual(beach.sky.top, ember.sky.top)
    assertPlayable(beach)
    assertPlayable(ember)
    assert.deepEqual(generateWorld('a quiet beach'), beach)
    assert.deepEqual(sanitizeWorld(beach), beach)
})

test('unmatched ideas still fall back to the original three worlds', function () {
    const idea = 'quiet glen'
    const worlds = ['Meadow', 'Dunes', 'Frost']
    const pick = worlds[hashString(idea) % worlds.length]
    const practice = practiceWorldFor(idea)
    assert.equal(practice.name, pick)
    const generated = generateWorld(idea)
    assert.ok(generated.landmarks.length >= 2)
    assert.deepEqual(generateWorld(idea).landmarks, generated.landmarks)
})

test('ash dunes stay on the desert seed path', function () {
    assert.equal(practiceWorldFor('ash dunes').biome, 'desert')
    assert.equal(generateWorld('ash dunes').biome, 'desert')
})

test('a 403 notice never echoes a team id', function () {
    const upstream = 'Your team 65c1deadbeef has used all of its credits.'
    const notice = offlineNotice(403, upstream)
    assert.equal(notice, 'The creator needs xAI credits. Playing offline instead.')
    assert.equal(notice.includes('65c1deadbeef'), false)
    assert.equal(notice.includes('team'), false)
})
