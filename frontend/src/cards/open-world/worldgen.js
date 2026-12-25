/**
 * Offline world: the seeded practice world, plus landmarks, gems, and a cast.
 * Quests attach after the cast so every world has a short list of jobs.
 */

const { dressWorld, placeName } = require('./biome')
const {
    FOREGROUND_POI_M,
    LOOK_X,
    LOOK_Z,
    PERP_X,
    PERP_Z,
    PLAY_RADIUS,
    WEENIE_POI_M,
} = require('./constants')
const { generateContent } = require('./game')
const { placeGems } = require('./gems')
const { goodsFromDefs, legacyToItemDefs, rollGear, sanitizeItemDefs, traderStock } = require('./items')
const { generateCast, practicePersonas, toEnemySpec } = require('./npc')
const { fork, worldSeed } = require('./rng')
const { attachQuests } = require('./quests')
const { buildPlacements, practiceWorldFor, sanitizeWorld } = require('./spec')
const { layoutElevation } = require('./elevation')
const { forestZones, placeBuildings, plazaSpots, seatBuildings, villagePaths } = require('./villages')
const { placeWildFoes, seatFoes } = require('./foes')

const LANDMARK_KINDS = ['grove', 'pond', 'rock', 'ruin', 'well', 'camp', 'shrine', 'dock', 'bridge']

const BIOME_LANDMARKS = {
    meadow: ['grove', 'pond', 'well', 'camp', 'shrine', 'rock'],
    desert: ['ruin', 'camp', 'rock', 'well', 'shrine', 'grove'],
    snow: ['shrine', 'rock', 'camp', 'grove', 'ruin', 'well'],
    swamp: ['pond', 'grove', 'camp', 'well', 'ruin', 'rock'],
    volcanic: ['ruin', 'rock', 'camp', 'shrine', 'well', 'grove'],
    beach: ['dock', 'camp', 'pond', 'rock', 'shrine', 'grove'],
}

const LANDMARK_NAMES = {
    grove: 'Willow grove',
    pond: 'Still pond',
    rock: 'Pale rock',
    ruin: 'Old ruin',
    well: 'Stone well',
    camp: 'Quiet camp',
    shrine: 'Small shrine',
    dock: 'Wood dock',
    bridge: 'Low bridge',
}

const BIOME_LANDMARK_NAMES = {
    beach: { dock: 'Tide dock', camp: 'Shell camp', pond: 'Tide pool' },
    volcanic: { ruin: 'Ash ruin', rock: 'Cinder rock', camp: 'Warm camp' },
}

const LANDMARK_R = {
    grove: 5.5,
    pond: 4.2,
    rock: 2.6,
    ruin: 5.2,
    well: 2.4,
    camp: 3.6,
    shrine: 3.2,
    dock: 4.2,
    bridge: 3.4,
}

const WEENIE_KIND = {
    meadow: 'grove',
    desert: 'ruin',
    snow: 'shrine',
    swamp: 'grove',
    volcanic: 'ruin',
    beach: 'dock',
}

const LANDMARK_FALLBACK = [
    { x: LOOK_X * 20, z: LOOK_Z * 20 },
    { x: LOOK_X * 48 + PERP_X * 18, z: LOOK_Z * 48 + PERP_Z * 18 },
    { x: LOOK_X * 52 - PERP_X * 22, z: LOOK_Z * 52 - PERP_Z * 22 },
    { x: LOOK_X * 78 + PERP_X * 28, z: LOOK_Z * 78 + PERP_Z * 28 },
    { x: LOOK_X * 86 - PERP_X * 16, z: LOOK_Z * 86 - PERP_Z * 16 },
    { x: LOOK_X * WEENIE_POI_M, z: LOOK_Z * WEENIE_POI_M },
]

function round3(value) {
    return Math.round(value * 1000) / 1000
}

function landmarkTable(spec) {
    const biome = spec != null && typeof spec.biome === 'string' ? spec.biome : 'meadow'
    const table = BIOME_LANDMARKS[biome]
    return table != null ? table : BIOME_LANDMARKS.meadow
}

function tooCloseTo(placed, x, z, gap) {
    const need = gap == null ? 25 : gap
    for (let i = 0; i < placed.length; i++) {
        const dx = x - placed[i].x
        const dz = z - placed[i].z
        if (dx * dx + dz * dz < need * need) return true
    }
    return false
}

