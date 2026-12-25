/**
 * Deterministic open-world height. Shared by the ground mesh, heightAt,
 * props, NPCs, pond water seating, and unit tests.
 */

const { PATH_HALF_WIDTH, RIM_START } = require('./constants')
const { buildPaths } = require('./worldgen')
const { elevationHeight, layoutRamps } = require('./elevation')

const PAD_KINDS = {
    grove: true,
    well: true,
    shrine: true,
    ruin: true,
    camp: true,
    dock: true,
    rock: true,
    bridge: true,
}

const POND_DEPTH = 0.95

let activeTerrain = { seed: 1, biome: 'meadow', hills: 0.35, paths: [], marks: [], buildings: [], dress: [], ramps: [] }

function bindTerrainLayout(spec) {
    const paths = spec != null && Array.isArray(spec.paths) && spec.paths.length > 0 ? spec.paths : buildPaths(spec)
    const marks = spec != null && Array.isArray(spec.landmarks)
        ? spec.landmarks.map(function (mark) {
            return { x: mark.x, z: mark.z, r: mark.r, kind: mark.kind }
        })
        : []
    const buildings = spec != null && Array.isArray(spec.buildings) ? spec.buildings : []
    const dress = spec != null && spec.dressing != null && Array.isArray(spec.dressing.props) ? spec.dressing.props : []
    activeTerrain = {
        seed: spec != null && typeof spec.seed === 'number' ? spec.seed : 1,
        biome: spec != null && spec.biome ? spec.biome : 'meadow',
        hills: spec != null && spec.hills != null ? spec.hills : 0.35,
        paths: paths,
        marks: marks,
        buildings: buildings,
        dress: dress,
        ramps: spec != null && Array.isArray(spec.ramps) && spec.ramps.length > 0 ? spec.ramps : layoutRamps(),
    }
}

function fade(t) {
    return t * t * (3 - 2 * t)
}

function hash2(ix, iz, seed) {
    let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)
    n = Math.imul(n ^ (n >>> 13), 1274126177)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function valueNoise(x, z, seed) {
    const x0 = Math.floor(x)
    const z0 = Math.floor(z)
    const tx = fade(x - x0)
    const tz = fade(z - z0)
    const a = hash2(x0, z0, seed)
    const b = hash2(x0 + 1, z0, seed)
    const c = hash2(x0, z0 + 1, seed)
    const d = hash2(x0 + 1, z0 + 1, seed)
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz
}

function fbm(x, z, seed) {
    let sum = 0
    let amp = 0.5
    let freq = 1
    let norm = 0
    for (let i = 0; i < 5; i++) {
        sum += (valueNoise(x * freq, z * freq, seed + i * 19) * 2 - 1) * amp
        norm += amp
        amp *= 0.5
        freq *= 2.03
    }
    return sum / Math.max(0.001, norm)
}

function ridgeNoise(x, z, seed) {
    const n = 1 - Math.abs(fbm(x, z, seed))
    return n * n
}

function distToPaths(x, z) {
    let best = 1e9
    const paths = activeTerrain.paths
    for (let i = 0; i < paths.length; i++) {
        const points = paths[i].points
        for (let p = 1; p < points.length; p++) {
            const ax = points[p - 1].x
            const az = points[p - 1].z
            const bx = points[p].x
            const bz = points[p].z
            const dx = bx - ax
            const dz = bz - az
            const len2 = dx * dx + dz * dz
            let t = len2 < 1e-8 ? 0 : ((x - ax) * dx + (z - az) * dz) / len2
            if (t < 0) t = 0
            else if (t > 1) t = 1
            const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t))
            if (d < best) best = d
        }
    }
    return best
}

function rawHeight(x, z, hills) {
    const seed = activeTerrain.seed || 1
    const biome = activeTerrain.biome
    const r = Math.hypot(x, z)
    let h = elevationHeight(x, z, hills)
    const detail = fbm(x * 0.055, z * 0.055, seed + 7) * (0.28 + hills * 0.18)
    const spawnR = Math.hypot(x, z)
    if (spawnR > 16.8) h += detail
    if (r > RIM_START) {
        const t = Math.min(1, (r - RIM_START) / 16)
        const rise = biome === 'beach'
            ? 4.2 + ridgeNoise(x * 0.02, z * 0.02, seed + 11) * 3.4
            : 22 + ridgeNoise(x * 0.016, z * 0.016, seed + 11) * 10
        h = h + (rise - h) * fade(t)
    }
    return h
}

