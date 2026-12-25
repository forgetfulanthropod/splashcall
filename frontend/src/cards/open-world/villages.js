/**
 * Clustered village hubs. Five to eight footprints around a circular square,
 * plus forest zones sized so foliage can fill each biome.
 */

const { LOOK_X, LOOK_Z, PERP_X, PERP_Z, PLAY_RADIUS } = require('./constants')
const { fromLook, inSpawnSightCone, villageHub, shrinePeak, lookoutBluff, pondBasin, VILLAGE_ALONG } = require('./elevation')

const HUB_KINDS = ['hall', 'inn', 'smithy', 'cottage', 'cottage', 'windmill', 'stall', 'well']

const BIOME_HUB = {
    meadow: { hall: 'hall', inn: 'inn', tower: 'windmill', well: 'well' },
    village: { hall: 'hall', inn: 'inn', tower: 'windmill', well: 'well' },
    beach: { hall: 'hall', inn: 'inn', tower: 'tower', well: 'dock' },
    coast: { hall: 'hall', inn: 'inn', tower: 'tower', well: 'dock' },
    volcanic: { hall: 'hall', inn: 'inn', tower: 'tower', well: 'well' },
    ember: { hall: 'hall', inn: 'inn', tower: 'tower', well: 'well' },
    desert: { hall: 'hall', inn: 'inn', tower: 'tower', well: 'fountain' },
    dunes: { hall: 'hall', inn: 'inn', tower: 'tower', well: 'fountain' },
    bazaar: { hall: 'hall', inn: 'inn', tower: 'tower', well: 'fountain' },
    snow: { hall: 'hall', inn: 'inn', tower: 'shrine', well: 'well' },
    frost: { hall: 'hall', inn: 'inn', tower: 'shrine', well: 'well' },
    swamp: { hall: 'hall', inn: 'inn', tower: 'tower', well: 'well' },
}

const FOOTPRINT = {
    hall: { width: 7.2, depth: 5.6, height: 5.4 },
    inn: { width: 6.4, depth: 5.2, height: 5.1 },
    smithy: { width: 5.2, depth: 4.4, height: 4.2 },
    cottage: { width: 4.4, depth: 3.8, height: 3.8 },
    windmill: { width: 4.2, depth: 4.2, height: 8.6 },
    stall: { width: 2.8, depth: 2.2, height: 2.4 },
    tower: { width: 3.8, depth: 3.8, height: 9.2 },
    shrine: { width: 4.6, depth: 4.6, height: 6.4 },
    well: { width: 2.4, depth: 2.4, height: 1.8 },
    dock: { width: 5.4, depth: 2.6, height: 1.4 },
    fountain: { width: 3.2, depth: 3.2, height: 2.2 },
}

const FOREST_BUDGET = {
    meadow: { min: 180, max: 240, kind: 'copse' },
    village: { min: 180, max: 240, kind: 'orchard' },
    snow: { min: 170, max: 220, kind: 'pine-grove' },
    frost: { min: 170, max: 220, kind: 'pine-grove' },
    volcanic: { min: 120, max: 150, kind: 'wildwood' },
    ember: { min: 120, max: 150, kind: 'wildwood' },
    beach: { min: 110, max: 140, kind: 'copse' },
    coast: { min: 110, max: 140, kind: 'copse' },
    desert: { min: 90, max: 120, kind: 'oasis' },
    dunes: { min: 90, max: 120, kind: 'oasis' },
    bazaar: { min: 90, max: 120, kind: 'oasis' },
    swamp: { min: 150, max: 190, kind: 'wildwood' },
}

function round3(value) {
    return Math.round(value * 1000) / 1000
}

function biomeKey(biome) {
    if (biome === 'desert') return 'dunes'
    if (biome === 'snow') return 'frost'
    if (biome === 'volcanic') return 'ember'
    return biome || 'meadow'
}

function footprintOf(kind) {
    return FOOTPRINT[kind] || FOOTPRINT.cottage
}

function overlaps(a, b, gap) {
    const dx = Math.abs(a.x - b.x)
    const dz = Math.abs(a.z - b.z)
    const needX = (a.width + b.width) * 0.5 + (gap == null ? 4 : gap)
    const needZ = (a.depth + b.depth) * 0.5 + (gap == null ? 4 : gap)
    return dx < needX && dz < needZ
}

function buildingRecord(id, kind, biome, x, z, yaw, hubId) {
    const size = footprintOf(kind)
    return {
        id: id,
        kind: kind === 'fountain' ? 'well' : kind,
        biome: biomeKey(biome),
        x: round3(x),
        z: round3(z),
        y: 0,
        yaw: round3(yaw),
        width: size.width,
        depth: size.depth,
        height: size.height,
        hubId: hubId,
    }
}

function ringSlots(hub, count) {
    const slots = []
    const radius = 8.2
    for (let i = 0; i < count; i++) {
        const ang = -Math.PI * 0.08 + (i / count) * Math.PI * 2
        const x = hub.x + Math.cos(ang) * radius
        const z = hub.z + Math.sin(ang) * radius
        slots.push({
            x: x,
            z: z,
            yaw: Math.atan2(hub.x - x, hub.z - z),
        })
    }
    return slots
}