function alongLook(x, z) {
    return x * LOOK_X + z * LOOK_Z
}

function latLook(x, z) {
    return x * PERP_X + z * PERP_Z
}

function inPlay(x, z, pad) {
    return Math.hypot(x, z) <= PLAY_RADIUS - (pad == null ? 8 : pad)
}

let landmarkBiome = 'meadow'

function landmarkName(kind, biome) {
    const table = BIOME_LANDMARK_NAMES[biome]
    if (table != null && typeof table[kind] === 'string') return table[kind]
    return LANDMARK_NAMES[kind]
}

function placeLandmarks(spec, rand) {
    const roll = typeof rand === 'function' ? rand : function half() { return 0.5 }
    landmarkBiome = spec != null && typeof spec.biome === 'string' ? spec.biome : 'meadow'
    const table = landmarkTable(spec)
    const count = 5 + (roll() > 0.45 ? 1 : 0)
    const placed = []
    const used = {}
    const weenieKind = WEENIE_KIND[landmarkBiome] || table[0]
    const frontKind = table[0]
    const frontDist = 16 + roll() * 8
    const frontLat = (roll() - 0.5) * 3.2
    pushLandmark(
        placed,
        used,
        frontKind,
        LOOK_X * frontDist + PERP_X * frontLat,
        LOOK_Z * frontDist + PERP_Z * frontLat
    )
    const weenieDist = 85 + roll() * 40
    const weenieLat = (roll() - 0.5) * 8
    pushLandmark(
        placed,
        used,
        weenieKind,
        LOOK_X * weenieDist + PERP_X * weenieLat,
        LOOK_Z * weenieDist + PERP_Z * weenieLat,
        true
    )
    const midKinds = table.slice()
    let guard = 0
    while (placed.length < count && guard < count * 120) {
        guard += 1
        const kind = midKinds[Math.floor(roll() * midKinds.length)]
        const along = 36 + roll() * 58
        const side = (roll() < 0.5 ? -1 : 1) * (16 + roll() * 28)
        const x = round3(LOOK_X * along + PERP_X * side)
        const z = round3(LOOK_Z * along + PERP_Z * side)
        if (!inPlay(x, z, 10)) continue
        if (Math.hypot(x, z) < 28) continue
        if (tooCloseTo(placed, x, z, 25)) continue
        pushLandmark(placed, used, kind, x, z)
    }
    for (let i = 0; i < LANDMARK_FALLBACK.length && placed.length < count; i++) {
        const spot = LANDMARK_FALLBACK[i]
        if (tooCloseTo(placed, spot.x, spot.z, 22)) continue
        if (!inPlay(spot.x, spot.z, 8)) continue
        const kind = table[placed.length % table.length]
        pushLandmark(placed, used, kind, spot.x, spot.z)
    }
    return placed
}

function curvePoints(ax, az, bx, bz, bend, steps) {
    const mx = (ax + bx) / 2 + PERP_X * bend
    const mz = (az + bz) / 2 + PERP_Z * bend
    const out = []
    const n = Math.max(4, steps || 10)
    for (let i = 0; i <= n; i++) {
        const t = i / n
        const u = 1 - t
        out.push({
            x: round3(u * u * ax + 2 * u * t * mx + t * t * bx),
            z: round3(u * u * az + 2 * u * t * mz + t * t * bz),
        })
    }
    return out
}

function nearestMark(marks, x, z, skipId) {
    let best = null
    let bestD = 1e9
    for (let i = 0; i < marks.length; i++) {
        if (skipId != null && marks[i].id === skipId) continue
        const d = Math.hypot(marks[i].x - x, marks[i].z - z)
        if (d < bestD) {
            bestD = d
            best = marks[i]
        }
    }
    return best
}

