const assert = require('assert')
const test = require('node:test')
const { PLAY_RADIUS } = require('../src/cards/open-world/constants')
const { generateWorld } = require('../src/cards/open-world/worldgen')
const { bindTerrainLayout, terrainHeight, slopeDegrees, pondRimY, pondWaterY, POND_DEPTH } = require('../src/cards/open-world/terrain')
const { overlaps } = require('../src/cards/open-world/villages')
const { hitNearbyFoes } = require('../src/cards/open-world/foes')
const { sanitizeWorld } = require('../src/cards/open-world/spec')

const IDEAS = ['meadow', 'a quiet beach', 'ember ridge', 'sand dunes at noon', 'frost']

function reliefOf(world) {
    bindTerrainLayout(world)
    let minY = 1e9
    let maxY = -1e9
    for (let x = -PLAY_RADIUS; x <= PLAY_RADIUS; x += 5) {
        for (let z = -PLAY_RADIUS; z <= PLAY_RADIUS; z += 5) {
            if (Math.hypot(x, z) > PLAY_RADIUS) continue
            const y = terrainHeight(x, z, world.hills)
            if (y < minY) minY = y
            if (y > maxY) maxY = y
        }
    }
    return { minY, maxY, relief: maxY - minY }
}

function alongRampGrade(world, ramp) {
    let max = 0
    for (let i = 1; i < ramp.points.length; i++) {
        const a = ramp.points[i - 1]
        const b = ramp.points[i]
        const dist = Math.hypot(b.x - a.x, b.z - a.z)
        if (dist < 0.2) continue
        const grade = Math.atan(Math.abs(terrainHeight(b.x, b.z, world.hills) - terrainHeight(a.x, a.z, world.hills)) / dist) * 180 / Math.PI
        if (grade > max) max = grade
    }
    return max
}

test('playable relief is at least 18 m in every biome', function () {
    for (let i = 0; i < IDEAS.length; i++) {
        const world = generateWorld(IDEAS[i])
        const span = reliefOf(world)
        assert.ok(span.relief >= 18, IDEAS[i] + ' relief ' + span.relief)
        assert.ok(span.relief <= 36, IDEAS[i] + ' relief too tall ' + span.relief)
        const spawn = terrainHeight(0, 0, world.hills)
        assert.ok(spawn >= 18 && spawn <= 26, IDEAS[i] + ' spawn overlook ' + spawn)
    }
})

test('pond basin dip and grove pad stay intact', function () {
    const meadow = generateWorld('meadow')
    bindTerrainLayout(meadow)
    const pond = meadow.landmarks.find(mark => mark.kind === 'pond')
    assert.ok(pond, 'meadow pond')
    const center = terrainHeight(pond.x, pond.z, meadow.hills)
    const rim = pondRimY(pond, meadow.hills)
    const water = pondWaterY(pond, meadow.hills)
    assert.ok(rim - center >= 0.7, 'pond dip ' + (rim - center))
    assert.ok(POND_DEPTH >= 0.85 && POND_DEPTH <= 1.05)
    assert.ok(water < rim - 0.08)
    const grove = meadow.landmarks.find(mark => mark.kind === 'grove')
    assert.ok(grove, 'meadow grove')
    const pad = terrainHeight(grove.x, grove.z, meadow.hills)
    const offsets = [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]
    for (let i = 0; i < offsets.length; i++) {
        const sample = terrainHeight(grove.x + offsets[i][0], grove.z + offsets[i][1], meadow.hills)
        assert.ok(Math.abs(sample - pad) <= 1.6, 'grove pad delta ' + Math.abs(sample - pad))
        assert.ok(Math.abs(sample - pad) < 0.08, 'grove interior ' + Math.abs(sample - pad))
    }
})

