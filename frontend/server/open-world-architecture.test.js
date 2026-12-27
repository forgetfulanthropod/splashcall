const assert = require('assert')
const fs = require('fs')
const path = require('path')
const test = require('node:test')
const esbuild = require('esbuild')
const THREE = require('three')

const OW = path.join(__dirname, '../src/cards/open-world')
const FRONTEND = path.join(__dirname, '..')

const rng = require('../src/cards/open-world/rng')
const constants = require('../src/cards/open-world/constants')
const spec = require('../src/cards/open-world/spec')
const worldgen = require('../src/cards/open-world/worldgen')
const terrain = require('../src/cards/open-world/terrain')
const game = require('../src/cards/open-world/game')
const gems = require('../src/cards/open-world/gems')
const items = require('../src/cards/open-world/items')
const npcLib = require('../src/cards/open-world/npc')
const quests = require('../src/cards/open-world/quests')
const relations = require('../src/cards/open-world/relations')
const dialogue = require('../src/cards/open-world/dialogue')
const layout = require('../src/cards/open-world/layout')
const saveProgress = require('../src/cards/open-world/save-progress')
const aidyn = require('../src/cards/open-world/aidyn-combat')
const elevation = require('../src/cards/open-world/elevation')
const villages = require('../src/cards/open-world/villages')
const faust = require('../src/cards/open-world/faust-chest-story')

/*
 * Open World architecture spec: "100 Green Squares".
 * Each test title is a plain-English sentence about how Open World is built.
 * Covers all 10 architectural chapters (100+ green squares), including Aidyn Chronicles turn-based combat.
 *
 * The renderer modules (foliage, architecture, art, wildlife, actors) are TypeScript that imports
 * three's examples without a file extension, so Node cannot require them directly. They are bundled
 * once with the repo's own esbuild into memory and loaded from there, so the tests exercise the real
 * placement code without writing files or touching the network.
 */
let bundled = null
function render() {
    if (bundled != null) return bundled
    const entry = [
        "export * as foliage from './src/cards/open-world/foliage'",
        "export * as architecture from './src/cards/open-world/architecture'",
        "export * as art from './src/cards/open-world/art'",
        "export * as wildlife from './src/cards/open-world/wildlife'",
        "export * as actors from './src/cards/open-world/actors'",
    ].join('\n')
    const result = esbuild.buildSync({
        stdin: { contents: entry, resolveDir: FRONTEND, loader: 'ts', sourcefile: 'open-world-architecture-entry.ts' },
        bundle: true,
        write: false,
        platform: 'node',
        format: 'cjs',
        target: 'node20',
        logLevel: 'silent',
    })
    const mod = new module.constructor(path.join(FRONTEND, 'open-world-architecture-bundle.cjs'))
    mod.filename = path.join(FRONTEND, 'open-world-architecture-bundle.cjs')
    mod.paths = module.paths
    mod._compile(result.outputFiles[0].text, mod.filename)
    bundled = mod.exports
    return bundled
}
const Module = module.constructor

const BIOMES = [
    { idea: 'meadow', biome: 'meadow', kind: 'meadow' },
    { idea: 'a quiet beach', biome: 'beach', kind: 'beach' },
    { idea: 'ember ridge', biome: 'volcanic', kind: 'ember' },
    { idea: 'sand dunes at noon', biome: 'desert', kind: 'dunes' },
    { idea: 'frost', biome: 'snow', kind: 'frost' },
]

const worlds = {}
function worldFor(idea) {
    if (worlds[idea] == null) worlds[idea] = worldgen.generateWorld(idea)
    return worlds[idea]
}

function heightFn(world) {
    terrain.bindTerrainLayout(world)
    return (x, z) => terrain.terrainHeight(x, z)
}

function source(file) {
    return fs.readFileSync(path.join(OW, file), 'utf8')
}

function lineOf(text, needle) {
    const at = text.indexOf(needle)
    assert.ok(at >= 0, 'expected to find ' + JSON.stringify(needle))
    return text.slice(0, at).split('\n').length
}

const forestCache = {}
function forestFor(idea) {
    if (forestCache[idea] != null) return forestCache[idea]
    const world = worldFor(idea)
    const kind = render().art.biomeKind(world)
    const heightAt = heightFn(world)
    const scene = new THREE.Scene()
    const colliders = []
    const handle = render().foliage.spawnFoliage(scene, world, spec.buildPlacements(world), heightAt, world.landmarks, colliders, kind)
    const trees = []
    const m = new THREE.Matrix4()
    const p = new THREE.Vector3()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3()
    const buckets = []
    for (const child of scene.children) {
        if (!/^foliage-trees/.test(child.name)) continue
        buckets.push({ name: child.name, count: child.count })
        for (let i = 0; i < child.count; i++) {
            child.getMatrixAt(i, m)
            m.decompose(p, q, s)
            trees.push({ x: p.x, z: p.z, bucket: child.name })
        }
    }
    forestCache[idea] = { world, kind, scene, colliders, handle, trees, buckets }
    return forestCache[idea]
}

const archCache = {}
function architectureFor(idea, buildings, bridges) {
    const key = idea + '|' + JSON.stringify(buildings || null) + '|' + JSON.stringify(bridges || null)
    if (archCache[key] != null) return archCache[key]
    const world = worldFor(idea)
    const kind = render().art.biomeKind(world)
    const heightAt = heightFn(world)
    const scene = new THREE.Scene()
    const handle = render().architecture.spawnArchitecture(scene, world, world.landmarks, heightAt, kind, buildings, bridges)
    const solid = handle.root.getObjectByName('landmark-solid')
    const out = { world, kind, root: handle.root, solid, verts: solid.geometry.getAttribute('position').count, heightAt }
    archCache[key] = out
    return out
}

function reliefOf(world) {
    const heightAt = heightFn(world)
    let min = Infinity
    let max = -Infinity
    for (let x = -120; x <= 120; x += 6) {
        for (let z = -120; z <= 120; z += 6) {
            if (Math.hypot(x, z) > constants.RIM_START) continue
            const y = heightAt(x, z)
            min = Math.min(min, y)
            max = Math.max(max, y)
        }
    }
    return max - min
}