function buildPaths(spec) {
    const marks = spec != null && Array.isArray(spec.landmarks) ? spec.landmarks.slice() : []
    const paths = []
    if (marks.length === 0) {
        paths.push({
            id: 'path-main',
            points: curvePoints(0, 0, LOOK_X * WEENIE_POI_M, LOOK_Z * WEENIE_POI_M, 7.5, 16),
        })
        return paths
    }
    marks.sort(function (a, b) { return alongLook(a.x, a.z) - alongLook(b.x, b.z) })
    const weenie = marks[marks.length - 1]
    const front = marks[0]
    const main = []
    const first = curvePoints(0, 0, front.x, front.z, 3.4, 8)
    for (let i = 0; i < first.length; i++) main.push(first[i])
    let cursor = front
    const used = {}
    used[front.id] = true
    used[weenie.id] = true
    for (let hop = 0; hop < 3; hop++) {
        let next = null
        let best = 1e9
        for (let i = 0; i < marks.length; i++) {
            if (used[marks[i].id] === true) continue
            const d = Math.hypot(marks[i].x - cursor.x, marks[i].z - cursor.z)
            if (d < best && alongLook(marks[i].x, marks[i].z) >= alongLook(cursor.x, cursor.z) - 4) {
                best = d
                next = marks[i]
            }
        }
        if (next == null) break
        used[next.id] = true
        const bend = (hop % 2 === 0 ? 1 : -1) * (5 + hop * 1.6)
        const seg = curvePoints(cursor.x, cursor.z, next.x, next.z, bend, 10)
        for (let i = 1; i < seg.length; i++) main.push(seg[i])
        cursor = next
    }
    const last = curvePoints(cursor.x, cursor.z, weenie.x, weenie.z, -6.2, 12)
    for (let i = 1; i < last.length; i++) main.push(last[i])
    paths.push({ id: 'path-main', points: main })
    for (let i = 0; i < marks.length; i++) {
        if (used[marks[i].id] === true) continue
        const anchor = nearestMark(marks.filter(function (mark) { return used[mark.id] === true }), marks[i].x, marks[i].z, marks[i].id) || front
        const bend = latLook(marks[i].x, marks[i].z) >= 0 ? 4.5 : -4.5
        paths.push({
            id: 'path-' + marks[i].id,
            points: curvePoints(anchor.x, anchor.z, marks[i].x, marks[i].z, bend, 8),
        })
        used[marks[i].id] = true
    }
    return paths
}

function placeChests(spec, rand) {
    const roll = typeof rand === 'function' ? rand : function half() { return 0.5 }
    const marks = spec != null && Array.isArray(spec.landmarks) ? spec.landmarks : []
    const chests = []
    const want = 4 + Math.floor(roll() * 3)
    function pushChest(x, z, kind) {
        if (!inPlay(x, z, 6)) return
        if (Math.hypot(x, z) < 10) return
        for (let i = 0; i < chests.length; i++) {
            if (Math.hypot(chests[i].x - x, chests[i].z - z) < 12) return
        }
        chests.push({
            id: 'c' + chests.length,
            x: round3(x),
            z: round3(z),
            kind: kind || 'chest',
            gems: 4 + Math.floor(roll() * 5),
        })
    }
    for (let i = 0; i < marks.length && chests.length < want; i++) {
        const mark = marks[i]
        const ang = roll() * Math.PI * 2
        const dist = (Number(mark.r) || 3) + 2.4 + roll() * 1.6
        pushChest(mark.x + Math.cos(ang) * dist, mark.z + Math.sin(ang) * dist, i === marks.length - 1 ? 'relic' : 'chest')
    }
    let guard = 0
    while (chests.length < want && guard < 40) {
        guard += 1
        const along = 40 + roll() * 70
        const side = (roll() < 0.5 ? -1 : 1) * (28 + roll() * 36)
        pushChest(LOOK_X * along + PERP_X * side, LOOK_Z * along + PERP_Z * side, 'relic')
    }
    return chests
}

function pushLandmark(placed, used, kind, x, z, hero) {
    const safe = LANDMARK_KINDS.indexOf(kind) >= 0 ? kind : 'grove'
    const n = (used[safe] || 0) + 1
    used[safe] = n
    const radius = LANDMARK_R[safe] * (hero === true ? 1.55 : 1)
    placed.push({
        id: n === 1 ? 'lm-' + safe : 'lm-' + safe + '-' + n,
        name: landmarkName(safe, landmarkBiome),
        kind: safe,
        x: round3(x),
        z: round3(z),
        r: round3(Math.min(9.5, radius)),
        hero: hero === true,
    })
}

function offlineBase(idea) {
    const text = String(idea == null ? '' : idea)
    const base = practiceWorldFor(text)
    const extra = generateContent(text.length === 0 ? 'meadow' : text)
    return sanitizeWorld(Object.assign({}, base, extra))
}

