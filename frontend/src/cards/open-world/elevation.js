/**
 * Zelda-style elevation layout. Pure math: overlook, terraces, gorge,
 * switchback ramps, glider launches, bridges, and thermal updrafts.
 * Terrain reads this so every biome shares one vertical plan.
 */

const {
    LOOK_X,
    LOOK_Z,
    PERP_X,
    PERP_Z,
    PLAY_RADIUS,
    RIM_START,
} = require('./constants')

const SPAWN_HEIGHT = 22
const SPAWN_FLAT_R = 11.2
const SPAWN_LIP_R = 16.4
const VILLAGE_ALONG = 38
const VILLAGE_HEIGHT = 11
const VILLAGE_RADIUS = 13.6
const SHRINE_HEIGHT = 30
const LOOKOUT_HEIGHT = 23
const RIDGE_HEIGHT = 20
const GORGE_FLOOR = -1.4
const MID_BASE = 6.2
const RAMP_WIDTH = 7.2
const STAIR_WIDTH = 4.6
const MAX_RAMP_DEG = 26
const MIN_RAMP_DEG = 18
const ESCARPMENT_DEG = 38

function round3(value) {
    return Math.round(value * 1000) / 1000
}

function fade(t) {
    const x = Math.max(0, Math.min(1, t))
    return x * x * (3 - 2 * x)
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value))
}

function alongLook(x, z) {
    return x * LOOK_X + z * LOOK_Z
}

function latLook(x, z) {
    return x * PERP_X + z * PERP_Z
}

function fromLook(along, lat) {
    return {
        x: round3(LOOK_X * along + PERP_X * lat),
        z: round3(LOOK_Z * along + PERP_Z * lat),
    }
}

function slopeDeg(dx, dz) {
    return Math.atan(Math.hypot(dx, dz)) * 180 / Math.PI
}

function inSpawnSightCone(x, z) {
    const along = alongLook(x, z)
    const lat = latLook(x, z)
    if (along < 12 || along > 28) return false
    const half = 12 <= along && along <= 16
        ? Math.tan(16 * Math.PI / 180) * along
        : Math.tan(16 * Math.PI / 180) * 16 + (along - 16) * 0.18
    return Math.abs(lat) < Math.max(3.4, half)
}

function villageHub() {
    const spot = fromLook(VILLAGE_ALONG, 0.4)
    return {
        id: 'hub-village',
        x: spot.x,
        z: spot.z,
        y: VILLAGE_HEIGHT,
        radius: VILLAGE_RADIUS,
    }
}

function shrinePeak() {
    const spot = fromLook(78, 14)
    return { x: spot.x, z: spot.z, y: SHRINE_HEIGHT, radius: 11.5 }
}

function lookoutBluff() {
    const spot = fromLook(46, -54)
    return { x: spot.x, z: spot.z, y: LOOKOUT_HEIGHT, radius: 12 }
}

function southRidge() {
    const spot = fromLook(-58, 18)
    return { x: spot.x, z: spot.z, y: RIDGE_HEIGHT, radius: 14 }
}

function pondBasin() {
    const spot = fromLook(26, 18)
    return { x: spot.x, z: spot.z, y: 0.6, radius: 7.2 }
}

function gorgeCenter(t) {
    const along = 8 + t * 78
    const lat = 46 + Math.sin(t * Math.PI) * 5.2
    return fromLook(along, lat)
}

function distToGorge(x, z) {
    let best = 1e9
    let bestT = 0
    for (let i = 0; i <= 24; i++) {
        const t = i / 24
        const p = gorgeCenter(t)
        const d = Math.hypot(x - p.x, z - p.z)
        if (d < best) {
            best = d
            bestT = t
        }
    }
    return { d: best, t: bestT }
}

function mesaLift(x, z, cx, cz, radius, top, face) {
    const d = Math.hypot(x - cx, z - cz)
    const inner = radius * 0.62
    const outer = radius + face
    if (d >= outer) return 0
    if (d <= inner) return top
    const t = 1 - (d - inner) / Math.max(0.001, outer - inner)
    return top * fade(t)
}

function terraceBlend(h, target, d, inner, outer) {
    if (d >= outer) return h
    if (d <= inner) return target
    const w = fade(1 - (d - inner) / Math.max(0.001, outer - inner))
    return h * (1 - w) + target * w
}