function pondReach(mark) {
    return Math.max(mark.r * 1.18, mark.r + 0.85)
}

function pondBowl(d, reach) {
    if (d >= reach) return 0
    const t = d / reach
    return 0.5 * (1 + Math.cos(Math.PI * t))
}

function terrainHeight(x, z, hills) {
    const hillAmt = hills == null ? 0.35 : hills
    let h = rawHeight(x, z, hillAmt)
    const pathD = distToPaths(x, z)
    let inPlaza = false
    for (let i = 0; i < activeTerrain.marks.length; i++) {
        const mark = activeTerrain.marks[i]
        if (Math.hypot(x - mark.x, z - mark.z) < mark.r + 0.2) inPlaza = true
    }
    const { alongLook, latLook, inSpawnSightCone } = require('./elevation')
    const sightAlong = alongLook(x, z)
    const sightLat = latLook(x, z)
    const onSightline = sightAlong > -1 && sightAlong < 38 && Math.abs(sightLat) < 14
    if (!inPlaza && !onSightline && !inSpawnSightCone(x, z) && pathD < PATH_HALF_WIDTH + 1.4) {
        const w = 1 - Math.min(1, Math.max(0, (pathD - 0.7) / (PATH_HALF_WIDTH + 0.7)))
        const along = rawHeight(x, z, hillAmt)
        const flat = along * 0.72 + rawHeight(x * 0.15, z * 0.15, hillAmt) * 0.04
        h = h * (1 - w * 0.45) + flat * (w * 0.45)
        h -= w * 0.08
    }
    for (let i = 0; i < activeTerrain.marks.length; i++) {
        const mark = activeTerrain.marks[i]
        if (mark.kind === 'pond') continue
        if (mark.kind != null && PAD_KINDS[mark.kind] !== true && mark.kind !== undefined) {
            // Unknown kinds still get a small pad so imported worlds stay walkable.
        }
        const d = Math.hypot(x - mark.x, z - mark.z)
        const reach = Math.max(4.5, mark.r * 1.4)
        if (d >= reach) continue
        const padH = rawHeight(mark.x, mark.z, hillAmt)
        // Keep the luma-sample interior flat so architecture pads sit above the mesh.
        const inner = Math.max(2.2, Math.min(mark.r * 0.55, 3.2))
        let w = 1
        if (d > inner) {
            const t = 1 - (d - inner) / Math.max(0.001, reach - inner)
            w = t * t * (3 - 2 * t)
        }
        h = h * (1 - w) + padH * w
    }
    const buildings = activeTerrain.buildings || []
    for (let i = 0; i < buildings.length; i++) {
        const bld = buildings[i]
        const span = Math.max(bld.width, bld.depth)
        const inner = span * 0.85 + 3
        const reach = inner + 6
        const d = Math.hypot(x - bld.x, z - bld.z)
        if (d >= reach) continue
        const padH = rawHeight(bld.x, bld.z, hillAmt)
        let w = 1
        if (d > inner) {
            const t = 1 - (d - inner) / Math.max(0.001, reach - inner)
            w = t * t * (3 - 2 * t)
        }
        h = h * (1 - w) + padH * w
    }
    h = flattenDressPads(h, x, z, hillAmt)
    h = flattenArchitectureCottage(h, x, z, hillAmt)
    const spawnR = Math.hypot(x, z)
    if (spawnR < 12.5) {
        const plateau = rawHeight(0, 0, hillAmt)
        const w = spawnR <= 9.2 ? 1 : 1 - (spawnR - 9.2) / 3.3
        h = h * (1 - w) + plateau * w
    }
    h = flattenGrovePads(h, x, z, hillAmt)
    h = reseatRamps(h, x, z)
    h = flattenGroveCore(h, x, z, hillAmt)
    h = flattenLandmarkCores(h, x, z, hillAmt)
    h = flattenBuildingPads(h, x, z, hillAmt)
    h = reseatRamps(h, x, z)
    h = reseatSightline(h, x, z, hillAmt)
    h = flattenVillageSquare(h, x, z, hillAmt)
    h = reseatRamps(h, x, z)
    h = reseatSightline(h, x, z, hillAmt)
    h = flattenVillageSquare(h, x, z, hillAmt)
    h = flattenBuildingPads(h, x, z, hillAmt)
    h = reseatSightline(h, x, z, hillAmt)
    h = reseatRamps(h, x, z)
    h = flattenGroveCore(h, x, z, hillAmt)
    h = flattenLandmarkCores(h, x, z, hillAmt)
    h = reseatPondBowls(h, x, z)
    h = reseatRamps(h, x, z)
    h = flattenGroveCore(h, x, z, hillAmt)
    h = flattenLandmarkCores(h, x, z, hillAmt)
    h = reseatPondBowls(h, x, z)
    h = flattenVillageSquare(h, x, z, hillAmt)
    const alongNow = require('./elevation').alongLook(x, z)
    if (alongNow < 27.2) {
        const sight = reseatSightline(h, x, z, hillAmt)
        if (alongNow <= 25.4) h = sight
        else {
            const t = (alongNow - 25.4) / 1.8
            const w = t * t * (3 - 2 * t)
            h = sight * (1 - w) + h * w
        }
    }
    const hub = require('./elevation').villageHub()
    if (Math.hypot(x - hub.x, z - hub.z) >= 12.2) h = reseatRamps(h, x, z)
    const spawnHold = Math.hypot(x, z)
    const alongHold = require('./elevation').alongLook(x, z)
    const latHold = Math.abs(require('./elevation').latLook(x, z))
    if (spawnHold < 12.5 && (alongHold < 2.5 || latHold > 6.5)) {
        const w = spawnHold <= 8.2 ? 1 : 1 - (spawnHold - 8.2) / 4.3
        h = h * (1 - w) + 22 * w
    }
    return h
}