function castReady(spec) {
    return Array.isArray(spec.npcs) && spec.npcs.length >= 4
}

function stampNpcIds(enemies, npcs) {
    return enemies.map(function (enemy, index) {
        const copy = Object.assign({}, enemy)
        let persona = null
        for (let i = 0; i < npcs.length; i++) {
            if (npcs[i].name === enemy.name) {
                persona = npcs[i]
                break
            }
        }
        if (persona == null) persona = npcs[index]
        if (persona != null) {
            copy.npcId = persona.id
            if (Number.isFinite(Number(persona.x)) && Number.isFinite(Number(persona.z))) {
                copy.x = Number(persona.x)
                copy.z = Number(persona.z)
            }
        }
        return copy
    })
}

function decorateWorld(spec, seed) {
    const clean = sanitizeWorld(spec)
    const numeric = Number(seed)
    const stable = (Number.isFinite(numeric) ? numeric : 1) >>> 0 || 1
    if (Array.isArray(clean.gems) && clean.gems.length >= 8
        && Array.isArray(clean.landmarks) && clean.landmarks.length >= 2
        && clean.seed === stable
        && castReady(clean)
        && Array.isArray(clean.quests) && clean.quests.length >= 3
        && Array.isArray(clean.itemDefs) && clean.itemDefs.length >= 2
        && Array.isArray(clean.traderStock) && clean.traderStock.length >= 1) {
        if (!Array.isArray(clean.paths) || clean.paths.length === 0 || !Array.isArray(clean.chests) || clean.chests.length < 4) {
            const patched = Object.assign({}, clean)
            if (!Array.isArray(patched.paths) || patched.paths.length === 0) patched.paths = buildPaths(patched)
            if (!Array.isArray(patched.chests) || patched.chests.length < 4) patched.chests = placeChests(patched, fork(stable, 'chests'))
            return attachPass5a(sanitizeWorld(patched))
        }
        return attachPass5a(clean)
    }
    const landmarks = Array.isArray(clean.landmarks) && clean.landmarks.length >= 2
        ? clean.landmarks
        : placeLandmarks(clean, fork(stable, 'landmarks'))
    const marked = sanitizeWorld(Object.assign({}, clean, { landmarks: landmarks, seed: stable }))
    const paths = Array.isArray(clean.paths) && clean.paths.length > 0 && clean.seed === stable
        ? clean.paths
        : buildPaths(marked)
    marked.paths = paths
    const placements = buildPlacements(marked)
    const gems = Array.isArray(clean.gems) && clean.gems.length >= 8 && clean.seed === stable
        ? clean.gems
        : placeGems(marked, fork(stable, 'gems'), placements)
    const chests = Array.isArray(clean.chests) && clean.chests.length >= 4 && clean.seed === stable
        ? clean.chests
        : placeChests(marked, fork(stable, 'chests'))
    const personas = practicePersonas(marked.name, landmarks)
    const npcs = personas != null ? personas : generateCast(stable, marked.biome, landmarks)
    const enemies = personas != null
        ? stampNpcIds(marked.enemies, npcs)
        : npcs.map(function (npc) { return toEnemySpec(npc, npcs) })
    const built = sanitizeWorld(Object.assign({}, marked, {
        landmarks: landmarks,
        gems: gems,
        chests: chests,
        paths: paths,
        npcs: npcs,
        enemies: enemies,
        seed: stable,
    }))
    const storied = sanitizeWorld(attachQuests(built, fork(stable, 'quests')))
    return attachPass5a(sanitizeWorld(attachItems(storied, stable)))
}