function switchbackPoints(ax, az, ay, bx, bz, by, side) {
    const drop = Math.abs(ay - by)
    const grade = Math.tan(22 * Math.PI / 180)
    const need = Math.max(18, drop / Math.max(0.08, grade))
    const mx = (ax + bx) / 2
    const mz = (az + bz) / 2
    const dx = bx - ax
    const dz = bz - az
    const len = Math.max(0.001, Math.hypot(dx, dz))
    const px = -dz / len
    const pz = dx / len
    let reach = Math.max(7.5, (need - len) * 0.55)
    let points = []
    for (let attempt = 0; attempt < 6; attempt++) {
        const p1 = { x: ax, z: az }
        const p2 = { x: round3(mx + px * reach * side), z: round3(mz + pz * reach * side) }
        const p3 = { x: round3(mx - px * reach * 0.55 * side), z: round3(mz - pz * reach * 0.55 * side) }
        const p4 = { x: bx, z: bz }
        points = [p1, p2, p3, p4]
        let path = 0
        for (let i = 1; i < points.length; i++) path += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)
        if (path >= need) break
        reach += 3.2
    }
    return points
}

function densify(points, steps) {
    const out = []
    const n = Math.max(2, steps || 6)
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]
        const b = points[i]
        for (let s = 0; s < n; s++) {
            const t = s / n
            out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
        }
    }
    out.push(points[points.length - 1])
    return out
}

function rampRecord(id, kind, points, width, y0, y1) {
    return {
        id: id,
        kind: kind,
        points: densify(points, 7).map(function (pt) { return { x: round3(pt.x), z: round3(pt.z) } }),
        width: width,
        y0: y0,
        y1: y1,
    }
}

function layoutRamps() {
    const hub = villageHub()
    const shrine = shrinePeak()
    const lookout = lookoutBluff()
    const spawnLip = fromLook(SPAWN_LIP_R - 1.2, 16.4)
    const villageGate = fromLook(VILLAGE_ALONG - VILLAGE_RADIUS + 1.2, 16.8)
    const shrineFoot = fromLook(58, 22)
    const shrineStart = fromLook(VILLAGE_ALONG + 2, 16.5)
    const lookoutStart = fromLook(VILLAGE_ALONG - 2, -16.5)
    return [
        rampRecord('ramp-overlook', 'switchback', switchbackPoints(spawnLip.x, spawnLip.z, SPAWN_HEIGHT - 1.2, villageGate.x, villageGate.z, VILLAGE_HEIGHT, 1), RAMP_WIDTH, SPAWN_HEIGHT - 1.2, VILLAGE_HEIGHT),
        rampRecord('ramp-shrine', 'switchback', switchbackPoints(shrineStart.x, shrineStart.z, VILLAGE_HEIGHT, shrine.x, shrine.z, SHRINE_HEIGHT, -1), RAMP_WIDTH + 0.4, VILLAGE_HEIGHT, SHRINE_HEIGHT),
        rampRecord('stairs-shrine', 'stairs', switchbackPoints(shrineFoot.x, shrineFoot.z, VILLAGE_HEIGHT + 1.5, shrine.x, shrine.z, SHRINE_HEIGHT, 1), STAIR_WIDTH + 0.6, VILLAGE_HEIGHT + 1.5, SHRINE_HEIGHT),
        rampRecord('ramp-lookout', 'switchback', switchbackPoints(lookoutStart.x, lookoutStart.z, VILLAGE_HEIGHT, lookout.x, lookout.z, LOOKOUT_HEIGHT - 0.3, -1), RAMP_WIDTH, VILLAGE_HEIGHT, LOOKOUT_HEIGHT - 0.3),
    ]
}

function distToPolyline(x, z, points) {
    let best = 1e9
    let along = 0
    let walked = 0
    let total = 0
    for (let i = 1; i < points.length; i++) {
        total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)
    }
    for (let i = 1; i < points.length; i++) {
        const ax = points[i - 1].x
        const az = points[i - 1].z
        const bx = points[i].x
        const bz = points[i].z
        const dx = bx - ax
        const dz = bz - az
        const len2 = dx * dx + dz * dz
        let t = len2 < 1e-8 ? 0 : ((x - ax) * dx + (z - az) * dz) / len2
        if (t < 0) t = 0
        else if (t > 1) t = 1
        const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t))
        const seg = Math.sqrt(len2)
        if (d < best) {
            best = d
            along = walked + seg * t
        }
        walked += seg
    }
    return { d: best, t: total < 1e-6 ? 0 : along / total }
}

