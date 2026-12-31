import * as THREE from 'three'
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils'
import { BiomeKind, inWater, LandmarkSpot, makeWaterSurface } from './art'

export type HeightAt = (x: number, z: number) => number

export type WorldPortalDef = {
    id: string
    name?: string
    x: number
    y?: number
    z: number
    yaw?: number
    kind?: string
    targetWorld?: string
    color?: string | number
    trigger?: { on: string, action: string, value?: string }
}

export type ArchitectureHandle = {
    root: THREE.Group
    waters: { mesh: THREE.Mesh, material: THREE.ShaderMaterial, lava: boolean }[]
    tick: (time: number, reduceMotion: boolean, playerX: number, playerZ: number) => void
    setPortals: (portals: WorldPortalDef[]) => void
    placeSpawnPad: (x: number, z: number) => void
    gateSpot: () => { x: number, y: number, z: number }
}

export type InteractiveChestHandle = {
    group: THREE.Group
    lid: THREE.Object3D
    beacon: THREE.Object3D
    setNearby(on: boolean): void
    setOpened(open: boolean): void
    tick(dt: number): void
    dispose(): void
}

export type BuildingSpec = {
    id?: string
    kind?: string
    biome?: string
    x: number
    z: number
    y?: number
    yaw?: number
    width?: number
    depth?: number
    height?: number
    hubId?: string
    r?: number
}

export type BridgeSpanSpec = {
    id?: string
    kind?: string
    x: number
    z: number
    y?: number
    yaw?: number
    length?: number
    width?: number
    startX?: number
    startZ?: number
    endX?: number
    endZ?: number
}

type WorldSpecZelda = {
    biome?: string
    seed?: number
    dressing?: { kits?: string[] } | null
    buildings?: BuildingSpec[]
    bridgeSpans?: BridgeSpanSpec[]
    forestZones?: { x: number, z: number, radius?: number, r?: number }[]
    cliffZones?: { x: number, z: number }[]
}

type WaterBody = ArchitectureHandle['waters'][number]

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

function xform(geo: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
    geo.scale(sx, sy, sz)
    if (yaw !== 0) geo.rotateY(yaw)
    geo.translate(x, y, z)
    return geo
}

function box(w: number, h: number, d: number, hex: string, x: number, y: number, z: number, yaw = 0): THREE.BufferGeometry {
    const geo = new THREE.BoxGeometry(w, h, d)
    geo.translate(0, h / 2, 0)
    return paint(xform(geo, x, y, z, yaw), hex)
}

function cyl(rt: number, rb: number, h: number, hex: string, x: number, y: number, z: number, sides = 8, yaw = 0): THREE.BufferGeometry {
    const geo = new THREE.CylinderGeometry(rt, rb, h, sides)
    geo.translate(0, h / 2, 0)
    return paint(xform(geo, x, y, z, yaw), hex)
}

function cone(r: number, h: number, hex: string, x: number, y: number, z: number, sides = 7): THREE.BufferGeometry {
    const geo = new THREE.ConeGeometry(r, h, sides)
    geo.translate(0, h / 2, 0)
    return paint(xform(geo, x, y, z), hex)
}

function sph(r: number, hex: string, x: number, y: number, z: number, sy = 1): THREE.BufferGeometry {
    const geo = new THREE.SphereGeometry(r, 7, 6)
    geo.scale(1, sy, 1)
    return paint(xform(geo, x, y, z), hex)
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
    if (parts.length === 0) return null
    for (let i = 0; i < parts.length; i++) {
        if (parts[i].getAttribute('uv') != null) parts[i].deleteAttribute('uv')
        if (parts[i].getAttribute('normal') == null) parts[i].computeVertexNormals()
    }
    const merged = BufferGeometryUtils.mergeBufferGeometries(parts, false)
    for (let i = 0; i < parts.length; i++) parts[i].dispose()
    if (merged != null) merged.computeVertexNormals()
    return merged
}

function stoneRing(parts: THREE.BufferGeometry[], x: number, y: number, z: number, radius: number, hex: string): void {
    const n = 10
    for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2
        const px = x + Math.cos(ang) * radius
        const pz = z + Math.sin(ang) * radius
        parts.push(box(0.28, 0.22 + (i % 3) * 0.04, 0.2, hex, px, y, pz, ang))
    }
}

function yawOffset(x: number, z: number, ox: number, oz: number, yaw: number): { x: number, z: number } {
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    return { x: x + ox * c + oz * s, z: z - ox * s + oz * c }
}

function pitchedRoof(parts: THREE.BufferGeometry[], x: number, y: number, z: number, w: number, d: number, hex: string, yaw = 0): void {
    const left = new THREE.BoxGeometry(w * 0.62, 0.08, d)
    left.rotateZ(0.55)
    left.translate(-w * 0.22, 0.18, 0)
    parts.push(paint(xform(left, x, y, z, yaw), hex))
    const right = new THREE.BoxGeometry(w * 0.62, 0.08, d)
    right.rotateZ(-0.55)
    right.translate(w * 0.22, 0.18, 0)
    parts.push(paint(xform(right, x, y, z, yaw), hex))
}

function gableEnd(parts: THREE.BufferGeometry[], x: number, y: number, z: number, w: number, hex: string, yaw: number, localZ: number): void {
    const geo = new THREE.BufferGeometry()
    const hw = w * 0.48
    const peak = 0.52
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
        -hw, 0, 0, hw, 0, 0, 0, peak, 0,
        hw, 0, 0.04, -hw, 0, 0.04, 0, peak, 0.04,
    ], 3))
    geo.computeVertexNormals()
    const at = yawOffset(x, z, 0, localZ, yaw)
    parts.push(paint(xform(geo, at.x, y, at.z, yaw), hex))
}

function well(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number): void {
    stoneRing(parts, x, y, z, 0.78, '#8c897e')
    stoneRing(parts, x, y + 0.22, z, 0.74, '#7a756c')
    parts.push(cyl(0.58, 0.64, 0.5, '#6a645c', x, y, z, 12))
    parts.push(cyl(0.5, 0.5, 0.04, '#1a3040', x, y + 0.18, z, 12))
    parts.push(cyl(0.08, 0.1, 1.55, '#6b4a2e', x - 0.78, y, z, 6))
    parts.push(cyl(0.08, 0.1, 1.55, '#6b4a2e', x + 0.78, y, z, 6))
    parts.push(box(1.85, 0.09, 0.12, '#5a3d28', x, y + 1.48, z))
    pitchedRoof(parts, x, y + 1.52, z, 2.15, 1.7, '#8a5a32')
    parts.push(cyl(0.08, 0.08, 0.28, '#c4a07a', x, y + 1.34, z, 8))
    parts.push(box(0.22, 0.05, 0.05, '#8a684c', x + 0.16, y + 1.42, z))
    parts.push(cyl(0.014, 0.014, 0.72, '#d7c4a2', x, y + 0.62, z, 5))
    parts.push(cyl(0.1, 0.09, 0.14, '#6b4a2e', x, y + 0.5, z, 7))
    glow.push(sph(0.08, '#ffe27a', x, y + 1.28, z + 0.62))
}

function cottage(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number, plaster: string, roof: string, yaw = 0): void {
    const at = (ox: number, oz: number): { x: number, z: number } => yawOffset(x, z, ox, oz, yaw)
    parts.push(box(2.3, 0.22, 1.9, '#8c897e', x, y, z, yaw))
    parts.push(box(2.1, 1.25, 1.7, plaster, x, y + 0.22, z, yaw))
    const postL = at(-0.95, 0.78)
    const postR = at(0.95, 0.78)
    parts.push(cyl(0.07, 0.08, 1.25, '#6b4a2e', postL.x, y + 0.22, postL.z, 6, yaw))
    parts.push(cyl(0.07, 0.08, 1.25, '#6b4a2e', postR.x, y + 0.22, postR.z, 6, yaw))
    pitchedRoof(parts, x, y + 1.45, z, 2.5, 2.05, roof, yaw)
    gableEnd(parts, x, y + 1.45, z, 2.15, plaster, yaw, 0.86)
    gableEnd(parts, x, y + 1.45, z, 2.15, plaster, yaw, -0.86)
    const chim = at(0.7, -0.35)
    parts.push(box(0.28, 0.7, 0.28, '#8a4a32', chim.x, y + 1.35, chim.z, yaw))
    parts.push(box(0.34, 0.08, 0.34, '#6a4030', chim.x, y + 2.02, chim.z, yaw))
    const door = at(0, 0.86)
    parts.push(box(0.42, 0.78, 0.06, '#6b4a2e', door.x, y + 0.22, door.z, yaw))
    parts.push(box(0.08, 0.08, 0.04, '#d7b15a', at(0.14, 0.9).x, y + 0.58, at(0.14, 0.9).z, yaw))
    const winL = at(-0.55, 0.86)
    const winR = at(0.55, 0.86)
    glow.push(box(0.3, 0.3, 0.04, '#ffcc66', winL.x, y + 0.72, winL.z, yaw))
    glow.push(box(0.3, 0.3, 0.04, '#ffcc66', winR.x, y + 0.72, winR.z, yaw))
    parts.push(box(0.36, 0.06, 0.08, '#6b4a2e', winL.x, y + 0.68, winL.z, yaw))
    parts.push(box(0.36, 0.06, 0.08, '#6b4a2e', winR.x, y + 0.68, winR.z, yaw))
    const porch = at(0, 1.18)
    parts.push(box(1.35, 0.08, 0.62, '#8a684c', porch.x, y + 0.18, porch.z, yaw))
    const railL = at(-0.58, 1.42)
    const railR = at(0.58, 1.42)
    parts.push(box(0.08, 0.42, 0.08, '#6b4a2e', railL.x, y, railL.z, yaw))
    parts.push(box(0.08, 0.42, 0.08, '#6b4a2e', railR.x, y, railR.z, yaw))
    const rail = at(0, 1.42)
    parts.push(box(1.2, 0.05, 0.05, '#8a684c', rail.x, y + 0.38, rail.z, yaw))
    const fenceA = at(-1.4, 1.1)
    const fenceB = at(-0.7, 1.1)
    parts.push(box(0.08, 0.42, 0.08, '#6b4a2e', fenceA.x, y, fenceA.z, yaw))
    parts.push(box(0.08, 0.42, 0.08, '#6b4a2e', fenceB.x, y, fenceB.z, yaw))
    parts.push(box(0.8, 0.05, 0.05, '#8a684c', at(-1.05, 1.1).x, y + 0.28, at(-1.05, 1.1).z, yaw))
}

function chimneyWorld(x: number, y: number, z: number, yaw: number): { x: number, y: number, z: number } {
    const at = yawOffset(x, z, 0.7, -0.35, yaw)
    return { x: at.x, y: y + 2.12, z: at.z }
}

function basaltColumn(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number, h: number, r: number, yaw: number): void {
    const shaft = '#4a4248'
    const cap = '#5a5258'
    parts.push(cyl(r * 0.86, r, h, shaft, x, y, z, 6, yaw))
    parts.push(cyl(r * 0.92, r * 0.92, 0.08, cap, x, y + h, z, 6, yaw))
    glow.push(box(0.045, h * 0.62, 0.03, '#f0a040', x + Math.cos(yaw) * r * 0.72, y + h * 0.18, z + Math.sin(yaw) * r * 0.72, yaw))
    glow.push(cyl(r * 0.42, r * 0.5, 0.1, '#ff8a32', x, y + h + 0.06, z, 6, yaw))
    glow.push(sph(r * 0.28, '#ffe27a', x, y + h + 0.22, z))
}

function basaltCluster(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number, scale = 1): void {
    const cols = [
        { ox: 0, oz: 0, h: 2.35, r: 0.28 },
        { ox: 0.42, oz: 0.12, h: 1.72, r: 0.22 },
        { ox: -0.36, oz: 0.18, h: 1.95, r: 0.24 },
        { ox: 0.16, oz: -0.4, h: 1.38, r: 0.2 },
        { ox: -0.22, oz: -0.34, h: 1.12, r: 0.18 },
    ]
    for (let i = 0; i < cols.length; i++) {
        const col = cols[i]
        basaltColumn(parts, glow, x + col.ox * scale, y, z + col.oz * scale, col.h * scale, col.r * scale, i * 0.35)
    }
    parts.push(cyl(0.72 * scale, 0.82 * scale, 0.16 * scale, '#443d44', x, y, z, 6))
}