function attachPass5a(world) {
    const layout = layoutElevation(world.biome)
    const buildings = seatBuildings(placeBuildings(world.biome), function () { return 0 })
    const forests = forestZones(world.biome)
    const foes = placeWildFoes(world.biome)
    const landmarks = clearOverlookLip(world.landmarks)
    const paths = buildPaths({ landmarks: landmarks, paths: world.paths })
    const extra = villagePaths(buildings)
    for (let i = 0; i < extra.length; i++) {
        let seen = false
        for (let p = 0; p < paths.length; p++) {
            if (paths[p].id === extra[i].id) seen = true
        }
        if (!seen) paths.push(extra[i])
    }
    const npcs = seatVillagers(world.npcs, buildings)
    const enemies = Array.isArray(world.enemies) ? world.enemies.map(function (enemy, index) {
        const copy = Object.assign({}, enemy)
        const npc = npcs != null ? npcs[index] : null
        if (npc != null && Number.isFinite(npc.x) && Number.isFinite(npc.z)) {
            copy.x = npc.x
            copy.z = npc.z
        }
        return copy
    }) : world.enemies
    const next = Object.assign({}, world, {
        landmarks: landmarks,
        paths: paths,
        buildings: buildings,
        forestZones: forests,
        cliffZones: layout.cliffZones,
        bridgeSpans: layout.bridgeSpans,
        updrafts: layout.updrafts,
        wildFoes: foes,
        ramps: layout.ramps,
        launches: layout.launches,
        npcs: npcs,
        enemies: enemies,
    })
    const terrain = require('./terrain')
    terrain.bindTerrainLayout(next)
    next.buildings = seatBuildings(buildings, function (x, z) { return terrain.terrainHeight(x, z, next.hills) })
    next.wildFoes = seatFoes(foes, function (x, z) { return terrain.terrainHeight(x, z, next.hills) })
    terrain.bindTerrainLayout(next)
    return sanitizeWorld(next)
}

function clearOverlookLip(landmarks) {
    const marks = Array.isArray(landmarks) ? landmarks.map(function (mark) { return Object.assign({}, mark) }) : []
    for (let i = 0; i < marks.length; i++) {
        const dist = Math.hypot(marks[i].x, marks[i].z)
        if (dist < 12 || dist > 23.2) {
            // keep going so sightline nudge still runs
        } else {
            const scale = 24.6 / Math.max(0.001, dist)
            marks[i].x = round3(marks[i].x * scale)
            marks[i].z = round3(marks[i].z * scale)
        }
        const { alongLook, latLook, fromLook } = require('./elevation')
        const along = alongLook(marks[i].x, marks[i].z)
        const lat = latLook(marks[i].x, marks[i].z)
        if (along > 10 && along < 40 && Math.abs(lat) < 15) {
            const side = lat >= 0 ? 16.5 : -16.5
            const nextAlong = Math.min(along, 22.5)
            const spot = fromLook(nextAlong, side)
            marks[i].x = spot.x
            marks[i].z = spot.z
        }
        if (marks[i].kind === 'grove') {
            const { distToPolyline, layoutRamps } = require('./elevation')
            const ramps = layoutRamps()
            let blocked = alongLook(marks[i].x, marks[i].z) > 8 && alongLook(marks[i].x, marks[i].z) < 42 && Math.abs(latLook(marks[i].x, marks[i].z)) < 12
            for (let r = 0; r < ramps.length; r++) {
                if (distToPolyline(marks[i].x, marks[i].z, ramps[r].points).d < ramps[r].width + marks[i].r) blocked = true
            }
            if (blocked) {
                const spot = marks[i].id === 'lm-grove' ? fromLook(14, -24) : fromLook(68, -36)
                marks[i].x = spot.x
                marks[i].z = spot.z
            }
        }
    }
    return marks
}

function seatVillagers(npcs, buildings) {
    if (!Array.isArray(npcs) || npcs.length === 0) return npcs
    const spots = plazaSpots(Math.max(0, npcs.length - 1))
    return npcs.map(function (npc, index) {
        const copy = Object.assign({}, npc)
        if (index === 0) return copy
        const spot = spots[index - 1] || spots[0]
        copy.x = spot.x
        copy.z = spot.z
        if (buildings != null && buildings[index] != null) copy.home = copy.home
        return copy
    })
}

function meadowLeafCap() {
    return {
        id: 'leaf-cap',
        name: 'Leaf cap',
        kind: 'gear',
        rarity: 'common',
        slot: 'head',
        mods: { attack: 0, defense: 3, speed: 0, hp: 0 },
        stack: 1,
        value: 4,
        icon: { shape: 'cap', color: '#6ea2e0', accent: '#8bc85a' },
        desc: 'A light cap of meadow leaves. Defense rises by 3.',
        tags: ['gear', 'meadow'],
    }
}

