const assert = require('assert')
const test = require('node:test')
const { PLAY_RADIUS, RIM_START, WORLD_GROUND_SIZE } = require('../src/cards/open-world/constants')
const { glideStep, RUN_SPEED, WALK_SPEED } = require('../src/cards/open-world/game')
const { PLAY_RADIUS: GEM_RADIUS } = require('../src/cards/open-world/gems')
const { PLAY_RADIUS: QUEST_RADIUS } = require('../src/cards/open-world/quests')
const { generateWorld } = require('../src/cards/open-world/worldgen')
const { sanitizeWorld } = require('../src/cards/open-world/spec')

test('shared scale is the 135 m play radius', function () {
    assert.equal(PLAY_RADIUS, 135)
    assert.equal(RIM_START, 122)
    assert.equal(WORLD_GROUND_SIZE, 340)
    assert.equal(GEM_RADIUS, 135)
    assert.equal(QUEST_RADIUS, 135)
    assert.ok(RUN_SPEED > WALK_SPEED)
    assert.ok(RUN_SPEED >= 8)
})

test('each biome lays 5-6 triangle-rule POIs, paths, breadcrumbs, and chests', function () {
    const ideas = ['meadow', 'a quiet beach', 'ember ridge', 'sand dunes at noon', 'frost']
    for (let i = 0; i < ideas.length; i++) {
        const world = generateWorld(ideas[i])
        assert.ok(world.landmarks.length >= 5 && world.landmarks.length <= 6, ideas[i])
        const dists = world.landmarks.map(mark => Math.hypot(mark.x, mark.z)).sort((a, b) => a - b)
        assert.ok(dists[0] >= 14 && dists[0] <= 28, ideas[i] + ' foreground ' + dists[0])
        assert.ok(dists[dists.length - 1] >= 80, ideas[i] + ' far ' + dists[dists.length - 1])
        for (let a = 0; a < world.landmarks.length; a++) {
            assert.ok(dists[a] <= PLAY_RADIUS)
            for (let b = a + 1; b < world.landmarks.length; b++) {
                const gap = Math.hypot(world.landmarks[a].x - world.landmarks[b].x, world.landmarks[a].z - world.landmarks[b].z)
                assert.ok(gap >= 18, ideas[i] + ' spacing ' + gap)
            }
        }
        assert.ok(world.paths.length >= 1)
        assert.ok(world.paths[0].points.length >= 4)
        assert.ok(world.chests.length >= 4 && world.chests.length <= 6)
        assert.ok(world.gems.length >= 12)
        const near = world.gems.filter(gem => Math.hypot(gem.x, gem.z) <= 6)
        assert.ok(near.length >= 2, ideas[i] + ' near gems ' + near.length)
        const lina = world.npcs[0]
        const cue = Math.hypot(lina.x, lina.z)
        assert.ok(cue >= 7 && cue <= 12, ideas[i] + ' cue ' + cue)
        assert.deepEqual(sanitizeWorld(world).chests, world.chests)
    }
})

test('hold-jump glide lowers fall speed only while descending', function () {
    const falling = glideStep(-2, 0.05, true, true)
    const plain = glideStep(-2, 0.05, false, true)
    assert.equal(falling.gliding, true)
    assert.equal(plain.gliding, false)
    assert.ok(falling.vy > plain.vy)
    const rising = glideStep(4, 0.05, true, false)
    assert.equal(rising.gliding, false)
})

test('legacy worlds without chests or paths still sanitize', function () {
    const world = sanitizeWorld({
        name: 'Meadow',
        biome: 'meadow',
        landmarks: [
            { id: 'lm-grove', name: 'Willow grove', kind: 'grove', x: 8, z: 0, r: 4 },
            { id: 'lm-pond', name: 'Still pond', kind: 'pond', x: -8, z: 6, r: 3.5 },
        ],
        gems: [
            { id: 'g0', x: 2, z: -2, value: 1 },
            { id: 'g1', x: 3, z: 1, value: 1 },
        ],
    })
    assert.equal(world.chests, undefined)
    assert.equal(world.paths, undefined)
    assert.equal(world.landmarks.length, 2)
})
