const assert = require('assert')
const test = require('node:test')
const { COAST_GROUND, DESERT_GROUND, LAND_RING, meadowFog } = require('../src/cards/open-world/biome')
const { practiceWorldFor, sanitizeWorld } = require('../src/cards/open-world/spec')
const { applyDressing, generateWorld } = require('../src/cards/open-world/worldgen')

function dressingOf(idea) {
    return generateWorld(idea).dressing
}

test('the same idea lays down the same props and fog', function () {
    const first = dressingOf('a misty fishing village')
    const second = dressingOf('a misty fishing village')
    assert.deepEqual(second.props, first.props)
    assert.deepEqual(second.fog, first.fog)
    assert.deepEqual(sanitizeWorld(generateWorld('a misty fishing village')).dressing, first)
})

test('a misty fishing village is thick pale fog and a village', function () {
    const world = generateWorld('A Misty Fishing Village!')
    const plain = generateWorld('a misty fishing village')
    const dressing = world.dressing
    const meadow = meadowFog()
    assert.deepEqual(dressing.kits, ['village'])
    assert.deepEqual(dressing.fog, plain.dressing.fog)
    assert.ok(dressing.props.filter(function (prop) { return prop.kind === 'hut' }).length >= 2)
    assert.ok(plain.dressing.props.filter(function (prop) { return prop.kind === 'hut' }).length >= 2)
    assert.equal(dressing.fog.color, '#e7eef2')
    assert.ok(dressing.fog.density > meadow.density)
    assert.equal(dressing.palette.ground, COAST_GROUND)
    assert.ok(dressing.props.some(function (prop) { return prop.kind === 'hut' }))
    assert.ok(dressing.props.some(function (prop) { return prop.kind === 'dock' }))
    const pond = world.landmarks.filter(function (mark) { return mark.kind === 'pond' })[0]
    const dock = dressing.props.filter(function (prop) { return prop.kind === 'dock' })[0]
    assert.ok(pond != null)
    const dist = Math.hypot(dock.x - pond.x, dock.z - pond.z)
    assert.ok(dist > dock.collide)
    assert.ok(dist < pond.r + 0.8)
})

test('a desert bazaar is sandy ground and stalls', function () {
    const dressing = dressingOf('a desert bazaar')
    assert.deepEqual(dressing.kits, ['bazaar'])
    assert.equal(dressing.palette.ground, DESERT_GROUND)
    assert.equal(dressing.fog.color, '#f0d2a0')
    assert.ok(dressing.props.filter(function (prop) { return prop.kind === 'stall' }).length >= 2)
})

test('an unknown idea falls back to the meadow kit', function () {
    const dressing = dressingOf('bright pebbles')
    const meadow = meadowFog()
    assert.deepEqual(dressing.kits, ['meadow'])
    assert.equal(dressing.fog.near, meadow.near)
    assert.equal(dressing.fog.far, meadow.far)
    assert.equal(dressing.fog.density, meadow.density)
    assert.ok(dressing.props.length >= 2)
    assert.ok(dressing.props.every(function (prop) { return prop.kind === 'tuft' }))
})

test('sanitize keeps a dressing the creator already sent', function () {
    const sent = dressingOf('a desert bazaar')
    const base = sanitizeWorld(practiceWorldFor('meadow'))
    const kept = sanitizeWorld(Object.assign({}, base, { dressing: sent }))
    assert.deepEqual(kept.dressing, sent)
    const again = applyDressing(kept, 'a misty fishing village')
    assert.deepEqual(again.dressing.kits, ['bazaar'])
    assert.equal(again.dressing.props[0].kind, 'stall')
})

test('the place name follows the idea, and the Meadow stays the Meadow', function () {
    assert.equal(generateWorld('A Misty Fishing Village!').name, 'Misty Fishing Village')
    assert.equal(generateWorld('a misty fishing village').name, 'Misty Fishing Village')
    assert.equal(generateWorld('a desert bazaar').name, 'Desert Bazaar')
    assert.equal(generateWorld('meadow').name, 'Meadow')
    assert.equal(generateWorld('').name, 'Meadow')
})

test('spawn is on land and the village pond stays outside that ring', function () {
    const world = generateWorld('a misty fishing village')
    const props = world.dressing.props
    assert.ok(props.filter(function (prop) { return prop.kind === 'hut' }).length >= 2)
    for (let i = 0; i < world.landmarks.length; i++) {
        const mark = world.landmarks[i]
        const dist = Math.hypot(mark.x, mark.z)
        assert.ok(dist + 0.001 >= mark.r, mark.kind + ' covers spawn')
        if (mark.kind === 'pond' || mark.kind === 'dock') {
            assert.ok(dist - mark.r + 0.001 >= LAND_RING, mark.kind + ' ' + (dist - mark.r))
        }
    }
})

test('trees stay out of water ponds', function () {
    const { buildPlacements } = require('../src/cards/open-world/spec')
    for (let n = 0; n < 40; n++) {
        const world = generateWorld(n % 2 === 0 ? 'a misty fishing village' : 'grove clearing ' + n)
        const spots = buildPlacements(world)
        const marks = world.landmarks || []
        for (let i = 0; i < spots.length; i++) {
            if (!/Tree/.test(spots[i].asset)) continue
            for (let m = 0; m < marks.length; m++) {
                if (marks[m].kind !== 'pond' && marks[m].kind !== 'dock') continue
                const dist = Math.hypot(spots[i].x - marks[m].x, spots[i].z - marks[m].z)
                assert.ok(dist >= marks[m].r + 0.8, world.name + ' tree in ' + marks[m].kind)
            }
        }
    }
})

test('props stay off gems and NPC homes across 300 seeds', function () {
    for (let n = 0; n < 300; n++) {
        const idea = n % 3 === 0
            ? 'misty village ' + n
            : n % 3 === 1
                ? 'desert bazaar ' + n
                : 'quiet walk ' + n
        const world = generateWorld(idea)
        const props = world.dressing.props
        const gems = world.gems
        const marks = world.landmarks
        for (let m = 0; m < marks.length; m++) {
            const dist = Math.hypot(marks[m].x, marks[m].z)
            assert.ok(dist + 0.001 >= marks[m].r, idea + ' spawn ' + marks[m].kind)
        }
        assert.ok(props.length >= 2, idea)
        for (let i = 0; i < props.length; i++) {
            const prop = props[i]
            assert.ok(Math.hypot(prop.x, prop.z) + prop.collide <= 135, idea + ' ' + prop.id)
            for (let g = 0; g < gems.length; g++) {
                const dist = Math.hypot(prop.x - gems[g].x, prop.z - gems[g].z)
                assert.ok(dist >= prop.collide, idea + ' gem ' + prop.id)
            }
            for (let p = 0; p < world.npcs.length; p++) {
                const npc = world.npcs[p]
                let home = null
                for (let m = 0; m < marks.length; m++) {
                    if (marks[m].id === npc.home) home = marks[m]
                }
                assert.ok(home != null, idea + ' ' + npc.id)
                const dist = Math.hypot(prop.x - home.x, prop.z - home.z)
                assert.ok(dist >= prop.collide, idea + ' home ' + prop.id)
            }
        }
    }
})