// ---------------------------------------------------------------- Chapter 1
test.describe('Chapter 1 - World Seed & 5 Biomes', function () {
    test('C1.01 The same world idea always hashes to the same seed, ignoring case, spacing, and edge punctuation', function () {
        const a = rng.worldSeed('Ember Ridge')
        assert.equal(a, rng.worldSeed('  ember   ridge '))
        assert.equal(a, rng.worldSeed('...Ember Ridge!'))
        assert.equal(rng.normalizeIdea('  A Quiet   BEACH. '), 'a quiet beach')
        assert.ok(Number.isInteger(a) && a > 0)
    })

    test('C1.02 Different world ideas hash to different seeds, and an empty idea still gets a usable non-zero seed', function () {
        const seeds = new Set(BIOMES.map(b => rng.worldSeed(b.idea)))
        assert.equal(seeds.size, BIOMES.length)
        assert.ok(rng.worldSeed('') >= 1)
        assert.equal(rng.worldSeed(''), rng.worldSeed('   '))
    })

    test('C1.03 Five biome classifiers turn Meadow, Beach, Ember, Dunes, and Frost ideas into five distinct biomes', function () {
        const kinds = new Set()
        for (const b of BIOMES) {
            const world = worldFor(b.idea)
            assert.equal(world.biome, b.biome, b.idea)
            assert.equal(render().art.biomeKind(world), b.kind, b.idea)
            kinds.add(b.kind)
        }
        assert.equal(kinds.size, 5)
    })

    test('C1.04 Each of the five biomes paints its own ground palette', function () {
        const lows = BIOMES.map(b => worldFor(b.idea).palette.low)
        assert.equal(new Set(lows).size, 5, lows.join(','))
        for (const b of BIOMES) assert.match(worldFor(b.idea).palette.low, /^#[0-9a-f]{6}$/i)
    })

    test('C1.05 Each of the five biomes has its own sky colors and fog color', function () {
        const tops = BIOMES.map(b => worldFor(b.idea).sky.top)
        const fogs = BIOMES.map(b => worldFor(b.idea).dressing.fog.color)
        assert.equal(new Set(tops).size, 5, tops.join(','))
        assert.equal(new Set(fogs).size, 5, fogs.join(','))
    })

    test('C1.06 Each of the five biomes gets its own sunlight and ambient lighting', function () {
        const looks = BIOMES.map(b => render().art.lightingFor(b.kind))
        const keys = looks.map(l => [l.sun, l.sunIntensity, l.hemiSky, l.sunElev].join('|'))
        assert.equal(new Set(keys).size, 5, keys.join(' / '))
        for (const l of looks) {
            assert.ok(l.sunIntensity > 0 && l.fogFar > l.fogNear)
        }
    })

    test('C1.07 When the world creator is offline, the practice world picker still returns a sanitized world for every biome keyword', function () {
        assert.equal(spec.practiceWorldFor('frost peaks').biome, 'snow')
        assert.equal(spec.practiceWorldFor('lava fields').biome, 'volcanic')
        assert.equal(spec.practiceWorldFor('seaside').biome, 'beach')
        assert.equal(spec.practiceWorldFor('sand dunes').biome, 'desert')
        assert.equal(spec.practiceWorldFor('').biome, 'meadow')
        assert.equal(spec.practiceWorlds().length, 3)
        for (const w of spec.practiceWorlds()) assert.deepEqual(spec.sanitizeWorld(w), w)
    })

    test('C1.08 The playable world is a 135 m radius basin whose mountain rim starts at 122 m', function () {
        assert.equal(constants.PLAY_RADIUS, 135)
        assert.equal(constants.RIM_START, 122)
        assert.ok(constants.RIM_START < constants.PLAY_RADIUS)
        assert.ok(constants.WORLD_GROUND_SIZE / 2 > constants.PLAY_RADIUS)
        assert.equal(gems.PLAY_RADIUS, constants.PLAY_RADIUS)
    })

    test('C1.09 Every generated landmark, chest, gem, and NPC stands inside the play radius', function () {
        for (const b of BIOMES) {
            const w = worldFor(b.idea)
            for (const list of [w.landmarks, w.chests, w.gems, w.npcs]) {
                for (const item of list) assert.ok(Math.hypot(item.x, item.z) <= constants.PLAY_RADIUS, b.idea)
            }
        }
    })

    test('C1.10 Generating the same idea twice, or sanitizing it again, returns an identical stable world', function () {
        for (const b of BIOMES) {
            const first = worldgen.generateWorld(b.idea)
            const second = worldgen.generateWorld(b.idea)
            assert.deepEqual(second, first, b.idea)
            assert.equal(first.seed, rng.worldSeed(b.idea))
            assert.deepEqual(spec.sanitizeWorld(first).chests, first.chests)
        }
    })
})

// ---------------------------------------------------------------- Chapter 2
test.describe('Chapter 2 - Elevation, Terraces, Cliffs, Bridges & Gliding', function () {
    test('C2.01 The ground height function is deterministic: the same spot always returns the same height', function () {
        const w = worldFor('meadow')
        const h1 = heightFn(w)
        const samples = [[0, 0], [12.5, -30], [-80, 44], [60, 60]].map(([x, z]) => h1(x, z))
        heightFn(worldFor('frost'))
        const h2 = heightFn(worldFor('meadow'))
        const again = [[0, 0], [12.5, -30], [-80, 44], [60, 60]].map(([x, z]) => h2(x, z))
        assert.deepEqual(again, samples)
        for (const y of samples) assert.ok(Number.isFinite(y))
    })

    test('C2.02 Every biome has steep terraced elevation relief of at least 18 m inside the rim', function () {
        for (const b of BIOMES) {
            const relief = reliefOf(worldFor(b.idea))
            assert.ok(relief >= 18, b.kind + ' relief ' + relief)
            const layout = elevation.layoutElevation(b.biome)
            assert.ok(layout.cliffZones.length >= 1, b.kind + ' cliffs')
            assert.ok(layout.ramps.length >= 1, b.kind + ' ramps')
        }
        assert.ok(elevation.RIDGE_HEIGHT - elevation.GORGE_FLOOR >= 18)
    })

    test('C2.03 Slope gradients are finite everywhere and every biome has cliff-steep ground somewhere', function () {
        for (const b of BIOMES) {
            const h = heightFn(worldFor(b.idea))
            let steep = 0
            for (let x = -110; x <= 110; x += 10) {
                for (let z = -110; z <= 110; z += 10) {
                    const g = terrain.slopeGradient(x, z)
                    assert.ok(Number.isFinite(g.dx) && Number.isFinite(g.dz), b.idea)
                    if (Math.hypot(g.dx, g.dz) > 0.8) steep += 1
                }
            }
            assert.ok(steep > 0, b.idea + ' has no steep slope')
            assert.ok(Number.isFinite(h(0, 0)))
        }
    })

    test('C2.04 Cliff faces are painted as rock strata by the terrain shader once the ground tilts past the cliff threshold', function () {
        const art = source('terrain-art.ts')
        assert.match(art, /owCliff = 1\.0 - smoothstep\(0\.42, 0\.78, owNy\)/)
        assert.match(art, /owStrata = 1\.0 - smoothstep\(0\.65, 0\.88, owNy\)/)
    })

    test('C2.05 Landmark pads flatten the ground so wells, groves, shrines, and ruins sit on level terraces', function () {
        for (const b of BIOMES) {
            const w = worldFor(b.idea)
            const h = heightFn(w)
            for (const mark of w.landmarks) {
                if (mark.kind === 'pond') continue
                let min = Infinity
                let max = -Infinity
                for (let k = 0; k < 8; k++) {
                    const y = h(mark.x + Math.cos(k / 8 * Math.PI * 2) * 1.5, mark.z + Math.sin(k / 8 * Math.PI * 2) * 1.5)
                    min = Math.min(min, y)
                    max = Math.max(max, y)
                }
                assert.ok(max - min < 0.05, b.idea + ' ' + mark.kind + ' pad varies ' + (max - min))
            }
        }
        assert.equal(terrain.PAD_KINDS.well, true)
        assert.equal(terrain.PAD_KINDS.pond, undefined)
    })

    test('C2.06 Each pond is carved into a basin about 0.95 m deep, with the water surface between the basin floor and the rim', function () {
        assert.equal(terrain.POND_DEPTH, 0.95)
        let ponds = 0
        for (const b of BIOMES) {
            const w = worldFor(b.idea)
            const h = heightFn(w)
            for (const mark of w.landmarks) {
                if (mark.kind !== 'pond') continue
                ponds += 1
                const floor = h(mark.x, mark.z)
                const rim = terrain.pondRimY(mark)
                const water = terrain.pondWaterY(mark)
                assert.ok(rim - floor > 0.6, 'pond dip ' + (rim - floor))
                assert.ok(water > floor && water < rim, 'water ' + water + ' floor ' + floor + ' rim ' + rim)
                assert.ok(terrain.pondReach(mark) > mark.r)
            }
        }
        assert.ok(ponds >= 1)
    })

    test('C2.07 The spawn point sits on a gentle plateau so the traveler starts on steady ground', function () {
        for (const b of BIOMES) {
            const h = heightFn(worldFor(b.idea))
            const c = h(0, 0)
            for (let k = 0; k < 16; k++) {
                const y = h(Math.cos(k) * 4, Math.sin(k) * 4)
                assert.ok(Math.abs(y - c) < 1.6, b.idea + ' spawn varies ' + Math.abs(y - c))
            }
        }
    })

    test('C2.08 The rim climbs into a mountain skirt around land biomes, while the Beach rim falls away toward the sea', function () {
        function rimMax(idea) {
            const h = heightFn(worldFor(idea))
            let max = -Infinity
            for (let a = 0; a < 64; a++) max = Math.max(max, h(Math.cos(a / 64 * Math.PI * 2) * 134, Math.sin(a / 64 * Math.PI * 2) * 134))
            return max
        }
        for (const idea of ['meadow', 'ember ridge', 'sand dunes at noon', 'frost']) assert.ok(rimMax(idea) > 20, idea + ' rim ' + rimMax(idea))
        assert.ok(rimMax('a quiet beach') < 12, 'beach rim ' + rimMax('a quiet beach'))
    })

    test('C2.09 Bridge spans cross gorges and water, and thermal updraft columns provide vertical lift for gliding', function () {
        const spans = elevation.bridgeSpans()
        assert.ok(spans.length >= 1, 'elevation bridge spans')
        for (const idea of ['meadow', 'a quiet beach']) {
            const base = architectureFor(idea)
            const bridged = architectureFor(idea, undefined, [{ id: 'span-1', startX: -30, startZ: -40, endX: -18, endZ: -38, kind: 'stone' }])
            assert.notEqual(bridged.verts, base.verts, idea)
            assert.ok(bridged.verts > 0)
        }
        const cols = elevation.updrafts()
        assert.ok(cols.length >= 1, 'updraft columns')
        const c = cols[0]
        assert.ok(elevation.updraftLift(c.x, c.baseY + 2, c.z, cols) > 0, 'lift inside column')
        assert.equal(elevation.updraftLift(c.x + 80, c.baseY + 2, c.z + 80, cols), 0, 'no lift far away')
    })

    test('C2.10 Holding jump while falling glides: fall speed is capped by gentle glide gravity instead of full gravity', function () {
        const falling = game.glideStep(-2, 0.05, true, true)
        const plain = game.glideStep(-2, 0.05, false, true)
        assert.equal(falling.gliding, true)
        assert.equal(plain.gliding, false)
        assert.ok(falling.vy > plain.vy, 'glide falls slower')
        assert.ok(game.GLIDE_GRAVITY < game.GRAVITY)
        assert.ok(game.GLIDE_FORWARD > 0)
        assert.equal(game.glideStep(3, 0.05, true, false).gliding, false, 'rising does not glide')
    })
})

// ---------------------------------------------------------------- Chapter 3
test.describe('Chapter 3 - Forests, Instanced Trees & Flora', function () {
    const MIN_TREES = { meadow: 180, frost: 170, ember: 120, beach: 110, dunes: 90 }

    test('C3.01 Every biome grows a full forest: at least 180 trees in Meadow, 170 in Frost, 120 in Ember, 110 on the Beach, and 90 in the Dunes', function () {
        for (const b of BIOMES) {
            const f = forestFor(b.idea)
            assert.ok(f.handle.treeCount >= MIN_TREES[b.kind], b.kind + ' trees ' + f.handle.treeCount)
            assert.equal(f.trees.length, f.handle.treeCount)
        }
    })

    test('C3.02 No biome is a barren plain: tree counts stay above the richness floor for every biome', function () {
        for (const b of BIOMES) assert.ok(forestFor(b.idea).handle.treeCount >= 90, b.kind)
    })

    test('C3.03 Trees are drawn as instanced meshes, one draw call per tree silhouette bucket', function () {
        for (const b of BIOMES) {
            const f = forestFor(b.idea)
            assert.ok(f.buckets.length >= 3, b.kind + ' buckets ' + f.buckets.length)
            for (const child of f.scene.children) {
                if (/^foliage-trees/.test(child.name)) assert.equal(child.isInstancedMesh, true)
            }
        }
    })

    test('C3.04 Three tree silhouette buckets are used in every biome, and Meadow adds a fourth willow silhouette', function () {
        for (const b of BIOMES) assert.ok(forestFor(b.idea).buckets.length >= 3, b.kind)
        assert.ok(forestFor('meadow').buckets.some(x => x.name === 'foliage-trees-3' && x.count > 0))
        const foliage = source('foliage.ts')
        assert.match(foliage, /function treeSilhouette\(/)
        assert.match(foliage, /function willowGeometry\(/)
    })

    test('C3.05 The spawn sightline tunnel stays clear: no tree blocks the view cone from spawn toward the skyline landmark', function () {
        for (const b of BIOMES) {
            const f = forestFor(b.idea)
            for (const t of f.trees) {
                const along = t.x * constants.LOOK_X + t.z * constants.LOOK_Z
                const side = t.x * constants.PERP_X + t.z * constants.PERP_Z
                const half = along < 16 ? 6.2 + along * 0.12 : 8.1 + (along - 16) * 0.22
                const inCone = along >= 1.2 && along <= 92 && Math.abs(Math.atan2(side, along)) < 0.145 && Math.abs(side) < Math.min(14.2, half)
                assert.equal(inCone, false, b.kind + ' tree in sightline at ' + t.x.toFixed(1) + ',' + t.z.toFixed(1))
            }
        }
    })

    test('C3.06 Trees never grow in ponds or water', function () {
        for (const b of BIOMES) {
            const f = forestFor(b.idea)
            for (const t of f.trees) assert.equal(render().art.inWater(t.x, t.z, f.world.landmarks, 0.9), false, b.kind)
        }
    })

    test('C3.07 Trees keep out of the spawn clearing and stay inside the play rim', function () {
        for (const b of BIOMES) {
            const f = forestFor(b.idea)
            for (const t of f.trees) {
                const d = Math.hypot(t.x, t.z)
                assert.ok(d >= 7.2, b.kind + ' tree near spawn ' + d)
                assert.ok(d <= constants.PLAY_RADIUS - 6 + 0.01, b.kind + ' tree past rim ' + d)
            }
        }
    })

    test('C3.08 Trees keep a minimum spacing of about 2 m so trunks do not overlap', function () {
        for (const b of BIOMES) {
            const trees = forestFor(b.idea).trees
            let minGap = Infinity
            for (let i = 0; i < trees.length; i++) {
                for (let j = i + 1; j < trees.length; j++) {
                    minGap = Math.min(minGap, Math.hypot(trees[i].x - trees[j].x, trees[i].z - trees[j].z))
                }
            }
            assert.ok(minGap >= 2.1, b.kind + ' min gap ' + minGap)
        }
    })

    test('C3.09 Forest placement is deterministic: the same seed plants the same trees in the same places', function () {
        const a = forestFor('frost').trees.map(t => t.x.toFixed(4) + ',' + t.z.toFixed(4)).sort()
        const world = worldgen.generateWorld('frost')
        const kind = render().art.biomeKind(world)
        const scene = new THREE.Scene()
        render().foliage.spawnFoliage(scene, world, spec.buildPlacements(world), heightFn(world), world.landmarks, [], kind)
        const m = new THREE.Matrix4()
        const p = new THREE.Vector3()
        const q = new THREE.Quaternion()
        const s = new THREE.Vector3()
        const b = []
        for (const child of scene.children) {
            if (!/^foliage-trees/.test(child.name)) continue
            for (let i = 0; i < child.count; i++) {
                child.getMatrixAt(i, m)
                m.decompose(p, q, s)
                b.push(p.x.toFixed(4) + ',' + p.z.toFixed(4))
            }
        }
        assert.deepEqual(b.sort(), a)
    })

    test('C3.10 Every tree trunk and rock registers a collider, and ground-cover bushes are scattered as instanced flora', function () {
        for (const b of BIOMES) {
            const f = forestFor(b.idea)
            assert.ok(f.colliders.length >= f.handle.treeCount, b.kind + ' colliders ' + f.colliders.length)
            for (const c of f.colliders) assert.ok(c.r > 0 && Number.isFinite(c.x) && Number.isFinite(c.z))
            const bushes = f.scene.children.find(c => c.name === 'foliage-bushes')
            assert.ok(bushes != null && bushes.count > 100, b.kind + ' bushes')
        }
    })
})

// ---------------------------------------------------------------- Chapter 4
test.describe('Chapter 4 - Villages, Buildings, Landmarks & Sightlines', function () {
    test('C4.01 Every biome builds a village hub ringed by at least five buildings (inn, smithy, cottages, and stalls)', function () {
        const arch = source('architecture.ts')
        const slots = arch.slice(arch.indexOf('const slots = ['), arch.indexOf(']', arch.indexOf('const slots = [')))
        const count = (slots.match(/kind: '/g) || []).length
        assert.ok(count >= 5, 'default hamlet slots ' + count)
        for (const b of BIOMES) {
            const base = architectureFor(b.idea)
            const single = architectureFor(b.idea, [{ kind: 'cottage', x: 60, z: 60 }])
            assert.ok(base.verts > single.verts + 3000, b.kind + ' default village adds buildings: ' + base.verts + ' vs ' + single.verts)
        }
    })

    test('C4.02 A listed building set replaces the default village ring, so village layouts can be authored per world', function () {
        const one = architectureFor('meadow', [{ kind: 'cottage', x: 60, z: 60 }])
        const three = architectureFor('meadow', [
            { kind: 'cottage', x: 60, z: 60 },
            { kind: 'inn', x: 66, z: 52 },
            { kind: 'smithy', x: 54, z: 52 },
        ])
        assert.ok(three.verts > one.verts)
    })

    test('C4.03 Building foundations are grounded from the lowest footprint corner, with the floor set just above the highest corner', function () {
        const arch = source('architecture.ts')
        assert.match(arch, /return \{ floor: maxY \+ 0\.14, minY, maxY \}/)
        assert.match(arch, /const bottom = minY - 2\.4/)
        for (const b of BIOMES) {
            const h = heightFn(worldFor(b.idea))
            const seated = villages.seatBuildings(villages.placeBuildings(b.biome), h)
            assert.ok(seated.length >= 5, b.kind)
            for (const bld of seated) {
                const corners = villages.foundationCorners(bld)
                assert.equal(corners.length, 4)
                assert.ok(Number.isFinite(bld.y), b.kind + ' seated y')
            }
            const a = architectureFor(b.idea)
            a.solid.geometry.computeBoundingBox()
            assert.ok(Number.isFinite(a.solid.geometry.boundingBox.min.y), b.kind + ' finite plinth')
        }
    })

    test('C4.04 Meadow raises a windmill on the skyline and the Beach raises a lighthouse', function () {
        assert.ok(architectureFor('meadow').root.getObjectByName('windmill-rotor') != null)
        assert.ok(architectureFor('meadow').root.getObjectByName('windmill-sails') != null)
        assert.ok(architectureFor('a quiet beach').root.getObjectByName('lighthouse-beam') != null)
        assert.equal(architectureFor('frost').root.getObjectByName('lighthouse-beam'), undefined)
    })

    test('C4.05 Every biome has a tall skyline landmark rising well above the village rooftops', function () {
        for (const b of BIOMES) {
            const a = architectureFor(b.idea)
            a.solid.geometry.computeBoundingBox()
            const top = a.solid.geometry.boundingBox.max.y
            assert.ok(top >= 15, b.kind + ' skyline top ' + top)
        }
    })

    test('C4.06 The skyline landmark stands ahead of spawn, 70-95 m along the opening view direction', function () {
        for (const b of BIOMES) {
            const a = architectureFor(b.idea)
            const pos = a.solid.geometry.getAttribute('position')
            let bestY = -Infinity
            let top = [0, 0]
            for (let i = 0; i < pos.count; i++) {
                if (pos.getY(i) > bestY) {
                    bestY = pos.getY(i)
                    top = [pos.getX(i), pos.getZ(i)]
                }
            }
            const along = top[0] * constants.LOOK_X + top[1] * constants.LOOK_Z
            const side = top[0] * constants.PERP_X + top[1] * constants.PERP_Z
            assert.ok(along >= 70 && along <= 95, b.kind + ' along ' + along)
            assert.ok(Math.abs(side) < 16, b.kind + ' side ' + side)
        }
    })

    test('C4.07 Each world places 5-6 landmarks that stay at least 18 m apart and inside the play radius', function () {
        for (const b of BIOMES) {
            const marks = worldFor(b.idea).landmarks
            assert.ok(marks.length >= 5 && marks.length <= 6, b.idea)
            for (let i = 0; i < marks.length; i++) {
                assert.ok(Math.hypot(marks[i].x, marks[i].z) <= constants.PLAY_RADIUS)
                for (let j = i + 1; j < marks.length; j++) {
                    const gap = Math.hypot(marks[i].x - marks[j].x, marks[i].z - marks[j].z)
                    assert.ok(gap >= 18, b.idea + ' spacing ' + gap)
                }
            }
        }
    })

    test('C4.08 Landmarks follow the triangle rule: a foreground point of interest near spawn and a far one toward the horizon', function () {
        for (const b of BIOMES) {
            const dists = worldFor(b.idea).landmarks.map(m => Math.hypot(m.x, m.z)).sort((x, y) => x - y)
            assert.ok(dists[0] >= 14 && dists[0] <= 28, b.idea + ' foreground ' + dists[0])
            assert.ok(dists[dists.length - 1] >= 80, b.idea + ' far ' + dists[dists.length - 1])
        }
    })

    test('C4.09 Dirt paths link spawn to the landmarks, and path color follows the biome', function () {
        for (const b of BIOMES) {
            const w = worldFor(b.idea)
            assert.ok(w.paths.length >= 4, b.idea)
            for (const p of w.paths) assert.ok(p.points.length >= 3, b.idea + ' path points ' + p.points.length)
        }
        const colors = new Set(['meadow', 'beach', 'ember', 'dunes', 'frost'].map(k => constants.pathColorFor(k)))
        assert.equal(colors.size, 5)
    })

    test('C4.10 Village and landmark architecture is deterministic for the same world seed', function () {
        const a = architectureFor('ember ridge')
        const world = worldgen.generateWorld('ember ridge')
        const scene = new THREE.Scene()
        const handle = render().architecture.spawnArchitecture(scene, world, world.landmarks, heightFn(world), render().art.biomeKind(world))
        const solid = handle.root.getObjectByName('landmark-solid')
        assert.deepEqual(Array.from(solid.geometry.getAttribute('position').array), Array.from(a.solid.geometry.getAttribute('position').array))
    })
})

// ---------------------------------------------------------------- Chapter 5
test.describe('Chapter 5 - Chests, Gems, Items & Trader', function () {
    test('C5.01 Every biome hides 4-6 treasure chests, each with a unique id and a gem reward between 1 and 12', function () {
        for (const b of BIOMES) {
            const chests = worldFor(b.idea).chests
            assert.ok(chests.length >= 4 && chests.length <= 6, b.idea + ' chests ' + chests.length)
            assert.equal(new Set(chests.map(c => c.id)).size, chests.length)
            for (const c of chests) {
                assert.ok(c.gems >= 1 && c.gems <= 12, c.id + ' gems ' + c.gems)
                assert.ok(c.kind === 'chest' || c.kind === 'relic')
            }
        }
    })

    test('C5.02 Chests are placed away from spawn and at least 12 m apart, and chest ids never collide with gem ids', function () {
        for (const b of BIOMES) {
            const w = worldFor(b.idea)
            const gemIds = new Set(w.gems.map(g => g.id))
            for (let i = 0; i < w.chests.length; i++) {
                const c = w.chests[i]
                assert.ok(Math.hypot(c.x, c.z) >= 10, b.idea + ' chest near spawn')
                assert.ok(Math.hypot(c.x, c.z) <= constants.PLAY_RADIUS)
                assert.equal(gemIds.has(c.id), false, 'chest id ' + c.id + ' equals a gem id')
                for (let j = i + 1; j < w.chests.length; j++) {
                    assert.ok(Math.hypot(c.x - w.chests[j].x, c.z - w.chests[j].z) >= 12, b.idea + ' chests too close')
                }
            }
        }
    })

    test('C5.03 Chest placement is deterministic, and older saved worlds without chests get chests added when decorated', function () {
        for (const b of BIOMES) assert.deepEqual(worldgen.generateWorld(b.idea).chests, worldFor(b.idea).chests)
        const legacy = Object.assign({}, worldFor('meadow'))
        delete legacy.chests
        const decorated = worldgen.decorateWorld(legacy, legacy.seed)
        assert.ok(Array.isArray(decorated.chests) && decorated.chests.length >= 4)
    })

    test('C5.04 Opened chests persist in openedChests and collectedGems so an opened chest stays open after reload', function () {
        const world = source('world.ts')
        assert.match(world, /openedChests\.indexOf\(chestList\[i\]\.id\) >= 0/)
        assert.match(world, /spawnChest\(chestList\[i\], already\)/)
        const chest = worldFor('meadow').chests[0]
        const normalized = saveProgress.normalizeOpenedChests([chest.id, chest.id, '', 42])
        assert.deepEqual(normalized, [chest.id])
        const merged = saveProgress.mergeCollectedWithChests(['g0'], [chest.id])
        assert.deepEqual(merged, ['g0', chest.id])
        assert.equal(saveProgress.chestAlreadyOpen([chest.id], [], chest.id), true)
        assert.equal(saveProgress.chestAlreadyOpen([], [chest.id], chest.id), true)
        assert.equal(saveProgress.chestAlreadyOpen([], ['g0'], chest.id), false)
    })

    test('C5.05 A chest can only be opened once, keeps its hinged lid visibly open, and pays a deterministic gem-and-potion reward', function () {
        const world = source('world.ts')
        const start = world.indexOf('function openChest(')
        assert.ok(start > 0)
        const body = world.slice(start, start + 650)
        assert.match(body, /if \(chest\.opened\) return false/)
        assert.match(body, /chest\.opened = true/)
        assert.match(body, /chest\.mesh\.visible = true/)
        assert.match(body, /chest\.lidT = 1/)
        const r1 = aidyn.chestReward('chest-meadow-0')
        const r2 = aidyn.chestReward('chest-meadow-0')
        assert.deepEqual(r1, r2)
        assert.ok(r1.gems >= 3 && r1.gems <= 7)
        assert.ok(r1.item === 'healing-potion' || r1.item === 'stamina-tonic')
    })

    test('C5.06 Opening a chest emits its loot event and OpenWorld guards against double-paying an already-opened chest id', function () {
        const world = source('world.ts')
        const start = world.indexOf('function openChest(')
        assert.match(world.slice(start, start + 750), /type: 'chest', id: chest\.id, value: chest\.gems, loot: chest\.loot/)
        const ui = source('OpenWorld.tsx')
        assert.match(ui, /chestAlreadyOpen\(openedChestsRef\.current, collectedRef\.current, lootId\)/)
        const chest = worldFor('frost').chests[0]
        const snap = { quests: worldFor('frost').quests, bag: { stacks: [] }, wallet: { gems: 0, lifetime: 0 } }
        const rows = quests.startProgress(snap.quests)
        const result = quests.questReducer(rows, { type: 'gem', value: chest.gems }, snap)
        assert.equal(result.world.wallet.gems, chest.gems)
    })

    test('C5.07 Gems are scattered across the world with at least two near spawn, and collecting one adds its worth to the wallet', function () {
        for (const b of BIOMES) {
            const w = worldFor(b.idea)
            assert.ok(w.gems.length >= 12, b.idea)
            assert.ok(w.gems.filter(g => Math.hypot(g.x, g.z) <= 6).length >= 2, b.idea)
        }
        const first = gems.collectGem(gems.emptyWallet(), { value: 3 })
        assert.equal(first.wallet.gems, 3)
        const capped = gems.collectGem(first.wallet, { value: 9 })
        assert.equal(capped.wallet.gems, 8, 'gem worth tops out at 5')
        assert.equal(capped.wallet.lifetime, 8)
    })

    test('C5.08 Every world ships an item catalog and pickups lying in the grass, and the bag stacks items up to a limit', function () {
        for (const b of BIOMES) {
            const w = worldFor(b.idea)
            assert.ok(w.itemDefs.length >= 2, b.idea)
            assert.ok(Array.isArray(w.pickups) && w.pickups.length >= 1, b.idea)
            const ids = new Set(w.itemDefs.map(d => d.id))
            for (const p of w.pickups) assert.ok(ids.has(p.item), b.idea + ' pickup ' + p.item)
        }
        const catalog = game.catalogFrom(worldFor('meadow'))
        const berry = catalog.berry
        assert.ok(berry != null)
        let bag = game.emptyBag()
        bag = game.addItem(bag, berry, 3).bag
        assert.equal(game.countItem(bag, 'berry'), 3)
        bag = game.removeItem(bag, 'berry', 1).bag
        assert.equal(game.countItem(bag, 'berry'), 2)
    })

    test('C5.09 The trader stocks priced wares, charges gems on purchase, and refuses a sale when the wallet is short', function () {
        for (const b of BIOMES) {
            const stock = worldFor(b.idea).traderStock
            assert.ok(stock.length >= 1, b.idea)
            for (const ware of stock) assert.ok(ware.price >= 0 && ware.price <= 40, ware.id + ' price ' + ware.price)
        }
        const def = worldFor('meadow').itemDefs[0]
        const bought = items.buyFromTrader({ gems: 10, lifetime: 10 }, { stacks: [] }, def, 4)
        assert.equal(bought.ok, true)
        assert.equal(bought.wallet.gems, 6)
        assert.equal(bought.wallet.lifetime, 10, 'lifetime gems are not reduced by spending')
        const refused = items.buyFromTrader({ gems: 1, lifetime: 1 }, { stacks: [] }, def, 4)
        assert.equal(refused.ok, false)
        assert.equal(refused.reason, 'short')
        assert.equal(refused.wallet.gems, 1)
    })

    test('C5.10 Item rarity climbs from common to legendary, trader prices rise from common through epic, and legendary gear is never sold', function () {
        assert.deepEqual(items.RARITIES, ['common', 'uncommon', 'rare', 'epic', 'legendary'])
        const prices = ['common', 'uncommon', 'rare', 'epic'].map(r => items.priceFor(r, () => 0.5))
        for (let i = 1; i < prices.length; i++) assert.ok(prices[i] > prices[i - 1], prices.join(','))
        assert.equal(items.priceFor('legendary', () => 0.5), 0)
    })

    test('C5.11 Opening a chest plays an everyone-rated interactive Faust chest story that advances through choices and can be skipped', function () {
        assert.ok(faust.FAUST_CHEST_STORIES.length >= 4)
        for (const story of faust.FAUST_CHEST_STORIES) {
            assert.equal(faust.storyIsEveryoneRated(story), true, story.id + ' must stay E-rated')
        }
        const s0 = faust.startChestStory('chest-0', 'meadow', 12345, { gems: 5, itemName: 'Healing Potion' })
        assert.equal(s0.done, false)
        assert.ok(faust.lootLine(s0.loot).includes('5 Gems'))
        const s1 = faust.advanceChestStory(s0, 0)
        assert.equal(s1.beatIndex, 1)
        const skipped = faust.skipChestStory(s0)
        assert.ok(skipped.beatIndex === skipped.beatCount - 1 || skipped.done)
        assert.equal(faust.advanceChestStory(skipped).done, true)
    })
})

// ---------------------------------------------------------------- Chapter 6
test.describe('Chapter 6 - NPCs, Dialogue, Quests & Peaceful-Unless-Struck Relations', function () {
    test('C6.01 Every biome is populated by a cast of named NPCs with unique ids, archetypes, and temperaments', function () {
        for (const b of BIOMES) {
            const npcs = worldFor(b.idea).npcs
            assert.ok(npcs.length >= 4, b.idea + ' npcs ' + npcs.length)
            assert.equal(new Set(npcs.map(n => n.id)).size, npcs.length)
            for (const n of npcs) {
                assert.ok(typeof n.name === 'string' && n.name.length > 0)
                assert.ok(Math.hypot(n.x, n.z) <= constants.PLAY_RADIUS)
            }
        }
    })

    test('C6.02 NPC casts are deterministic per seed, and the Meadow practice cast keeps its familiar villagers', function () {
        const a = npcLib.generateCast(rng.worldSeed('frost'), 'snow', worldFor('frost').landmarks)
        const b = npcLib.generateCast(rng.worldSeed('frost'), 'snow', worldFor('frost').landmarks)
        assert.deepEqual(a, b)
        const meadow = worldFor('meadow').npcs.map(n => n.name)
        assert.ok(meadow.includes('Lina'))
    })

    test('C6.03 Each NPC becomes a world actor with dialogue lines, and a missing line falls back to a quiet default', function () {
        const w = worldFor('meadow')
        assert.equal(w.enemies.length, w.npcs.length)
        for (const e of w.enemies) assert.ok(Array.isArray(e.dialogue))
        const world = source('world.ts')
        assert.match(world, /near\.npc\.dialogue\.length > 0 \? near\.npc\.dialogue : \['The day is quiet\.'\]/)
    })

    test('C6.04 Dialogue works offline from built-in line banks, and the same NPC, topic, and turn always speak the same line', function () {
        const who = { id: 'npc-ann', archetype: 'keeper', name: 'Ann' }
        const first = dialogue.startTurn(who, { seed: 7, turn: 0, topic: 'greeting' })
        const again = dialogue.startTurn(who, { seed: 7, turn: 0, topic: 'greeting' })
        assert.equal(first.line, again.line)
        assert.ok(first.line.length > 0)
        assert.ok(Array.isArray(first.choices) && first.choices.length >= 1)
        assert.ok(dialogue.bankFor('keeper').length > 0)
        assert.equal(dialogue.bankFor('not-an-archetype'), dialogue.bankFor('keeper'))
    })

    test('C6.05 An NPC who holds a grudge answers warily and offers an apology instead of normal conversation', function () {
        const who = { id: 'npc-ann', archetype: 'keeper', name: 'Ann' }
        const wary = dialogue.startTurn(who, { seed: 7, disposition: 'hostile' })
        assert.equal(wary.topic, 'wary')
        assert.ok(wary.choices.some(c => c.kind === 'apologize'))
    })

    test('C6.06 Every world carries 3-5 quests built from the quest templates, and each quest starts available or locked', function () {
        for (const b of BIOMES) {
            const w = worldFor(b.idea)
            assert.ok(w.quests.length >= 3 && w.quests.length <= 5, b.idea + ' quests ' + w.quests.length)
            for (const q of w.quests) assert.ok(quests.QUEST_TYPES.includes(q.type), q.type)
            const rows = quests.startProgress(w.quests)
            assert.equal(rows.length, w.quests.length)
            for (const r of rows) assert.ok(r.state === 'available' || r.state === 'locked', r.state)
        }
    })

    test('C6.07 Accepting a quest moves it to active and tracks it, and quest progress survives a save round trip', function () {
        const w = worldFor('meadow')
        const rows = quests.startProgress(w.quests)
        const open = rows.find(r => r.state === 'available')
        const result = quests.questReducer(rows, { type: 'accept', id: open.id }, { quests: w.quests, bag: { stacks: [] }, wallet: { gems: 0, lifetime: 0 } })
        const after = result.progress.find(r => r.id === open.id)
        assert.equal(after.state, 'active')
        assert.equal(after.tracked, true)
        const restored = JSON.parse(JSON.stringify(result.progress))
        assert.deepEqual(restored, result.progress)
    })

    test('C6.08 NPCs are peaceful unless struck: every temperament starts peaceful or neutral and never hostile on its own', function () {
        for (const t of game.TEMPERAMENTS) {
            const npc = game.spawnNpc({ id: 'n-' + t, temperament: t })
            assert.ok(npc.mood === 'peaceful' || npc.mood === 'neutral', t + ' starts ' + npc.mood)
            let state = npc
            for (let i = 0; i < 200; i++) {
                const step = game.stepNpc(state, 0.1, { x: state.x + 1, z: state.z })
                state = step.npc
                assert.equal(step.wantsAttack, false, t + ' attacked without being struck')
                assert.ok(state.mood !== 'aggro' && state.mood !== 'provoked', t + ' turned ' + state.mood)
            }
        }
    })

    test('C6.09 Striking an NPC provokes only that NPC (and nearby pack allies), leaving everyone else peaceful', function () {
        const list = [
            game.spawnNpc({ id: 'a', temperament: 'calm', x: 0, z: 0 }),
            game.spawnNpc({ id: 'b', temperament: 'calm', x: 3, z: 0 }),
            game.spawnNpc({ id: 'c', temperament: 'wary', x: 40, z: 40 }),
        ]
        const report = game.strikeReport(list, 'a')
        const byId = Object.fromEntries(report.npcs.map(n => [n.id, n.mood]))
        assert.equal(byId.a, 'provoked')
        assert.equal(byId.b, 'peaceful')
        assert.equal(byId.c, 'neutral')
        assert.deepEqual(report.allyIds, [])
        const calmed = game.calmAll(report.npcs)
        assert.equal(calmed.find(n => n.id === 'a').mood, 'peaceful')
    })

    test('C6.10 Relations start from each archetype baseline, a strike lowers affinity and sets a grudge, and relations restore from a save', function () {
        const npcs = worldFor('meadow').npcs
        const start = relations.initRelations(npcs)
        for (const n of npcs) {
            assert.ok(start[n.id].disposition !== 'hostile', n.id + ' starts hostile')
        }
        const hit = relations.applyEvent(start, npcs, { type: 'hit', npcId: npcs[0].id })
        assert.ok(hit[npcs[0].id].affinity < start[npcs[0].id].affinity)
        assert.equal(hit[npcs[0].id].grudge, true)
        assert.equal(start[npcs[0].id].grudge, false, 'applyEvent does not mutate the previous state')
        const restored = relations.restoreRelations(npcs, JSON.parse(JSON.stringify(hit)))
        assert.equal(restored[npcs[0].id].affinity, hit[npcs[0].id].affinity)
        assert.equal(relations.dispositionOf(-50), 'hostile')
        assert.equal(relations.dispositionOf(50), 'trusted')
    })

    test('C6.11 Wild foes and ambient wildlife are built as cartoon creatures: six wild foe kinds plus instanced birds per biome', function () {
        const kinds = ['moss-slime', 'ember-slime', 'frost-slime', 'ruin-construct', 'dune-beetle', 'training-golem']
        for (const kind of kinds) {
            const foe = render().actors.makeWildFoe(kind)
            assert.equal(foe.name, 'wild-foe')
            assert.equal(foe.userData.wildFoe, kind)
        }
        for (const b of BIOMES) {
            const scene = new THREE.Scene()
            render().wildlife.spawnWildlife(scene, b.kind, worldFor(b.idea).seed, heightFn(worldFor(b.idea)))
            const root = scene.children.find(c => c.name === 'wildlife')
            assert.ok(root != null, b.kind)
            assert.ok(root.children.some(c => c.name === 'wildlife-birds' && c.count > 0), b.kind)
        }
    })
})


// ---------------------------------------------------------------- Chapter 7
test.describe('Chapter 7 - Aidyn Chronicles Stats, HP, Damage/Heal Order & XP', function () {
    test('C7.01 Every combatant is created with the six Aidyn stats: INT, WIL, DEX, END, STR, and STA', function () {
        const hero = aidyn.createCombatant({ id: 'hero', name: 'Alaron', INT: 11, WIL: 9, DEX: 12, END: 14, STR: 13, STA: 10, level: 2 })
        assert.equal(hero.INT, 11)
        assert.equal(hero.WIL, 9)
        assert.equal(hero.DEX, 12)
        assert.equal(hero.END, 14)
        assert.equal(hero.STR, 13)
        assert.equal(hero.STA, 10)
        assert.equal(hero.level, 2)
    })

    test('C7.02 Maximum HP equals END + STA + Level across endurance, stamina, and bonus HP pools', function () {
        const caps = aidyn.computeMaxHp({ END: 14, STA: 10, level: 3 })
        assert.equal(caps.maxEndurance, 14)
        assert.equal(caps.maxStamina, 10)
        assert.equal(caps.maxBonusHp, 3)
        assert.equal(caps.maxTotalHp, 27)
        const unit = aidyn.createCombatant({ END: 14, STA: 10, level: 3 })
        assert.equal(aidyn.totalHp(unit), 27)
    })

    test('C7.03 Raising END, STA, or level raises maximum HP by that exact amount', function () {
        const base = aidyn.computeMaxHp({ END: 10, STA: 10, level: 1 }).maxTotalHp
        assert.equal(aidyn.computeMaxHp({ END: 13, STA: 10, level: 1 }).maxTotalHp, base + 3)
        assert.equal(aidyn.computeMaxHp({ END: 10, STA: 14, level: 1 }).maxTotalHp, base + 4)
        assert.equal(aidyn.computeMaxHp({ END: 10, STA: 10, level: 5 }).maxTotalHp, base + 4)
    })

    test('C7.04 Damage drains bonus HP first, then stamina, then endurance', function () {
        const unit = aidyn.createCombatant({ END: 10, STA: 8, level: 3 })
        const hit = aidyn.applyDamage(unit, 13)
        assert.deepEqual(hit.order, ['bonusHp', 'stamina', 'endurance'])
        assert.equal(hit.unit.bonusHp, 0)
        assert.equal(hit.unit.stamina, 0)
        assert.equal(hit.unit.endurance, 8)
        assert.equal(hit.dealt, 13)
        assert.equal(hit.defeated, false)
    })

    test('C7.05 Healing restores endurance first, then stamina, then bonus HP', function () {
        const hurt = aidyn.applyDamage(aidyn.createCombatant({ END: 10, STA: 8, level: 3 }), 16).unit
        const healed = aidyn.applyHealing(hurt, 15)
        assert.deepEqual(healed.order, ['endurance', 'stamina', 'bonusHp'])
        assert.equal(healed.unit.endurance, 10)
        assert.equal(healed.unit.stamina, 8)
        assert.equal(healed.unit.bonusHp, 2)
        assert.equal(healed.healed, 15)
    })

    test('C7.06 Healing never raises endurance, stamina, or bonus HP above their maximums', function () {
        const hurt = aidyn.applyDamage(aidyn.createCombatant({ END: 10, STA: 8, level: 2 }), 5).unit
        const over = aidyn.applyHealing(hurt, 999)
        assert.equal(over.unit.endurance, 10)
        assert.equal(over.unit.stamina, 8)
        assert.equal(over.unit.bonusHp, 2)
        assert.equal(over.healed, 5)
    })

    test('C7.07 Spending stamina is refused when stamina is below the cost or already 0, and stamina never goes negative', function () {
        const unit = aidyn.createCombatant({ END: 10, STA: 5, level: 1 })
        const ok = aidyn.spendStamina(unit, 4)
        assert.equal(ok.ok, true)
        assert.equal(ok.unit.stamina, 1)
        const short = aidyn.spendStamina(ok.unit, 3)
        assert.equal(short.ok, false)
        assert.equal(short.reason, 'stamina')
        assert.equal(short.unit.stamina, 1)
        const empty = aidyn.spendStamina(aidyn.spendStamina(ok.unit, 1).unit, 1)
        assert.equal(empty.ok, false)
        assert.equal(empty.unit.stamina, 0)
    })

    test('C7.08 Reaching 0 endurance causes an E-rated cartoon knockdown rather than death or gore', function () {
        const unit = aidyn.createCombatant({ END: 6, STA: 4, level: 1 })
        const ko = aidyn.applyDamage(unit, 50)
        assert.equal(ko.defeated, true)
        assert.equal(ko.unit.defeated, true)
        assert.equal(ko.unit.endurance, 0)
        const battle = aidyn.createBattleState({ END: 1, STA: 0, level: 1 }, [{ id: 'f1', name: 'Goblin' }])
        const down = aidyn.applyDamage(battle.player, 10).unit
        assert.equal(down.defeated, true)
        const atk = aidyn.resolveAttack(
            aidyn.createCombatant({ id: 'a', STR: 20, DEX: 15, x: 0, z: 0 }),
            aidyn.createCombatant({ id: 'b', END: 2, STA: 0, level: 1, x: 1, z: 0 }),
            { melee: true, roll: 0.05 }
        )
        assert.equal(atk.pop, 'KNOCKED OUT!')
    })

    test('C7.09 Training a stat or skill with XP raises it by 1, spends XP, and escalates the XP cost each rank', function () {
        assert.ok(aidyn.trainCost(4, 11) > aidyn.trainCost(4, 10))
        let hero = aidyn.createCombatant({ END: 10, STA: 10, STR: 10, xp: 200 })
        const first = aidyn.spendXpOnStat(hero, 'STR')
        assert.equal(first.ok, true)
        assert.equal(first.unit.STR, 11)
        assert.equal(first.unit.xp, 200 - first.cost)
        const second = aidyn.spendXpOnStat(first.unit, 'STR')
        assert.equal(second.ok, true)
        assert.equal(second.unit.STR, 12)
        assert.ok(second.cost > first.cost, 'XP cost must escalate')
        const broke = aidyn.spendXpOnStat(aidyn.createCombatant({ STR: 10, xp: 1 }), 'STR')
        assert.equal(broke.ok, false)
        assert.equal(broke.reason, 'xp')
    })

    test('C7.10 Combatant creation, damage, and healing are deterministic and clamp invalid or negative inputs safely', function () {
        const a = aidyn.createCombatant({ id: 'u1', END: -5, STA: 999, level: 0 })
        const b = aidyn.createCombatant({ id: 'u1', END: -5, STA: 999, level: 0 })
        assert.deepEqual(a, b)
        assert.ok(a.END >= 1 && a.level >= 1)
        assert.equal(aidyn.applyDamage(a, -10).dealt, 0)
        assert.equal(aidyn.applyHealing(a, -10).healed, 0)
    })
})

// ---------------------------------------------------------------- Chapter 8
test.describe('Chapter 8 - Aidyn Turn-Based Combat: Turn Order, Ring, Close Combat, Flanking, High Ground & Shields', function () {
    test('C8.01 Turn order is strictly sorted by effective DEX, highest first, with deterministic tie-breaks and defeated units skipped', function () {
        const units = [
            aidyn.createCombatant({ id: 'slow', DEX: 7 }),
            aidyn.createCombatant({ id: 'fast', DEX: 15 }),
            aidyn.createCombatant({ id: 'mid-b', DEX: 11 }),
            aidyn.createCombatant({ id: 'mid-a', DEX: 11 }),
            aidyn.applyDamage(aidyn.createCombatant({ id: 'ko', DEX: 20, END: 4, STA: 0, level: 1 }), 20).unit,
        ]
        assert.deepEqual(aidyn.computeTurnOrder(units), ['fast', 'mid-a', 'mid-b', 'slow'])
    })

    test('C8.02 Haste raises effective DEX by 4 and reorders the turn list', function () {
        const hero = aidyn.createCombatant({ id: 'hero', DEX: 10 })
        const foe = aidyn.createCombatant({ id: 'foe', DEX: 12 })
        assert.deepEqual(aidyn.computeTurnOrder([hero, foe]), ['foe', 'hero'])
        const hasted = aidyn.resolveSpell(aidyn.createCombatant({ id: 'hero', DEX: 10, STA: 15 }), foe, 'haste').caster
        assert.equal(aidyn.effectiveDex(hasted), 14)
        assert.deepEqual(aidyn.computeTurnOrder([hasted, foe]), ['hero', 'foe'])
    })

    test('C8.03 The pylon movement ring radius scales with effective DEX minus armor weight', function () {
        const slow = aidyn.createCombatant({ DEX: 6, armor: 'medium' })
        const nimble = aidyn.createCombatant({ DEX: 16, armor: 'medium' })
        assert.ok(aidyn.computeMoveRadius(nimble, false) > aidyn.computeMoveRadius(slow, false))
    })

    test('C8.04 Heavier armor presets shrink the movement ring compared with lighter armor', function () {
        const light = aidyn.computeMoveRadius(aidyn.createCombatant({ DEX: 12, armor: 'light' }), false)
        const med = aidyn.computeMoveRadius(aidyn.createCombatant({ DEX: 12, armor: 'medium' }), false)
        const heavy = aidyn.computeMoveRadius(aidyn.createCombatant({ DEX: 12, armor: 'heavy' }), false)
        assert.ok(light > med && med > heavy, 'light > medium > heavy ring')
        assert.ok(aidyn.AIDYN_ARMOR_PRESETS.heavy.weight > aidyn.AIDYN_ARMOR_PRESETS.light.weight)
        assert.ok(aidyn.AIDYN_ARMOR_PRESETS.heavy.defense > aidyn.AIDYN_ARMOR_PRESETS.light.defense)
    })

    test('C8.05 Stepping within 2.6 m of a foe shrinks the movement ring to the 2.4 m Close Combat Range', function () {
        assert.equal(aidyn.CLOSE_ENTER, 2.6)
        assert.equal(aidyn.CLOSE_RING, 2.4)
        const unit = aidyn.createCombatant({ DEX: 14, armor: 'light' })
        assert.equal(aidyn.computeMoveRadius(unit, true), 2.4)
        const farState = aidyn.createBattleState({ x: 0, z: 0, DEX: 14, armor: 'light' }, [{ id: 'f1', x: 6, z: 0 }])
        assert.equal(farState.closeCombat, false)
        assert.ok(farState.ringRadius > 2.4)
        const closeState = aidyn.createBattleState({ x: 0, z: 0, DEX: 14, armor: 'light' }, [{ id: 'f1', x: 2.0, z: 0 }])
        assert.equal(closeState.closeCombat, true)
        assert.equal(closeState.ringRadius, 2.4)
    })

    test('C8.06 Attacking from behind the target triggers Backstab, ignores the shield, and adds the stealth bonus', function () {
        // Target at (0, 2) facing +z (facing = 0); attacker at (0, 0) attacks along +z (behind target)
        const attacker = aidyn.createCombatant({ id: 'a', x: 0, z: 0, skills: { stealth: 4 } })
        const target = aidyn.createCombatant({ id: 't', x: 0, z: 2, facing: 0 })
        const back = aidyn.computeBackstabBonus(attacker, target)
        assert.equal(back.backstab, true)
        assert.equal(back.ignoreShield, true)
        assert.ok(back.damageMult > 1.25)
        assert.ok(back.accuracy > 0.12)
        // Frontal attacker at (0, 4) attacking toward -z does not backstab
        const front = aidyn.computeBackstabBonus(aidyn.createCombatant({ id: 'f', x: 0, z: 4 }), target)
        assert.equal(front.backstab, false)
        assert.equal(front.ignoreShield, false)
        assert.equal(front.damageMult, 1)
    })

    test('C8.07 A frontal attack against a guarding target with a raised shield deals less damage than against an unguarded target', function () {
        const attacker = aidyn.createCombatant({ id: 'a', STR: 14, DEX: 14, x: 0, z: 2 })
        const openTarget = aidyn.createCombatant({ id: 't', END: 20, STA: 10, x: 0, z: 0, facing: 0, guarding: false, skills: { shield: 4 } })
        const guardedTarget = Object.assign(aidyn.createCombatant({ id: 't', END: 20, STA: 10, x: 0, z: 0, facing: 0, skills: { shield: 4 } }), { guarding: true })
        const openHit = aidyn.resolveAttack(attacker, openTarget, { melee: true, roll: 0.05 })
        const guardHit = aidyn.resolveAttack(attacker, guardedTarget, { melee: true, roll: 0.05 })
        assert.equal(openHit.hit, true)
        assert.equal(guardHit.hit, true)
        assert.ok(guardHit.damage < openHit.damage, 'guarding must reduce frontal damage')
        assert.ok(guardHit.badges.includes('Guarded'))
    })

    test('C8.08 An attacker at least 0.75 m above the target gains the High Ground bonus; smaller height differences give none', function () {
        const high = aidyn.computeHighGroundBonus(
            aidyn.createCombatant({ y: 4.8 }),
            aidyn.createCombatant({ y: 4.0 })
        )
        assert.equal(high.highGround, true)
        assert.ok(high.accuracy > 0 && high.damageMult > 1)
        const flat = aidyn.computeHighGroundBonus(
            aidyn.createCombatant({ y: 4.5 }),
            aidyn.createCombatant({ y: 4.0 })
        )
        assert.equal(flat.highGround, false)
        assert.equal(flat.accuracy, 0)
        assert.equal(flat.damageMult, 1)
    })

    test('C8.09 Ranged bow attacks are reduced by intervening cover, while melee attacks ignore ranged cover', function () {
        const covered = aidyn.computeRangedCover(true, true)
        assert.equal(covered.cover, true)
        assert.ok(covered.hitMult < 1 && covered.damageMult < 1)
        const melee = aidyn.computeRangedCover(true, false)
        assert.equal(melee.cover, false)
        assert.equal(melee.hitMult, 1)
        assert.equal(melee.damageMult, 1)
        assert.ok(aidyn.BOW_REACH > aidyn.MELEE_REACH)
    })

    test('C8.10 resolveAttack enforces melee and bow reach and combines STR, backstab, high ground, shield, and cover deterministically', function () {
        const farAttacker = aidyn.createCombatant({ id: 'a', x: 0, z: 0, y: 2, STR: 14, DEX: 14, skills: { stealth: 3, bow: 3 } })
        const farTarget = aidyn.createCombatant({ id: 't', x: 0, z: 8, y: 0, facing: 0, END: 20, STA: 10 })
        const outOfMelee = aidyn.resolveAttack(farAttacker, farTarget, { melee: true, roll: 0.05 })
        assert.equal(outOfMelee.hit, false)
        assert.equal(outOfMelee.reason, 'range')
        const bowClear = aidyn.resolveAttack(farAttacker, farTarget, { ranged: true, hasCover: false, roll: 0.05 })
        const bowCover = aidyn.resolveAttack(farAttacker, farTarget, { ranged: true, hasCover: true, roll: 0.05 })
        assert.equal(bowClear.hit, true)
        assert.equal(bowCover.hit, true)
        assert.ok(bowClear.badges.includes('High Ground'))
        assert.ok(bowClear.badges.includes('Backstab'))
        assert.ok(bowCover.badges.includes('Cover'))
        assert.ok(bowCover.damage <= bowClear.damage)
    })
})

// ---------------------------------------------------------------- Chapter 9
test.describe('Chapter 9 - Aidyn Magic Schools, Potions, AI Turns, Flee, Victory & E-Rated Knockdowns', function () {
    test('C9.01 All seven Aidyn spells are defined with their magic schools and positive stamina costs', function () {
        const expected = ['fireball', 'lightning', 'air-shield', 'weakness', 'haste', 'sense-aura', 'heal']
        for (const id of expected) {
            const spell = aidyn.AIDYN_SPELLS[id]
            assert.ok(spell != null, 'missing spell ' + id)
            assert.equal(spell.id, id)
            assert.ok(typeof spell.school === 'string' && spell.school.length > 0)
            assert.ok(spell.staminaCost > 0)
        }
    })

    test('C9.02 Casting a spell spends stamina and is refused when stamina is below the cost or 0', function () {
        const caster = aidyn.createCombatant({ id: 'c', INT: 12, STA: 8, END: 10 })
        const target = aidyn.createCombatant({ id: 't', WIL: 8, STA: 8, END: 12 })
        const cast = aidyn.resolveSpell(caster, target, 'fireball')
        assert.equal(cast.ok, true)
        assert.equal(cast.caster.stamina, caster.stamina - aidyn.AIDYN_SPELLS.fireball.staminaCost)
        const tired = aidyn.createCombatant({ id: 'c', INT: 12, STA: 2, END: 10 })
        const blocked = aidyn.resolveSpell(tired, target, 'fireball')
        assert.equal(blocked.ok, false)
        assert.equal(blocked.reason, 'stamina')
        assert.equal(blocked.caster.stamina, 2)
    })

    test('C9.03 Elemental damage spells (Fireball and Lightning) scale with INT and are resisted by target WIL', function () {
        const lowInt = aidyn.createCombatant({ id: 'c1', INT: 8, STA: 15, END: 10 })
        const highInt = aidyn.createCombatant({ id: 'c2', INT: 18, STA: 15, END: 10 })
        const weakWil = aidyn.createCombatant({ id: 't1', WIL: 4, END: 30, STA: 15 })
        const highWil = aidyn.createCombatant({ id: 't2', WIL: 20, END: 30, STA: 15 })
        const rLow = aidyn.resolveSpell(lowInt, weakWil, 'fireball')
        const rHigh = aidyn.resolveSpell(highInt, weakWil, 'fireball')
        const rResisted = aidyn.resolveSpell(highInt, highWil, 'lightning')
        assert.ok(rHigh.damage > rLow.damage, 'higher INT deals more spell damage')
        assert.ok(rResisted.damage < aidyn.resolveSpell(highInt, weakWil, 'lightning').damage, 'higher WIL resists spell damage')
    })

    test('C9.04 Support and status spells apply Heal, Air Shield, Weakness, Haste, and Sense Aura effects', function () {
        const caster = aidyn.applyDamage(aidyn.createCombatant({ id: 'c', INT: 14, STA: 20, END: 12, level: 2 }), 14).unit
        const foe = aidyn.createCombatant({ id: 'f', name: 'Golem', WIL: 6, END: 15, STA: 10 })
        const healed = aidyn.resolveSpell(caster, foe, 'heal')
        assert.equal(healed.ok, true)
        assert.ok(healed.healed > 0)
        const shielded = aidyn.resolveSpell(aidyn.createCombatant({ STA: 20 }), foe, 'air-shield')
        assert.ok(shielded.caster.shieldTurns > 0 && shielded.caster.defense > 0)
        const weakened = aidyn.resolveSpell(aidyn.createCombatant({ STA: 20 }), foe, 'weakness')
        assert.ok(weakened.target.weaknessTurns > 0)
        const hasted = aidyn.resolveSpell(aidyn.createCombatant({ STA: 20 }), foe, 'haste')
        assert.ok(hasted.caster.hasteTurns > 0)
        const sensed = aidyn.resolveSpell(aidyn.createCombatant({ INT: 14, STA: 20 }), foe, 'sense-aura')
        assert.equal(sensed.sense.name, 'Golem')
        assert.equal(sensed.sense.weakness, 'spells')
    })

    test('C9.05 Potions restore health (Healing Potion) or stamina (Stamina Tonic) without exceeding maximums', function () {
        const hurt = aidyn.applyDamage(aidyn.createCombatant({ END: 14, STA: 12, level: 2 }), 18).unit
        const hp = aidyn.resolvePotion(hurt, 'healing-potion')
        assert.equal(hp.ok, true)
        assert.ok(aidyn.totalHp(hp.unit) > aidyn.totalHp(hurt))
        const spent = aidyn.spendStamina(aidyn.createCombatant({ END: 10, STA: 12, level: 1 }), 10).unit
        const tonic = aidyn.resolvePotion(spent, 'stamina-tonic')
        assert.equal(tonic.ok, true)
        assert.equal(tonic.unit.stamina, 12)
        assert.equal(aidyn.resolvePotion(spent, 'mystery-elixir').ok, false)
    })

    test('C9.06 createBattleState initializes turn order, active combatant, movement ring, and close-combat state', function () {
        const state = aidyn.createBattleState(
            { id: 'player', DEX: 14, x: 0, z: 0 },
            [{ id: 'foe-1', name: 'Slime', DEX: 9, x: 5, z: 0 }]
        )
        assert.equal(state.mode, 'player-turn')
        assert.equal(state.activeId, 'player')
        assert.deepEqual(state.order, ['player', 'foe-1'])
        assert.ok(state.ringRadius > 2.4)
        assert.equal(state.closeCombat, false)
    })

    test('C9.07 Enemy AI turns advance toward the traveler within their movement ring and attack in melee or guard when out of reach', function () {
        const state = aidyn.createBattleState(
            { id: 'player', DEX: 8, END: 16, STA: 10, x: 0, z: 0 },
            [{ id: 'foe-1', name: 'Boar', DEX: 15, STR: 10, x: 2.2, z: 0 }]
        )
        assert.equal(state.mode, 'enemy-turn')
        const afterAi = aidyn.stepTurn(state, { type: 'ai' })
        assert.equal(afterAi.mode, 'player-turn')
        assert.ok(aidyn.totalHp(afterAi.player) < aidyn.totalHp(state.player), 'melee AI deals damage')
        const farState = aidyn.createBattleState(
            { id: 'player', DEX: 8, x: 0, z: 0 },
            [{ id: 'foe-far', name: 'Boar', DEX: 15, x: 25, z: 0 }]
        )
        const afterFar = aidyn.stepTurn(farState, { type: 'ai' })
        assert.ok(afterFar.foes[0].x < 25, 'far AI advances toward player')
        assert.equal(afterFar.foes[0].guarding, true, 'far AI guards when still out of reach')
    })

    test('C9.08 Moving during a turn clamps the destination to the active pylon ring radius and refreshes close combat', function () {
        const state = aidyn.createBattleState(
            { id: 'player', DEX: 14, x: 0, z: 0 },
            [{ id: 'foe-1', name: 'Slime', DEX: 9, x: 10, z: 0 }]
        )
        const moved = aidyn.stepTurn(state, { type: 'move', x: 50, z: 0 })
        const dist = Math.hypot(moved.player.x - state.ringCenter.x, moved.player.z - state.ringCenter.z)
        assert.ok(Math.abs(dist - state.ringRadius) < 0.01, 'move clamped to ringRadius')
    })

    test('C9.09 Fleeing ends the battle cleanly on a passing DEX roll and passes the turn on a failed roll', function () {
        const state = aidyn.createBattleState(
            { id: 'player', DEX: 14, x: 0, z: 0 },
            [{ id: 'foe-1', name: 'Slime', DEX: 9, x: 4, z: 0 }]
        )
        const escaped = aidyn.stepTurn(state, { type: 'flee', roll: 0.1 })
        assert.equal(escaped.mode, 'fled')
        assert.equal(escaped.fled, true)
        const stuck = aidyn.stepTurn(state, { type: 'flee', roll: 0.99 })
        assert.equal(stuck.mode, 'enemy-turn')
        assert.equal(stuck.fled, false)
    })

    test('C9.10 Defeating all foes enters victory with XP and gems, and every combat pop stays E-rated with zero gore', function () {
        const state = aidyn.createBattleState(
            { id: 'player', DEX: 15, STR: 18, x: 0, z: 0, xp: 0 },
            [{ id: 'foe-1', name: 'Pebble Golem', DEX: 6, END: 2, STA: 0, level: 1, x: 1.5, z: 0 }]
        )
        const won = aidyn.stepTurn(state, { type: 'attack', targetId: 'foe-1', roll: 0.05 })
        assert.equal(won.mode, 'victory')
        assert.equal(won.victory.xp, aidyn.VICTORY_XP)
        assert.equal(won.victory.gems, aidyn.VICTORY_GEMS)
        assert.equal(won.player.xp, aidyn.VICTORY_XP)
        const allText = won.pops.map(p => p.text).concat(won.log).join(' ').toLowerCase()
        assert.doesNotMatch(allText, /blood|gore|kill|murder|corpse|slaughter/)
    })
})

// ---------------------------------------------------------------- Chapter 10
test.describe('Chapter 10 - HUD Budget, Cards Corner Safety, Special Abilities, Saves & Live Smoke', function () {
    test('C10.01 The idle HUD budget guard caps HUD coverage at 15% on Pixel 7 and 10% on desktop, with tighter CI ratchets', function () {
        const guard = fs.readFileSync(path.join(FRONTEND, 'e2e/open-world-hud-budget.spec.ts'), 'utf8')
        const caps = [...guard.matchAll(/hudMaxPct:\s*([\d.]+)/g)].map(m => Number(m[1]))
        assert.equal(caps.length, 2)
        assert.ok(caps[0] <= 15, 'Pixel 7 cap ' + caps[0])
        assert.ok(caps[1] <= 10, 'desktop cap ' + caps[1])
    })

    test('C10.02 The Cards switcher owns the bottom-right corner: an 84x104 px safe zone on phones and 96x112 px on desktop', function () {
        assert.equal(layout.CARDS_SAFE_PHONE_RIGHT, 84)
        assert.equal(layout.CARDS_SAFE_PHONE_BOTTOM, 104)
        assert.equal(layout.CARDS_SAFE_DESKTOP_RIGHT, 96)
        assert.equal(layout.CARDS_SAFE_DESKTOP_BOTTOM, 112)
        const phone = layout.cardsSafeRect(412, 915, true)
        assert.equal(phone.right, 412)
        assert.equal(phone.bottom, 915)
        assert.equal(phone.left, 412 - 84)
    })

    test('C10.03 The play bar and joystick stay on the left and never enter the Cards corner on Pixel 7 or desktop', function () {
        const phoneSafe = layout.cardsSafeRect(412, 915, true)
        for (const r of layout.phoneActions(412, 915)) assert.equal(layout.overlaps(r, phoneSafe), false, r.id)
        assert.equal(layout.overlaps(layout.joystickRect(412, 915), phoneSafe), false)
        const deskSafe = layout.cardsSafeRect(1280, 800, false)
        for (const r of layout.desktopActions(1280, 800)) assert.equal(layout.overlaps(r, deskSafe), false, r.id)
    })

    test('C10.04 Phone action buttons meet the 44x44 px minimum touch target', function () {
        assert.equal(layout.TOUCH_MIN, 44)
        for (const r of layout.phoneActions(412, 915)) {
            assert.ok(r.width >= 44 && r.height >= 44, r.id + ' ' + r.width + 'x' + r.height)
        }
    })

    test('C10.05 The HUD budget guard requires zero overlap between game UI and the Cards switcher', function () {
        const guard = fs.readFileSync(path.join(FRONTEND, 'e2e/open-world-hud-budget.spec.ts'), 'utf8')
        assert.match(guard, /cardsOverlapPx2[^\n]*toBe\(0\)/)
    })

    test('C10.06 The offline indicator is a small drawer line, and offline notices are friendly practice-world messages', function () {
        const ui = source('OpenWorld.tsx')
        assert.match(ui, /data-offline-indicator/)
        assert.equal(game.offlineNotice(0), 'Practice world. The creator is offline.')
        assert.equal(game.offlineNotice(404), 'Practice world. The creator is offline.')
        assert.match(game.offlineNotice(503), /offline world/)
        for (const code of [0, 403, 404, 500]) assert.doesNotMatch(game.offlineNotice(code), /error:/i)
    })

    test('C10.07 Special ability effects (Gale Lift, Spin Slash, Aegis Ward, Spirit Pulse) are provided by the world VFX system', function () {
        const vfx = source('vfx.ts')
        for (const fn of ['triggerGaleLift', 'triggerSpinSlash', 'triggerAegisWard', 'triggerSpiritPulse']) assert.match(vfx, new RegExp(fn + ':'))
    })

    test('C10.08 Save progress restores the bag and loadout, dropping empty stacks and filling missing gear slots with null', function () {
        const kit = saveProgress.restoreKit({ bag: { stacks: [{ id: 'berry', qty: 2 }, { id: 'empty', qty: 0 }] }, loadout: { weapon: 'oak-sword' } })
        assert.deepEqual(kit.bag.stacks, [{ id: 'berry', qty: 2 }])
        assert.equal(kit.loadout.weapon, 'oak-sword')
        assert.equal(kit.loadout.head, null)
        const empty = saveProgress.restoreKit(null)
        assert.deepEqual(empty.bag.stacks, [])
    })

    test('C10.09 A saved world round-trips through JSON with its seed, chests, quests, and collected ids intact', function () {
        const w = worldFor('a quiet beach')
        const progress = { wallet: { gems: 12, lifetime: 20 }, collectedGems: [w.chests[0].id, 'g1'], quests: quests.startProgress(w.quests) }
        const restoredSpec = spec.sanitizeWorld(JSON.parse(JSON.stringify(w)))
        assert.equal(restoredSpec.seed, w.seed)
        assert.deepEqual(restoredSpec.chests, w.chests)
        assert.deepEqual(restoredSpec.quests, w.quests)
        const restoredProgress = JSON.parse(JSON.stringify(progress))
        assert.deepEqual(restoredProgress.collectedGems, progress.collectedGems)
        assert.deepEqual(restoredProgress.quests, progress.quests)
    })

    test('C10.10 Pickup sounds are safe: the chime respects mute, exits quietly when Web Audio is missing, and swallows audio errors', function () {
        const ui = source('OpenWorld.tsx')
        const start = ui.indexOf('function chime(')
        const body = ui.slice(start, ui.indexOf('function buzz('))
        assert.match(body, /if \(soundMuted\(\)\) return/)
        assert.match(body, /if \(Ctx == null\) return/)
        assert.match(body, /catch \(err\) \{\s*return\s*\}/)
    })

    test('C10.11 The required "Unit and smoke tests" check runs every server unit test, including this architecture suite', function () {
        const pkg = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'package.json'), 'utf8'))
        assert.equal(pkg.scripts['test:unit'], 'node --test server/*.test.js')
        const workflow = fs.readFileSync(path.join(FRONTEND, '../.github/workflows/test.yml'), 'utf8')
        assert.match(workflow, /name: Unit and smoke tests/)
        assert.match(workflow, /pnpm run test:unit/)
        assert.ok(fs.existsSync(path.join(__dirname, 'open-world-architecture.test.js')))
    })

    test('C10.12 Aidyn battle overlay and world runtime expose all required DOM and window.__openWorld verification hooks', function () {
        const overlay = source('BattleOverlay.tsx')
        for (const attr of ['data-battle-overlay', 'data-aidyn-hp-end', 'data-aidyn-hp-sta', 'data-aidyn-turn-order', 'data-aidyn-ring-radius', 'data-battle-action']) {
            assert.ok(overlay.includes(attr), 'BattleOverlay missing ' + attr)
        }
        const world = source('world.ts')
        for (const hook of ['__openWorld.chests', '__openWorld.openChest', '__openWorld.setCombatMode', '__openWorld.hasCoverBetween']) {
            assert.ok(world.includes(hook), 'world.ts missing ' + hook)
        }
    })
})
