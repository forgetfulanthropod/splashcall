/**
 * Cartoon knockdown grounding. Sample the slope under the drawn body, not the
 * pre-shift enemy xz, then rest the mesh on that local height.
 */

function fallenDrawOffset(enemyX, enemyZ, playerX, playerZ, facing) {
    let drawX = enemyX
    let drawZ = enemyZ
    const behind = Math.hypot(enemyX - playerX, enemyZ - playerZ)
    if (behind < 1.35) {
        drawX += Math.sin(facing + Math.PI / 2) * 0.85
        drawZ += Math.cos(facing + Math.PI / 2) * 0.85
    }
    return { drawX: drawX, drawZ: drawZ }
}

function slopeTilt(dx, dz) {
    const pitch = Math.max(-0.38, Math.min(0.38, Math.atan(dz)))
    const roll = Math.max(-0.38, Math.min(0.38, -Math.atan(dx)))
    return { pitch: pitch, roll: roll }
}

function settleFallenY(minY, ground) {
    return ground - minY
}

module.exports = {
    fallenDrawOffset,
    slopeTilt,
    settleFallenY,
}