function archway(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number, stone: string, yaw = 0): void {
    const left = box(0.38, 1.7, 0.42, stone, 0, 0, 0)
    left.translate(-0.85, 0, 0)
    const right = box(0.38, 1.7, 0.42, stone, 0, 0, 0)
    right.translate(0.85, 0, 0)
    const cap = box(2.2, 0.28, 0.5, stone, 0, 1.7, 0)
    const key = box(0.32, 0.38, 0.52, stone, 0, 1.55, 0)
    const group = [left, right, cap, key]
    for (let i = 0; i < group.length; i++) {
        group[i].rotateY(yaw)
        group[i].translate(x, y, z)
        parts.push(group[i])
    }
    glow.push(sph(0.09, '#ffe27a', x, y + 1.15, z))
}

function footbridge(parts: THREE.BufferGeometry[], x: number, y: number, z: number): void {
    parts.push(box(2.6, 0.1, 0.7, '#8a684c', x, y + 0.28, z))
    parts.push(box(0.08, 0.42, 0.08, '#6b4a2e', x - 1.1, y + 0.28, z + 0.28))
    parts.push(box(0.08, 0.42, 0.08, '#6b4a2e', x + 1.1, y + 0.28, z + 0.28))
    parts.push(box(0.08, 0.42, 0.08, '#6b4a2e', x - 1.1, y + 0.28, z - 0.28))
    parts.push(box(0.08, 0.42, 0.08, '#6b4a2e', x + 1.1, y + 0.28, z - 0.28))
    parts.push(box(2.4, 0.05, 0.05, '#8a684c', x, y + 0.68, z + 0.28))
    parts.push(box(2.4, 0.05, 0.05, '#8a684c', x, y + 0.68, z - 0.28))
    parts.push(cyl(0.1, 0.12, 0.4, '#7a756c', x - 1.2, y, z, 6))
    parts.push(cyl(0.1, 0.12, 0.4, '#7a756c', x + 1.2, y, z, 6))
}

function campfire(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number): void {
    stoneRing(parts, x, y, z, 0.38, '#7a756c')
    parts.push(box(0.42, 0.08, 0.1, '#4a3528', x, y + 0.04, z, 0.4))
    parts.push(box(0.42, 0.08, 0.1, '#4a3528', x, y + 0.04, z, -0.5))
    glow.push(cone(0.16, 0.38, '#f0a040', x, y + 0.1, z, 6))
    glow.push(sph(0.1, '#ffe270', x, y + 0.28, z))
}

function chestFootprint(heightAt: HeightAt | undefined, x: number, z: number, fallbackY: number): { floor: number, minY: number } {
    if (heightAt == null) return { floor: fallbackY, minY: fallbackY }
    const samples = [
        heightAt(x, z),
        heightAt(x + 0.28, z + 0.2),
        heightAt(x - 0.28, z + 0.2),
        heightAt(x + 0.28, z - 0.2),
        heightAt(x - 0.28, z - 0.2),
    ]
    let minY = Infinity
    let maxY = -Infinity
    for (let i = 0; i < samples.length; i++) {
        const y = samples[i]
        if (!Number.isFinite(y)) continue
        if (y < minY) minY = y
        if (y > maxY) maxY = y
    }
    if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return { floor: fallbackY, minY: fallbackY }
    return { floor: maxY + 0.04, minY }
}

function chest(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number, yaw: number, heightAt?: HeightAt): void {
    const pad = chestFootprint(heightAt, x, z, y)
    const floor = pad.floor
    const bottom = pad.minY - 1.2
    const plinthH = Math.max(0.28, floor - bottom)
    parts.push(box(0.62, plinthH, 0.48, '#6a6458', x, bottom, z, yaw))
    parts.push(box(0.56, 0.06, 0.42, '#5c584c', x, floor - 0.06, z, yaw))
    parts.push(box(0.5, 0.05, 0.08, '#6b4a2e', x, floor - 0.02, z, yaw))
    parts.push(box(0.42, 0.24, 0.28, '#8a5a32', x, floor, z, yaw))
    parts.push(box(0.44, 0.1, 0.3, '#6b4a2e', x, floor + 0.24, z, yaw))
    parts.push(box(0.44, 0.04, 0.3, '#4a453e', x, floor + 0.1, z, yaw))
    glow.push(box(0.08, 0.08, 0.04, '#d7b15a', x, floor + 0.16, z + 0.15, yaw))
}

function crystals(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number, hex: string): void {
    parts.push(cyl(0.34, 0.42, 0.28, '#6a6458', x, y, z, 7))
    parts.push(cyl(0.26, 0.3, 0.1, '#7a756c', x, y + 0.28, z, 7))
    glow.push(cone(0.08, 0.42, hex, x, y + 0.38, z, 5))
    glow.push(cone(0.06, 0.3, hex, x + 0.12, y + 0.36, z + 0.06, 5))
    glow.push(cone(0.05, 0.24, hex, x - 0.1, y + 0.36, z - 0.05, 5))
}

function lighthouse(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number): THREE.Group {
    parts.push(cyl(1.05, 1.2, 0.28, '#8c897e', x, y, z, 8))
    for (let i = 0; i < 6; i++) {
        const hex = i % 2 === 0 ? '#c84e42' : '#f2ede2'
        parts.push(cyl(0.62 - i * 0.03, 0.68 - i * 0.03, 0.55, hex, x, y + 0.28 + i * 0.55, z, 8))
    }
    parts.push(cyl(0.78, 0.78, 0.08, '#1c1c1c', x, y + 3.58, z, 10))
    parts.push(cyl(0.42, 0.46, 0.55, '#f2ede2', x, y + 3.66, z, 8))
    glow.push(sph(0.22, '#ffe27a', x, y + 3.92, z))
    parts.push(cone(0.5, 0.38, '#c84e42', x, y + 4.18, z, 8))
    const beam = new THREE.Group()
    beam.name = 'lighthouse-beam'
    const coneGeo = new THREE.ConeGeometry(1.6, 7.5, 10, 1, true)
    coneGeo.rotateX(Math.PI / 2)
    coneGeo.translate(0, 0, 3.6)
    const mat = new THREE.MeshBasicMaterial({
        color: lin('#ffe2a0'),
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(coneGeo, mat)
    mesh.position.set(x, y + 3.92, z)
    beam.add(mesh)
    return beam
}

function dockBoat(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number): THREE.Group {
    for (let i = 0; i < 5; i++) {
        parts.push(box(0.7, 0.08, 0.42, '#8a684c', x, y + 0.22, z + i * 0.4))
        parts.push(cyl(0.06, 0.07, 0.55, '#6b4a2e', x - 0.28, y, z + i * 0.4, 6))
        parts.push(cyl(0.06, 0.07, 0.55, '#6b4a2e', x + 0.28, y, z + i * 0.4, 6))
    }
    const hull = new THREE.SphereGeometry(0.55, 8, 6)
    hull.scale(0.7, 0.38, 1.35)
    parts.push(paint(xform(hull, x + 1.15, y + 0.18, z + 0.8), '#8a684c'))
    parts.push(cyl(0.03, 0.035, 1.5, '#6b4a2e', x + 1.15, y + 0.28, z + 0.8, 6))
    const sail = new THREE.Group()
    sail.name = 'boat-sail'
    sail.position.set(x + 1.15, y + 0.4, z + 0.8)
    const sailGeo = new THREE.BufferGeometry()
    sailGeo.setAttribute('position', new THREE.Float32BufferAttribute([
        0, 0, 0, 0, 1.25, 0, 0.85, 0.15, 0,
    ], 3))
    sailGeo.computeVertexNormals()
    const sailMesh = new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({
        color: lin('#f2ede2'),
        roughness: 0.88,
        side: THREE.DoubleSide,
    }))
    sail.add(sailMesh)
    glow.push(sph(0.06, '#ffe27a', x, y + 0.7, z + 1.6))
    return sail
}

function torii(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number, hex: string): void {
    parts.push(cyl(0.12, 0.16, 2.3, hex, x - 0.85, y, z, 7))
    parts.push(cyl(0.12, 0.16, 2.3, hex, x + 0.85, y, z, 7))
    parts.push(box(2.3, 0.14, 0.22, hex, x, y + 2.15, z))
    const kasagi = new THREE.BoxGeometry(2.6, 0.12, 0.28)
    kasagi.translate(0, 2.38, 0)
    parts.push(paint(xform(kasagi, x, y, z), hex))
    parts.push(box(1.7, 0.1, 0.16, hex, x, y + 1.85, z))
    glow.push(sph(0.1, '#f2c56a', x - 0.55, y + 1.7, z))
    glow.push(sph(0.1, '#f2c56a', x + 0.55, y + 1.7, z))
}

function stall(parts: THREE.BufferGeometry[], x: number, y: number, z: number, a: string, b: string): void {
    parts.push(box(1.5, 0.7, 0.9, '#c4a07a', x, y, z))
    parts.push(cyl(0.05, 0.05, 1.15, '#6b4a2e', x - 0.7, y, z + 0.4, 6))
    parts.push(cyl(0.05, 0.05, 1.15, '#6b4a2e', x + 0.7, y, z + 0.4, 6))
    parts.push(box(1.8, 0.06, 1.15, a, x, y + 1.15, z + 0.1))
    parts.push(box(0.28, 0.05, 1.15, b, x - 0.45, y + 1.18, z + 0.1))
    parts.push(box(0.28, 0.05, 1.15, b, x + 0.45, y + 1.18, z + 0.1))
}

function pondDress(parts: THREE.BufferGeometry[], x: number, y: number, z: number, r: number): void {
    for (let i = 0; i < 11; i++) {
        const ang = i * 0.62 + 0.15
        const rad = r * (0.9 + (i % 3) * 0.07)
        const px = x + Math.cos(ang) * rad
        const pz = z + Math.sin(ang) * rad
        parts.push(sph(0.16 + (i % 3) * 0.05, i % 2 === 0 ? '#5a6844' : '#6a5a42', px, y + 0.04, pz, 0.42))
        parts.push(cyl(0.015, 0.02, 0.5 + (i % 3) * 0.1, '#6e8b45', px + 0.12, y - 0.02, pz - 0.08, 5))
        parts.push(sph(0.045, '#c4a15a', px + 0.12, y + 0.5, pz - 0.08, 1.3))
    }
    for (let s = 0; s < 9; s++) {
        const ang = 0.35 + s * 0.68
        const rad = r * (0.18 + (s % 4) * 0.14)
        const pebble = s % 2 === 0 ? '#6a6458' : '#5a5348'
        parts.push(sph(0.09 + (s % 3) * 0.03, pebble, x + Math.cos(ang) * rad, y - 0.04, z + Math.sin(ang) * rad, 0.38))
    }
}

function grovePad(x: number, y: number, z: number, r: number, heightAt: HeightAt): THREE.Mesh {
    const segs = 32
    const rings = 4
    const radius = Math.min(2.7, Math.max(2.25, r * 0.46))
    const positions: number[] = []
    const colors: number[] = []
    const moss = lin('#35462c')
    const rim = lin('#2c3a26')
    const stone = lin('#5c584c')
    const pushVert = (lx: number, ly: number, lz: number, tint: THREE.Color): void => {
        positions.push(lx, ly, lz)
        colors.push(tint.r, tint.g, tint.b)
    }
    const localY = (lx: number, lz: number, lift: number): number => heightAt(x + lx, z + lz) - y + lift
    const ringPoint = (ring: number, s: number): { x: number, z: number, t: number } => {
        const t = ring / rings
        const ang = (s / segs) * Math.PI * 2
        const feather = t > 0.7 ? 1 + Math.sin(ang * 4.0) * 0.05 : 1
        const rad = radius * t * feather
        return { x: Math.cos(ang) * rad, z: Math.sin(ang) * rad, t }
    }
    for (let s = 0; s < segs; s++) {
        const a = ringPoint(1, s)
        const b = ringPoint(1, (s + 1) % segs)
        pushVert(0, localY(0, 0, 0.04), 0, moss)
        pushVert(a.x, localY(a.x, a.z, 0.038), a.z, moss)
        pushVert(b.x, localY(b.x, b.z, 0.038), b.z, moss)
    }
    for (let ring = 1; ring < rings; ring++) {
        for (let s = 0; s < segs; s++) {
            const i0 = ringPoint(ring, s)
            const i1 = ringPoint(ring, (s + 1) % segs)
            const o0 = ringPoint(ring + 1, s)
            const o1 = ringPoint(ring + 1, (s + 1) % segs)
            const tint = ring + 1 === rings ? stone : ring + 1 > rings - 1.2 ? rim : moss
            const lift = 0.034
            pushVert(i0.x, localY(i0.x, i0.z, lift), i0.z, moss)
            pushVert(o0.x, localY(o0.x, o0.z, lift), o0.z, tint)
            pushVert(i1.x, localY(i1.x, i1.z, lift), i1.z, moss)
            pushVert(i1.x, localY(i1.x, i1.z, lift), i1.z, moss)
            pushVert(o0.x, localY(o0.x, o0.z, lift), o0.z, tint)
            pushVert(o1.x, localY(o1.x, o1.z, lift), o1.z, tint)
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
    mat.toneMapped = false
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.receiveShadow = false
    mesh.castShadow = false
    mesh.name = 'landmark-fill'
    return mesh
}

function groveDress(parts: THREE.BufferGeometry[], x: number, z: number, r: number, heightAt: HeightAt): void {
    for (let i = 0; i < 9; i++) {
        const ang = i * 0.72 + 0.2
        const rad = Math.min(2.55, r * 0.42) + (i % 3) * 0.12
        const px = x + Math.cos(ang) * rad
        const pz = z + Math.sin(ang) * rad
        const py = heightAt(px, pz)
        parts.push(sph(0.11 + (i % 3) * 0.03, i % 2 === 0 ? '#5a5648' : '#4a5340', px, py + 0.04, pz, 0.42))
        if (i % 2 === 0) {
            parts.push(cone(0.16, 0.38, '#3d5a34', px + 0.18, py, pz - 0.1, 5))
            parts.push(sph(0.12, '#4a6a3c', px - 0.12, py + 0.16, pz + 0.08, 0.55))
        }
    }
}

function lookAxes(): { lookX: number, lookZ: number, perpX: number, perpZ: number } {
    const lookX = -Math.sin(0.62)
    const lookZ = -Math.cos(0.62)
    return { lookX, lookZ, perpX: -lookZ, perpZ: lookX }
}

function weenieSpot(
    heightAt: HeightAt,
    marks: LandmarkSpot[],
    biome: BiomeKind
): { x: number, z: number, y: number } {
    const axes = lookAxes()
    const sign = biome === 'beach' || biome === 'dunes' || biome === 'bazaar' ? -1 : 1
    const baseAng = (biome === 'dunes' || biome === 'bazaar' ? 0.07 : 0.10) * sign
    const seedDist = 84
    const seedX = (axes.lookX * Math.cos(baseAng) + axes.perpX * Math.sin(baseAng)) * seedDist
    const seedZ = (axes.lookZ * Math.cos(baseAng) + axes.perpZ * Math.sin(baseAng)) * seedDist
    let best = { x: seedX, z: seedZ, y: heightAt(seedX, seedZ), score: -999 }
    for (let dist = 78; dist <= 92; dist += 2.2) {
        for (let wobble = -0.02; wobble <= 0.02; wobble += 0.01) {
            const ang = baseAng + wobble * sign
            const x = (axes.lookX * Math.cos(ang) + axes.perpX * Math.sin(ang)) * dist
            const z = (axes.lookZ * Math.cos(ang) + axes.perpZ * Math.sin(ang)) * dist
            if (inWater(x, z, marks, 2.4)) continue
            const y = heightAt(x, z)
            const score = y * 0.85 - Math.abs(dist - 84) * 0.04 - Math.abs(wobble) * 3
            if (score > best.score) best = { x, z, y, score }
        }
    }
    return { x: best.x, z: best.z, y: best.y }
}

function foundation(parts: THREE.BufferGeometry[], x: number, y: number, z: number, radius: number, hex: string): void {
    parts.push(cyl(radius * 0.92, radius * 1.28, 6.2, hex, x, y - 5.7, z, 8))
    parts.push(cyl(radius * 1.05, radius * 1.18, 0.42, hex, x, y - 0.08, z, 8))
}

function watchtower(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number
): THREE.Group {
    foundation(parts, x, y, z, 3.6, '#6a6458')
    parts.push(cyl(1.7, 2.55, 13.2, '#8c897e', x, y + 0.15, z, 8))
    parts.push(cyl(2.05, 1.85, 0.75, '#7a756c', x, y + 13.2, z, 8))
    parts.push(box(3.7, 3.0, 3.7, '#d9cbb4', x, y + 13.85, z))
    parts.push(box(4.1, 0.24, 4.1, '#5e6873', x, y + 16.8, z))
    parts.push(cone(2.65, 2.5, '#5e6873', x, y + 16.95, z, 8))
    glow.push(box(0.42, 0.52, 0.08, '#ffcc66', x, y + 14.6, z + 1.88))
    const sails = new THREE.Group()
    sails.name = 'windmill-sails'
    sails.position.set(x, y + 15.5, z)
    sails.rotation.y = Math.atan2(-x, -z)
    const sailParts: THREE.BufferGeometry[] = []
    const hub = new THREE.CylinderGeometry(0.22, 0.22, 0.34, 8)
    hub.rotateX(Math.PI / 2)
    sailParts.push(paint(hub, '#3a2a22'))
    for (let i = 0; i < 4; i++) {
        const blade = new THREE.BoxGeometry(0.58, 6.2, 0.14)
        blade.translate(0, 3.1, 0)
        blade.rotateZ((i / 4) * Math.PI * 2)
        sailParts.push(paint(blade, '#4a3528'))
        const spar = new THREE.BoxGeometry(0.14, 5.9, 0.14)
        spar.translate(0, 2.95, 0)
        spar.rotateZ((i / 4) * Math.PI * 2)
        sailParts.push(paint(spar, '#3a2a22'))
    }
    const sailGeo = merge(sailParts)
    if (sailGeo != null) {
        const mesh = new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.82,
            metalness: 0.04,
        }))
        mesh.castShadow = false
        mesh.name = 'windmill-rotor'
        mesh.position.z = 2.05
        sails.add(mesh)
    }
    return sails
}

