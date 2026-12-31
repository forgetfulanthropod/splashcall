import * as THREE from 'three'
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils'
import { BiomeKind, inWater, LandmarkSpot } from './art'
import { mulberry32 } from './rng'
import { ASSET_INFO, Placement, WorldSpec } from './spec'
import { currentPhoneRender, dressCount } from './phone-render'

export type HeightAt = (x: number, z: number) => number

export type FoliageCanopy = {
    mesh: THREE.InstancedMesh
    index: number
    x: number
    y: number
    z: number
    radius: number
}

export type FoliageHandle = {
    occluders: THREE.InstancedMesh[]
    canopies: FoliageCanopy[]
    fadeGroups: Map<string, { mesh: THREE.InstancedMesh, index: number }[]>
    fadeGroupOf: Map<string, string>
    windMats: THREE.MeshStandardMaterial[]
    cover: THREE.Object3D[]
    treeCount: number
}

export type ForestZoneSpec = {
    id?: string
    kind?: string
    biome?: string
    x: number
    z: number
    r?: number
    radius?: number
    density?: number
}

export type UpdraftSpec = {
    id?: string
    x: number
    z: number
    baseY?: number
    radius?: number
    topY?: number
    strength?: number
}

type WorldSpecZelda = WorldSpec & {
    forestZones?: ForestZoneSpec[]
    updrafts?: UpdraftSpec[]
    cliffZones?: { x: number, z: number, radiusX?: number, radiusZ?: number }[]
}

type TreeSpot = {
    x: number
    z: number
    yaw: number
    scale: number
    lean: number
    leanYaw: number
    sil: number
    collide: number
    height: number
}

const SPAWN_YAW = 0.62
const LOOK_X = -Math.sin(SPAWN_YAW)
const LOOK_Z = -Math.cos(SPAWN_YAW)
const PERP_X = -LOOK_Z
const PERP_Z = LOOK_X
const PLAY_RADIUS = 135
const VILLAGE_ALONG = 31
const VILLAGE_R = 14.2

function lin(hex: string): THREE.Color {
    return new THREE.Color(hex).convertSRGBToLinear()
}

function paint(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
    const color = lin(hex)
    const src = geo.index != null ? geo.toNonIndexed() : geo
    const count = src.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
        colors[i * 3] = color.r
        colors[i * 3 + 1] = color.g
        colors[i * 3 + 2] = color.b
    }
    src.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    if (src.getAttribute('normal') == null) src.computeVertexNormals()
    return src
}

function paintGrad(geo: THREE.BufferGeometry, lowHex: string, highHex: string): THREE.BufferGeometry {
    const low = lin(lowHex)
    const high = lin(highHex)
    const src = geo.index != null ? geo.toNonIndexed() : geo
    const pos = src.getAttribute('position')
    let minY = Infinity
    let maxY = -Infinity
    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i)
        if (y < minY) minY = y
        if (y > maxY) maxY = y
    }
    const span = Math.max(0.001, maxY - minY)
    const colors = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
        const t = (pos.getY(i) - minY) / span
        colors[i * 3] = low.r + (high.r - low.r) * t
        colors[i * 3 + 1] = low.g + (high.g - low.g) * t
        colors[i * 3 + 2] = low.b + (high.b - low.b) * t
    }
    src.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    if (src.getAttribute('normal') == null) src.computeVertexNormals()
    return src
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const merged = BufferGeometryUtils.mergeBufferGeometries(parts, false)
    for (let i = 0; i < parts.length; i++) parts[i].dispose()
    if (merged == null) return new THREE.SphereGeometry(0.4, 5, 4)
    merged.computeVertexNormals()
    return merged
}

function blob(x: number, y: number, z: number, sx: number, sy: number, sz: number, low: string, high: string): THREE.BufferGeometry {
    const geo = new THREE.IcosahedronGeometry(0.55, 0)
    geo.scale(sx, sy, sz)
    geo.translate(x, y, z)
    return paintGrad(geo, low, high)
}

function coneAt(x: number, y: number, z: number, r: number, h: number): THREE.BufferGeometry {
    const geo = new THREE.ConeGeometry(r, h, 6)
    geo.translate(x, y + h / 2, z)
    return geo
}

function trunkAt(x: number, y: number, z: number, rt: number, rb: number, h: number, hex: string, lean = 0): THREE.BufferGeometry {
    const geo = new THREE.CylinderGeometry(rt, rb, h, 5)
    geo.translate(0, h / 2, 0)
    if (lean !== 0) geo.rotateZ(lean)
    geo.translate(x, y, z)
    return paint(geo, hex)
}

export function canopyTreeGeometry(kind: BiomeKind): THREE.BufferGeometry {
    return treeSilhouette(kind, 0)
}

export function palmGeometry(): THREE.BufferGeometry {
    return palmSilhouette('#5e8f45', '#6fa050', 0.22)
}

function palmSilhouette(leafA: string, leafB: string, curve: number): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    for (let s = 0; s < 5; s++) {
        const t = s / 5
        const geo = new THREE.CylinderGeometry(0.08 - t * 0.02, 0.11 - t * 0.02, 0.5, 4)
        geo.translate(Math.sin(t * 1.05) * curve * 1.6, 0.25 + s * 0.48, Math.cos(t * 0.4) * 0.06)
        parts.push(paint(geo, s % 2 === 0 ? '#8a5a32' : '#7a4e2c'))
    }
    const crownY = 2.55
    const crownX = curve * 1.7
    for (let f = 0; f < 6; f++) {
        const fang = f / 6 * Math.PI * 2
        const hex = f % 2 === 0 ? leafA : leafB
        const frond = new THREE.BoxGeometry(0.16, 0.035, 1.25)
        frond.translate(0, 0, 0.58)
        frond.rotateX(0.38 + (f % 2) * 0.1)
        frond.rotateY(fang)
        frond.translate(crownX, crownY, 0.08)
        parts.push(paintGrad(frond, hex, '#c6d878'))
    }
    parts.push(blob(crownX, crownY + 0.08, 0.08, 0.42, 0.28, 0.42, '#6a4a28', '#c4a15a'))
    return merge(parts)
}

function oakGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(trunkAt(0.02, 0, 0, 0.13, 0.22, 2.15, '#6b4a2e', 0.04))
    parts.push(trunkAt(0.28, 1.85, 0.04, 0.04, 0.07, 0.7, '#5a3d28', 0.55))
    parts.push(trunkAt(-0.26, 1.95, -0.06, 0.038, 0.065, 0.62, '#5a3d28', -0.5))
    parts.push(blob(0, 2.55, 0, 1.42, 0.88, 1.32, '#3f6a32', '#9dcc62'))
    parts.push(blob(0.48, 2.78, 0.16, 0.98, 0.72, 0.92, '#4f7a38', '#b4dc70'))
    parts.push(blob(-0.42, 2.42, -0.22, 0.94, 0.66, 0.88, '#35582c', '#6e9a45'))
    parts.push(blob(0.08, 3.12, -0.08, 0.78, 0.58, 0.72, '#4a7436', '#c4e07a'))
    return merge(parts)
}

function elmGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(trunkAt(0, 0, 0, 0.11, 0.18, 2.35, '#6a4a30'))
    parts.push(blob(0, 2.85, 0, 1.18, 1.05, 1.14, '#3d6834', '#8fbf55'))
    parts.push(blob(0.32, 3.15, 0.1, 0.78, 0.7, 0.74, '#4a7436', '#a8d066'))
    parts.push(blob(-0.28, 2.95, -0.16, 0.72, 0.64, 0.7, '#35582c', '#6e9a45'))
    parts.push(blob(0.04, 3.48, -0.04, 0.58, 0.5, 0.54, '#4f7a38', '#c0dc72'))
    return merge(parts)
}

function birchGeometry(frost: boolean): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    const bark = frost ? '#d7e0e6' : '#e6e0d4'
    parts.push(trunkAt(0, 0, 0, 0.07, 0.11, 2.85, bark))
    parts.push(paint(coneAt(0.02, 0.4, 0, 0.12, 0.18), '#3a342c'))
    const leafLow = frost ? '#8aa8b4' : '#6e9a45'
    const leafHigh = frost ? '#d9e6f0' : '#c6e08a'
    parts.push(blob(0.04, 3.05, 0, 0.72, 0.95, 0.68, leafLow, leafHigh))
    parts.push(blob(0.22, 3.35, 0.08, 0.48, 0.62, 0.46, leafLow, '#eef6d8'))
    parts.push(blob(-0.18, 2.85, -0.1, 0.44, 0.55, 0.42, frost ? '#6a8894' : '#4f7a38', leafHigh))
    return merge(parts)
}

function willowGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(trunkAt(0, 0, 0, 0.12, 0.2, 2.05, '#6b4a2e'))
    parts.push(blob(0, 2.45, 0, 1.35, 0.62, 1.28, '#3d6834', '#8fbf55'))
    for (let i = 0; i < 6; i++) {
        const ang = i / 6 * Math.PI * 2
        const hang = new THREE.BoxGeometry(0.06, 1.25, 0.04)
        hang.translate(Math.cos(ang) * 0.72, 1.55, Math.sin(ang) * 0.72)
        parts.push(paintGrad(hang, '#2f5228', '#8fbf55'))
    }
    return merge(parts)
}

function spruceGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(trunkAt(0, 0, 0, 0.1, 0.16, 1.55, '#6a5848'))
    parts.push(paintGrad(coneAt(0, 1.15, 0, 1.18, 1.35), '#284d46', '#2f5a52'))
    parts.push(paintGrad(coneAt(0, 1.95, 0, 0.92, 1.18), '#284d46', '#38695f'))
    parts.push(paintGrad(coneAt(0, 2.7, 0, 0.64, 0.98), '#2f5a52', '#38695f'))
    parts.push(paint(coneAt(0, 3.22, 0, 0.4, 0.28), '#d9e6f0'))
    parts.push(paint(coneAt(0, 3.42, 0, 0.34, 0.52), '#e6eef4'))
    return merge(parts)
}

function windbreakGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(trunkAt(-0.35, 0, 0.05, 0.08, 0.13, 1.4, '#6a5848'))
    parts.push(trunkAt(0.32, 0, -0.08, 0.07, 0.12, 1.25, '#5a4a3c'))
    parts.push(paintGrad(coneAt(-0.35, 1.05, 0.05, 0.85, 1.15), '#284d46', '#2f5a52'))
    parts.push(paintGrad(coneAt(0.32, 0.95, -0.08, 0.72, 1.05), '#284d46', '#38695f'))
    parts.push(paint(coneAt(-0.35, 2.05, 0.05, 0.32, 0.28), '#d9e6f0'))
    parts.push(paint(coneAt(0.32, 1.85, -0.08, 0.28, 0.24), '#e6eef4'))
    return merge(parts)
}

function charredPineGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(trunkAt(0.04, 0, 0, 0.1, 0.18, 2.2, '#3a2c28', 0.12))
    parts.push(trunkAt(-0.22, 1.4, 0.08, 0.04, 0.07, 0.7, '#2e2420', -0.7))
    parts.push(blob(0.05, 2.45, 0, 0.95, 0.62, 0.88, '#2a2422', '#5a4236'))
    parts.push(blob(0.32, 2.62, 0.1, 0.62, 0.45, 0.58, '#3a302c', '#6a4a38'))
    parts.push(blob(-0.26, 2.38, -0.12, 0.55, 0.4, 0.52, '#241e1c', '#4a3830'))
    return merge(parts)
}

function ashGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(trunkAt(0, 0, 0, 0.11, 0.17, 2.25, '#4a3830'))
    parts.push(paint(new THREE.BoxGeometry(0.04, 1.4, 0.03).translate(0.12, 1.1, 0.08), '#ff8a32'))
    parts.push(blob(0, 2.55, 0, 1.05, 0.7, 0.98, '#5a4236', '#b66e3e'))
    parts.push(blob(0.34, 2.72, 0.08, 0.7, 0.5, 0.66, '#6a4a34', '#d4894a'))
    parts.push(blob(-0.28, 2.48, -0.1, 0.62, 0.46, 0.6, '#4a342c', '#855a3d'))
    return merge(parts)
}

function basaltSpireGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(paint(new THREE.CylinderGeometry(0.22, 0.3, 2.4, 6).translate(0, 1.2, 0), '#4a4248'))
    parts.push(paint(new THREE.CylinderGeometry(0.16, 0.22, 1.7, 6).translate(0.32, 0.85, 0.1), '#3a3440'))
    parts.push(paint(new THREE.CylinderGeometry(0.14, 0.2, 1.35, 6).translate(-0.28, 0.68, 0.12), '#443d44'))
    parts.push(paint(new THREE.CylinderGeometry(0.12, 0.16, 0.9, 6).translate(0.08, 0.45, -0.3), '#3a3440'))
    parts.push(paint(new THREE.BoxGeometry(0.04, 1.3, 0.03).translate(0.18, 1.1, 0.2), '#ff6e26'))
    return merge(parts)
}

function seaGrapeGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(trunkAt(0, 0, 0, 0.1, 0.16, 1.15, '#7a5a38'))
    parts.push(blob(0, 1.55, 0, 1.15, 0.7, 1.08, '#3f6a38', '#7aaa52'))
    parts.push(blob(0.38, 1.7, 0.12, 0.7, 0.5, 0.66, '#4a7436', '#8fbf55'))
    parts.push(blob(-0.32, 1.48, -0.14, 0.64, 0.46, 0.6, '#35582c', '#6e9a45'))
    return merge(parts)
}

function coastalPineGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(trunkAt(0, 0, 0, 0.1, 0.16, 1.7, '#6b4a2e', 0.08))
    parts.push(paintGrad(coneAt(0, 1.25, 0, 0.95, 1.2), '#3d5a34', '#6e9a45'))
    parts.push(paintGrad(coneAt(0, 2.05, 0, 0.7, 1.0), '#35582c', '#7aaa52'))
    parts.push(paintGrad(coneAt(0, 2.7, 0, 0.42, 0.75), '#3f6a38', '#8fbf55'))
    return merge(parts)
}

function acaciaGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(trunkAt(0, 0, 0, 0.1, 0.16, 2.15, '#8a6238'))
    parts.push(blob(0, 2.45, 0, 1.55, 0.32, 1.42, '#5e6a3c', '#8a9a52'))
    parts.push(blob(0.35, 2.52, 0.1, 0.85, 0.24, 0.78, '#6a7844', '#9aaa5a'))
    parts.push(blob(-0.4, 2.4, -0.12, 0.8, 0.22, 0.74, '#4e5a32', '#7d8a52'))
    return merge(parts)
}

function cactusGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(paint(new THREE.CylinderGeometry(0.16, 0.2, 2.15, 7).translate(0, 1.08, 0), '#4f7a3c'))
    parts.push(paint(new THREE.CylinderGeometry(0.08, 0.1, 0.85, 6).translate(0.28, 1.15, 0), '#456e36'))
    parts.push(paint(new THREE.CylinderGeometry(0.07, 0.09, 0.7, 6).translate(-0.26, 1.35, 0.04), '#4a7438'))
    parts.push(paint(new THREE.SphereGeometry(0.16, 6, 5).translate(0, 2.18, 0), '#5a8a44'))
    return merge(parts)
}

function treeSilhouette(kind: BiomeKind, sil: number): THREE.BufferGeometry {
    const slot = ((sil % 3) + 3) % 3
    if (kind === 'frost') {
        if (slot === 1) return birchGeometry(true)
        if (slot === 2) return windbreakGeometry()
        return spruceGeometry()
    }
    if (kind === 'ember') {
        if (slot === 1) return ashGeometry()
        if (slot === 2) return basaltSpireGeometry()
        return charredPineGeometry()
    }
    if (kind === 'beach') {
        if (slot === 1) return seaGrapeGeometry()
        if (slot === 2) return coastalPineGeometry()
        return palmSilhouette('#5e8f45', '#6fa050', 0.24)
    }
    if (kind === 'dunes' || kind === 'bazaar') {
        if (slot === 1) return acaciaGeometry()
        if (slot === 2) return cactusGeometry()
        return palmSilhouette('#6a8a42', '#7d9a4c', 0.16)
    }
    if (slot === 1) return elmGeometry()
    if (slot === 2) return birchGeometry(false)
    return oakGeometry()
}

export function grassClumpGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    for (let i = 0; i < 4; i++) {
        const blade = new THREE.ConeGeometry(0.032, 0.42, 3)
        blade.translate(0, 0.21, 0)
        blade.rotateZ((i - 1.5) * 0.18)
        blade.rotateY(i * 0.9)
        blade.translate((i - 1.5) * 0.05, 0, (i % 2) * 0.04)
        parts.push(blade)
    }
    return merge(parts)
}

export function flowerGeometry(): THREE.BufferGeometry {
    const stem = new THREE.CylinderGeometry(0.012, 0.016, 0.22, 3)
    stem.translate(0, 0.11, 0)
    const bloom = new THREE.IcosahedronGeometry(0.055, 0)
    bloom.scale(1, 0.55, 1)
    bloom.translate(0, 0.24, 0)
    return merge([stem, bloom])
}

export function boulderGeometry(): THREE.BufferGeometry {
    const a = new THREE.DodecahedronGeometry(0.38, 0)
    a.scale(1.15, 0.7, 1)
    const b = new THREE.DodecahedronGeometry(0.24, 0)
    b.scale(1, 0.65, 1.1)
    b.translate(0.28, -0.04, 0.1)
    const c = new THREE.DodecahedronGeometry(0.18, 0)
    c.translate(-0.22, -0.06, 0.12)
    return merge([a, b, c])
}

function bushGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    parts.push(blob(0, 0.28, 0, 0.7, 0.48, 0.66, '#2f5228', '#6e9a45'))
    parts.push(blob(0.22, 0.32, 0.08, 0.42, 0.34, 0.4, '#3d6834', '#8fbf55'))
    parts.push(paint(new THREE.IcosahedronGeometry(0.05, 0).translate(0.12, 0.38, 0.16), '#c43e35'))
    const log = new THREE.CylinderGeometry(0.11, 0.13, 0.95, 4)
    log.rotateZ(Math.PI / 2)
    log.translate(0.55, 0.12, -0.28)
    parts.push(paint(log, '#5a4634'))
    parts.push(paint(new THREE.CylinderGeometry(0.12, 0.12, 0.035, 4).rotateZ(Math.PI / 2).translate(1.02, 0.12, -0.28), '#c4a882'))
    const stump = new THREE.CylinderGeometry(0.14, 0.17, 0.28, 4)
    stump.translate(-0.48, 0.14, 0.32)
    parts.push(paint(stump, '#6b4a2e'))
    parts.push(paint(new THREE.CylinderGeometry(0.14, 0.14, 0.03, 4).translate(-0.48, 0.29, 0.32), '#d7c4a2'))
    return merge(parts)
}

function clearFrostSpawnEdge(x: number, z: number): { x: number, z: number } {
    const lookX = LOOK_X
    const lookZ = LOOK_Z
    const rightX = Math.cos(SPAWN_YAW)
    const rightZ = -Math.sin(SPAWN_YAW)
    const along = x * lookX + z * lookZ
    const side = x * rightX + z * rightZ
    const dist = Math.hypot(x, z)
    const inWideFrustum = dist < 32 && along > -14 && along < 26 && side > -2.4 && side < 18
    const topRight = dist < 36 && along > -6 && along < 28 && side > 1.1
    if (inWideFrustum || topRight) {
        const push = 18.5
        return { x: x + rightX * push + lookX * 5.2, z: z + rightZ * push + lookZ * 5.2 }
    }
    return { x, z }
}

function windLook(mat: THREE.MeshStandardMaterial): void {
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = { value: 0 }
        mat.userData.windShader = shader
        shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader
        shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            [
                '#include <begin_vertex>',
                'float swayPhase = 0.0;',
                '#ifdef USE_INSTANCING',
                'swayPhase = instanceMatrix[3][0] * 0.55 + instanceMatrix[3][2] * 0.37;',
                '#endif',
                'float crown = smoothstep(1.4, 3.2, transformed.y);',
                'float sway = sin(uTime * 1.35 + swayPhase) * (0.07 + crown * 0.05) * max(transformed.y, 0.0);',
                'transformed.x += sway;',
                'transformed.z += sway * 0.45;',
            ].join('\n')
        )
    }
    mat.customProgramCacheKey = () => 'ow-foliage-wind'
}

function grassTint(kind: BiomeKind, high: string): string {
    if (kind === 'beach') return '#7a9454'
    if (kind === 'dunes' || kind === 'bazaar') return '#c89b62'
    if (kind === 'ember') return '#4a403c'
    if (kind === 'frost') return '#d9e6f0'
    return high || '#99ae52'
}

function flowerPetals(kind: BiomeKind): string[] {
    if (kind === 'beach') return ['#f27cbf', '#f4a0c8', '#f7d0dc', '#de6b55']
    if (kind === 'dunes' || kind === 'bazaar') return ['#c4b48a', '#d24b3a', '#e8a838', '#c4a15a']
    if (kind === 'ember') return ['#e87a2e', '#d4894a', '#c45a28', '#b66e3e']
    if (kind === 'frost') return ['#dce6ff', '#c5d8f0', '#eef4ff', '#b7cce4']
    return ['#f7f4ee', '#f2d56a', '#6a8ad4', '#f7f4ee', '#dce6ff']
}

function villageCenter(): { x: number, z: number } {
    return { x: LOOK_X * VILLAGE_ALONG, z: LOOK_Z * VILLAGE_ALONG }
}

function inSightline(x: number, z: number): boolean {
    const along = x * LOOK_X + z * LOOK_Z
    const side = x * PERP_X + z * PERP_Z
    if (along < 1.2 || along > 92) return false
    const half = along < 16 ? 6.2 + along * 0.12 : 8.1 + (along - 16) * 0.22
    const ang = Math.atan2(side, along)
    return Math.abs(ang) < 0.145 && Math.abs(side) < Math.min(14.2, half)
}

function inVillageSquare(x: number, z: number): boolean {
    const hub = villageCenter()
    return Math.hypot(x - hub.x, z - hub.z) < VILLAGE_R
}

function nearGrove(x: number, z: number, marks: LandmarkSpot[]): boolean {
    for (let i = 0; i < marks.length; i++) {
        const mark = marks[i]
        if (mark.kind !== 'grove') continue
        if (Math.hypot(x - mark.x, z - mark.z) < Math.max(2.6, mark.r * 0.72)) return true
    }
    return false
}

function nearCollider(x: number, z: number, colliders: { x: number, z: number, r: number }[], pad: number): boolean {
    for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i]
        if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return true
    }
    return false
}

function blockedTree(
    x: number,
    z: number,
    marks: LandmarkSpot[],
    colliders: { x: number, z: number, r: number }[],
    biome: BiomeKind,
    curtain: boolean
): boolean {
    const dist = Math.hypot(x, z)
    if (dist < 7.2 || dist > PLAY_RADIUS - 6) return true
    if (inWater(x, z, marks, 0.9)) return true
    if (nearGrove(x, z, marks)) return true
    if (inVillageSquare(x, z)) return true
    if (!curtain && inSightline(x, z)) return true
    if (nearCollider(x, z, colliders, 0.85)) return true
    if (biome === 'frost') {
        const cleared = clearFrostSpawnEdge(x, z)
        if (cleared.x !== x || cleared.z !== z) return true
        if (dist < 10) return true
    }
    return false
}

function treeTarget(kind: BiomeKind): { min: number, max: number } {
    if (kind === 'frost') return { min: 170, max: 220 }
    if (kind === 'ember') return { min: 120, max: 150 }
    if (kind === 'beach') return { min: 110, max: 140 }
    if (kind === 'dunes' || kind === 'bazaar') return { min: 90, max: 120 }
    return { min: 180, max: 240 }
}

