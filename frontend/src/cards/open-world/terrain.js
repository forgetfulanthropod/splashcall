/**
 * Deterministic open-world height. Shared by the ground mesh, heightAt,
 * props, NPCs, pond water seating, and unit tests.
 */

const { PATH_HALF_WIDTH, RIM_START } = require('./constants')
const { buildPaths } = require('./worldgen')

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

let activeTerrain = { seed: 1, biome: 'meadow', hills: 0.35, paths: [], marks: [] }

function bindTerrainLayout(spec) {
    const paths = spec != null && Array.isArray(spec.paths) && spec.paths.length > 0 ? spec.paths : buildPaths(spec)
    const marks = spec != null && Array.isArray(spec.landmarks)
        ? spec.landmarks.map(function (mark) {
            return { x: mark.x, z: mark.z, r: mark.r, kind: mark.kind }
        })
        : []
    activeTerrain = {
        seed: spec != null && typeof spec.seed === 'number' ? spec.seed : 1,
        biome: spec != null && spec.biome ? spec.biome : 'meadow',
        hills: spec != null && spec.hills != null ? spec.hills : 0.35,
        paths: paths,
        marks: marks,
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
    const rolling = fbm(x * 0.018, z * 0.018, seed) * (5.1 + hills * 3.2)
    const detail = fbm(x * 0.055, z * 0.055, seed + 7) * (1.1 + hills * 0.7)
    const ridges = ridgeNoise(x * 0.012, z * 0.012, seed + 3) * (2.2 + hills * 1.4)
    const overlook = (8.8 + hills * 0.4) * Math.exp(-(x * x + z * z) / (2 * 12 * 12))
    const basin = -2.2 * Math.min(1, Math.max(0, (r - 10) / 42))
    let h = 1.15 + rolling + detail + ridges + overlook + basin
    if (r > RIM_START) {
        const t = Math.min(1, (r - RIM_START) / 16)
        const rise = biome === 'beach'
            ? -2.4 + ridgeNoise(x * 0.02, z * 0.02, seed + 11) * 4.2
            : 16 + ridgeNoise(x * 0.016, z * 0.016, seed + 11) * 12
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
    if (!inPlaza && pathD < PATH_HALF_WIDTH + 1.4) {
        const w = 1 - Math.min(1, Math.max(0, (pathD - 0.7) / (PATH_HALF_WIDTH + 0.7)))
        const along = rawHeight(x, z, hillAmt)
        const flat = along * 0.42 + rawHeight(x * 0.15, z * 0.15, hillAmt) * 0.08
        h = h * (1 - w * 0.78) + flat * (w * 0.78)
        h -= w * 0.18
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
    for (let i = 0; i < activeTerrain.marks.length; i++) {
        const mark = activeTerrain.marks[i]
        if (mark.kind !== 'pond') continue
        const d = Math.hypot(x - mark.x, z - mark.z)
        const reach = pondReach(mark)
        if (d >= reach) continue
        h -= POND_DEPTH * pondBowl(d, reach)
    }
    const spawnR = Math.hypot(x, z)
    if (spawnR < 15) {
        const plateau = rawHeight(0, 0, hillAmt)
        const w = 1 - spawnR / 15
        h = h * (1 - w * 0.92) + plateau * (w * 0.92)
    }
    return h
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
    rawHeight,
}