function headlandLighthouse(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number
): THREE.Group {
    foundation(parts, x, y, z, 4.4, '#8c897e')
    parts.push(cyl(2.55, 3.15, 1.6, '#b9b19e', x, y + 0.12, z, 10))
    const bands = 6
    for (let i = 0; i < bands; i++) {
        const hex = i % 2 === 0 ? '#c84e42' : '#f2ede2'
        const t = i / bands
        parts.push(cyl(1.85 - t * 0.38, 2.05 - t * 0.38, 2.15, hex, x, y + 1.7 + i * 2.15, z, 10))
    }
    const top = y + 1.7 + bands * 2.15
    parts.push(cyl(1.72, 1.72, 0.18, '#1c1c1c', x, top, z, 12))
    parts.push(cyl(1.05, 1.18, 1.55, '#d7eef4', x, top + 0.18, z, 10))
    glow.push(sph(0.42, '#ffe27a', x, top + 0.95, z))
    parts.push(cone(1.28, 1.05, '#c84e42', x, top + 1.7, z, 10))
    const beam = new THREE.Group()
    beam.name = 'lighthouse-beam'
    const coneGeo = new THREE.ConeGeometry(3.4, 16, 10, 1, true)
    coneGeo.rotateX(Math.PI / 2)
    coneGeo.translate(0, 0, 7.6)
    const mat = new THREE.MeshBasicMaterial({
        color: lin('#ffe2a0'),
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(coneGeo, mat)
    mesh.position.set(x, top + 0.95, z)
    mesh.castShadow = false
    beam.add(mesh)
    return beam
}

function calderaSpire(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number
): void {
    foundation(parts, x, y, z, 5.8, '#2e2a33')
    parts.push(cyl(4.1, 5.2, 2.2, '#342e38', x, y + 0.08, z, 6))
    parts.push(cyl(3.2, 4.0, 1.8, '#3a3440', x, y + 2.2, z, 6))
    glow.push(cyl(3.35, 4.15, 0.22, '#c45a28', x, y + 2.05, z, 6))
    parts.push(cyl(1.85, 2.55, 14.6, '#3a3440', x, y + 3.9, z, 6))
    glow.push(cyl(2.05, 2.7, 0.42, '#f05b24', x, y + 7.4, z, 6))
    glow.push(cyl(1.85, 2.4, 0.38, '#ff8a32', x, y + 11.6, z, 6))
    glow.push(cyl(1.62, 2.1, 0.34, '#f0a040', x, y + 15.6, z, 6))
    parts.push(cyl(1.25, 1.7, 3.4, '#2a2630', x, y + 18.4, z, 6))
    glow.push(cyl(0.72, 0.95, 1.15, '#ffe270', x, y + 21.6, z, 6))
    glow.push(cone(1.15, 2.45, '#ff7a28', x, y + 22.6, z, 6))
    glow.push(sph(0.62, '#ffe9a0', x, y + 24.8, z))
}

function mesaObelisk(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number
): void {
    foundation(parts, x, y, z, 8.6, '#a86448')
    parts.push(cyl(7.6, 8.6, 3.2, '#c4a15a', x, y - 0.4, z, 8))
    parts.push(cyl(7.4, 7.8, 0.5, '#bd8557', x, y + 2.75, z, 8))
    parts.push(cyl(5.5, 6.2, 2.9, '#c4a15a', x, y + 3.2, z, 8))
    parts.push(cyl(5.3, 5.7, 0.46, '#bd8557', x, y + 6.05, z, 8))
    parts.push(cyl(3.6, 4.2, 2.6, '#d7b57a', x, y + 6.45, z, 8))
    parts.push(cyl(3.4, 3.8, 0.4, '#bd8557', x, y + 9.0, z, 8))
    parts.push(box(1.15, 10.4, 1.15, '#f0d8a0', x, y + 9.35, z, 0.18))
    parts.push(cone(0.85, 1.7, '#e2b340', x, y + 19.7, z, 4))
    glow.push(cyl(1.15, 1.15, 0.2, '#ffe27a', x, y + 19.35, z, 12))
    glow.push(sph(0.28, '#ffe9a0', x, y + 21.35, z))
}

function alpineShrine(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number
): void {
    foundation(parts, x, y, z, 5.2, '#5e6873')
    const tiers = [
        { y: 0.15, w: 5.6, h: 3.6, roof: 6.6 },
        { y: 4.7, w: 4.6, h: 3.3, roof: 5.5 },
        { y: 8.9, w: 3.6, h: 3.0, roof: 4.4 },
        { y: 12.8, w: 2.7, h: 2.7, roof: 3.4 },
    ]
    for (let i = 0; i < tiers.length; i++) {
        const tier = tiers[i]
        const base = y + tier.y
        parts.push(cyl(0.16, 0.2, tier.h, '#c8433b', x - tier.w * 0.38, base, z - tier.w * 0.38, 6))
        parts.push(cyl(0.16, 0.2, tier.h, '#c8433b', x + tier.w * 0.38, base, z - tier.w * 0.38, 6))
        parts.push(cyl(0.16, 0.2, tier.h, '#c8433b', x - tier.w * 0.38, base, z + tier.w * 0.38, 6))
        parts.push(cyl(0.16, 0.2, tier.h, '#c8433b', x + tier.w * 0.38, base, z + tier.w * 0.38, 6))
        parts.push(box(tier.w * 0.72, tier.h * 0.82, tier.w * 0.72, '#d9e6f0', x, base + 0.15, z))
        parts.push(box(tier.roof, 0.18, tier.roof, '#5e6873', x, base + tier.h, z))
        parts.push(cone(tier.roof * 0.62, 1.35, '#4a5560', x, base + tier.h + 0.12, z, 4))
        glow.push(sph(0.16, '#f2c56a', x - tier.w * 0.42, base + tier.h * 0.55, z + tier.w * 0.42))
        glow.push(sph(0.16, '#f2c56a', x + tier.w * 0.42, base + tier.h * 0.55, z + tier.w * 0.42))
    }
    parts.push(cyl(0.12, 0.16, 3.4, '#c8433b', x, y + 16.6, z, 6))
    glow.push(sph(0.24, '#ffe27a', x, y + 20.2, z))
}

function scenicSpot(mark: LandmarkSpot, biome: BiomeKind): { x: number, z: number } {
    const ang = Math.atan2(mark.x, mark.z) + 0.9
    const rad = Math.max(7.5, Math.hypot(mark.x, mark.z) + 3.2)
    return { x: Math.cos(ang) * rad, z: Math.sin(ang) * rad }
}

const HUB_LOOK_X = -Math.sin(0.62)
const HUB_LOOK_Z = -Math.cos(0.62)
const HUB_PERP_X = -HUB_LOOK_Z
const HUB_PERP_Z = HUB_LOOK_X

type HamletPalette = { wall: string, roof: string, roofB: string, awning: string, awningB: string, timber: string, stone: string }

function hamletPalette(biome: BiomeKind): HamletPalette {
    if (biome === 'beach') return { wall: '#eadec9', roof: '#c7a568', roofB: '#b08b4c', awning: '#de6b55', awningB: '#3ca6a6', timber: '#6b4a2e', stone: '#b9b19e' }
    if (biome === 'dunes' || biome === 'bazaar') return { wall: '#dfc296', roof: '#c99c62', roofB: '#a87544', awning: '#e8a838', awningB: '#3d5278', timber: '#6b4a2e', stone: '#c4a15a' }
    if (biome === 'ember') return { wall: '#4c4140', roof: '#6b4c3d', roofB: '#8c5433', awning: '#e87a2e', awningB: '#b04632', timber: '#3a2c28', stone: '#5a5258' }
    if (biome === 'frost') return { wall: '#dce3ea', roof: '#3e5063', roofB: '#4a5d70', awning: '#c43e35', awningB: '#ede5d8', timber: '#5a4a3c', stone: '#8aa0b4' }
    return { wall: '#f2eadc', roof: '#b5563b', roofB: '#8f4734', awning: '#3d7698', awningB: '#5c8a58', timber: '#6b4a2e', stone: '#8c897e' }
}

function footprintSample(heightAt: HeightAt, x: number, z: number, hw: number, hd: number, yaw: number): { floor: number, minY: number, maxY: number } {
    const corners = [
        yawOffset(x, z, -hw, -hd, yaw),
        yawOffset(x, z, hw, -hd, yaw),
        yawOffset(x, z, -hw, hd, yaw),
        yawOffset(x, z, hw, hd, yaw),
        { x, z },
    ]
    let minY = Infinity
    let maxY = -Infinity
    for (let i = 0; i < corners.length; i++) {
        const y = heightAt(corners[i].x, corners[i].z)
        if (y < minY) minY = y
        if (y > maxY) maxY = y
    }
    return { floor: maxY + 0.14, minY, maxY }
}

function plinth(parts: THREE.BufferGeometry[], x: number, floor: number, z: number, w: number, d: number, minY: number, hex: string, yaw: number): void {
    const bottom = minY - 2.4
    const h = Math.max(0.42, floor - bottom)
    parts.push(box(w + 0.38, h, d + 0.38, hex, x, bottom, z, yaw))
    parts.push(box(w + 0.18, 0.12, d + 0.18, hex, x, floor - 0.12, z, yaw))
    if (h > 0.7) {
        const courses = Math.min(4, Math.max(2, Math.floor(h / 0.62)))
        const courseHex = '#7a756c'
        for (let i = 0; i < courses; i++) {
            const cy = bottom + ((i + 1) / (courses + 1)) * h
            parts.push(box(w + 0.44, 0.045, d + 0.44, courseHex, x, cy, z, yaw))
        }
        parts.push(box(w + 0.24, 0.07, d + 0.24, '#6b4a2e', x, floor - 0.07, z, yaw))
    }
}

function shutterWindow(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number, yaw: number, pal: HamletPalette): void {
    glow.push(box(0.32, 0.32, 0.04, '#ffcc66', x, y, z, yaw))
    const left = yawOffset(x, z, -0.22, 0.02, yaw)
    const right = yawOffset(x, z, 0.22, 0.02, yaw)
    parts.push(box(0.1, 0.34, 0.04, pal.awning, left.x, y - 0.02, left.z, yaw))
    parts.push(box(0.1, 0.34, 0.04, pal.awning, right.x, y - 0.02, right.z, yaw))
    parts.push(box(0.42, 0.06, 0.12, pal.timber, x, y - 0.08, z, yaw))
    parts.push(box(0.38, 0.08, 0.1, pal.awningB, x, y - 0.16, z, yaw))
}

function hamletCottage(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    z: number,
    yaw: number,
    heightAt: HeightAt,
    pal: HamletPalette,
    w: number,
    d: number
): { floor: number, chim: { x: number, y: number, z: number } } {
    const pad = footprintSample(heightAt, x, z, w * 0.52, d * 0.52, yaw)
    plinth(parts, x, pad.floor, z, w, d, pad.minY, pal.stone, yaw)
    const y = pad.floor
    parts.push(box(w, 1.55, d, pal.wall, x, y, z, yaw))
    parts.push(box(0.08, 1.55, d + 0.04, pal.timber, yawOffset(x, z, -w * 0.48, 0, yaw).x, y, yawOffset(x, z, -w * 0.48, 0, yaw).z, yaw))
    parts.push(box(0.08, 1.55, d + 0.04, pal.timber, yawOffset(x, z, w * 0.48, 0, yaw).x, y, yawOffset(x, z, w * 0.48, 0, yaw).z, yaw))
    pitchedRoof(parts, x, y + 1.52, z, w + 0.45, d + 0.35, pal.roof, yaw)
    gableEnd(parts, x, y + 1.52, z, w, pal.wall, yaw, d * 0.5)
    gableEnd(parts, x, y + 1.52, z, w, pal.wall, yaw, -d * 0.5)
    const door = yawOffset(x, z, 0, d * 0.5 + 0.02, yaw)
    parts.push(box(0.46, 0.92, 0.06, pal.timber, door.x, y, door.z, yaw))
    const winL = yawOffset(x, z, -w * 0.28, d * 0.5 + 0.03, yaw)
    const winR = yawOffset(x, z, w * 0.28, d * 0.5 + 0.03, yaw)
    shutterWindow(parts, glow, winL.x, y + 0.78, winL.z, yaw, pal)
    shutterWindow(parts, glow, winR.x, y + 0.78, winR.z, yaw, pal)
    const chim = yawOffset(x, z, w * 0.28, -d * 0.18, yaw)
    parts.push(box(0.3, 0.85, 0.3, pal.roofB, chim.x, y + 1.45, chim.z, yaw))
    const porch = yawOffset(x, z, 0, d * 0.5 + 0.42, yaw)
    parts.push(box(w * 0.62, 0.08, 0.7, pal.timber, porch.x, y, porch.z, yaw))
    parts.push(box(0.42, 0.1, 0.28, pal.stone, porch.x, y - 0.1, yawOffset(x, z, 0, d * 0.5 + 0.78, yaw).z, yaw))
    return { floor: y, chim: { x: chim.x, y: y + 2.32, z: chim.z } }
}

function hamletInn(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    z: number,
    yaw: number,
    heightAt: HeightAt,
    pal: HamletPalette
): { floor: number, chim: { x: number, y: number, z: number } } {
    const w = 7
    const d = 5
    const pad = footprintSample(heightAt, x, z, 3.5, 2.5, yaw)
    plinth(parts, x, pad.floor, z, w, d, pad.minY, pal.stone, yaw)
    const y = pad.floor
    parts.push(box(w, 2.15, d, pal.wall, x, y, z, yaw))
    pitchedRoof(parts, x, y + 2.12, z, w + 0.55, d + 0.4, pal.roof, yaw)
    gableEnd(parts, x, y + 2.12, z, w, pal.wall, yaw, d * 0.5)
    const awn = yawOffset(x, z, 0, d * 0.5 + 0.55, yaw)
    parts.push(box(w * 0.72, 0.08, 1.15, pal.awning, awn.x, y + 1.55, awn.z, yaw))
    parts.push(cyl(0.07, 0.08, 1.55, pal.timber, yawOffset(x, z, -2.1, d * 0.5 + 0.95, yaw).x, y, yawOffset(x, z, -2.1, d * 0.5 + 0.95, yaw).z, 6, yaw))
    parts.push(cyl(0.07, 0.08, 1.55, pal.timber, yawOffset(x, z, 2.1, d * 0.5 + 0.95, yaw).x, y, yawOffset(x, z, 2.1, d * 0.5 + 0.95, yaw).z, 6, yaw))
    const door = yawOffset(x, z, 0, d * 0.5 + 0.03, yaw)
    parts.push(box(0.7, 1.15, 0.07, pal.timber, door.x, y, door.z, yaw))
    for (let i = -2; i <= 2; i++) {
        if (i === 0) continue
        const win = yawOffset(x, z, i * 1.15, d * 0.5 + 0.03, yaw)
        shutterWindow(parts, glow, win.x, y + 1.15, win.z, yaw, pal)
    }
    const sign = yawOffset(x, z, 2.4, d * 0.5 + 0.2, yaw)
    parts.push(box(0.08, 0.7, 0.08, pal.timber, sign.x, y + 1.35, sign.z, yaw))
    glow.push(box(0.55, 0.32, 0.06, '#ffcc66', sign.x, y + 1.55, sign.z, yaw))
    parts.push(box(1.4, 0.1, 0.7, pal.timber, yawOffset(x, z, 0, d * 0.5 + 0.7, yaw).x, y, yawOffset(x, z, 0, d * 0.5 + 0.7, yaw).z, yaw))
    parts.push(box(0.7, 0.1, 0.32, pal.stone, yawOffset(x, z, 0, d * 0.5 + 1.15, yaw).x, y - 0.1, yawOffset(x, z, 0, d * 0.5 + 1.15, yaw).z, yaw))
    const chim = yawOffset(x, z, 2.4, -1.4, yaw)
    parts.push(box(0.38, 1.05, 0.38, pal.roofB, chim.x, y + 2.05, chim.z, yaw))
    return { floor: y, chim: { x: chim.x, y: y + 3.15, z: chim.z } }
}

function hamletSmithy(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    z: number,
    yaw: number,
    heightAt: HeightAt,
    pal: HamletPalette
): { floor: number, chim: { x: number, y: number, z: number } } {
    const w = 5.2
    const d = 4.2
    const pad = footprintSample(heightAt, x, z, 2.6, 2.1, yaw)
    plinth(parts, x, pad.floor, z, w, d, pad.minY, pal.stone, yaw)
    const y = pad.floor
    parts.push(box(w, 1.7, d * 0.72, pal.stone, x, y, z, yaw))
    const porch = yawOffset(x, z, 0, d * 0.42, yaw)
    parts.push(box(w * 0.92, 0.08, 1.5, pal.awning, porch.x, y + 1.55, porch.z, yaw))
    parts.push(cyl(0.07, 0.08, 1.55, pal.timber, yawOffset(x, z, -2.1, d * 0.55, yaw).x, y, yawOffset(x, z, -2.1, d * 0.55, yaw).z, 6, yaw))
    parts.push(cyl(0.07, 0.08, 1.55, pal.timber, yawOffset(x, z, 2.1, d * 0.55, yaw).x, y, yawOffset(x, z, 2.1, d * 0.55, yaw).z, 6, yaw))
    const anvil = yawOffset(x, z, -0.7, 0.7, yaw)
    parts.push(box(0.42, 0.28, 0.22, '#4a453e', anvil.x, y, anvil.z, yaw))
    parts.push(box(0.55, 0.08, 0.18, '#6a6458', anvil.x, y + 0.28, anvil.z, yaw))
    const bench = yawOffset(x, z, 0.85, 0.55, yaw)
    parts.push(box(0.9, 0.42, 0.4, pal.timber, bench.x, y, bench.z, yaw))
    glow.push(box(0.38, 0.32, 0.12, '#ff9a3c', yawOffset(x, z, 0, -0.6, yaw).x, y + 0.35, yawOffset(x, z, 0, -0.6, yaw).z, yaw))
    const chim = yawOffset(x, z, 1.7, -1.3, yaw)
    parts.push(box(0.48, 2.15, 0.48, pal.stone, chim.x, y + 1.4, chim.z, yaw))
    pitchedRoof(parts, x, y + 1.68, z, w + 0.3, d * 0.8, pal.roofB, yaw)
    return { floor: y, chim: { x: chim.x, y: y + 3.6, z: chim.z } }
}

function hamletStall(
    parts: THREE.BufferGeometry[],
    x: number,
    z: number,
    yaw: number,
    heightAt: HeightAt,
    pal: HamletPalette
): void {
    const pad = footprintSample(heightAt, x, z, 0.95, 0.7, yaw)
    plinth(parts, x, pad.floor, z, 1.7, 1.15, pad.minY, pal.stone, yaw)
    const y = pad.floor
    parts.push(box(1.55, 0.72, 0.92, pal.wall, x, y, z, yaw))
    parts.push(cyl(0.05, 0.05, 1.2, pal.timber, yawOffset(x, z, -0.72, 0.4, yaw).x, y, yawOffset(x, z, -0.72, 0.4, yaw).z, 6, yaw))
    parts.push(cyl(0.05, 0.05, 1.2, pal.timber, yawOffset(x, z, 0.72, 0.4, yaw).x, y, yawOffset(x, z, 0.72, 0.4, yaw).z, 6, yaw))
    parts.push(box(1.85, 0.06, 1.2, pal.awning, x, y + 1.18, z, yaw))
    parts.push(box(0.28, 0.05, 1.2, pal.awningB, yawOffset(x, z, -0.45, 0, yaw).x, y + 1.21, yawOffset(x, z, -0.45, 0, yaw).z, yaw))
    parts.push(box(0.28, 0.05, 1.2, pal.awningB, yawOffset(x, z, 0.45, 0, yaw).x, y + 1.21, yawOffset(x, z, 0.45, 0, yaw).z, yaw))
    parts.push(box(0.32, 0.28, 0.32, pal.timber, yawOffset(x, z, -0.85, -0.55, yaw).x, y, yawOffset(x, z, -0.85, -0.55, yaw).z, yaw))
    parts.push(cyl(0.16, 0.18, 0.38, '#8a5a32', yawOffset(x, z, 0.9, -0.5, yaw).x, y, yawOffset(x, z, 0.9, -0.5, yaw).z, 7, yaw))
    parts.push(cyl(0.16, 0.18, 0.38, '#8a5a32', yawOffset(x, z, 1.15, -0.28, yaw).x, y, yawOffset(x, z, 1.15, -0.28, yaw).z, 7, yaw))
    parts.push(sph(0.12, pal.awningB, yawOffset(x, z, 0.2, 0.15, yaw).x, y + 0.82, yawOffset(x, z, 0.2, 0.15, yaw).z, 0.7))
}

function hamletHall(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    z: number,
    yaw: number,
    heightAt: HeightAt,
    pal: HamletPalette
): void {
    hamletInn(parts, glow, x, z, yaw, heightAt, pal)
}

function hamletTower(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    z: number,
    heightAt: HeightAt,
    pal: HamletPalette
): void {
    const pad = footprintSample(heightAt, x, z, 1.3, 1.3, 0)
    plinth(parts, x, pad.floor, z, 2.4, 2.4, pad.minY, pal.stone, 0)
    parts.push(cyl(1.05, 1.25, 5.4, pal.stone, x, pad.floor, z, 8))
    parts.push(cyl(1.25, 1.15, 0.28, pal.roof, x, pad.floor + 5.4, z, 8))
    glow.push(box(0.28, 0.34, 0.06, '#ffcc66', x, pad.floor + 3.4, z + 1.12))
}

function hamletWindmill(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    z: number,
    heightAt: HeightAt,
    pal: HamletPalette
): void {
    const pad = footprintSample(heightAt, x, z, 1.4, 1.4, 0)
    plinth(parts, x, pad.floor, z, 2.6, 2.6, pad.minY, pal.stone, 0)
    parts.push(cyl(0.85, 1.15, 4.6, pal.wall, x, pad.floor, z, 8))
    parts.push(cone(1.25, 1.15, pal.roof, x, pad.floor + 4.6, z, 8))
    glow.push(box(0.24, 0.28, 0.05, '#ffcc66', x, pad.floor + 2.2, z + 0.95))
}

function cobbleSquare(parts: THREE.BufferGeometry[], x: number, z: number, heightAt: HeightAt, pal: HamletPalette): void {
    const stones = ['#9a9488', '#8c897e', '#a39c90', '#7f7a70', '#b0a898']
    for (let ring = 0; ring < 7; ring++) {
        const rad = 1.6 + ring * 1.85
        const n = 8 + ring * 4
        for (let i = 0; i < n; i++) {
            const ang = (i / n) * Math.PI * 2 + ring * 0.11
            const jitter = ((i * 17 + ring * 9) % 7) * 0.04
            const px = x + Math.cos(ang) * (rad + jitter)
            const pz = z + Math.sin(ang) * (rad + jitter)
            const y = heightAt(px, pz)
            const fade = ring >= 5 ? 0.72 : 1
            parts.push(box(0.62 * fade, 0.07, 0.48 * fade, stones[(i + ring) % stones.length], px, y + 0.02, pz, ang))
        }
    }
    const hubY = heightAt(x, z)
    stoneRing(parts, x, hubY, z, 1.15, pal.stone)
}

function lanternPost(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, z: number, heightAt: HeightAt, pal: HamletPalette): void {
    const y = heightAt(x, z)
    parts.push(cyl(0.05, 0.07, 1.55, pal.timber, x, y, z, 6))
    glow.push(box(0.16, 0.18, 0.16, '#ffcc66', x, y + 1.55, z))
}

function splitFence(parts: THREE.BufferGeometry[], x: number, z: number, yaw: number, heightAt: HeightAt, pal: HamletPalette): void {
    const y = heightAt(x, z)
    parts.push(box(0.08, 0.55, 0.08, pal.timber, yawOffset(x, z, -0.55, 0, yaw).x, y, yawOffset(x, z, -0.55, 0, yaw).z, yaw))
    parts.push(box(0.08, 0.55, 0.08, pal.timber, yawOffset(x, z, 0.55, 0, yaw).x, y, yawOffset(x, z, 0.55, 0, yaw).z, yaw))
    parts.push(box(1.2, 0.06, 0.06, pal.timber, x, y + 0.38, z, yaw))
    parts.push(box(1.2, 0.05, 0.05, pal.timber, x, y + 0.2, z, yaw))
}

function stoneStairs(parts: THREE.BufferGeometry[], x: number, z: number, yaw: number, heightAt: HeightAt, pal: HamletPalette): void {
    for (let i = 0; i < 5; i++) {
        const at = yawOffset(x, z, 0, i * 0.38, yaw)
        const y = heightAt(at.x, at.z)
        parts.push(box(1.15, 0.12, 0.36, pal.stone, at.x, y + i * 0.08, at.z, yaw))
    }
}

function woodenCart(parts: THREE.BufferGeometry[], x: number, z: number, yaw: number, heightAt: HeightAt, pal: HamletPalette): void {
    const y = heightAt(x, z)
    parts.push(box(1.15, 0.28, 0.7, pal.timber, x, y + 0.22, z, yaw))
    parts.push(cyl(0.18, 0.18, 0.08, '#3a2a22', yawOffset(x, z, -0.42, 0.38, yaw).x, y + 0.08, yawOffset(x, z, -0.42, 0.38, yaw).z, 8, yaw + 1.57))
    parts.push(cyl(0.18, 0.18, 0.08, '#3a2a22', yawOffset(x, z, 0.42, 0.38, yaw).x, y + 0.08, yawOffset(x, z, 0.42, 0.38, yaw).z, 8, yaw + 1.57))
}

function signboard(parts: THREE.BufferGeometry[], x: number, z: number, yaw: number, heightAt: HeightAt, pal: HamletPalette): void {
    const y = heightAt(x, z)
    parts.push(cyl(0.05, 0.06, 1.25, pal.timber, x, y, z, 6))
    parts.push(box(0.7, 0.38, 0.06, pal.wall, x, y + 0.85, z, yaw))
}

function spanBridge(
    parts: THREE.BufferGeometry[],
    span: BridgeSpanSpec,
    heightAt: HeightAt,
    pal: HamletPalette
): void {
    let x = span.x
    let z = span.z
    let yaw = typeof span.yaw === 'number' ? span.yaw : 0
    let length = typeof span.length === 'number' ? span.length : 3.2
    if (typeof span.startX === 'number' && typeof span.endX === 'number' && typeof span.startZ === 'number' && typeof span.endZ === 'number') {
        x = (span.startX + span.endX) * 0.5
        z = (span.startZ + span.endZ) * 0.5
        yaw = Math.atan2(span.endX - span.startX, span.endZ - span.startZ)
        length = Math.max(1.6, Math.hypot(span.endX - span.startX, span.endZ - span.startZ))
    }
    const y = typeof span.y === 'number' ? span.y : heightAt(x, z)
    const width = typeof span.width === 'number' ? span.width : 0.85
    const deck = span.kind === 'stone' ? pal.stone : pal.timber
    parts.push(box(width, 0.1, length, deck, x, y + 0.28, z, yaw))
    if (span.kind === 'rope') {
        parts.push(box(0.04, 0.04, length, '#c4a07a', yawOffset(x, z, width * 0.48, 0, yaw).x, y + 0.72, yawOffset(x, z, width * 0.48, 0, yaw).z, yaw))
        parts.push(box(0.04, 0.04, length, '#c4a07a', yawOffset(x, z, -width * 0.48, 0, yaw).x, y + 0.72, yawOffset(x, z, -width * 0.48, 0, yaw).z, yaw))
    } else {
        parts.push(box(0.08, 0.42, 0.08, pal.timber, yawOffset(x, z, width * 0.45, length * 0.4, yaw).x, y + 0.28, yawOffset(x, z, width * 0.45, length * 0.4, yaw).z, yaw))
        parts.push(box(0.08, 0.42, 0.08, pal.timber, yawOffset(x, z, -width * 0.45, length * 0.4, yaw).x, y + 0.28, yawOffset(x, z, -width * 0.45, length * 0.4, yaw).z, yaw))
        parts.push(box(width, 0.05, 0.05, pal.timber, x, y + 0.68, z, yaw))
    }
}

function placeKind(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    kind: string,
    x: number,
    z: number,
    yaw: number,
    heightAt: HeightAt,
    pal: HamletPalette,
    biome: BiomeKind
): { x: number, y: number, z: number } | null {
    if (kind === 'inn' || kind === 'hall') {
        return hamletInn(parts, glow, x, z, yaw, heightAt, pal).chim
    }
    if (kind === 'smithy') return hamletSmithy(parts, glow, x, z, yaw, heightAt, pal).chim
    if (kind === 'stall') {
        hamletStall(parts, x, z, yaw, heightAt, pal)
        return null
    }
    if (kind === 'tower') {
        hamletTower(parts, glow, x, z, heightAt, pal)
        return null
    }
    if (kind === 'windmill') {
        hamletWindmill(parts, glow, x, z, heightAt, pal)
        return null
    }
    if (kind === 'shrine') {
        const y = heightAt(x, z)
        torii(parts, glow, x, y, z, biome === 'frost' ? '#c8433b' : pal.awning)
        return null
    }
    if (kind === 'well') {
        well(parts, glow, x, heightAt(x, z), z)
        return null
    }
    if (kind === 'dock') {
        dockBoat(parts, glow, x, heightAt(x, z), z)
        return null
    }
    hamletCottage(parts, glow, x, z, yaw, heightAt, pal, 5.1, 4.3)
    return null
}

function grovePadRadius(r: number): number {
    return Math.min(2.7, Math.max(2.25, r * 0.46))
}

function buildingHalf(kind: string): number {
    if (kind === 'inn' || kind === 'hall') return 3.6
    if (kind === 'smithy') return 2.8
    if (kind === 'stall') return 1.15
    if (kind === 'tower' || kind === 'windmill') return 1.5
    return 2.7
}

function nudgeVillageSpot(
    x: number,
    z: number,
    kind: string,
    marks: LandmarkSpot[],
    biome: BiomeKind
): { x: number, z: number } {
    let px = x
    let pz = z
    const half = buildingHalf(kind)
    for (let n = 0; n < 6; n++) {
        let moved = false
        for (let i = 0; i < marks.length; i++) {
            const mark = marks[i]
            if (mark.kind === 'grove') {
                const need = grovePadRadius(Math.max(1.5, mark.r)) + 4 + half
                const dx = px - mark.x
                const dz = pz - mark.z
                const dist = Math.hypot(dx, dz)
                if (dist < need) {
                    const len = dist < 0.001 ? 1 : dist
                    const nx = dist < 0.001 ? 1 : dx / len
                    const nz = dist < 0.001 ? 0 : dz / len
                    px = mark.x + nx * need
                    pz = mark.z + nz * need
                    moved = true
                }
            } else if ((biome === 'meadow' || biome === 'village') && (mark.kind === 'pond' || mark.kind === 'dock')) {
                const need = Math.max(1.5, mark.r) + 3.6 + half * 0.35
                const dx = px - mark.x
                const dz = pz - mark.z
                const dist = Math.hypot(dx, dz)
                if (dist < need) {
                    const len = dist < 0.001 ? 1 : dist
                    const nx = dist < 0.001 ? 1 : dx / len
                    const nz = dist < 0.001 ? 0 : dz / len
                    px = mark.x + nx * need
                    pz = mark.z + nz * need
                    moved = true
                }
            }
        }
        if (!moved) break
    }
    return { x: px, z: pz }
}

function hubCenter(marks: LandmarkSpot[], heightAt: HeightAt): { x: number, z: number } {
    let x = HUB_LOOK_X * 31
    let z = HUB_LOOK_Z * 31
    if (inWater(x, z, marks, 3.2)) {
        x += HUB_PERP_X * 8
        z += HUB_PERP_Z * 8
    }
    for (let i = 0; i < marks.length; i++) {
        if (marks[i].kind === 'grove' && Math.hypot(x - marks[i].x, z - marks[i].z) < 16) {
            x += HUB_PERP_X * 10
            z += HUB_PERP_Z * 10
        }
    }
    heightAt(x, z)
    return { x, z }
}

function buildHamlet(
    solid: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    marks: LandmarkSpot[],
    heightAt: HeightAt,
    biome: BiomeKind,
    buildings: BuildingSpec[] | undefined,
    bridgeSpans: BridgeSpanSpec[] | undefined
): { smoke: { x: number, y: number, z: number } | null, boat: THREE.Group | null } {
    const pal = hamletPalette(biome)
    const hub = hubCenter(marks, heightAt)
    cobbleSquare(solid, hub.x, hub.z, heightAt, pal)
    well(solid, glow, hub.x, heightAt(hub.x, hub.z), hub.z)
    let smoke: { x: number, y: number, z: number } | null = null
    let boat: THREE.Group | null = null
    const listed = buildings != null ? buildings : []
    if (listed.length > 0) {
        for (let i = 0; i < listed.length; i++) {
            const b = listed[i]
            const yaw = typeof b.yaw === 'number' ? b.yaw : Math.atan2(hub.x - b.x, hub.z - b.z)
            const spot = nudgeVillageSpot(b.x, b.z, b.kind || 'cottage', marks, biome)
            const chim = placeKind(solid, glow, b.kind || 'cottage', spot.x, spot.z, yaw, heightAt, pal, biome)
            if (chim != null && smoke == null) smoke = chim
        }
    } else {
        const slots = [
            { kind: 'inn', ang: 0.15, rad: 12.4, yawOff: Math.PI },
            { kind: 'smithy', ang: 1.35, rad: 12.8, yawOff: Math.PI },
            { kind: 'cottage', ang: 2.25, rad: 12.2, yawOff: Math.PI },
            { kind: 'cottage', ang: 3.15, rad: 12.6, yawOff: Math.PI },
            { kind: 'cottage', ang: 4.05, rad: 12.1, yawOff: Math.PI },
            { kind: 'cottage', ang: 5.05, rad: 12.5, yawOff: Math.PI },
            { kind: 'stall', ang: 0.85, rad: 8.4, yawOff: Math.PI },
            { kind: 'stall', ang: 5.55, rad: 8.2, yawOff: Math.PI },
        ]
        for (let i = 0; i < slots.length; i++) {
            const slot = slots[i]
            let x = hub.x + Math.cos(slot.ang) * slot.rad
            let z = hub.z + Math.sin(slot.ang) * slot.rad
            if ((biome === 'dunes' || biome === 'bazaar') && slot.kind === 'stall') {
                const side = slot.ang < 3 ? 1 : -1
                x = hub.x + HUB_PERP_X * 3.15 * side + HUB_LOOK_X * 1.35
                z = hub.z + HUB_PERP_Z * 3.15 * side + HUB_LOOK_Z * 1.35
            }
            const nudged = nudgeVillageSpot(x, z, slot.kind, marks, biome)
            x = nudged.x
            z = nudged.z
            if (inWater(x, z, marks, 1.4)) continue
            const yaw = Math.atan2(hub.x - x, hub.z - z) + slot.yawOff * 0
            const chim = placeKind(solid, glow, slot.kind, x, z, yaw, heightAt, pal, biome)
            if (chim != null && smoke == null) smoke = chim
        }
    }
    const entrance = { x: hub.x - HUB_LOOK_X * 15.5, z: hub.z - HUB_LOOK_Z * 15.5 }
    worldGate(solid, glow, entrance.x, heightAt(entrance.x, entrance.z), entrance.z, pal.stone, Math.atan2(HUB_LOOK_X, HUB_LOOK_Z))
    campfire(solid, glow, hub.x + HUB_PERP_X * 3.4, heightAt(hub.x + HUB_PERP_X * 3.4, hub.z + HUB_PERP_Z * 3.4), hub.z + HUB_PERP_Z * 3.4)
    signboard(solid, entrance.x + HUB_PERP_X * 2.1, entrance.z + HUB_PERP_Z * 2.1, 0.2, heightAt, pal)
    woodenCart(solid, hub.x + HUB_PERP_X * 6.2, hub.z + HUB_PERP_Z * 6.2, 0.4, heightAt, pal)
    for (let i = 0; i < 10; i++) {
        const ang = i / 10 * Math.PI * 2 + 0.2
        splitFence(solid, hub.x + Math.cos(ang) * 15.4, hub.z + Math.sin(ang) * 15.4, ang, heightAt, pal)
    }
    for (let i = 0; i < 8; i++) {
        const ang = i / 8 * Math.PI * 2
        lanternPost(solid, glow, hub.x + Math.cos(ang) * 9.2, hub.z + Math.sin(ang) * 9.2, heightAt, pal)
    }
    stoneStairs(solid, hub.x + HUB_PERP_X * 11.5, hub.z + HUB_PERP_Z * 11.5, 0.3, heightAt, pal)
    const spans = bridgeSpans != null ? bridgeSpans : []
    if (spans.length > 0) {
        for (let i = 0; i < spans.length; i++) spanBridge(solid, spans[i], heightAt, pal)
    } else {
        let pond: LandmarkSpot | null = null
        for (let i = 0; i < marks.length; i++) {
            if (marks[i].kind === 'pond' || marks[i].kind === 'dock') {
                pond = marks[i]
                break
            }
        }
        if (pond != null) {
            const bx = pond.x + (hub.x - pond.x) * 0.35
            const bz = pond.z + (hub.z - pond.z) * 0.35
            if (biome === 'beach' || biome === 'frost') {
                boat = dockBoat(solid, glow, pond.x + pond.r * 0.9, heightAt(pond.x, pond.z), pond.z)
            } else {
                footbridge(solid, bx, heightAt(bx, bz), bz)
            }
        }
    }
    return { smoke, boat }
}

export function spawnArchitecture(
    scene: THREE.Scene,
    spec: WorldSpecZelda,
    marks: LandmarkSpot[],
    heightAt: HeightAt,
    biome: BiomeKind,
    buildings?: BuildingSpec[],
    bridgeSpans?: BridgeSpanSpec[]
): ArchitectureHandle {
    const root = new THREE.Group()
    root.name = 'architecture'
    const solid: THREE.BufferGeometry[] = []
    const glow: THREE.BufferGeometry[] = []
    const waters: WaterBody[] = []
    const animated: THREE.Object3D[] = []
    let smoke: THREE.InstancedMesh | null = null
    const smokeDummy = new THREE.Object3D()
    let ripple: THREE.Mesh | null = null

    for (let i = 0; i < marks.length; i++) {
        const mark = marks[i]
        const y = heightAt(mark.x, mark.z)
        const r = Math.max(1.5, mark.r)
        if (mark.kind === 'pond' || mark.kind === 'dock') {
            const lava = biome === 'ember'
            const water = makeWaterSurface(r * 0.9, lava, y + 0.06, mark.x, mark.z, biome)
            root.add(water.mesh)
            waters.push(water)
            pondDress(solid, mark.x, y, mark.z, r)
            if (mark.kind === 'dock' || biome === 'beach') {
                animated.push(dockBoat(solid, glow, mark.x + r * 0.85, y, mark.z))
            }
        } else if (mark.kind === 'grove') {
            const pad = grovePad(mark.x, y, mark.z, r, heightAt)
            pad.updateMatrix()
            pad.geometry.applyMatrix4(pad.matrix)
            solid.push(pad.geometry)
            groveDress(solid, mark.x, mark.z, r, heightAt)
        } else if (mark.kind === 'well') {
            well(solid, glow, mark.x, y, mark.z)
        } else if (mark.kind === 'ruin') {
            archway(solid, glow, mark.x, y, mark.z, biome === 'ember' ? '#3a3442' : '#8c897e', 0.3)
            crystals(solid, glow, mark.x + 1.6, heightAt(mark.x + 1.6, mark.z + 0.8), mark.z + 0.8, biome === 'ember' ? '#f05b24' : '#7ad0c8')
        } else if (mark.kind === 'camp') {
            campfire(solid, glow, mark.x, y, mark.z)
            stall(solid, mark.x + 1.8, heightAt(mark.x + 1.8, mark.z - 0.6), mark.z - 0.6, biome === 'dunes' ? '#2e7e7b' : '#d24b3a', '#e8c468')
        } else if (mark.kind === 'shrine') {
            torii(solid, glow, mark.x, y, mark.z, biome === 'frost' ? '#c8433b' : '#b6553e')
        } else if (mark.kind === 'bridge') {
            footbridge(solid, mark.x, y, mark.z)
        } else if (mark.kind === 'rock') {
            if (biome === 'ember') {
                basaltCluster(solid, glow, mark.x, y, mark.z, 0.85)
            } else {
                solid.push(sph(0.7, biome === 'frost' ? '#8aa0b4' : '#7a756c', mark.x, y + 0.25, mark.z, 0.7))
                solid.push(sph(0.42, '#6a6458', mark.x + 0.55, y + 0.16, mark.z + 0.2, 0.6))
                if (biome === 'frost') solid.push(sph(0.5, '#e6eef4', mark.x, y + 0.55, mark.z, 0.35))
            }
        }
        chest(solid, glow, mark.x + r * 0.7, heightAt(mark.x + r * 0.7, mark.z - r * 0.45), mark.z - r * 0.45, 0.4, heightAt)
        if (mark.id === 'lm-well' || mark.kind === 'well') {
            // already built
        }
    }

    const listedBuildings = buildings != null && buildings.length > 0 ? buildings : (spec.buildings != null ? spec.buildings : undefined)
    const listedBridges = bridgeSpans != null && bridgeSpans.length > 0 ? bridgeSpans : (spec.bridgeSpans != null ? spec.bridgeSpans : undefined)
    const hamlet = buildHamlet(solid, glow, marks, heightAt, biome, listedBuildings, listedBridges)
    if (hamlet.smoke != null) {
        smoke = makeSmoke(hamlet.smoke.x, hamlet.smoke.y, hamlet.smoke.z)
        root.add(smoke)
    }
    if (hamlet.boat != null) animated.push(hamlet.boat)
    if (biome === 'ember') {
        const hero = scenicSpot(marks[0] || { id: 'x', kind: 'well', x: 8, z: 0, r: 2 }, biome)
        basaltCluster(solid, glow, hero.x - 1.8, heightAt(hero.x - 1.8, hero.z), hero.z, 1)
        basaltCluster(solid, glow, hero.x + 3.1, heightAt(hero.x + 3.1, hero.z - 1.4), hero.z - 1.4, 0.78)
    }

    const weenie = weenieSpot(heightAt, marks, biome)
    if (biome === 'meadow' || biome === 'village') {
        animated.push(watchtower(solid, glow, weenie.x, weenie.y, weenie.z))
    } else if (biome === 'beach') {
        animated.push(headlandLighthouse(solid, glow, weenie.x, weenie.y, weenie.z))
    } else if (biome === 'ember') {
        calderaSpire(solid, glow, weenie.x, weenie.y, weenie.z)
    } else if (biome === 'dunes' || biome === 'bazaar') {
        mesaObelisk(solid, glow, weenie.x, weenie.y, weenie.z)
    } else if (biome === 'frost') {
        alpineShrine(solid, glow, weenie.x, weenie.y, weenie.z)
    }

    const solidGeo = merge(solid)
    if (solidGeo != null) {
        const mesh = new THREE.Mesh(solidGeo, new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.88,
            metalness: 0.04,
        }))
        mesh.castShadow = false
        mesh.receiveShadow = true
        mesh.name = 'landmark-solid'
        root.add(mesh)
    }
    const glowGeo = merge(glow)
    if (glowGeo != null) {
        const mesh = new THREE.Mesh(glowGeo, new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.55,
            metalness: 0.08,
            emissive: lin('#ffcc66'),
            emissiveIntensity: 0.55,
        }))
        mesh.name = 'landmark-glow'
        ;(mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.72
        root.add(mesh)
    }
    for (let i = 0; i < animated.length; i++) root.add(animated[i])

    const spawnPad = makeSpawnPad(0, heightAt(0, 0), 0)
    root.add(spawnPad)
    const gateSpot = entranceHint(marks, heightAt)
    let gateVeil: { mesh: THREE.Mesh, tick: (t: number) => void } | null = null
    let sparks: { points: THREE.Points, tick: (t: number) => void } | null = null
    let extrasReady = false
    let extraTicks = 0
    function ensureGateExtras(): void {
        extraTicks += 1
        if (extrasReady || extraTicks < 2) return
        extrasReady = true
        gateVeil = makeGateVeil(gateSpot)
        root.add(gateVeil.mesh)
        const gatePlate = makeNameSprite('World Gate')
        if (gatePlate != null) {
            gatePlate.position.set(gateSpot.x, gateSpot.y + 3.15, gateSpot.z)
            root.add(gatePlate)
        }
        sparks = makeCampSparks(hubCenter(marks, heightAt), heightAt)
        root.add(sparks.points)
    }
    const portalRoot = new THREE.Group()
    portalRoot.name = 'world-portals'
    root.add(portalRoot)
    const portalBits: { veil: THREE.Mesh, crystal: THREE.Mesh, plate: THREE.Sprite | null }[] = []

    const rippleMat = new THREE.MeshBasicMaterial({
        color: lin('#c5ddd4'),
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        side: THREE.DoubleSide,
    })
    ripple = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.42, 16), rippleMat)
    ripple.rotation.x = -Math.PI / 2
    ripple.name = 'wade-ripple'
    ripple.visible = false
    root.add(ripple)

    scene.add(root)

    return {
        root,
        waters,
        tick(time: number, reduceMotion: boolean, playerX: number, playerZ: number): void {
            const t = reduceMotion ? 0 : time
            const beam = root.getObjectByName('lighthouse-beam')
            if (beam != null) beam.rotation.y = t * 0.35
            const mill = root.getObjectByName('windmill-rotor')
            if (mill != null) mill.rotation.z = t * 0.42
            const sail = root.getObjectByName('boat-sail')
            if (sail != null) sail.rotation.y = Math.sin(t * 0.8) * 0.12
            ensureGateExtras()
            if (gateVeil != null) gateVeil.tick(t)
            if (sparks != null) sparks.tick(t)
            for (let p = 0; p < portalBits.length; p++) {
                portalBits[p].veil.rotation.y = t * 0.35
                portalBits[p].crystal.position.y = portalBits[p].crystal.userData.baseY + Math.sin(t * 1.8 + p) * 0.08
                portalBits[p].crystal.rotation.y = t * 0.9
            }
            if (smoke != null) {
                const count = smoke.count
                for (let i = 0; i < count; i++) {
                    const life = reduceMotion ? (i / count) : ((t * 0.18 + i / count) % 1)
                    const rise = life * 2.35
                    const drift = life * 1.15
                    const fade = life < 0.72 ? 0.42 + life * 1.55 : Math.max(0.08, (1 - life) / 0.28 * 1.55)
                    smokeDummy.position.set(
                        Math.sin(t * 0.65 + i * 0.7) * (0.08 + life * 0.28) + drift * 0.42,
                        rise,
                        Math.cos(t * 0.48 + i * 0.55) * (0.06 + life * 0.18) + drift * 0.16
                    )
                    smokeDummy.scale.setScalar(fade)
                    smokeDummy.rotation.set(0, t * 0.2 + i, 0)
                    smokeDummy.updateMatrix()
                    smoke.setMatrixAt(i, smokeDummy.matrix)
                }
                smoke.instanceMatrix.needsUpdate = true
                const mat = smoke.material as THREE.MeshBasicMaterial
                mat.opacity = 0.34
            }
            let inPond = false
            for (let i = 0; i < marks.length; i++) {
                const mark = marks[i]
                if (mark.kind !== 'pond' && mark.kind !== 'dock') continue
                if (Math.hypot(playerX - mark.x, playerZ - mark.z) < Math.max(1.5, mark.r) * 0.92) {
                    inPond = true
                    if (ripple != null) {
                        ripple.visible = true
                        ripple.position.set(playerX, heightAt(playerX, playerZ) + 0.08, playerZ)
                        const pulse = 0.85 + Math.sin(t * 6) * 0.15
                        ripple.scale.setScalar(pulse)
                        ;(ripple.material as THREE.MeshBasicMaterial).opacity = 0.35
                    }
                    break
                }
            }
            if (!inPond && ripple != null) ripple.visible = false
        },
        setPortals(portals: WorldPortalDef[]): void {
            while (portalRoot.children.length > 0) {
                const child = portalRoot.children[0]
                portalRoot.remove(child)
            }
            portalBits.length = 0
            if (portals == null) return
            for (let i = 0; i < portals.length; i++) {
                const portal = portals[i]
                if (portal == null || !Number.isFinite(portal.x) || !Number.isFinite(portal.z)) continue
                const built = makePortal(portal, heightAt)
                portalRoot.add(built.group)
                portalBits.push({ veil: built.veil, crystal: built.crystal, plate: built.plate })
            }
        },
        placeSpawnPad(x: number, z: number): void {
            if (!Number.isFinite(x) || !Number.isFinite(z)) return
            spawnPad.position.set(x, heightAt(x, z), z)
        },
        gateSpot(): { x: number, y: number, z: number } {
            return { x: gateSpot.x, y: gateSpot.y, z: gateSpot.z }
        },
    }
}