function zoneRadius(zone: ForestZoneSpec): number {
    if (typeof zone.radius === 'number' && zone.radius > 0) return zone.radius
    if (typeof zone.r === 'number' && zone.r > 0) return zone.r
    return 12
}

function nearestWaterYaw(x: number, z: number, marks: LandmarkSpot[]): number {
    let best = 0
    let bestD = 1e9
    let found = false
    for (let i = 0; i < marks.length; i++) {
        const mark = marks[i]
        if (mark.kind !== 'pond' && mark.kind !== 'dock') continue
        const d = Math.hypot(x - mark.x, z - mark.z)
        if (d < bestD) {
            bestD = d
            best = Math.atan2(mark.x - x, mark.z - z)
            found = true
        }
    }
    if (!found) return Math.atan2(-x, -z)
    return best
}

function pushTree(
    trees: TreeSpot[],
    x: number,
    z: number,
    rand: () => number,
    biome: BiomeKind,
    marks: LandmarkSpot[],
    sil?: number
): void {
    const scale = 0.75 + rand() * 0.6
    const lean = (3 + rand() * 8) * Math.PI / 180
    let leanYaw = rand() * Math.PI * 2
    let yaw = rand() * Math.PI * 2
    let slot = sil == null ? (rand() * 3) | 0 : sil
    if (biome === 'beach' || biome === 'dunes' || biome === 'bazaar') {
        if (slot === 0) {
            leanYaw = nearestWaterYaw(x, z, marks)
            yaw = leanYaw
        }
    }
    if ((biome === 'meadow' || biome === 'village') && inWater(x, z, marks, 4.2) === false) {
        for (let i = 0; i < marks.length; i++) {
            const mark = marks[i]
            if (mark.kind !== 'pond' && mark.kind !== 'dock') continue
            const d = Math.hypot(x - mark.x, z - mark.z)
            if (d < mark.r + 7.5 && d > mark.r + 1.1) slot = 3
        }
    }
    const palm = (biome === 'beach' || biome === 'dunes' || biome === 'bazaar') && slot === 0
    const palmLean = palm ? (12 + rand() * 16) * Math.PI / 180 : lean
    trees.push({
        x,
        z,
        yaw,
        scale,
        lean: palmLean,
        leanYaw,
        sil: slot,
        collide: biome === 'ember' && slot === 2 ? 0.42 : 0.5,
        height: 5.2 * scale,
    })
}

function geometryForSil(kind: BiomeKind, sil: number): THREE.BufferGeometry {
    if ((kind === 'meadow' || kind === 'village') && sil === 3) return willowGeometry()
    return treeSilhouette(kind, sil)
}

export function makeGroundCover(
    spec: WorldSpec,
    marks: LandmarkSpot[],
    heightAt: HeightAt,
    kind: BiomeKind
): THREE.Object3D[] {
    const seed = typeof spec.seed === 'number' ? spec.seed : 1
    const rand = mulberry32((seed ^ 0x9e3779b9) >>> 0)
    const dummy = new THREE.Object3D()
    const out: THREE.Object3D[] = []
    const phone = currentPhoneRender()
    const grassCount = dressCount(kind === 'frost' ? 28 : kind === 'ember' || kind === 'dunes' ? 80 : 220, phone.detail)
    const grassMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0,
        side: THREE.DoubleSide,
    })
    if (phone.wind) windLook(grassMat)
    const grass = new THREE.InstancedMesh(grassClumpGeometry(), grassMat, grassCount)
    grass.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(grassCount * 3), 3)
    let placed = 0
    let guard = 0
    while (placed < grassCount && guard < grassCount * 12) {
        guard += 1
        const ang = rand() * Math.PI * 2
        const rad = 1.6 + Math.sqrt(rand()) * 18
        const x = Math.cos(ang) * rad
        const z = Math.sin(ang) * rad
        if (inWater(x, z, marks, 0.35)) continue
        dummy.position.set(x, heightAt(x, z), z)
        dummy.rotation.set(0, rand() * Math.PI * 2, 0)
        dummy.scale.set(1.05 + rand() * 0.55, 0.85 + rand() * 0.4, 1.05 + rand() * 0.55)
        dummy.updateMatrix()
        grass.setMatrixAt(placed, dummy.matrix)
        const tint = new THREE.Color(grassTint(kind, spec.palette.high))
        tint.offsetHSL((rand() - 0.5) * 0.08, (rand() - 0.5) * 0.12, (rand() - 0.5) * 0.1)
        tint.convertSRGBToLinear()
        grass.setColorAt(placed, tint)
        placed += 1
    }
    grass.count = placed
    grass.instanceMatrix.needsUpdate = true
    if (grass.instanceColor != null) grass.instanceColor.needsUpdate = true
    grass.frustumCulled = false
    grass.name = 'ground-life'
    grass.receiveShadow = true
    grass.userData.windMat = grassMat
    out.push(grass)

    const flowerCount = dressCount(kind === 'meadow' || kind === 'village' ? 64 : kind === 'beach' ? 28 : kind === 'frost' ? 0 : 16, phone.detail)
    if (flowerCount > 0) {
        const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 })
        if (phone.wind) windLook(flowerMat)
        const flowers = new THREE.InstancedMesh(flowerGeometry(), flowerMat, flowerCount)
        flowers.userData.windMat = flowerMat
        flowers.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(flowerCount * 3), 3)
        const petals = flowerPetals(kind)
        let blooms = 0
        guard = 0
        while (blooms < flowerCount && guard < flowerCount * 14) {
            guard += 1
            const ang = rand() * Math.PI * 2
            const rad = 2 + Math.sqrt(rand()) * 16
            const x = Math.cos(ang) * rad
            const z = Math.sin(ang) * rad
            if (inWater(x, z, marks, 0.4)) continue
            dummy.position.set(x, heightAt(x, z), z)
            dummy.rotation.set(0, rand() * Math.PI, 0)
            dummy.scale.setScalar(0.85 + rand() * 0.55)
            dummy.updateMatrix()
            flowers.setMatrixAt(blooms, dummy.matrix)
            const tint = new THREE.Color(petals[(rand() * petals.length) | 0])
            tint.convertSRGBToLinear()
            flowers.setColorAt(blooms, tint)
            blooms += 1
        }
        flowers.count = blooms
        flowers.instanceMatrix.needsUpdate = true
        if (flowers.instanceColor != null) flowers.instanceColor.needsUpdate = true
        flowers.frustumCulled = false
        flowers.name = 'ground-blooms'
        out.push(flowers)
    }
    return out
}

