export const CAM_MIN: number
export const CAM_GAP: number
export const CAM_PULL_MIN: number
export const FADE_OPACITY: number
export const NEAR_FADE_M: number
export const NEAR_FADE_OPACITY: number
export const SPAWN_PITCH: number
export const SPAWN_CAM_YAW: number

export function pullCamera(
    origin: { x: number, y: number, z: number },
    desired: { x: number, y: number, z: number },
    solidDistance: number | null
): { x: number, y: number, z: number, distance: number, pulled: boolean }

export function betweenCamera(hitDistance: number, cameraDistance: number): boolean

export function segmentHitsSphere(
    a: { x: number, y: number, z: number },
    b: { x: number, y: number, z: number },
    center: { x: number, y: number, z: number },
    radius: number
): boolean

export function fadeOpacity(blocking: boolean, distance?: number): number
export function shouldFadeKind(kind: string): boolean
export const FADE_RAY_RADIUS: number
export function battleFocusPose(
    player: { x: number, y: number, z: number },
    target: { x: number, y: number, z: number },
    yaw: number
): { camX: number, camY: number, camZ: number, lookX: number, lookY: number, lookZ: number, yaw: number }