function makeSmoke(x: number, y: number, z: number): THREE.InstancedMesh {
    const count = 12
    const geo = new THREE.SphereGeometry(0.28, 7, 6)
    const mat = new THREE.MeshBasicMaterial({
        color: lin('#efe6da'),
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
    })
    const mesh = new THREE.InstancedMesh(geo, mat, count)
    const dummy = new THREE.Object3D()
    for (let i = 0; i < count; i++) {
        const life = i / count
        dummy.position.set(life * 0.2, life * 1.6, life * 0.08)
        dummy.scale.setScalar(0.45 + life * 1.1)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.position.set(x, y, z)
    mesh.name = 'chimney-smoke'
    mesh.frustumCulled = false
    mesh.castShadow = false
    mesh.renderOrder = 2
    return mesh
}

export function spawnDressingArchitecture(
    scene: THREE.Scene,
    props: { kind: string, x: number, z: number, yaw: number, scale: number, color: string, accent: string }[],
    heightAt: HeightAt
): THREE.Object3D | null {
    if (props.length === 0) return null
    const solid: THREE.BufferGeometry[] = []
    const glow: THREE.BufferGeometry[] = []
    for (let i = 0; i < props.length; i++) {
        const prop = props[i]
        const y = heightAt(prop.x, prop.z)
        if (prop.kind === 'hut') cottage(solid, glow, prop.x, y, prop.z, prop.color, prop.accent)
        else if (prop.kind === 'stall') stall(solid, prop.x, y, prop.z, prop.accent, '#e8c468')
        else if (prop.kind === 'dock') {
            solid.push(box(0.95 * prop.scale, 0.12, 2.2 * prop.scale, prop.color, prop.x, y + 0.18, prop.z, prop.yaw))
        } else {
            solid.push(sph(0.22, prop.color, prop.x, y + 0.12, prop.z, 0.7))
        }
    }
    const group = new THREE.Group()
    group.name = 'dressing'
    const solidGeo = merge(solid)
    if (solidGeo != null) {
        const mesh = new THREE.Mesh(solidGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.03 }))
        mesh.castShadow = false
        mesh.receiveShadow = true
        group.add(mesh)
    }
    const glowGeo = merge(glow)
    if (glowGeo != null) {
        group.add(new THREE.Mesh(glowGeo, new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.6,
            emissive: lin('#ffcc66'),
            emissiveIntensity: 0.4,
        })))
    }
    scene.add(group)
    return group
}

