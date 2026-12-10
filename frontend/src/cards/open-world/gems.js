/**
 * Gem currency. Gems are not bag items. Placement is pure so the same
 * seed lays down the same stones on every device.
 */

const { ASSET_INFO } = require('./spec')

const PLAY_RADIUS = 23
const GEM_MIN = 8
const GEM_MAX = 14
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

    let guard = 0
    while (gems.length < 2 && guard < 240) {
        guard += 1
        const ang = roll() * Math.PI * 2
        const radius = SPAWN_CLEAR + Math.sqrt(roll()) * (NEAR_SPAWN - SPAWN_CLEAR)
        const x = Math.cos(ang) * radius
        const z = Math.sin(ang) * radius
        if (Math.hypot(round3(x), round3(z)) > NEAR_SPAWN) continue
        if (!clear(x, z)) continue
        pushAt(x, z)
    }
    if (gems.length < 2) {
        for (let ix = -5; ix <= 5 && gems.length < 2; ix++) {
            for (let iz = -5; iz <= 5 && gems.length < 2; iz++) {
                if (Math.hypot(ix, iz) > NEAR_SPAWN) continue
                if (!clear(ix, iz)) continue
                pushAt(ix, iz)
            }
        }
    }

    guard = 0
    while (gems.length < count && guard < count * 90) {
        guard += 1
        const ang = roll() * Math.PI * 2
        const radius = Math.sqrt(roll()) * (PLAY_RADIUS - 1.2)
        const x = Math.cos(ang) * radius
        const z = Math.sin(ang) * radius
        if (!clear(x, z)) continue
        pushAt(x, z)
    }
    if (gems.length < count) {
        for (let ix = -21; ix <= 21 && gems.length < count; ix++) {
            for (let iz = -21; iz <= 21 && gems.length < count; iz++) {
                if ((ix + iz) % 2 !== 0) continue
                if (!clear(ix * 1.15, iz * 1.15)) continue
                pushAt(ix * 1.15, iz * 1.15)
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