function applyRamps(h, x, z, ramps) {
    return applyClosestRamp(h, x, z, ramps)
}

function applyClosestRamp(h, x, z, ramps) {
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
    const blend = fade(w)
    return h * (1 - blend) + target * blend
}

function cliffZonesFor(biome) {
    const shrine = shrinePeak()
    const lookout = lookoutBluff()
    const ridge = southRidge()
    const gorgeA = gorgeCenter(0.15)
    const gorgeB = gorgeCenter(0.85)
    const gorgeMid = gorgeCenter(0.5)
    return [
        {
            id: 'cliff-overlook',
            kind: 'plateau',
            x: 0,
            z: 0,
            radiusX: SPAWN_LIP_R,
            radiusZ: SPAWN_LIP_R,
            baseY: VILLAGE_HEIGHT,
            topY: SPAWN_HEIGHT,
            yaw: 0.62,
        },
        {
            id: 'cliff-lookout',
            kind: 'mesa',
            x: lookout.x,
            z: lookout.z,
            radiusX: lookout.radius,
            radiusZ: lookout.radius * 0.86,
            baseY: MID_BASE,
            topY: lookout.y,
            yaw: -0.4,
        },
        {
            id: 'cliff-shrine',
            kind: 'escarpment',
            x: shrine.x,
            z: shrine.z,
            radiusX: shrine.radius,
            radiusZ: shrine.radius * 0.9,
            baseY: MID_BASE,
            topY: shrine.y,
            yaw: 0.2,
        },
        {
            id: 'cliff-ridge',
            kind: 'escarpment',
            x: ridge.x,
            z: ridge.z,
            radiusX: ridge.radius,
            radiusZ: ridge.radius * 0.7,
            baseY: 4,
            topY: ridge.y,
            yaw: 1.1,
        },
        {
            id: 'cliff-gorge',
            kind: 'gorge',
            x: gorgeMid.x,
            z: gorgeMid.z,
            radiusX: Math.hypot(gorgeB.x - gorgeA.x, gorgeB.z - gorgeA.z) * 0.5,
            radiusZ: 7.4,
            baseY: GORGE_FLOOR,
            topY: 1.6,
            yaw: Math.atan2(gorgeB.x - gorgeA.x, gorgeB.z - gorgeA.z),
        },
    ]
}

function bridgeSpans() {
    const a = gorgeCenter(0.38)
    const b = gorgeCenter(0.62)
    const yawA = Math.atan2(PERP_X, PERP_Z)
    return [
        {
            id: 'bridge-gorge-timber',
            kind: 'timber',
            x: a.x,
            z: a.z,
            y: 1.55,
            yaw: yawA,
            length: 14.5,
            width: 3.2,
            startX: round3(a.x - PERP_X * 7.2),
            startZ: round3(a.z - PERP_Z * 7.2),
            endX: round3(a.x + PERP_X * 7.2),
            endZ: round3(a.z + PERP_Z * 7.2),
        },
        {
            id: 'bridge-gorge-stone',
            kind: 'stone',
            x: b.x,
            z: b.z,
            y: 1.62,
            yaw: yawA,
            length: 13.8,
            width: 3.6,
            startX: round3(b.x - PERP_X * 6.9),
            startZ: round3(b.z - PERP_Z * 6.9),
            endX: round3(b.x + PERP_X * 6.9),
            endZ: round3(b.z + PERP_Z * 6.9),
        },
    ]
}

function gliderLaunches() {
    const shrine = shrinePeak()
    const lookout = lookoutBluff()
    const lip = fromLook(SPAWN_LIP_R - 0.6, 1.4)
    return [
        { id: 'launch-overlook', x: lip.x, z: lip.z, yaw: Math.atan2(LOOK_X, LOOK_Z) },
        { id: 'launch-shrine', x: shrine.x - 3.2, z: shrine.z + 2.4, yaw: Math.atan2(villageHub().x - shrine.x, villageHub().z - shrine.z) },
        { id: 'launch-lookout', x: lookout.x + 2.6, z: lookout.z + 1.8, yaw: Math.atan2(villageHub().x - lookout.x, villageHub().z - lookout.z) },
    ]
}