function chestMat(hex: string, extras?: { roughness?: number, metalness?: number, emissive?: string, emit?: number, transparent?: boolean, opacity?: number }): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color: lin(hex),
        roughness: extras != null && extras.roughness != null ? extras.roughness : 0.72,
        metalness: extras != null && extras.metalness != null ? extras.metalness : 0.08,
        emissive: extras != null && extras.emissive != null ? lin(extras.emissive) : new THREE.Color(0x000000),
        emissiveIntensity: extras != null && extras.emit != null ? extras.emit : 0,
        transparent: extras != null && extras.transparent === true,
        opacity: extras != null && extras.opacity != null ? extras.opacity : 1,
    })
}

function markChestMesh(mesh: THREE.Mesh): void {
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.frustumCulled = false
}

export function makeInteractiveChest(
    x: number,
    y: number,
    z: number,
    yaw = 0,
    heightAt?: HeightAt
): InteractiveChestHandle {
    const pad = chestFootprint(heightAt, x, z, y)
    const floor = pad.floor
    const group = new THREE.Group()
    group.name = 'interactive-chest'
    group.position.set(x, floor, z)
    group.rotation.y = yaw

    const bottom = pad.minY - 1.2 - floor
    const plinthH = Math.max(0.28, -bottom)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.78, plinthH, 0.62), chestMat('#6a6458', { roughness: 0.9 }))
    plinth.position.y = bottom + plinthH / 2
    markChestMesh(plinth)
    const moss = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.05, 0.66), chestMat('#4a5a38', { roughness: 0.94 }))
    moss.position.y = 0.01
    markChestMesh(moss)
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.54), chestMat('#6b4a2e', { roughness: 0.8 }))
    sill.position.y = 0.04
    markChestMesh(sill)

    const oak = chestMat('#8a5a32', { roughness: 0.68 })
    const oakDark = chestMat('#6b4a2e', { roughness: 0.74 })
    const iron = chestMat('#4a453e', { roughness: 0.42, metalness: 0.55 })
    const brass = chestMat('#d7b15a', { roughness: 0.32, metalness: 0.62, emissive: '#c9a24a', emit: 0.12 })
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 0.42), oak)
    body.position.y = 0.22
    markChestMesh(body)
    const plankA = new THREE.Mesh(new THREE.BoxGeometry(0.63, 0.015, 0.43), oakDark)
    plankA.position.y = 0.16
    markChestMesh(plankA)
    const plankB = new THREE.Mesh(new THREE.BoxGeometry(0.63, 0.015, 0.43), oakDark)
    plankB.position.y = 0.28
    markChestMesh(plankB)
    const bandL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.44), iron)
    bandL.position.set(-0.2, 0.22, 0)
    markChestMesh(bandL)
    const bandR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.44), iron)
    bandR.position.set(0.2, 0.22, 0)
    markChestMesh(bandR)
    const bandMid = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.045, 0.44), iron)
    bandMid.position.y = 0.22
    markChestMesh(bandMid)
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), brass)
    clasp.position.set(0, 0.28, 0.22)
    markChestMesh(clasp)
    const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.38, 0.018, 6, 18),
        chestMat('#d7b15a', { roughness: 0.28, metalness: 0.7, emissive: '#f6d56a', emit: 0.08, transparent: true, opacity: 0.0 })
    )
    rim.rotation.x = Math.PI / 2
    rim.position.y = 0.08
    markChestMesh(rim)

    const lid = new THREE.Group()
    lid.name = 'chest-lid'
    lid.position.set(0, 0.38, -0.21)
    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.1, 0.44), oakDark)
    lidMesh.position.set(0, 0.05, 0.21)
    markChestMesh(lidMesh)
    const lidBand = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.03, 0.08), iron)
    lidBand.position.set(0, 0.1, 0.21)
    markChestMesh(lidBand)
    const lidCap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.64, 10, 1, false, 0, Math.PI), oak)
    lidCap.rotation.z = Math.PI / 2
    lidCap.position.set(0, 0.1, 0.21)
    markChestMesh(lidCap)
    lid.add(lidMesh, lidBand, lidCap)

    const shimmer = new THREE.Mesh(
        new THREE.PlaneGeometry(0.46, 0.28),
        chestMat('#ffe27a', { roughness: 0.3, emissive: '#ffcc66', emit: 0.85, transparent: true, opacity: 0.0 })
    )
    shimmer.rotation.x = -Math.PI / 2
    shimmer.position.y = 0.37
    markChestMesh(shimmer)

    const beacon = new THREE.Group()
    beacon.name = 'chest-beacon'
    const diamond = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.11, 0),
        new THREE.MeshBasicMaterial({
            color: lin('#f6d56a'),
            transparent: true,
            opacity: 0.95,
            depthWrite: false,
        })
    )
    diamond.position.y = 1.18
    markChestMesh(diamond)
    const spark = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.045, 0),
        new THREE.MeshBasicMaterial({
            color: lin('#fff4c4'),
            transparent: true,
            opacity: 0.8,
            depthWrite: false,
        })
    )
    spark.position.set(0.12, 1.32, 0.04)
    markChestMesh(spark)
    beacon.add(diamond, spark)
    beacon.visible = false

    group.add(plinth, moss, sill, body, plankA, plankB, bandL, bandR, bandMid, clasp, rim, lid, shimmer, beacon)

    let nearby = false
    let opened = false
    let lidTarget = 0
    let age = 0

    function syncBeacon(): void {
        beacon.visible = nearby && !opened
        const rimMat = rim.material as THREE.MeshStandardMaterial
        rimMat.opacity = nearby && !opened ? 0.55 : 0
        rimMat.transparent = true
    }

    return {
        group,
        lid,
        beacon,
        setNearby(on: boolean): void {
            nearby = on === true
            syncBeacon()
        },
        setOpened(open: boolean): void {
            opened = open === true
            lidTarget = opened ? -1.85 : 0
            syncBeacon()
        },
        tick(dt: number): void {
            const step = dt < 0 ? 0 : dt > 0.08 ? 0.08 : dt
            age += step
            const delta = lidTarget - lid.rotation.x
            lid.rotation.x += delta * Math.min(1, step * 7.5)
            const shimmerMat = shimmer.material as THREE.MeshStandardMaterial
            if (opened) {
                shimmerMat.opacity = 0.42 + Math.sin(age * 3.2) * 0.12
                shimmerMat.emissiveIntensity = 0.7 + Math.sin(age * 2.6) * 0.2
            } else {
                shimmerMat.opacity = 0
            }
            if (beacon.visible) {
                beacon.position.y = Math.sin(age * 2.8) * 0.07
                diamond.rotation.y = age * 1.6
                spark.position.y = 1.32 + Math.sin(age * 4.1) * 0.04
                const rimMat = rim.material as THREE.MeshStandardMaterial
                rimMat.opacity = 0.38 + Math.sin(age * 3.4) * 0.16
                rimMat.emissiveIntensity = 0.18 + Math.sin(age * 3.4) * 0.1
            }
        },
        dispose(): void {
            group.traverse((obj) => {
                const mesh = obj as THREE.Mesh
                if (mesh.isMesh !== true) return
                if (mesh.geometry != null) mesh.geometry.dispose()
                const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
                for (let i = 0; i < list.length; i++) {
                    if (list[i] != null) list[i].dispose()
                }
            })
            if (group.parent != null) group.parent.remove(group)
        },
    }
}