function pathEdgeTint(kind: BiomeKind): string {
    if (kind === 'beach') return '#b9b19e'
    if (kind === 'dunes' || kind === 'bazaar') return '#a86448'
    if (kind === 'ember') return '#3a3442'
    if (kind === 'frost') return '#8aa0b4'
    return '#6a6458'
}

function makePathEdgeDress(
    spec: WorldSpec,
    heightAt: HeightAt,
    waterMarks: LandmarkSpot[],
    biome: BiomeKind
): THREE.InstancedMesh | null {
    if (biome === 'meadow' || biome === 'village') return null
    const paths = Array.isArray(spec.paths) ? spec.paths : []
    if (paths.length === 0) return null
    const count = biome === 'frost' ? 36 : 42
    const mat = new THREE.MeshStandardMaterial({
        color: lin(pathEdgeTint(biome)),
        roughness: 0.9,
        metalness: 0.02,
    })
    const mesh = new THREE.InstancedMesh(boulderGeometry(), mat, count)
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.name = 'path-edge-dress'
    const dummy = new THREE.Object3D()
    const rand = mulberry32(((spec.seed || 1) ^ 0x51ed) >>> 0)
    let placed = 0
    for (let p = 0; p < paths.length && placed < count; p++) {
        const points = paths[p] != null && Array.isArray(paths[p].points) ? paths[p].points : []
        for (let i = 1; i < points.length && placed < count; i++) {
            const a = points[i - 1]
            const b = points[i]
            if (a == null || b == null) continue
            const dx = b.x - a.x
            const dz = b.z - a.z
            const len = Math.hypot(dx, dz)
            if (len < 1.2) continue
            const steps = Math.max(1, Math.floor(len / 5.5))
            for (let s = 0; s < steps && placed < count; s++) {
                const t = (s + 0.35) / steps
                const side = (placed % 2 === 0 ? 1 : -1) * (2.55 + rand() * 0.7)
                const nx = -dz / len
                const nz = dx / len
                const x = a.x + dx * t + nx * side
                const z = a.z + dz * t + nz * side
                if (Math.hypot(x, z) < 7.5) continue
                if (inWater(x, z, waterMarks, 0.4)) continue
                dummy.position.set(x, heightAt(x, z), z)
                dummy.rotation.set(0, rand() * Math.PI * 2, 0)
                const tall = biome === 'frost' ? 0.72 + rand() * 0.35 : 0.55 + rand() * 0.4
                dummy.scale.set(0.7 + rand() * 0.35, tall, 0.7 + rand() * 0.3)
                dummy.updateMatrix()
                mesh.setMatrixAt(placed, dummy.matrix)
                placed += 1
            }
        }
    }
    mesh.count = placed
    mesh.instanceMatrix.needsUpdate = true
    if (placed === 0) {
        mesh.geometry.dispose()
        mat.dispose()
        return null
    }
    return mesh
}