test('ramps stay walkable and escarpment faces stay steep', function () {
    const world = generateWorld('meadow')
    bindTerrainLayout(world)
    assert.ok(Array.isArray(world.ramps) && world.ramps.length >= 3)
    for (let i = 0; i < world.ramps.length; i++) {
        const grade = alongRampGrade(world, world.ramps[i])
        assert.ok(grade <= 32, world.ramps[i].id + ' ramp grade ' + grade)
    }
    const shrine = world.cliffZones.find(zone => zone.id === 'cliff-shrine')
    assert.ok(shrine)
    const face = slopeDegrees(shrine.x, shrine.z + shrine.radiusZ + 1.6, world.hills)
    assert.ok(face > 38, 'escarpment slope ' + face)
})

test('village hubs have 5-8 buildings with clear footprints and seating', function () {
    for (let i = 0; i < IDEAS.length; i++) {
        const world = generateWorld(IDEAS[i])
        bindTerrainLayout(world)
        const hub = world.buildings.filter(bld => bld.hubId === 'hub-village')
        assert.ok(hub.length >= 5 && hub.length <= 8, IDEAS[i] + ' hub buildings ' + hub.length)
        for (let a = 0; a < hub.length; a++) {
            const dist = Math.hypot(hub[a].x, hub[a].z)
            assert.ok(dist >= 21.5 && dist <= 42.5, IDEAS[i] + ' building dist ' + dist)
            const y = terrainHeight(hub[a].x, hub[a].z, world.hills)
            assert.ok(Math.abs(hub[a].y - y) < 0.2, IDEAS[i] + ' building y ' + hub[a].y + ' vs ' + y)
            for (let b = a + 1; b < hub.length; b++) {
                assert.equal(overlaps(hub[a], hub[b], 0.15), false, hub[a].id + ' overlaps ' + hub[b].id)
            }
        }
        assert.deepEqual(sanitizeWorld(world).buildings.length, world.buildings.length)
    }
})

test('forests, cliffs, bridges, updrafts, and wild foes are present and grounded', function () {
    for (let i = 0; i < IDEAS.length; i++) {
        const world = generateWorld(IDEAS[i])
        bindTerrainLayout(world)
        assert.ok(world.forestZones.length >= 3 && world.forestZones.length <= 6, IDEAS[i] + ' forests')
        assert.ok(world.cliffZones.length >= 4, IDEAS[i] + ' cliffs')
        assert.ok(world.bridgeSpans.length >= 1, IDEAS[i] + ' bridges')
        assert.ok(world.updrafts.length >= 4 && world.updrafts.length <= 6, IDEAS[i] + ' updrafts')
        assert.ok(world.wildFoes.length >= 4 && world.wildFoes.length <= 6, IDEAS[i] + ' foes')
        for (let f = 0; f < world.wildFoes.length; f++) {
            const foe = world.wildFoes[f]
            assert.ok(Math.hypot(foe.x, foe.z) >= 18, foe.id + ' too close to spawn')
            const y = terrainHeight(foe.x, foe.z, world.hills)
            assert.ok(Math.abs(foe.y - y) < 0.25, foe.id + ' floating')
        }
        for (let u = 0; u < world.updrafts.length; u++) {
            const col = world.updrafts[u]
            assert.ok(col.topY > col.baseY)
            assert.ok(col.radius > 1)
        }
    }
})

test('hitNearby never aggroes peaceful villagers', function () {
    const world = generateWorld('meadow')
    const villagers = world.npcs.map(npc => ({
        id: npc.id,
        name: npc.name,
        x: npc.x,
        z: npc.z,
        disposition: 'calm',
        hostile: false,
        mood: 'calm',
    }))
    const origin = { x: villagers[1].x, z: villagers[1].z }
    const result = hitNearbyFoes(world.wildFoes, villagers, origin, 40, 6, 0.4)
    assert.equal(result.hits.filter(hit => String(hit.id).indexOf('npc-') === 0).length, 0)
    assert.ok(result.peacefulUntouched.length >= 4)
    for (let i = 0; i < villagers.length; i++) {
        assert.equal(villagers[i].hostile, false)
        assert.equal(villagers[i].disposition, 'calm')
    }
})