function worldGate(
    parts: THREE.BufferGeometry[],
    glow: THREE.BufferGeometry[],
    x: number,
    y: number,
    z: number,
    stone: string,
    yaw: number
): void {
    const left = box(0.52, 2.55, 0.58, stone, 0, 0, 0)
    left.translate(-1.15, 0, 0)
    const right = box(0.52, 2.55, 0.58, stone, 0, 0, 0)
    right.translate(1.15, 0, 0)
    const cap = box(3.05, 0.38, 0.68, stone, 0, 2.55, 0)
    const key = box(0.42, 0.5, 0.7, stone, 0, 2.38, 0)
    const plinthL = box(0.78, 0.22, 0.82, stone, -1.15, 0, 0)
    const plinthR = box(0.78, 0.22, 0.82, stone, 1.15, 0, 0)
    const group = [left, right, cap, key, plinthL, plinthR]
    for (let i = 0; i < group.length; i++) {
        group[i].rotateY(yaw)
        group[i].translate(x, y, z)
        parts.push(group[i])
    }
    glow.push(sph(0.12, '#ffe27a', x, y + 2.15, z))
    glow.push(sph(0.08, '#7ad0c8', x - 0.55, y + 1.55, z))
    glow.push(sph(0.08, '#7ad0c8', x + 0.55, y + 1.55, z))
}

