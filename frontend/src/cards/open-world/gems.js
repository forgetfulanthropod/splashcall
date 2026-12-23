/**
 * Gem currency. Gems are not bag items. Placement is pure so the same
 * seed lays down the same stones on every device.
 */

const { ASSET_INFO } = require('./spec')
const { LOOK_X, LOOK_Z, PLAY_RADIUS } = require('./constants')

const GEM_MIN = 12
const GEM_MAX = 18
const GEM_SPACING = 1.5
const NEAR_SPAWN = 6
const SPAWN_CLEAR = 0.85
const PICKUP_CLEAR = 2.2

function round3(value) {
    return Math.round(value * 1000) / 1000
}

function emptyWallet() {
    return { gems: 0, lifetime: 0 }
}

function gemWorth(value) {
    const number = Math.round(Number(value))
    if (!Number.isFinite(number)) return 1
    if (number >= 5) return 5
    if (number >= 3) return 3
    return 1
}

function collectGem(wallet, gem) {
    const current = wallet && typeof wallet === 'object' ? wallet : emptyWallet()
    const gems = Math.max(0, Math.round(Number(current.gems)) || 0)
    const lifetime = Math.max(0, Math.round(Number(current.lifetime)) || 0)
    const worth = gemWorth(gem && typeof gem === 'object' ? gem.value : gem)
    return {
        wallet: { gems: gems + worth, lifetime: lifetime + worth },
        value: worth,
    }
}

function collideRadius(spot) {
    if (spot == null || typeof spot !== 'object') return 0
    const info = ASSET_INFO[spot.asset]
    if (info == null || !(info.collide > 0)) return 0
    const scale = typeof spot.scale === 'number' && Number.isFinite(spot.scale) ? spot.scale : 1
    return info.collide * scale
}

function rollValue(rand) {
    const roll = rand()
    if (roll < 0.7) return 1
    if (roll < 0.95) return 3
    return 5
}

function pathPoints(spec) {
    const paths = spec != null && Array.isArray(spec.paths) ? spec.paths : []
    const points = []
    for (let i = 0; i < paths.length; i++) {
        const list = paths[i] && Array.isArray(paths[i].points) ? paths[i].points : []
        for (let p = 0; p < list.length; p++) points.push(list[p])
    }
    return points
}

function placeGems(spec, rand, placements) {
    const roll = typeof rand === 'function' ? rand : function half() { return 0.5 }
    const count = GEM_MIN + Math.floor(roll() * (GEM_MAX - GEM_MIN + 1))
    const circles = []
    const spots = Array.isArray(placements) ? placements : []
    for (let i = 0; i < spots.length; i++) {
        const radius = collideRadius(spots[i])
        if (radius <= 0) continue
        circles.push({ x: spots[i].x, z: spots[i].z, r: radius })
    }
    const pickups = spec != null && Array.isArray(spec.pickups) ? spec.pickups : []
    const gems = []

    function clear(x, z) {
        const sx = round3(x)
        const sz = round3(z)
        const origin = Math.hypot(sx, sz)
        if (origin < SPAWN_CLEAR || origin > PLAY_RADIUS - 0.5) return false
        for (let i = 0; i < circles.length; i++) {
            const circle = circles[i]
            if (Math.hypot(sx - circle.x, sz - circle.z) < circle.r + 0.05) return false
        }
        for (let i = 0; i < pickups.length; i++) {
            const pickup = pickups[i]
            if (pickup == null) continue
            if (Math.hypot(sx - Number(pickup.x), sz - Number(pickup.z)) < PICKUP_CLEAR) return false
        }
        for (let i = 0; i < gems.length; i++) {
            if (Math.hypot(sx - gems[i].x, sz - gems[i].z) < GEM_SPACING) return false
        }
        return true
    }

    function pushAt(x, z) {
        gems.push({
            id: 'g' + gems.length,
            x: round3(x),
            z: round3(z),
            value: rollValue(roll),
        })
    }

    function tryAt(x, z) {
        if (gems.length >= count) return false
        if (!clear(x, z)) return false
        pushAt(x, z)
        return true
    }

    // Two readable stones just down the spawn path so the first steps pay off.
    const nearSlots = [
        { x: LOOK_X * 3.4, z: LOOK_Z * 3.4 },
        { x: LOOK_X * 5.1 + 0.8, z: LOOK_Z * 5.1 - 0.4 },
        { x: LOOK_X * 4.2 - 0.9, z: LOOK_Z * 4.2 + 0.5 },
        { x: 2.4, z: -2.1 },
        { x: -2.2, z: 2.6 },
    ]
    for (let i = 0; i < nearSlots.length && gems.length < 2; i++) {
        tryAt(nearSlots[i].x, nearSlots[i].z)
    }
    let guard = 0
    while (gems.length < 2 && guard < 240) {
        guard += 1
        const ang = roll() * Math.PI * 2
        const radius = SPAWN_CLEAR + Math.sqrt(roll()) * (NEAR_SPAWN - SPAWN_CLEAR)
        const x = Math.cos(ang) * radius
        const z = Math.sin(ang) * radius
        if (Math.hypot(round3(x), round3(z)) > NEAR_SPAWN) continue
        tryAt(x, z)
    }
    if (gems.length < 2) {
        for (let ix = -5; ix <= 5 && gems.length < 2; ix++) {
            for (let iz = -5; iz <= 5 && gems.length < 2; iz++) {
                if (Math.hypot(ix, iz) > NEAR_SPAWN) continue
                tryAt(ix, iz)
            }
        }
    }

    const trail = pathPoints(spec)
    for (let i = 0; i < trail.length && gems.length < count; i++) {
        if (i % 2 !== 0) continue
        const pt = trail[i]
        const side = (i % 4 === 0 ? 1 : -1) * (1.15 + roll() * 0.7)
        tryAt(pt.x + side * 0.85, pt.z - side * 0.55)
    }

    const marks = spec != null && Array.isArray(spec.landmarks) ? spec.landmarks : []
    for (let m = 0; m < marks.length && gems.length < count; m++) {
        const mark = marks[m]
        const ring = Math.max(2.2, (Number(mark.r) || 3) + 0.8)
        const n = mark.hero === true ? 3 : 2
        for (let k = 0; k < n && gems.length < count; k++) {
            const ang = (k / n) * Math.PI * 2 + roll() * 0.4
            tryAt(mark.x + Math.cos(ang) * ring, mark.z + Math.sin(ang) * ring)
        }
    }

    guard = 0
    while (gems.length < count && guard < count * 90) {
        guard += 1
        if (trail.length > 0 && roll() < 0.7) {
            const pt = trail[Math.floor(roll() * trail.length)]
            tryAt(pt.x + (roll() - 0.5) * 3.2, pt.z + (roll() - 0.5) * 3.2)
            continue
        }
        const ang = roll() * Math.PI * 2
        const radius = Math.sqrt(roll()) * (PLAY_RADIUS - 1.2)
        tryAt(Math.cos(ang) * radius, Math.sin(ang) * radius)
    }
    if (gems.length < count) {
        for (let ix = -120; ix <= 120 && gems.length < count; ix += 7) {
            for (let iz = -120; iz <= 120 && gems.length < count; iz += 7) {
                if ((ix + iz) % 2 !== 0) continue
                tryAt(ix * 1.05, iz * 1.05)
            }
        }
    }
    return gems
}

module.exports = {
    PLAY_RADIUS,
    GEM_SPACING,
    NEAR_SPAWN,
    emptyWallet,
    collectGem,
    placeGems,
}