function updrafts() {
    const shrine = shrinePeak()
    const lookout = lookoutBluff()
    const ridge = southRidge()
    const gorge = gorgeCenter(0.5)
    const lip = fromLook(SPAWN_LIP_R + 1.5, -3.2)
    return [
        { id: 'up-overlook', x: lip.x, z: lip.z, baseY: 10, radius: 4.2, topY: 34, strength: 11 },
        { id: 'up-shrine', x: shrine.x + 8.5, z: shrine.z - 2.2, baseY: 12, radius: 4.6, topY: 42, strength: 12 },
        { id: 'up-lookout', x: lookout.x - 7.4, z: lookout.z + 3.1, baseY: 9, radius: 4.1, topY: 36, strength: 11 },
        { id: 'up-gorge', x: gorge.x, z: gorge.z, baseY: GORGE_FLOOR, radius: 3.8, topY: 22, strength: 10 },
        { id: 'up-ridge', x: ridge.x + 4.2, z: ridge.z - 6.5, baseY: 8, radius: 4.0, topY: 32, strength: 10.5 },
    ]
}

function sightlineHeight(along) {
    const nearEnd = 12
    const farEnd = 26
    const nearGrade = Math.tan(18 * Math.PI / 180)
    if (along <= 0) return SPAWN_HEIGHT
    if (along <= nearEnd) return SPAWN_HEIGHT - along * nearGrade
    const nearH = SPAWN_HEIGHT - nearEnd * nearGrade
    if (along >= farEnd) return VILLAGE_HEIGHT
    const t = (along - nearEnd) / (farEnd - nearEnd)
    return nearH + (VILLAGE_HEIGHT - nearH) * t
}

function applySightlineRamp(h, x, z) {
    const along = alongLook(x, z)
    const lat = latLook(x, z)
    if (along < -2 || along > 40) return h
    const half = along < 12 ? 12 : 12 + (along - 12) * 0.22
    if (Math.abs(lat) > half + 6) return h
    const target = sightlineHeight(Math.max(0, along))
    let w = 1
    if (Math.abs(lat) > half) {
        w = 1 - fade((Math.abs(lat) - half) / 5)
    }
    if (along < 0) w *= fade((along + 2) / 2)
    if (along > 34) w *= 1 - fade((along - 34) / 6)
    return h * (1 - w) + target * w
}