function planForest(
    spec: WorldSpecZelda,
    placements: Placement[],
    heightAt: HeightAt,
    waterMarks: LandmarkSpot[],
    colliders: { x: number, z: number, r: number }[],
    biome: BiomeKind,
    forestZones?: ForestZoneSpec[]
): TreeSpot[] {
    const seed = typeof spec.seed === 'number' ? spec.seed : 1
    const rand = mulberry32((seed ^ 0x51f0a11) >>> 0)
    const trees: TreeSpot[] = []
    const target = treeTarget(biome)
    const zones = forestZones != null && forestZones.length > 0
        ? forestZones
        : (spec.forestZones != null ? spec.forestZones : [])

    for (let i = 0; i < placements.length; i++) {
        const spot = placements[i]
        if (!/Tree/.test(spot.asset)) continue
        let x = spot.x
        let z = spot.z
        if (biome === 'frost') {
            const cleared = clearFrostSpawnEdge(x, z)
            x = cleared.x
            z = cleared.z
        }
        if (blockedTree(x, z, waterMarks, colliders, biome, false)) continue
        const info = ASSET_INFO[spot.asset]
        const height = info == null ? 5.6 : info.targetHeight
        pushTree(trees, x, z, rand, biome, waterMarks)
        trees[trees.length - 1].yaw = spot.yaw
        trees[trees.length - 1].scale = (height / 3.4) * spot.scale * 0.72
        trees[trees.length - 1].height = height * spot.scale
        if (info != null && info.collide > 0) trees[trees.length - 1].collide = info.collide * spot.scale
    }

    const curtainScale = 1.22
    for (let side = -1; side <= 1; side += 2) {
        for (let k = 0; k < 5; k++) {
            const along = 11 + k * 4.4
            const half = along < 16 ? 6.4 + along * 0.12 : 8.2 + (along - 16) * 0.22
            const x = LOOK_X * along + PERP_X * side * (half + 1.15)
            const z = LOOK_Z * along + PERP_Z * side * (half + 1.15)
            if (blockedTree(x, z, waterMarks, colliders, biome, true)) continue
            pushTree(trees, x, z, rand, biome, waterMarks, 0)
            trees[trees.length - 1].scale = curtainScale + rand() * 0.12
            trees[trees.length - 1].height = 6.4
        }
    }

    const tryPlace = (x: number, z: number, curtain: boolean, sil?: number): boolean => {
        if (trees.length >= target.max) return false
        if (blockedTree(x, z, waterMarks, colliders, biome, curtain)) return false
        for (let i = 0; i < trees.length; i++) {
            if (Math.hypot(x - trees[i].x, z - trees[i].z) < 2.15) return false
        }
        pushTree(trees, x, z, rand, biome, waterMarks, sil)
        return true
    }

    if (zones.length > 0) {
        for (let z = 0; z < zones.length; z++) {
            const zone = zones[z]
            const rad = zoneRadius(zone)
            const density = typeof zone.density === 'number' ? zone.density : 0.7
            const want = Math.max(4, Math.round(6 + density * 14))
            let got = 0
            let guard = 0
            while (got < want && guard < want * 10 && trees.length < target.max) {
                guard += 1
                const ang = rand() * Math.PI * 2
                const rr = Math.sqrt(rand()) * rad
                if (tryPlace(zone.x + Math.cos(ang) * rr, zone.z + Math.sin(ang) * rr, false)) got += 1
            }
        }
    }

    const groveWant = Math.round(target.min * 0.6)
    let groveGuard = 0
    while (trees.length < groveWant && groveGuard < 80) {
        groveGuard += 1
        let cx = 0
        let cz = 0
        const pick = rand()
        if (pick < 0.34 && waterMarks.length > 0) {
            const mark = waterMarks[(rand() * waterMarks.length) | 0]
            const ang = rand() * Math.PI * 2
            const rad = Math.max(3.2, mark.r) + 3.4 + rand() * 5.5
            cx = mark.x + Math.cos(ang) * rad
            cz = mark.z + Math.sin(ang) * rad
        } else if (pick < 0.62) {
            const hub = villageCenter()
            const ang = rand() * Math.PI * 2
            const rad = VILLAGE_R + 2.4 + rand() * 6
            cx = hub.x + Math.cos(ang) * rad
            cz = hub.z + Math.sin(ang) * rad
        } else {
            const ang = rand() * Math.PI * 2
            const rad = 22 + rand() * 78
            cx = Math.cos(ang) * rad
            cz = Math.sin(ang) * rad
        }
        const n = 3 + ((rand() * 5) | 0)
        for (let i = 0; i < n; i++) {
            const ang = rand() * Math.PI * 2
            const gap = 4 + rand() * 5
            tryPlace(cx + Math.cos(ang) * gap, cz + Math.sin(ang) * gap, false)
        }
    }

    const midWant = Math.round(target.min * 0.85)
    let midGuard = 0
    while (trees.length < midWant && midGuard < 400) {
        midGuard += 1
        const along = 36 + rand() * 48
        const side = (rand() < 0.5 ? -1 : 1) * (16 + rand() * 28)
        const x = LOOK_X * along + PERP_X * side
        const z = LOOK_Z * along + PERP_Z * side
        const y = heightAt(x, z)
        if (y < 0.15 && rand() < 0.45) continue
        tryPlace(x, z, false)
    }

    let heroGuard = 0
    while (trees.length < target.min && heroGuard < 500) {
        heroGuard += 1
        const ang = rand() * Math.PI * 2
        const rad = 18 + rand() * 100
        const x = Math.cos(ang) * rad
        const z = Math.sin(ang) * rad
        const y = heightAt(x, z)
        const y2 = heightAt(x + 2.2, z)
        if (heroGuard < 220 && y < y2 + 0.12 && rand() < 0.55) continue
        tryPlace(x, z, false, rand() < 0.18 ? 0 : undefined)
        if (trees.length > 0 && trees[trees.length - 1].x === x) {
            trees[trees.length - 1].scale = 1.12 + rand() * 0.22
        }
    }

    let fillGuard = 0
    while (trees.length < target.min && fillGuard < 1200) {
        fillGuard += 1
        const ang = rand() * Math.PI * 2
        const rad = 12 + Math.sqrt(rand()) * 112
        tryPlace(Math.cos(ang) * rad, Math.sin(ang) * rad, false)
    }
    return trees
}

function makeInstanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number,
    name: string
): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count))
    mesh.count = count
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.name = name
    return mesh
}

function scatterCover(
    count: number,
    rand: () => number,
    heightAt: HeightAt,
    marks: LandmarkSpot[],
    radius: number,
    minR: number,
    waterPad: number,
    place: (i: number, x: number, z: number, y: number) => void
): number {
    let placed = 0
    let guard = 0
    while (placed < count && guard < count * 10) {
        guard += 1
        const ang = rand() * Math.PI * 2
        const rad = minR + Math.sqrt(rand()) * radius
        const x = Math.cos(ang) * rad
        const z = Math.sin(ang) * rad
        if (inWater(x, z, marks, waterPad)) continue
        if (inVillageSquare(x, z) && Math.hypot(x, z) > 8) continue
        place(placed, x, z, heightAt(x, z))
        placed += 1
    }
    return placed
}

