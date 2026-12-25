/**
 * Third-person camera collision. Pure math: the world raycasts, then asks
 * these helpers how far to pull in and which canopies to fade.
 */

const { SPAWN_YAW } = require('./constants')

const CAM_MIN = 1.45
const SPAWN_PITCH = 0.33
const SPAWN_CAM_YAW = SPAWN_YAW
const CAM_GAP = 0.32
// A solid hit used to pull the boom to about 1.92 m, so the player filled most of
// a phone. Stop the pull at 5.5 m: at a 58° view that keeps the player under
// 35% of the viewport. The faded canopy, not a closer zoom, clears the trunk.
const CAM_PULL_MIN = 5.5
const FADE_OPACITY = 0.25
// A canopy sitting on the lens reads as a dark blur at 0.25. Drop it further.
const NEAR_FADE_M = 1.5
const NEAR_FADE_OPACITY = 0.1

function length3(dx, dy, dz) {
    return Math.hypot(dx, dy, dz)
}

/**
 * Pull the camera toward the player when a solid hit is closer than the
 * desired boom. Never closer than CAM_PULL_MIN (and never farther than
 * desired — a hill may already have tucked the camera in).
 * solidDistance is the distance from the look point to the first solid hit,
 * or null when nothing solid blocks the boom.
 */
function pullCamera(origin, desired, solidDistance) {
    const dx = desired.x - origin.x
    const dy = desired.y - origin.y
    const dz = desired.z - origin.z
    const full = length3(dx, dy, dz)
    if (full < 1e-5) {
        return { x: origin.x, y: origin.y, z: origin.z, distance: 0, pulled: false }
    }
    let dist = full
    if (typeof solidDistance === 'number' && Number.isFinite(solidDistance) && solidDistance < full) {
        dist = Math.min(full, Math.max(CAM_PULL_MIN, CAM_MIN, solidDistance - CAM_GAP))
    }
    const t = dist / full
    return {
        x: origin.x + dx * t,
        y: origin.y + dy * t,
        z: origin.z + dz * t,
        distance: dist,
        pulled: dist < full - 1e-3,
    }
}

function betweenCamera(hitDistance, cameraDistance) {
    return hitDistance > 0.05 && hitDistance < cameraDistance - 0.04
}

function segmentHitsSphere(a, b, center, radius) {
    const abx = b.x - a.x
    const aby = b.y - a.y
    const abz = b.z - a.z
    const acx = center.x - a.x
    const acy = center.y - a.y
    const acz = center.z - a.z
    const ab2 = abx * abx + aby * aby + abz * abz
    if (ab2 < 1e-8) {
        return acx * acx + acy * acy + acz * acz <= radius * radius
    }
    let t = (acx * abx + acy * aby + acz * abz) / ab2
    if (t < 0) t = 0
    else if (t > 1) t = 1
    const dx = acx - abx * t
    const dy = acy - aby * t
    const dz = acz - abz * t
    return dx * dx + dy * dy + dz * dz <= radius * radius
}

function fadeOpacity(blocking, distance) {
    if (blocking !== true) return 1
    if (typeof distance === 'number' && Number.isFinite(distance) && distance < NEAR_FADE_M) return NEAR_FADE_OPACITY
    return FADE_OPACITY
}

// Ground cover (grass, flowers) becomes a screen-sized sheet when faded near the lens.
// Tree canopies and solid trunks still fade. Cover never does.
function shouldFadeKind(kind) {
    return kind === 'tree' || kind === 'solid'
}

function battleFocusPose(player, target, yaw) {
    const px = player.x
    const py = player.y
    const pz = player.z
    const tx = target.x
    const ty = target.y
    const tz = target.z
    const dx = tx - px
    const dz = tz - pz
    const len = Math.hypot(dx, dz) || 1
    const fx = dx / len
    const fz = dz / len
    const rx = fz
    const rz = -fx
    return {
        camX: px - fx * 4.6 + rx * 1.35,
        camY: py + 1.72,
        camZ: pz - fz * 4.6 + rz * 1.35,
        lookX: (px + tx) * 0.5,
        lookY: (py + ty) * 0.5 + 1.05,
        lookZ: (pz + tz) * 0.5,
        yaw: yaw,
    }
}

const FADE_RAY_RADIUS = 1.6

module.exports = {
    CAM_MIN,
    CAM_GAP,
    CAM_PULL_MIN,
    FADE_OPACITY,
    NEAR_FADE_M,
    NEAR_FADE_OPACITY,
    SPAWN_PITCH,
    SPAWN_CAM_YAW,
    pullCamera,
    betweenCamera,
    segmentHitsSphere,
    fadeOpacity,
    shouldFadeKind,
    battleFocusPose,
    FADE_RAY_RADIUS,
}