function elevationHeight(x, z, hills) {
    const hillAmt = hills == null ? 0.35 : hills
    const r = Math.hypot(x, z)
    const hub = villageHub()
    const shrine = shrinePeak()
    const lookout = lookoutBluff()
    const ridge = southRidge()
    const pond = pondBasin()
    let h = MID_BASE + Math.sin(x * 0.031) * Math.cos(z * 0.027) * (0.55 + hillAmt * 0.35)
    h += Math.sin(x * 0.07 + z * 0.05) * 0.22

    h = applySightlineRamp(h, x, z)
    if (r < 7.2) {
        const w = 1 - r / 7.2
        h = h * (1 - w) + SPAWN_HEIGHT * w
    }

    h = terraceBlend(h, VILLAGE_HEIGHT, Math.hypot(x - hub.x, z - hub.z), VILLAGE_RADIUS * 0.72, VILLAGE_RADIUS + 7.5)
    h = Math.max(h, mesaLift(x, z, shrine.x, shrine.z, shrine.radius, SHRINE_HEIGHT - MID_BASE, 4.2) + (Math.hypot(x - shrine.x, z - shrine.z) < shrine.radius + 4.2 ? MID_BASE : 0))
    const shrineD = Math.hypot(x - shrine.x, z - shrine.z)
    if (shrineD < shrine.radius + 4.2) {
        const top = shrineD <= shrine.radius * 0.62 ? SHRINE_HEIGHT : SHRINE_HEIGHT - fade((shrineD - shrine.radius * 0.62) / (shrine.radius * 0.38 + 4.2)) * (SHRINE_HEIGHT - MID_BASE)
        h = Math.max(h, shrineD <= shrine.radius * 0.62 ? SHRINE_HEIGHT : top)
        if (shrineD <= shrine.radius * 0.62) h = SHRINE_HEIGHT
    }
    const lookD = Math.hypot(x - lookout.x, z - lookout.z)
    if (lookD < lookout.radius + 4.4) {
        if (lookD <= lookout.radius * 0.6) h = Math.max(h, LOOKOUT_HEIGHT)
        else {
            const t = fade((lookD - lookout.radius * 0.6) / (lookout.radius * 0.4 + 4.4))
            h = Math.max(h, LOOKOUT_HEIGHT * (1 - t) + MID_BASE * t)
        }
    }
    const ridgeD = Math.hypot(x - ridge.x, z - ridge.z)
    if (ridgeD < ridge.radius + 4.8) {
        if (ridgeD <= ridge.radius * 0.58) h = Math.max(h, RIDGE_HEIGHT)
        else {
            const t = fade((ridgeD - ridge.radius * 0.58) / (ridge.radius * 0.42 + 4.8))
            h = Math.max(h, RIDGE_HEIGHT * (1 - t) + 4.4 * t)
        }
    }

    const gorge = distToGorge(x, z)
    if (gorge.d < 8.6) {
        const bank = 1.55
        if (gorge.d < 3.4) h = Math.min(h, GORGE_FLOOR)
        else {
            const t = fade((gorge.d - 3.4) / 5.2)
            const cut = GORGE_FLOOR * (1 - t) + bank * t
            h = Math.min(h, cut + (h - cut) * t * 0.15)
            h = h * t + cut * (1 - t)
        }
    }

    const pondD = Math.hypot(x - pond.x, z - pond.z)
    if (pondD < pond.radius + 3.5) {
        h = terraceBlend(h, pond.y + 1.1, pondD, pond.radius * 0.35, pond.radius + 3.5)
    }

        h = applyRamps(h, x, z, layoutRamps())
        // Later ramps must not undo an earlier corridor; applyRamps already
        // walks every ramp, so keep the closest corridor authoritative.
        h = applyClosestRamp(h, x, z, layoutRamps())
    h = applySightlineRamp(h, x, z)

    if (r > RIM_START) {
        const t = fade(Math.min(1, (r - RIM_START) / 16))
        const rise = 18 + hillAmt * 6
        h = h + (Math.max(h, rise) - h) * t
    }
    if (r > PLAY_RADIUS + 18) {
        h += (r - PLAY_RADIUS - 18) * 0.08
    }
    return h
}

function layoutElevation(biome) {
    return {
        biome: biome || 'meadow',
        spawnHeight: SPAWN_HEIGHT,
        village: villageHub(),
        shrine: shrinePeak(),
        lookout: lookoutBluff(),
        ridge: southRidge(),
        pond: pondBasin(),
        cliffZones: cliffZonesFor(biome),
        ramps: layoutRamps(),
        bridgeSpans: bridgeSpans(),
        updrafts: updrafts(),
        launches: gliderLaunches(),
    }
}

function updraftLift(x, y, z, columns) {
    const list = Array.isArray(columns) ? columns : updrafts()
    let lift = 0
    for (let i = 0; i < list.length; i++) {
        const col = list[i]
        const d = Math.hypot(x - col.x, z - col.z)
        if (d >= col.radius) continue
        if (y < col.baseY - 0.4 || y > col.topY) continue
        const radial = 1 - d / col.radius
        const vertical = 1 - clamp((y - col.baseY) / Math.max(1, col.topY - col.baseY), 0, 1) * 0.35
        lift = Math.max(lift, col.strength * radial * vertical)
    }
    return lift
}

module.exports = {
    SPAWN_HEIGHT,
    SPAWN_FLAT_R,
    SPAWN_LIP_R,
    VILLAGE_ALONG,
    VILLAGE_HEIGHT,
    VILLAGE_RADIUS,
    SHRINE_HEIGHT,
    LOOKOUT_HEIGHT,
    RIDGE_HEIGHT,
    GORGE_FLOOR,
    MAX_RAMP_DEG,
    MIN_RAMP_DEG,
    ESCARPMENT_DEG,
    alongLook,
    latLook,
    fromLook,
    slopeDeg,
    inSpawnSightCone,
    villageHub,
    shrinePeak,
    lookoutBluff,
    southRidge,
    pondBasin,
    gorgeCenter,
    distToGorge,
    layoutRamps,
    distToPolyline,
    elevationHeight,
    layoutElevation,
    cliffZonesFor,
    bridgeSpans,
    updrafts,
    gliderLaunches,
    updraftLift,
}