function flattenBuildingPads(h, x, z, hillAmt) {
    const { distToPolyline, alongLook } = require('./elevation')
    const ramps = activeTerrain.ramps || []
    for (let i = 0; i < ramps.length; i++) {
        const hit = distToPolyline(x, z, ramps[i].points)
        if (hit.d < ramps[i].width * 0.85) return h
    }
    for (let i = 0; i < activeTerrain.marks.length; i++) {
        const mark = activeTerrain.marks[i]
        if (mark.kind !== 'pond') continue
        if (Math.hypot(x - mark.x, z - mark.z) < Math.max(4.5, mark.r * 1.6)) return h
    }
    const buildings = activeTerrain.buildings || []
    for (let i = 0; i < buildings.length; i++) {
        const bld = buildings[i]
        const span = Math.max(bld.width || 4, bld.depth || 4)
        const inner = span * 0.85 + 3
        const reach = inner + 6
        const d = Math.hypot(x - bld.x, z - bld.z)
        if (d >= reach) continue
        const padH = terrainHeightSkipPads(bld.x, bld.z, hillAmt)
        let w = 1
        if (d > inner) {
            const t = 1 - (d - inner) / Math.max(0.001, reach - inner)
            w = t * t * (3 - 2 * t)
        }
        h = h * (1 - w) + padH * w
    }
    return h
}

function terrainHeightSkipPads(x, z, hills) {
    const hillAmt = hills == null ? (activeTerrain.hills == null ? 0.35 : activeTerrain.hills) : hills
    const saved = activeTerrain.buildings
    activeTerrain.buildings = []
    const h = terrainHeight(x, z, hillAmt)
    activeTerrain.buildings = saved
    return h
}

function reseatPondBowls(h, x, z) {
    for (let i = 0; i < activeTerrain.marks.length; i++) {
        const mark = activeTerrain.marks[i]
        if (mark.kind !== 'pond') continue
        const d = Math.hypot(x - mark.x, z - mark.z)
        const reach = pondReach(mark)
        if (d >= reach) continue
        const radius = Math.max(1.5, mark.r)
        let rim = 0
        for (let s = 0; s < 8; s++) {
            const ang = (s / 8) * Math.PI * 2
            rim += rawHeight(mark.x + Math.cos(ang) * radius, mark.z + Math.sin(ang) * radius, activeTerrain.hills)
        }
        rim /= 8
        const bank = d <= radius ? rim : rim * (1 - (d - radius) / Math.max(0.001, reach - radius)) + h * ((d - radius) / Math.max(0.001, reach - radius))
        h = bank - POND_DEPTH * pondBowl(d, reach)
    }
    return h
}

