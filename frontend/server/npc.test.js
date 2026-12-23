const assert = require('assert')
const test = require('node:test')
const { ARCHETYPES, TRAITS, generateCast, toEnemySpec } = require('../src/cards/open-world/npc')
const { worldSeed } = require('../src/cards/open-world/rng')
const { practiceWorlds, sanitizeWorld } = require('../src/cards/open-world/spec')
const { decorateWorld, generateWorld } = require('../src/cards/open-world/worldgen')

const BIOMES = ['meadow', 'desert', 'snow', 'swamp', 'beach', 'volcanic']

const MARKS = [
    { id: 'lm-grove', name: 'Willow grove', kind: 'grove', x: 8, z: 0 },
    { id: 'lm-pond', name: 'Still pond', kind: 'pond', x: -8, z: 6 },
    { id: 'lm-well', name: 'Stone well', kind: 'well', x: 0, z: -10 },
]

function assertCast(cast, landmarks) {
    assert.ok(cast.length >= 4 && cast.length <= 6)
    const ids = {}
    const names = {}
    const homes = {}
    for (let i = 0; i < landmarks.length; i++) homes[landmarks[i].id] = true
    let keeper = 0
    let traders = 0
    for (let i = 0; i < cast.length; i++) {
        const npc = cast[i]
        assert.equal(typeof npc.name, 'string')
        assert.ok(npc.name.length > 0 && npc.name.length <= 18)
        assert.equal(ids[npc.id], undefined)
        assert.equal(names[npc.name], undefined)
        ids[npc.id] = true
        names[npc.name] = true
        assert.ok(ARCHETYPES.indexOf(npc.archetype) >= 0)
        if (npc.archetype === 'keeper' || npc.archetype === 'bard') keeper += 1
        if (npc.archetype === 'trader') traders += 1
        assert.ok(npc.traits.length >= 2 && npc.traits.length <= 3)
        const seenTrait = {}
        for (let t = 0; t < npc.traits.length; t++) {
            assert.ok(TRAITS.indexOf(npc.traits[t]) >= 0)
            assert.equal(seenTrait[npc.traits[t]], undefined)
            seenTrait[npc.traits[t]] = true
        }
        assert.equal(homes[npc.home], true)
        assert.ok(npc.relationships.length >= 1)
        assert.equal(typeof npc.x, 'number')
        assert.equal(typeof npc.z, 'number')
    }
    assert.ok(keeper >= 1)
    assert.ok(traders <= 1)
    for (let i = 0; i < cast.length; i++) {
        for (let r = 0; r < cast[i].relationships.length; r++) {
            assert.equal(ids[cast[i].relationships[r].npcId], true)
        }
    }
    for (let i = 0; i < cast.length; i++) {
        for (let j = i + 1; j < cast.length; j++) {
            const dist = Math.hypot(cast[i].x - cast[j].x, cast[i].z - cast[j].z)
            if (dist < 10) assert.notEqual(cast[i].look.tint, cast[j].look.tint)
        }
    }
}

test('every cast member is a complete person across 500 seeds', function () {
    for (let seed = 1; seed <= 500; seed++) {
        const cast = generateCast(seed, BIOMES[seed % BIOMES.length], MARKS)
        assertCast(cast, MARKS)
        assert.deepEqual(generateCast(seed, BIOMES[seed % BIOMES.length], MARKS), cast)
    }
})

test('seeded worlds and the meadow practice cast keep the same rules', function () {
    for (let n = 0; n < 40; n++) {
        const world = generateWorld('glen path ' + n)
        assert.deepEqual(sanitizeWorld(world), world)
        assertCast(world.npcs, world.landmarks)
        assert.ok(world.enemies.length >= 4 && world.enemies.length <= 6)
        assert.equal(world.enemies.filter(enemy => enemy.model === 'character').length, world.enemies.length)
        assert.ok(world.enemies.length >= 4 && world.enemies.length <= 6)
        for (let i = 0; i < world.enemies.length; i++) {
            assert.equal(world.enemies[i].npcId, world.npcs[i].id)
            assert.equal(world.enemies[i].count, 1)
        }
    }
    const meadow = decorateWorld(practiceWorlds()[0], worldSeed('Meadow'))
    assert.deepEqual(sanitizeWorld(meadow), meadow)
    assertCast(meadow.npcs, meadow.landmarks)
    assert.deepEqual(meadow.npcs.map(npc => npc.name), ['Lina', 'Bram', 'Nia', 'Pip', 'Tess'])
    assert.equal(meadow.enemies[0].name, 'Lina')
    assert.equal(meadow.enemies[0].npcId, 'npc-lina')
    const linaDist = Math.hypot(meadow.enemies[0].x, meadow.enemies[0].z)
    assert.ok(linaDist >= 7 && linaDist <= 10, 'Lina path cue ' + linaDist)
    assert.equal(meadow.enemies[1].loot, 'leaf-cap')
    assert.equal(meadow.enemies[1].group, 'grove')
    assert.equal(meadow.enemies[2].group, 'grove')
    const spec = toEnemySpec(meadow.npcs[0], meadow.npcs)
    assert.equal(spec.npcId, 'npc-lina')
    assert.equal(spec.count, 1)
    assert.ok(spec.health >= 8 && spec.health <= 60)
    assert.ok(spec.damage >= 3 && spec.damage <= 14)
})
