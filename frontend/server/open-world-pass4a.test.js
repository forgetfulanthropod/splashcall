const assert = require('assert')
const fs = require('fs')
const path = require('path')
const test = require('node:test')
const { PLAY_RADIUS, SKIRT_INNER, SKIRT_OUTER, WORLD_GROUND_SIZE } = require('../src/cards/open-world/constants')
const { generateWorld } = require('../src/cards/open-world/worldgen')
const { bindTerrainLayout, terrainHeight, pondRimY, pondWaterY, POND_DEPTH } = require('../src/cards/open-world/terrain')
const { fallenDrawOffset, settleFallenY, slopeTilt } = require('../src/cards/open-world/fallen')

test('sky skirt inner radius sits outside the 135 m play basin', function () {
    assert.ok(SKIRT_INNER > PLAY_RADIUS, 'SKIRT_INNER ' + SKIRT_INNER + ' must be > PLAY_RADIUS')
    assert.ok(SKIRT_INNER >= 148)
    assert.equal(SKIRT_OUTER, WORLD_GROUND_SIZE)
    const sky = fs.readFileSync(path.join(__dirname, '../src/cards/open-world/sky.ts'), 'utf8')
    assert.match(sky, /SKIRT_INNER/)
    assert.doesNotMatch(sky, /const inner = 50/)
    assert.doesNotMatch(sky, /RingGeometry\(48,/)
})

test('pond bowl dips the center below the rim and keeps water under the bank', function () {
    const world = generateWorld('meadow')
    bindTerrainLayout(world)
    const pond = world.landmarks.find(mark => mark.kind === 'pond' || mark.id === 'lm-pond')
    assert.ok(pond, 'meadow has a pond landmark')
    const center = terrainHeight(pond.x, pond.z, world.hills)
    const rim = pondRimY(pond, world.hills)
    const water = pondWaterY(pond, world.hills)
    assert.ok(rim - center > 0.45, 'rim-center delta ' + (rim - center))
    assert.ok(rim - center >= 0.7, 'bowl should reach most of the 0.85-1.05 m dip, got ' + (rim - center))
    assert.ok(POND_DEPTH >= 0.85 && POND_DEPTH <= 1.05)
    assert.ok(water < rim - 0.08, 'water ' + water + ' below rim ' + rim)
    assert.ok(water > center + 0.12, 'water ' + water + ' above basin ' + center)
    const rimSample = terrainHeight(pond.x + pond.r, pond.z, world.hills)
    assert.ok(Math.abs(rimSample - rim) < 0.35)
})

test('landmark pads flatten grove, well, shrine, ruin, camp, and dock', function () {
    const ideas = ['meadow', 'a quiet beach', 'ember ridge', 'sand dunes at noon', 'frost']
    const kinds = { grove: true, well: true, shrine: true, ruin: true, camp: true, dock: true }
    for (let i = 0; i < ideas.length; i++) {
        const world = generateWorld(ideas[i])
        bindTerrainLayout(world)
        for (let m = 0; m < world.landmarks.length; m++) {
            const mark = world.landmarks[m]
            if (kinds[mark.kind] !== true) continue
            const center = terrainHeight(mark.x, mark.z, world.hills)
            const edge = terrainHeight(mark.x + mark.r * 0.35, mark.z, world.hills)
            const rim = terrainHeight(mark.x + Math.min(1.6, mark.r * 0.5), mark.z, world.hills)
            assert.ok(Math.abs(center - edge) < 0.28, ideas[i] + ' ' + mark.kind + ' pad slope ' + Math.abs(center - edge))
            assert.ok(Math.abs(center - rim) < 0.04, ideas[i] + ' ' + mark.kind + ' pad interior ' + Math.abs(center - rim))
        }
    }
})

test('fallenPose samples ground after the sideways draw shift and settles onto the slope', function () {
    const worldSrc = fs.readFileSync(path.join(__dirname, '../src/cards/open-world/world.ts'), 'utf8')
    const drawAt = worldSrc.indexOf('fallenDrawOffset')
    const groundAt = worldSrc.indexOf('const ground = heightAt(drawX, drawZ)')
    assert.ok(drawAt > 0 && groundAt > drawAt, 'ground must be sampled after drawX/drawZ')
    assert.match(worldSrc, /settleFallenY\(fallenBox\.min\.y, ground\)/)
    const shifted = fallenDrawOffset(0, 0, 0.2, 0, 0)
    assert.ok(Math.hypot(shifted.drawX, shifted.drawZ) > 0.8)
    const world = generateWorld('meadow')
    bindTerrainLayout(world)
    const x = 18
    const z = -11
    const ground = terrainHeight(x, z, world.hills)
    const floatingMin = ground + 0.42
    const lift = settleFallenY(floatingMin, ground)
    assert.ok(lift < 0, 'a floating body must drop, lift=' + lift)
    assert.ok(Math.abs(floatingMin + lift - ground) < 1e-9)
    const tilt = slopeTilt(0.4, -0.2)
    assert.ok(Math.abs(tilt.pitch) > 0)
    assert.ok(Math.abs(tilt.roll) > 0)
})

test('practice toast is gone from live openPractice', function () {
    const src = fs.readFileSync(path.join(__dirname, '../src/cards/open-world/OpenWorld.tsx'), 'utf8')
    assert.doesNotMatch(src, /Practice world\. It works with no server\./)
    assert.match(src, /data-compass/)
    assert.match(src, /data-glide/)
})
