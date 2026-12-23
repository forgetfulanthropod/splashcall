export function fallenDrawOffset(
    enemyX: number,
    enemyZ: number,
    playerX: number,
    playerZ: number,
    facing: number
): { drawX: number, drawZ: number }
export function slopeTilt(dx: number, dz: number): { pitch: number, roll: number }
export function settleFallenY(minY: number, ground: number): number
