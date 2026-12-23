import * as THREE from 'three'
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils'
import { BiomeKind, inWater, LandmarkSpot, makeWaterSurface } from './art'

export type HeightAt = (x: number, z: number) => number

export type ArchitectureHandle = {
    root: THREE.Group
    waters: { mesh: THREE.Mesh, material: THREE.ShaderMaterial, lava: boolean }[]
    tick: (time: number, reduceMotion: boolean, playerX: number, playerZ: number) => void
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

function chest(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number, yaw: number): void {
    parts.push(box(0.42, 0.24, 0.28, '#8a5a32', x, y, z, yaw))
    parts.push(box(0.44, 0.1, 0.3, '#6b4a2e', x, y + 0.24, z, yaw))
    glow.push(box(0.08, 0.08, 0.04, '#d7b15a', x, y + 0.16, z + 0.15, yaw))
}

function crystals(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], x: number, y: number, z: number, hex: string): void {
    parts.push(sph(0.28, '#6a6458', x, y + 0.08, z, 0.45))
    glow.push(cone(0.08, 0.42, hex, x, y + 0.12, z, 5))
    glow.push(cone(0.06, 0.3, hex, x + 0.12, y + 0.1, z + 0.06, 5))
    glow.push(cone(0.05, 0.24, hex, x - 0.1, y + 0.1, z - 0.05, 5))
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

export function spawnArchitecture(
    scene: THREE.Scene,
    spec: { biome?: string, seed?: number, dressing?: { kits?: string[] } | null },
    marks: LandmarkSpot[],
    heightAt: HeightAt,
    biome: BiomeKind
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
            root.add(grovePad(mark.x, y, mark.z, r, heightAt))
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
        chest(solid, glow, mark.x + r * 0.7, heightAt(mark.x + r * 0.7, mark.z - r * 0.45), mark.z - r * 0.45, 0.4)
        if (mark.id === 'lm-well' || mark.kind === 'well') {
            // already built
        }
    }

    const hero = scenicSpot(marks[0] || { id: 'x', kind: 'well', x: 8, z: 0, r: 2 }, biome)
    const hy = heightAt(hero.x, hero.z)
    if (biome === 'meadow' || biome === 'village') {
        const look = 0.62
        const ahead = 23.2
        const side = -4.4
        const cottageX = -Math.sin(look) * ahead + Math.cos(look) * side
        const cottageZ = -Math.cos(look) * ahead - Math.sin(look) * side
        const cottageY = heightAt(cottageX, cottageZ)
        const face = Math.atan2(-cottageX, -cottageZ) + 0.42
        cottage(solid, glow, cottageX, cottageY + 0.34, cottageZ, '#eae0ce', '#b6553e', face)
        archway(solid, glow, cottageX - 3.2, heightAt(cottageX - 3.2, cottageZ + 1.4), cottageZ + 1.4, '#8c897e', 0.5)
        footbridge(solid, cottageX + 2.4, heightAt(cottageX + 2.4, cottageZ - 1.6), cottageZ - 1.6)
        const chim = chimneyWorld(cottageX, cottageY + 0.34, cottageZ, face)
        smoke = makeSmoke(chim.x, chim.y, chim.z)
        root.add(smoke)
    } else if (biome === 'beach') {
        stall(solid, hero.x - 2.6, heightAt(hero.x - 2.6, hero.z + 1.2), hero.z + 1.2, '#c84e42', '#f2ede2')
        archway(solid, glow, hero.x + 2.8, heightAt(hero.x + 2.8, hero.z - 1.1), hero.z - 1.1, '#b9b19e', 0.2)
    } else if (biome === 'ember') {
        torii(solid, glow, hero.x, hy, hero.z, '#5a3030')
        campfire(solid, glow, hero.x + 2.2, heightAt(hero.x + 2.2, hero.z + 0.8), hero.z + 0.8)
        basaltCluster(solid, glow, hero.x - 1.8, heightAt(hero.x - 1.8, hero.z), hero.z, 1)
        basaltCluster(solid, glow, hero.x + 3.1, heightAt(hero.x + 3.1, hero.z - 1.4), hero.z - 1.4, 0.78)
    } else if (biome === 'dunes' || biome === 'bazaar') {
        archway(solid, glow, hero.x, hy, hero.z, '#c4a15a', 0.15)
        stall(solid, hero.x + 2.4, heightAt(hero.x + 2.4, hero.z + 0.6), hero.z + 0.6, '#2e7e7b', '#e8c468')
        solid.push(cyl(0.18, 0.28, 2.4, '#bd8557', hero.x - 2.2, heightAt(hero.x - 2.2, hero.z), hero.z, 6))
        glow.push(sph(0.12, '#ffe27a', hero.x - 2.2, heightAt(hero.x - 2.2, hero.z) + 2.5, hero.z))
    } else if (biome === 'frost') {
        torii(solid, glow, hero.x, hy, hero.z, '#c8433b')
        cottage(solid, glow, hero.x + 2.8, heightAt(hero.x + 2.8, hero.z - 0.8) + 0.28, hero.z - 0.8, '#d9e6f0', '#5e6873')
        solid.push(sph(0.35, '#e6eef4', hero.x - 1.6, heightAt(hero.x - 1.6, hero.z) + 0.2, hero.z, 0.7))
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
        root.add(mesh)
    }
    for (let i = 0; i < animated.length; i++) root.add(animated[i])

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