function entranceHint(marks: LandmarkSpot[], heightAt: HeightAt): { x: number, y: number, z: number, yaw: number } {
    const hub = hubCenter(marks, heightAt)
    const x = hub.x - HUB_LOOK_X * 15.5
    const z = hub.z - HUB_LOOK_Z * 15.5
    return { x, y: heightAt(x, z), z, yaw: Math.atan2(HUB_LOOK_X, HUB_LOOK_Z) }
}

function makeSpawnPad(x: number, y: number, z: number): THREE.Group {
    const group = new THREE.Group()
    group.name = 'spawn-pad'
    const parts: THREE.BufferGeometry[] = []
    const stone = new THREE.CylinderGeometry(1.05, 1.16, 0.08, 16)
    stone.translate(0, 0.04, 0)
    parts.push(paint(stone, '#9a9488'))
    const inlay = new THREE.RingGeometry(0.34, 0.62, 16)
    inlay.rotateX(-Math.PI / 2)
    inlay.translate(0, 0.085, 0)
    parts.push(paint(inlay, '#e0b85a'))
    const needle = new THREE.ConeGeometry(0.06, 0.32, 5)
    needle.rotateX(Math.PI / 2)
    needle.translate(0, 0.09, 0.22)
    parts.push(paint(needle, '#c45a2a'))
    const geo = merge(parts)
    const mesh = new THREE.Mesh(geo == null ? new THREE.CylinderGeometry(1, 1, 0.08, 12) : geo, new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.72,
        emissive: lin('#f2c14e'),
        emissiveIntensity: 0.18,
    }))
    mesh.receiveShadow = true
    group.add(mesh)
    group.position.set(x, y, z)
    return group
}