export function spawnFoliage(
    scene: THREE.Scene,
    spec: WorldSpec,
    placements: Placement[],
    heightAt: HeightAt,
    waterMarks: LandmarkSpot[],
    colliders: { x: number, z: number, r: number }[],
    biome: BiomeKind,
    forestZones?: ForestZoneSpec[]
): FoliageHandle {
    const zelda = spec as WorldSpecZelda
    const rocks: Placement[] = []
    for (let i = 0; i < placements.length; i++) {
        if (/Rock/.test(placements[i].asset)) rocks.push(placements[i])
    }
    const occluders: THREE.InstancedMesh[] = []
    const canopies: FoliageCanopy[] = []
    const fadeGroups = new Map<string, { mesh: THREE.InstancedMesh, index: number }[]>()
    const fadeGroupOf = new Map<string, string>()
    const windMats: THREE.MeshStandardMaterial[] = []
    const cover: THREE.Object3D[] = []
    const dummy = new THREE.Object3D()
    const trees = planForest(zelda, placements, heightAt, waterMarks, colliders, biome, forestZones)

    const treeMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0,
        color: 0xffffff,
        emissive: biome === 'frost' ? lin('#1f3f3a') : biome === 'ember' ? lin('#3a2018') : new THREE.Color(0x000000),
        emissiveIntensity: biome === 'frost' ? 0.08 : biome === 'ember' ? 0.06 : 0,
        transparent: false,
        depthWrite: true,
        opacity: 1,
    })
    const phone = currentPhoneRender()
    if (phone.wind) {
        windLook(treeMat)
        windMats.push(treeMat)
    }

    const buckets: TreeSpot[][] = [[], [], [], []]
    for (let i = 0; i < trees.length; i++) {
        const sil = trees[i].sil
        const slot = sil === 3 ? 3 : ((sil % 3) + 3) % 3
        buckets[slot].push(trees[i])
    }

    let treeSerial = 0
    for (let b = 0; b < buckets.length; b++) {
        const group = buckets[b]
        if (group.length === 0) continue
        const mesh = makeInstanced(geometryForSil(biome, b === 3 ? 3 : b), treeMat, group.length, b === 0 ? 'foliage-trees' : 'foliage-trees-' + b)
        mesh.userData.occluder = 'canopy'
        mesh.userData.fadeKind = 'tree'
        mesh.userData.fadeable = true
        mesh.userData.treeName = biome === 'beach' ? 'Palm' : 'CanopyTree'
        mesh.renderOrder = 0
        for (let i = 0; i < group.length; i++) {
            const spot = group[i]
            dummy.position.set(spot.x, heightAt(spot.x, spot.z), spot.z)
            dummy.rotation.set(0, spot.yaw, 0)
            dummy.rotateOnAxis(new THREE.Vector3(Math.cos(spot.leanYaw), 0, Math.sin(spot.leanYaw)), spot.lean)
            dummy.scale.setScalar(spot.scale)
            dummy.updateMatrix()
            mesh.setMatrixAt(i, dummy.matrix)
            canopies.push({
                mesh,
                index: i,
                x: spot.x,
                y: heightAt(spot.x, spot.z) + spot.height * 0.62,
                z: spot.z,
                radius: Math.max(0.62, spot.height * 0.24),
            })
            const id = 'tree#' + treeSerial
            fadeGroups.set(id, [{ mesh, index: i }])
            fadeGroupOf.set(mesh.uuid + ':' + i, id)
            colliders.push({ x: spot.x, z: spot.z, r: spot.collide })
            treeSerial += 1
        }
        mesh.instanceMatrix.needsUpdate = true
        scene.add(mesh)
        occluders.push(mesh)
    }

    const rockMat = new THREE.MeshStandardMaterial({
        color: lin(biome === 'frost' ? '#8aa0b4' : biome === 'ember' ? '#3a3442' : '#8c897e'),
        roughness: 0.9,
        metalness: 0.02,
    })
    const rockMesh = new THREE.InstancedMesh(boulderGeometry(), rockMat, Math.max(1, rocks.length))
    rockMesh.count = rocks.length
    rockMesh.castShadow = false
    rockMesh.receiveShadow = true
    rockMesh.frustumCulled = false
    rockMesh.name = 'foliage-rocks'
    rockMesh.userData.occluder = 'solid'
    rockMesh.userData.fadeKind = 'solid'
    rockMesh.userData.fadeable = true
    for (let i = 0; i < rocks.length; i++) {
        const spot = rocks[i]
        const info = ASSET_INFO[spot.asset]
        dummy.position.set(spot.x, heightAt(spot.x, spot.z), spot.z)
        dummy.rotation.set(0, spot.yaw, 0)
        dummy.scale.setScalar(0.9 + spot.scale * 0.35)
        dummy.updateMatrix()
        rockMesh.setMatrixAt(i, dummy.matrix)
        if (info != null && info.collide > 0) {
            colliders.push({ x: spot.x, z: spot.z, r: info.collide * spot.scale })
        }
    }
    rockMesh.instanceMatrix.needsUpdate = true
    if (rocks.length > 0) {
        scene.add(rockMesh)
        occluders.push(rockMesh)
    }

    const edge = makePathEdgeDress(spec, heightAt, waterMarks, biome)
    if (edge != null) scene.add(edge)

    const rand = mulberry32(((spec.seed || 1) ^ 0x2f10a9) >>> 0)
    const bushCount = 108
    const bushMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, color: 0xffffff })
    const bushes = makeInstanced(bushGeometry(), bushMat, bushCount, 'foliage-bushes')
    const bushPlaced = scatterCover(bushCount, rand, heightAt, waterMarks, 36, 6.5, 0.45, (i, x, z, y) => {
        dummy.position.set(x, y, z)
        dummy.rotation.set(0, rand() * Math.PI * 2, 0)
        dummy.scale.setScalar(0.75 + rand() * 0.55)
        dummy.updateMatrix()
        bushes.setMatrixAt(i, dummy.matrix)
    })
    bushes.count = bushPlaced
    bushes.instanceMatrix.needsUpdate = true
    if (bushPlaced > 0) {
        scene.add(bushes)
        cover.push(bushes)
    }

    const updrafts = zelda.updrafts
    if (updrafts != null && updrafts.length > 0) {
        const n = Math.min(8, updrafts.length)
        const wispMat = new THREE.MeshBasicMaterial({
            color: lin('#e8f2ff'),
            transparent: true,
            opacity: 0.18,
            depthWrite: false,
            side: THREE.DoubleSide,
        })
        const wisps = makeInstanced(new THREE.CylinderGeometry(0.18, 0.55, 1, 6, 1, true), wispMat, n, 'updraft-wisps')
        wisps.receiveShadow = false
        for (let i = 0; i < n; i++) {
            const up = updrafts[i]
            const base = typeof up.baseY === 'number' ? up.baseY : heightAt(up.x, up.z)
            const top = typeof up.topY === 'number' ? up.topY : base + 8
            const h = Math.max(2.4, top - base)
            dummy.position.set(up.x, base + h * 0.5, up.z)
            dummy.rotation.set(0, 0, 0)
            dummy.scale.set(Math.max(0.8, up.radius || 1.4), h, Math.max(0.8, up.radius || 1.4))
            dummy.updateMatrix()
            wisps.setMatrixAt(i, dummy.matrix)
        }
        wisps.instanceMatrix.needsUpdate = true
        scene.add(wisps)
        cover.push(wisps)
    }

    return {
        occluders,
        canopies,
        fadeGroups,
        fadeGroupOf,
        windMats,
        cover,
        treeCount: trees.length,
    }
}
