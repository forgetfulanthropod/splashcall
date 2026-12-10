const assert = require('assert')
const test = require('node:test')
const { buildPlacements, sanitizeWorld } = require('../src/cards/open-world/spec')
const { generateWorld } = require('../src/cards/open-world/worldgen')

function same(idea) {
    const world = generateWorld(idea)
    assert.deepEqual(generateWorld(idea), world)
    assert.deepEqual(sanitizeWorld(world), world)
    return world
}

test('generateWorld is deterministic and already sanitized', function () {
    const village = same('a misty fishing village')
    const glen = same('quiet glen')
    assert.notDeepEqual(village, glen)
    assert.ok(village.gems.length >= 8 && village.gems.length <= 14)
    assert.ok(village.landmarks.length >= 2 && village.landmarks.length <= 5)
    assert.equal(typeof village.seed, 'number')
    assert.equal(village.seed, generateWorld('A misty fishing village').seed)
})

test('landmarks stay apart and props stay 2 m clear of them', function () {
    const ideas = ['meadow', 'quiet glen', 'ash dunes', 'a misty fishing village', 'frost', '']
    for (let n = 0; n < ideas.length; n++) {
        const world = same(ideas[n])
        const marks = world.landmarks
        for (let i = 0; i < marks.length; i++) {
            assert.ok(Math.hypot(marks[i].x, marks[i].z) >= 3)
            assert.ok(Math.hypot(marks[i].x, marks[i].z) <= 18)
            assert.ok(marks[i].r >= 1.5 && marks[i].r <= 5)
            assert.ok(marks[i].name.length <= 20)
            for (let j = i + 1; j < marks.length; j++) {
                const dist = Math.hypot(marks[i].x - marks[j].x, marks[i].z - marks[j].z)
                assert.ok(dist >= 7, ideas[n] + ' ' + dist)
            }
        }
        const spots = buildPlacements(world)
        for (let s = 0; s < spots.length; s++) {
            for (let i = 0; i < marks.length; i++) {
                const dist = Math.hypot(spots[s].x - marks[i].x, spots[s].z - marks[i].z)
                assert.ok(dist >= 2, ideas[n] + ' ' + spots[s].asset + ' ' + dist)
            }
        }
    }
})