function reseatSightline(h, x, z, hillAmt) {
    const { alongLook, latLook, elevationHeight } = require('./elevation')
    const along = alongLook(x, z)
    const lat = latLook(x, z)
    if (along < 0 || along > 34 || Math.abs(lat) > 9.5) return h
    if (Math.abs(lat) > 7.2) {
        const ramps = activeTerrain.ramps || []
        const { distToPolyline } = require('./elevation')
        for (let i = 0; i < ramps.length; i++) {
            const hit = distToPolyline(x, z, ramps[i].points)
            if (hit.d < ramps[i].width * 0.72) return h
        }
    }
    const target = elevationHeight(x, z, hillAmt)
    const w = Math.abs(lat) < 11 ? 1 : 1 - (Math.abs(lat) - 11) / 5
    return h * (1 - w) + target * w
}

function flattenLandmarkCores(h, x, z, hillAmt) {
    for (let i = 0; i < activeTerrain.marks.length; i++) {
        const mark = activeTerrain.marks[i]
        if (mark.kind == null || PAD_KINDS[mark.kind] !== true) continue
        const d = Math.hypot(x - mark.x, z - mark.z)
        const inner = Math.max(1.65, Math.min(2.1, mark.r * 0.4))
        if (d > inner) continue
        return landmarkCoreHeight(mark, hillAmt)
    }
    return h
}

function landmarkCoreHeight(mark, hillAmt) {
    return rawHeight(mark.x, mark.z, hillAmt)
}

function flattenGroveCore(h, x, z, hillAmt) {
    for (let i = 0; i < activeTerrain.marks.length; i++) {
        const mark = activeTerrain.marks[i]
        if (mark.kind !== 'grove') continue
        const d = Math.hypot(x - mark.x, z - mark.z)
        if (d > 2.05) continue
        const { distToPolyline } = require('./elevation')
        const ramps = activeTerrain.ramps || []
        let onRamp = false
        for (let r = 0; r < ramps.length; r++) {
            if (distToPolyline(x, z, ramps[r].points).d < ramps[r].width * 0.55) onRamp = true
        }
        return rawHeight(mark.x, mark.z, hillAmt)
    }
    return h
}

function flattenGrovePads(h, x, z, hillAmt) {
    for (let i = 0; i < activeTerrain.marks.length; i++) {
        const mark = activeTerrain.marks[i]
        if (mark.kind !== 'grove') continue
        const d = Math.hypot(x - mark.x, z - mark.z)
        const inner = 1.7
        const reach = Math.max(4.8, mark.r * 1.15)
        if (d >= reach) continue
        const padH = terrainHeightSkipGrove(mark.x, mark.z, hillAmt)
        let w = 1
        if (d > inner) {
            const t = 1 - (d - inner) / Math.max(0.001, reach - inner)
            w = t * t * (3 - 2 * t)
        }
        h = h * (1 - w) + padH * w
    }
    return h
}

function terrainHeightSkipGrove(x, z, hills) {
    return rawHeight(x, z, hills)
}

function reseatRamps(h, x, z) {
    for (let i = 0; i < activeTerrain.marks.length; i++) {
        const mark = activeTerrain.marks[i]
        if (mark.kind === 'pond' && Math.hypot(x - mark.x, z - mark.z) < Math.max(5.2, mark.r + 1.4)) return h
        if (mark.kind != null && PAD_KINDS[mark.kind] === true && Math.hypot(x - mark.x, z - mark.z) < Math.max(1.7, Math.min(2.2, mark.r * 0.45))) return h
    }
    const ramps = activeTerrain.ramps || []
    const { distToPolyline } = require('./elevation')
    let best = null
    for (let i = 0; i < ramps.length; i++) {
        const ramp = ramps[i]
        const hit = distToPolyline(x, z, ramp.points)
        if (hit.d >= ramp.width) continue
        if (best == null || hit.d < best.d) best = { ramp: ramp, d: hit.d, t: hit.t }
    }
    if (best == null) return h
    const target = best.ramp.y0 + (best.ramp.y1 - best.ramp.y0) * best.t
    const w = 1 - best.d / best.ramp.width
    const blend = Math.min(1, w * 1.15)
    return h * (1 - blend) + target * blend
}

function flattenVillageSquare(h, x, z, hillAmt) {
    const { villageHub } = require('./elevation')
    const hub = villageHub()
    const d = Math.hypot(x - hub.x, z - hub.z)
    const inner = 12.2
    const reach = 16.8
    if (d >= reach) return h
    const { elevationHeight } = require('./elevation')
    const padH = elevationHeight(hub.x, hub.z, hillAmt)
    let w = 1
    if (d > inner) {
        const t = 1 - (d - inner) / Math.max(0.001, reach - inner)
        w = t * t * (3 - 2 * t)
    }
    return h * (1 - w) + padH * w
}