function placeBuildings(biome) {
    const key = biomeKey(biome)
    const names = BIOME_HUB[key] || BIOME_HUB.meadow
    const hub = villageHub()
    const kinds = [
        names.hall,
        names.inn,
        'smithy',
        'cottage',
        'cottage',
        names.tower,
        'stall',
        names.well === 'fountain' ? 'well' : names.well,
    ]
    const offsets = [
        { along: -1.5, lat: -16.4 },
        { along: 1.8, lat: 16.6 },
        { along: -14.2, lat: -9.6 },
        { along: -12.4, lat: 12.8 },
        { along: 11.4, lat: -13.2 },
        { along: 12.8, lat: 5.2 },
        { along: -6.2, lat: -11.2 },
        { along: 0.4, lat: -0.6 },
    ]
    const buildings = []
    for (let i = 0; i < kinds.length; i++) {
        const off = offsets[i]
        const spot = fromLook(
            VILLAGE_ALONG + off.along,
            0.4 + off.lat
        )
        let x = spot.x
        let z = spot.z
        const dist = Math.hypot(x, z)
        if (dist < 22) {
            const push = 22.4 / Math.max(0.001, dist)
            x *= push
            z *= push
        }
        if (dist > 42) {
            const pull = 41.2 / dist
            x *= pull
            z *= pull
        }
        const yaw = Math.atan2(hub.x - x, hub.z - z)
        buildings.push(buildingRecord('bld-' + kinds[i] + '-' + i, kinds[i], key, x, z, yaw, hub.id))
    }
    const shrine = shrinePeak()
    buildings.push(buildingRecord('bld-shrine-peak', 'shrine', key, shrine.x, shrine.z, 0.2, 'hub-shrine'))
    const lookout = lookoutBluff()
    buildings.push(buildingRecord('bld-lookout', 'tower', key, lookout.x, lookout.z, -0.4, 'hub-lookout'))
    if (key === 'beach') {
        const pond = pondBasin()
        buildings.push(buildingRecord('bld-dock', 'dock', key, pond.x + 4.2, pond.z + 1.4, 0.8, 'hub-dock'))
    }
    return buildings
}

function forestZones(biome) {
    const key = biomeKey(biome)
    const budget = FOREST_BUDGET[key] || FOREST_BUDGET.meadow
    const hub = villageHub()
    const spots = [
        fromLook(54, -28),
        fromLook(62, 26),
        fromLook(-36, -42),
        fromLook(88, -18),
        fromLook(18, 48),
        fromLook(-22, 36),
    ]
    const zones = []
    const radii = [16, 15, 14, 13, 12, 12]
    for (let i = 0; i < spots.length; i++) {
        const spot = spots[i]
        if (Math.hypot(spot.x, spot.z) > PLAY_RADIUS - 10) continue
        if (inSpawnSightCone(spot.x, spot.z)) continue
        if (Math.hypot(spot.x - hub.x, spot.z - hub.z) < hub.radius + 4) continue
        zones.push({
            id: 'forest-' + i,
            kind: budget.kind,
            biome: key,
            x: spot.x,
            z: spot.z,
            radius: radii[i],
            density: round3(0.72 + (i % 3) * 0.08),
            trees: Math.round(budget.min / 5) + (i % 2) * 6,
        })
    }
    return zones
}

function villagePaths(buildings) {
    const hub = villageHub()
    const paths = []
    const road = []
    const start = fromLook(14.5, 0.3)
    for (let i = 0; i <= 10; i++) {
        const t = i / 10
        const bend = Math.sin(t * Math.PI) * 3.4
        road.push({
            x: round3(start.x + (hub.x - start.x) * t + PERP_X * bend),
            z: round3(start.z + (hub.z - start.z) * t + PERP_Z * bend),
        })
    }
    paths.push({ id: 'path-village-road', points: road })
    for (let i = 0; i < buildings.length; i++) {
        const bld = buildings[i]
        if (bld.hubId !== hub.id) continue
        paths.push({
            id: 'path-' + bld.id,
            points: [
                { x: hub.x, z: hub.z },
                { x: round3((hub.x + bld.x) / 2 + PERP_X * 0.6), z: round3((hub.z + bld.z) / 2 + PERP_Z * 0.6) },
                { x: bld.x, z: bld.z },
            ],
        })
    }
    return paths
}

function plazaSpots(count) {
    const hub = villageHub()
    const spots = []
    const n = Math.max(1, count)
    for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + 0.4
        const rad = 3.2 + (i % 3) * 0.7
        spots.push({
            x: round3(hub.x + Math.cos(ang) * rad),
            z: round3(hub.z + Math.sin(ang) * rad),
        })
    }
    return spots
}

function seatBuildings(buildings, heightAt) {
    const out = []
    for (let i = 0; i < buildings.length; i++) {
        const bld = Object.assign({}, buildings[i])
        if (typeof heightAt === 'function') bld.y = round3(heightAt(bld.x, bld.z))
        out.push(bld)
    }
    return out
}

function foundationCorners(bld) {
    const hw = bld.width * 0.5
    const hd = bld.depth * 0.5
    const c = Math.cos(bld.yaw)
    const s = Math.sin(bld.yaw)
    const local = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]
    return local.map(function (pt) {
        return {
            x: bld.x + pt[0] * c - pt[1] * s,
            z: bld.z + pt[0] * s + pt[1] * c,
        }
    })
}

module.exports = {
    HUB_KINDS,
    FOOTPRINT,
    FOREST_BUDGET,
    biomeKey,
    footprintOf,
    overlaps,
    placeBuildings,
    forestZones,
    villagePaths,
    plazaSpots,
    seatBuildings,
    foundationCorners,
}