const VEIL_VERT = [
    'precision highp float;',
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}',
].join('\n')

const VEIL_FRAG = [
    'precision highp float;',
    'uniform float uTime;',
    'uniform vec3 uColor;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec2 p = vUv * 2.0 - 1.0;',
    '  float r = length(p);',
    '  if (r > 1.0) discard;',
    '  float swirl = sin((p.x * 6.0 + p.y * 4.0) + uTime * 1.8) * 0.5 + 0.5;',
    '  float ring = smoothstep(1.0, 0.18, r);',
    '  float alpha = ring * (0.22 + swirl * 0.28);',
    '  gl_FragColor = vec4(uColor * (0.75 + swirl * 0.45), alpha);',
    '  #include <encodings_fragment>',
    '}',
].join('\n')

function makeVeilMaterial(color: string): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uColor: { value: lin(color) },
        },
        vertexShader: VEIL_VERT,
        fragmentShader: VEIL_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
    })
}

function makeGateVeil(spot: { x: number, y: number, z: number, yaw: number }): { mesh: THREE.Mesh, tick: (t: number) => void } {
    const mat = makeVeilMaterial('#7ad0c8')
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1.05, 20), mat)
    mesh.position.set(spot.x, spot.y + 1.35, spot.z)
    mesh.rotation.y = spot.yaw
    mesh.name = 'world-gate-veil'
    mesh.renderOrder = 2
    return {
        mesh,
        tick(t: number): void {
            mat.uniforms.uTime.value = t
        },
    }
}

function makeCampSparks(hub: { x: number, z: number }, heightAt: HeightAt): { points: THREE.Points, tick: (t: number) => void } {
    const x = hub.x + HUB_PERP_X * 3.4
    const z = hub.z + HUB_PERP_Z * 3.4
    const y = heightAt(x, z)
    const count = 18
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
        positions[i * 3] = (i % 5) * 0.04 - 0.08
        positions[i * 3 + 1] = 0.2
        positions[i * 3 + 2] = ((i * 3) % 5) * 0.04 - 0.08
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const mat = new THREE.PointsMaterial({
        color: lin('#ffcc66'),
        size: 0.08,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
    })
    const points = new THREE.Points(geo, mat)
    points.position.set(x, y, z)
    points.name = 'campfire-sparks'
    points.frustumCulled = false
    return {
        points,
        tick(t: number): void {
            const pos = geo.getAttribute('position') as THREE.BufferAttribute
            for (let i = 0; i < count; i++) {
                const life = (t * 0.35 + i * 0.11) % 1
                pos.setXYZ(i, Math.sin(t + i) * 0.08, 0.18 + life * 1.15, Math.cos(t * 0.8 + i) * 0.08)
            }
            pos.needsUpdate = true
        },
    }
}

function portalColor(color?: string | number): string {
    if (typeof color === 'number' && Number.isFinite(color)) {
        return '#' + ('000000' + (color >>> 0).toString(16)).slice(-6)
    }
    if (typeof color === 'string' && color.length > 0) return color.charAt(0) === '#' ? color : '#7ad0c8'
    return '#7ad0c8'
}

function makeNameSprite(text: string): THREE.Sprite | null {
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 128
    const ctx = canvas.getContext('2d')
    if (ctx == null) return null
    ctx.clearRect(0, 0, 512, 128)
    ctx.fillStyle = 'rgba(28, 24, 20, 0.7)'
    ctx.fillRect(56, 28, 400, 72)
    ctx.fillStyle = '#fff6e4'
    ctx.font = 'bold 40px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText((text || 'World').slice(0, 22), 256, 78)
    const texture = new THREE.CanvasTexture(canvas)
    texture.encoding = THREE.sRGBEncoding
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false }))
    sprite.scale.set(2.1, 0.52, 1)
    sprite.position.y = 3.15
    sprite.name = 'portal-nameplate'
    return sprite
}

function makePortal(portal: WorldPortalDef, heightAt: HeightAt): { group: THREE.Group, veil: THREE.Mesh, crystal: THREE.Mesh, plate: THREE.Sprite | null } {
    const group = new THREE.Group()
    group.name = 'world-portal'
    const y = typeof portal.y === 'number' ? portal.y : heightAt(portal.x, portal.z)
    const hex = portalColor(portal.color)
    const stone = new THREE.MeshStandardMaterial({ color: lin('#8c897e'), roughness: 0.88 })
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.4, 0.48), stone)
    left.position.set(-1.05, 1.2, 0)
    const right = left.clone()
    right.position.x = 1.05
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.34, 0.56), stone)
    cap.position.set(0, 2.5, 0)
    const veil = new THREE.Mesh(new THREE.CircleGeometry(0.95, 18), makeVeilMaterial(hex))
    veil.position.set(0, 1.3, 0)
    const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16, 0),
        new THREE.MeshStandardMaterial({ color: lin(hex), emissive: lin(hex), emissiveIntensity: 0.7, roughness: 0.3 })
    )
    crystal.position.set(0, 2.85, 0)
    crystal.userData.baseY = 2.85
    const plate = makeNameSprite(portal.name || portal.targetWorld || 'World')
    group.add(left, right, cap, veil, crystal)
    if (plate != null) group.add(plate)
    group.position.set(portal.x, y, portal.z)
    return { group, veil, crystal, plate }
}
