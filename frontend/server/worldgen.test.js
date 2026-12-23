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
    assert.ok(village.gems.length >= 12 && village.gems.length <= 18)
    assert.ok(village.landmarks.length >= 5 && village.landmarks.length <= 6)
    assert.ok(Array.isArray(village.paths) && village.paths.length >= 1)
    assert.ok(Array.isArray(village.chests) && village.chests.length >= 4 && village.chests.length <= 6)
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
            assert.ok(Math.hypot(marks[i].x, marks[i].z) <= 135)
            assert.ok(marks[i].r >= 1.5 && marks[i].r <= 9.5)
            assert.ok(marks[i].name.length <= 20)
            for (let j = i + 1; j < marks.length; j++) {
                const dist = Math.hypot(marks[i].x - marks[j].x, marks[i].z - marks[j].z)
                assert.ok(dist >= 18, ideas[n] + ' ' + dist)
            }
        }
        const spots = buildPlacements(world)
        for (let s = 0; s < spots.length; s++) {
            for (let i = 0; i < marks.length; i++) {
                const dist = Math.hypot(spots[s].x - marks[i].x, spots[s].z - marks[i].z)
                assert.ok(dist >= 2, ideas[n] + ' ' + spots[s].asset + ' ' + dist)
            }
        }
        const along = world.landmarks.map(mark => mark.x * (-Math.sin(0.62)) + mark.z * (-Math.cos(0.62)))
        const nearest = Math.min.apply(null, world.landmarks.map(mark => Math.hypot(mark.x, mark.z)))
        const farthest = Math.max.apply(null, along)
        assert.ok(nearest >= 14 && nearest <= 28, ideas[n] + ' foreground ' + nearest)
        assert.ok(farthest >= 80 && farthest <= 130, ideas[n] + ' weenie ' + farthest)
    }
})

test('saved v1 worlds without paths or chests still decorate', function () {
    const world = generateWorld('meadow')
    const legacy = Object.assign({}, world, { paths: undefined, chests: undefined })
    delete legacy.paths
    delete legacy.chests
    const again = require('../src/cards/open-world/worldgen').decorateWorld(legacy, world.seed)
    assert.ok(Array.isArray(again.landmarks) && again.landmarks.length >= 2)
    assert.ok(Array.isArray(again.gems) && again.gems.length >= 8)
})