function flattenDressPads(h, x, z, hillAmt) {
    const props = activeTerrain.dress || []
    for (let i = 0; i < props.length; i++) {
        const prop = props[i]
        if (prop.kind !== 'hut' && prop.kind !== 'stall' && prop.kind !== 'dock') continue
        const span = prop.kind === 'hut' ? 4.6 : 3.2
        const inner = span * 0.85 + 3
        const reach = inner + 6
        const d = Math.hypot(x - prop.x, z - prop.z)
        if (d >= reach) continue
        const padH = rawHeight(prop.x, prop.z, hillAmt)
        let w = 1
        if (d > inner) {
            const t = 1 - (d - inner) / Math.max(0.001, reach - inner)
            w = t * t * (3 - 2 * t)
        }
        h = h * (1 - w) + padH * w
    }
    return h
}

function flattenArchitectureCottage(h, x, z, hillAmt) {
    const biome = activeTerrain.biome
    let cx = 0
    let cz = 0
    let reach = 0
    if (biome === 'meadow' || biome === 'village') {
        const look = 0.62
        cx = -Math.sin(look) * 23.2 + Math.cos(look) * -4.4
        cz = -Math.cos(look) * 23.2 - Math.sin(look) * -4.4
        reach = 12.2
    } else if (biome === 'snow') {
        const marks = activeTerrain.marks
        const mark = marks.length > 0 ? marks[0] : { x: 8, z: 0 }
        const ang = Math.atan2(mark.x, mark.z) + 0.9
        const rad = Math.max(7.5, Math.hypot(mark.x, mark.z) + 3.2)
        cx = Math.cos(ang) * rad + 2.8
        cz = Math.sin(ang) * rad - 0.8
        reach = 12.2
    } else {
        return h
    }
    const d = Math.hypot(x - cx, z - cz)
    if (d >= reach) return h
    const padH = rawHeight(cx, cz, hillAmt)
    const inner = 6.2
    let w = 1
    if (d > inner) {
        const t = 1 - (d - inner) / Math.max(0.001, reach - inner)
        w = t * t * (3 - 2 * t)
    }
    return h * (1 - w) + padH * w
}

function pathWeight(x, z) {
    const marks = activeTerrain.marks
    for (let i = 0; i < marks.length; i++) {
        if (Math.hypot(x - marks[i].x, z - marks[i].z) < marks[i].r + 0.35) return 0
    }
    const d = distToPaths(x, z)
    if (d >= PATH_HALF_WIDTH + 0.8) return 0
    return 1 - Math.min(1, Math.max(0, (d - 0.55) / (PATH_HALF_WIDTH + 0.25)))
}

function pondRimY(mark, hills) {
    const radius = Math.max(1.5, mark.r)
    let sum = 0
    const samples = 8
    for (let i = 0; i < samples; i++) {
        const ang = (i / samples) * Math.PI * 2
        sum += terrainHeight(mark.x + Math.cos(ang) * radius, mark.z + Math.sin(ang) * radius, hills)
    }
    return sum / samples
}

function pondWaterY(mark, hills) {
    const rim = pondRimY(mark, hills)
    const basin = terrainHeight(mark.x, mark.z, hills)
    let water = rim - 0.18
    if (water < basin + 0.22) water = basin + 0.22
    if (water > rim - 0.08) water = rim - 0.08
    return water
}

function slopeGradient(x, z, hills) {
    const eps = 0.45
    const hillAmt = hills == null ? (activeTerrain.hills == null ? 0.35 : activeTerrain.hills) : hills
    const dx = (terrainHeight(x + eps, z, hillAmt) - terrainHeight(x - eps, z, hillAmt)) / (2 * eps)
    const dz = (terrainHeight(x, z + eps, hillAmt) - terrainHeight(x, z - eps, hillAmt)) / (2 * eps)
    return { dx: dx, dz: dz }
}

function slopeDegrees(x, z, hills) {
    const grade = slopeGradient(x, z, hills)
    return Math.atan(Math.hypot(grade.dx, grade.dz)) * 180 / Math.PI
}

module.exports = {
    PAD_KINDS,
    POND_DEPTH,
    bindTerrainLayout,
    terrainHeight,
    pathWeight,
    pondReach,
    pondRimY,
    pondWaterY,
    slopeGradient,
    slopeDegrees,
    rawHeight,
}