function meadowBlade() {
    return {
        id: 'meadow-blade',
        name: 'Meadow blade',
        kind: 'gear',
        rarity: 'uncommon',
        slot: 'weapon',
        mods: { attack: 4, defense: 0, speed: 0, hp: 0 },
        stack: 1,
        value: 8,
        icon: { shape: 'sword', color: '#d7dde6', accent: '#8a5a32' },
        desc: 'A simple meadow blade. Attack rises by 4.',
        tags: ['gear', 'meadow'],
    }
}

function attachItems(world, seed) {
    const rand = fork(seed, 'items')
    const palette = world.palette
    let defs = Array.isArray(world.itemDefs) && world.itemDefs.length > 0
        ? sanitizeItemDefs(world.itemDefs, palette)
        : legacyToItemDefs(world)
    const seen = {}
    for (let i = 0; i < defs.length; i++) seen[defs[i].id] = true
    const extras = legacyToItemDefs(world)
    for (let i = 0; i < extras.length; i++) {
        if (seen[extras[i].id] === true) continue
        seen[extras[i].id] = true
        defs.push(extras[i])
    }
    if (world.name === 'Meadow') {
        if (seen['leaf-cap'] !== true) {
            defs.push(meadowLeafCap())
            seen['leaf-cap'] = true
        }
        if (seen['meadow-blade'] !== true) {
            defs.push(meadowBlade())
            seen['meadow-blade'] = true
        }
    }
    const stock = traderStock(rand, palette, 3)
    for (let i = 0; i < stock.length; i++) {
        const rolled = rollGear(fork(seed, 'stock-' + i), palette, i === 0 ? 'common' : (i === 1 ? 'uncommon' : 'rare'))
        if (rolled == null) continue
        rolled.id = ('ware-' + i + '-' + rolled.id).replace(/[^a-z0-9-]/g, '').slice(0, 16)
        if (seen[rolled.id] === true) continue
        seen[rolled.id] = true
        defs.push(rolled)
        stock[i] = { id: rolled.id, price: rolled.value }
    }
    const cleanDefs = sanitizeItemDefs(defs, palette)
    const goods = goodsFromDefs(cleanDefs)
    const pickups = Array.isArray(world.pickups) ? world.pickups.slice() : []
    if (world.name === 'Meadow') {
        let hasCap = false
        let hasBlade = false
        for (let i = 0; i < pickups.length; i++) {
            if (pickups[i].item === 'leaf-cap') hasCap = true
            if (pickups[i].item === 'meadow-blade') hasBlade = true
        }
        if (!hasBlade) pickups.unshift({ item: 'meadow-blade', x: -0.67, z: -0.94 })
        if (!hasCap) pickups.push({ item: 'leaf-cap', x: 3.2, z: 2.4 })
    }
    return Object.assign({}, world, {
        itemDefs: cleanDefs,
        traderStock: stock.filter(function (row) { return seen[row.id] === true }),
        items: goods.items,
        equipables: goods.equipables,
        pickups: pickups,
    })
}

function generateWorld(idea) {
    return applyDressing(decorateWorld(offlineBase(idea), worldSeed(idea)), idea)
}

function applyDressing(world, idea) {
    const clean = sanitizeWorld(world)
    const name = placeName(idea)
    if (clean.dressing != null) {
        if (clean.name === name) return clean
        return sanitizeWorld(Object.assign({}, clean, { name: name }))
    }
    const dressed = dressWorld(idea, clean)
    const fog = dressed.dressing.fog
    const palette = dressed.dressing.palette
    const sky = dressed.dressing.sky
    const next = Object.assign({}, clean, {
        name: name,
        dressing: dressed.dressing,
        palette: {
            low: palette.ground,
            high: palette.foliage,
            rock: palette.rock,
            fog: fog.color,
        },
        sky: {
            top: sky.top,
            horizon: sky.horizon,
            ground: sky.ground,
        },
    })
    if (dressed.landmarks.length > 0) next.landmarks = dressed.landmarks
    next.paths = buildPaths(next)
    if (!Array.isArray(next.chests) || next.chests.length < 4) {
        next.chests = placeChests(next, fork(next.seed || 1, 'chests'))
    }
    return attachPass5a(sanitizeWorld(next))
}

module.exports = {
    LANDMARK_KINDS,
    decorateWorld,
    generateWorld,
    applyDressing,
    placeLandmarks,
    attachItems,
    buildPaths,
    placeChests,
    attachPass5a,
}
