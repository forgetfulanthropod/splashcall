/**
 * Offline world: the seeded practice world, plus landmarks, gems, and a cast.
 * Quests attach after the cast so every world has a short list of jobs.
 */

const { dressWorld, placeName } = require('./biome')
const { generateContent } = require('./game')
const { placeGems } = require('./gems')
const { goodsFromDefs, legacyToItemDefs, rollGear, sanitizeItemDefs, traderStock } = require('./items')
const { generateCast, practicePersonas, toEnemySpec } = require('./npc')
const { fork, worldSeed } = require('./rng')
const { attachQuests } = require('./quests')
const { buildPlacements, practiceWorldFor, sanitizeWorld } = require('./spec')

const LANDMARK_KINDS = ['grove', 'pond', 'rock', 'ruin', 'well', 'camp', 'shrine', 'dock', 'bridge']

const BIOME_LANDMARKS = {
    meadow: ['grove', 'pond', 'well'],
    desert: ['ruin', 'camp'],
    snow: ['shrine', 'rock'],
    swamp: ['pond', 'grove'],
    volcanic: ['ruin', 'rock'],
    beach: ['dock', 'camp'],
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
    grove: 4,
    pond: 3.5,
    rock: 2,
    ruin: 4,
    well: 2,
    camp: 3,
    shrine: 2.5,
    dock: 3.5,
    bridge: 3,
}

const LANDMARK_FALLBACK = [
    { x: 8, z: 0 },
    { x: -8, z: 6 },
    { x: 0, z: -10 },
    { x: 10, z: 10 },
    { x: -12, z: -8 },
]

function round3(value) {
    return Math.round(value * 1000) / 1000
}

function landmarkTable(spec) {
    const biome = spec != null && typeof spec.biome === 'string' ? spec.biome : 'meadow'
    const table = BIOME_LANDMARKS[biome]
    return table != null ? table : BIOME_LANDMARKS.meadow
}

function tooCloseTo(placed, x, z) {
    for (let i = 0; i < placed.length; i++) {
        const dx = x - placed[i].x
        const dz = z - placed[i].z
        if (dx * dx + dz * dz < 49) return true
    }
    return false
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
    const count = 2 + Math.floor(roll() * 4)
    const placed = []
    const used = {}
    let guard = 0
    while (placed.length < count && guard < count * 80) {
        guard += 1
        const kind = table[Math.floor(roll() * table.length)]
        const ang = roll() * Math.PI * 2
        const radius = 3 + Math.sqrt(roll()) * 15
        const x = round3(Math.cos(ang) * radius)
        const z = round3(Math.sin(ang) * radius)
        const origin = Math.hypot(x, z)
        if (origin < 3 || origin > 18) continue
        if (Math.abs(x) > 18 || Math.abs(z) > 18) continue
        if (tooCloseTo(placed, x, z)) continue
        pushLandmark(placed, used, kind, x, z)
    }
    for (let i = 0; i < LANDMARK_FALLBACK.length && placed.length < count; i++) {
        const spot = LANDMARK_FALLBACK[i]
        if (tooCloseTo(placed, spot.x, spot.z)) continue
        const kind = table[placed.length % table.length]
        pushLandmark(placed, used, kind, spot.x, spot.z)
    }
    return placed
}

function pushLandmark(placed, used, kind, x, z) {
    const safe = LANDMARK_KINDS.indexOf(kind) >= 0 ? kind : 'grove'
    const n = (used[safe] || 0) + 1
    used[safe] = n
    placed.push({
        id: n === 1 ? 'lm-' + safe : 'lm-' + safe + '-' + n,
        name: landmarkName(safe, landmarkBiome),
        kind: safe,
        x: round3(x),
        z: round3(z),
        r: LANDMARK_R[safe],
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
        if (persona != null) copy.npcId = persona.id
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
        return clean
    }
    const landmarks = Array.isArray(clean.landmarks) && clean.landmarks.length >= 2
        ? clean.landmarks
        : placeLandmarks(clean, fork(stable, 'landmarks'))
    const marked = sanitizeWorld(Object.assign({}, clean, { landmarks: landmarks, seed: stable }))
    const placements = buildPlacements(marked)
    const gems = Array.isArray(clean.gems) && clean.gems.length >= 8 && clean.seed === stable
        ? clean.gems
        : placeGems(marked, fork(stable, 'gems'), placements)
    const personas = practicePersonas(marked.name, landmarks)
    const npcs = personas != null ? personas : generateCast(stable, marked.biome, landmarks)
    const enemies = personas != null
        ? stampNpcIds(marked.enemies, npcs)
        : npcs.map(function (npc) { return toEnemySpec(npc, npcs) })
    const built = sanitizeWorld(Object.assign({}, marked, {
        landmarks: landmarks,
        gems: gems,
        npcs: npcs,
        enemies: enemies,
        seed: stable,
    }))
    const storied = sanitizeWorld(attachQuests(built, fork(stable, 'quests')))
    return sanitizeWorld(attachItems(storied, stable))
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
    return sanitizeWorld(next)
}

module.exports = {
    LANDMARK_KINDS,
    decorateWorld,
    generateWorld,
    applyDressing,
    placeLandmarks,
    attachItems,
}
