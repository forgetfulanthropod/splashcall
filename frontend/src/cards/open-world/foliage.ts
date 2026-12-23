import * as THREE from 'three'
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils'
import { BiomeKind, inWater, LandmarkSpot } from './art'
import { mulberry32 } from './rng'
import { ASSET_INFO, Placement, WorldSpec } from './spec'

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

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const merged = BufferGeometryUtils.mergeBufferGeometries(parts, false)
    for (let i = 0; i < parts.length; i++) parts[i].dispose()
    if (merged == null) return new THREE.SphereGeometry(0.4, 6, 5)
    merged.computeVertexNormals()
    return merged
}

function canopyBlob(x: number, y: number, z: number, sx: number, sy: number, sz: number, hex: string): THREE.BufferGeometry {
    const geo = new THREE.SphereGeometry(0.55, 6, 5)
    geo.scale(sx, sy, sz)
    geo.translate(x, y, z)
    return paint(geo, hex)
}

export function canopyTreeGeometry(kind: BiomeKind): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    const trunkHex = kind === 'ember' ? '#5a4236' : kind === 'frost' ? '#6a5848' : '#6b4a2e'
    const trunk = new THREE.CylinderGeometry(0.12, 0.2, 2.1, 6)
    trunk.translate(0.04, 1.05, 0)
    parts.push(paint(trunk, trunkHex))
    const limb = new THREE.CylinderGeometry(0.045, 0.07, 0.62, 5)
    limb.rotateZ(0.55)
    limb.translate(0.28, 2.18, 0.04)
    parts.push(paint(limb, trunkHex))
    const limb2 = new THREE.CylinderGeometry(0.04, 0.065, 0.52, 5)
    limb2.rotateZ(-0.5)
    limb2.translate(-0.24, 2.28, -0.06)
    parts.push(paint(limb2, trunkHex))
    if (kind === 'frost') {
        parts.push(paint(coneAt(0, 1.5, 0, 1.15, 1.3), '#2f5a52'))
        parts.push(paint(coneAt(0, 2.25, 0, 0.9, 1.15), '#284d46'))
        parts.push(paint(coneAt(0, 2.95, 0, 0.62, 0.95), '#38695f'))
        parts.push(paint(coneAt(0, 3.18, 0, 0.42, 0.28), '#d9e6f0'))
        parts.push(paint(coneAt(0, 3.45, 0, 0.38, 0.55), '#d9e6f0'))
    } else if (kind === 'ember') {
        parts.push(canopyBlob(0, 2.35, 0, 1.15, 0.7, 1.05, '#5a4236'))
        parts.push(canopyBlob(0.35, 2.55, 0.1, 0.8, 0.55, 0.75, '#b66e3e'))
        parts.push(canopyBlob(-0.28, 2.5, -0.12, 0.7, 0.5, 0.7, '#855a3d'))
    } else if (kind === 'beach') {
        return palmGeometry()
    } else {
        const sun = kind === 'dunes' || kind === 'bazaar' ? '#8a9a52' : '#8fbf55'
        const mid = kind === 'dunes' || kind === 'bazaar' ? '#7d8a52' : '#6e9a45'
        const shade = kind === 'dunes' || kind === 'bazaar' ? '#5e6a3c' : '#4f7a38'
        parts.push(canopyBlob(0, 2.55, 0, 1.35, 0.85, 1.25, mid))
        parts.push(canopyBlob(0.45, 2.75, 0.15, 0.95, 0.7, 0.9, sun))
        parts.push(canopyBlob(-0.4, 2.45, -0.2, 0.9, 0.65, 0.85, shade))
        parts.push(canopyBlob(0.1, 3.05, -0.1, 0.75, 0.55, 0.7, sun))
        parts.push(canopyBlob(-0.15, 2.25, 0.35, 0.7, 0.5, 0.65, shade))
    }
    return merge(parts)
}

function coneAt(x: number, y: number, z: number, r: number, h: number): THREE.BufferGeometry {
    const geo = new THREE.ConeGeometry(r, h, 7)
    geo.translate(x, y + h / 2, z)
    return geo
}

export function palmGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    for (let s = 0; s < 6; s++) {
        const t = s / 6
        const geo = new THREE.CylinderGeometry(0.09 - t * 0.03, 0.11 - t * 0.03, 0.42, 6)
        geo.translate(Math.sin(t * 0.9) * 0.35, 0.22 + s * 0.4, Math.cos(t * 0.4) * 0.08)
        parts.push(paint(geo, s % 2 === 0 ? '#8a5a32' : '#7a4e2c'))
    }
    const crownY = 2.55
    const crownX = 0.38
    for (let f = 0; f < 7; f++) {
        const fang = f / 7 * Math.PI * 2
        const hex = f % 2 === 0 ? '#5e8f45' : '#6fa050'
        const inner = new THREE.SphereGeometry(0.16, 5, 4)
        inner.scale(0.32, 0.07, 0.95)
        inner.translate(0, 0, 0.42)
        inner.rotateX(0.28 + (f % 2) * 0.08)
        inner.rotateY(fang)
        inner.translate(crownX, crownY, 0.08)
        parts.push(paint(inner, hex))
        const outer = new THREE.SphereGeometry(0.14, 5, 4)
        outer.scale(0.26, 0.06, 0.9)
        outer.translate(0, -0.08, 1.05)
        outer.rotateX(0.52 + (f % 2) * 0.1)
        outer.rotateY(fang)
        outer.translate(crownX, crownY - 0.04, 0.08)
        parts.push(paint(outer, hex))
    }
    return merge(parts)
}

export function grassClumpGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = []
    for (let i = 0; i < 4; i++) {
        const blade = new THREE.ConeGeometry(0.035, 0.38, 4)
        blade.translate(0, 0.19, 0)
        blade.rotateZ((i - 1.5) * 0.18)
        blade.rotateY(i * 0.9)
        blade.translate((i - 1.5) * 0.05, 0, (i % 2) * 0.04)
        parts.push(blade)
    }
    return merge(parts)
}

export function flowerGeometry(): THREE.BufferGeometry {
    const stem = new THREE.CylinderGeometry(0.012, 0.016, 0.22, 4)
    stem.translate(0, 0.11, 0)
    const bloom = new THREE.SphereGeometry(0.055, 6, 5)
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

function clearFrostSpawnEdge(x: number, z: number): { x: number, z: number } {
    const lookX = -Math.sin(0.62)
    const lookZ = -Math.cos(0.62)
    const rightX = Math.cos(0.62)
    const rightZ = -Math.sin(0.62)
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
                'float sway = sin(uTime * 1.35 + swayPhase) * 0.07 * max(transformed.y, 0.0);',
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
    const grassCount = kind === 'frost' ? 28 : kind === 'ember' || kind === 'dunes' ? 80 : 220
    const grassMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0,
        side: THREE.DoubleSide,
    })
    windLook(grassMat)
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

    const flowerCount = kind === 'meadow' || kind === 'village' ? 64 : kind === 'beach' ? 28 : kind === 'frost' ? 0 : 16
    if (flowerCount > 0) {
        const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 })
        const flowers = new THREE.InstancedMesh(flowerGeometry(), flowerMat, flowerCount)
        flowers.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(flowerCount * 3), 3)
        const petals = ['#f2d56a', '#f27cbf', '#f7f4ee', '#f08a2c', '#dce6ff']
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
            const tint = new THREE.Color(kind === 'beach' ? '#f4efe4' : petals[(rand() * petals.length) | 0])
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

export function spawnFoliage(
    scene: THREE.Scene,
    spec: WorldSpec,
    placements: Placement[],
    heightAt: HeightAt,
    waterMarks: LandmarkSpot[],
    colliders: { x: number, z: number, r: number }[],
    biome: BiomeKind
): FoliageHandle {
    const trees: Placement[] = []
    const rocks: Placement[] = []
    for (let i = 0; i < placements.length; i++) {
        const spot = placements[i]
        if (/Tree/.test(spot.asset)) {
            if (inWater(spot.x, spot.z, waterMarks, 0.85)) continue
            trees.push(spot)
        } else if (/Rock/.test(spot.asset)) {
            rocks.push(spot)
        }
    }
    const occluders: THREE.InstancedMesh[] = []
    const canopies: FoliageCanopy[] = []
    const fadeGroups = new Map<string, { mesh: THREE.InstancedMesh, index: number }[]>()
    const fadeGroupOf = new Map<string, string>()
    const windMats: THREE.MeshStandardMaterial[] = []
    const dummy = new THREE.Object3D()

    const treeMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0,
        color: 0xffffff,
        emissive: biome === 'frost' ? lin('#1f3f3a') : new THREE.Color(0x000000),
        emissiveIntensity: biome === 'frost' ? 0.08 : 0,
        transparent: false,
        depthWrite: true,
        opacity: 1,
    })
    windLook(treeMat)
    windMats.push(treeMat)
    const treeMesh = new THREE.InstancedMesh(canopyTreeGeometry(biome), treeMat, Math.max(1, trees.length))
    treeMesh.count = trees.length
    treeMesh.castShadow = false
    treeMesh.receiveShadow = true
    treeMesh.frustumCulled = false
    treeMesh.renderOrder = 0
    treeMesh.name = 'foliage-trees'
    treeMesh.userData.occluder = 'canopy'
    treeMesh.userData.fadeKind = 'tree'
    treeMesh.userData.fadeable = true
    treeMesh.userData.treeName = biome === 'beach' ? 'Palm' : 'CanopyTree'
    for (let i = 0; i < trees.length; i++) {
        const spot = trees[i]
        const info = ASSET_INFO[spot.asset]
        const height = info == null ? 5.6 : info.targetHeight
        const scale = (height / 3.4) * spot.scale
        const placed = biome === 'frost' ? clearFrostSpawnEdge(spot.x, spot.z) : { x: spot.x, z: spot.z }
        dummy.position.set(placed.x, heightAt(placed.x, placed.z), placed.z)
        dummy.rotation.set(0, spot.yaw, 0)
        dummy.scale.setScalar(scale)
        dummy.updateMatrix()
        treeMesh.setMatrixAt(i, dummy.matrix)
        canopies.push({
            mesh: treeMesh,
            index: i,
            x: placed.x,
            y: heightAt(placed.x, placed.z) + height * 0.62,
            z: placed.z,
            radius: Math.max(0.62, height * 0.24),
        })
        const id = 'tree#' + i
        fadeGroups.set(id, [{ mesh: treeMesh, index: i }])
        fadeGroupOf.set(treeMesh.uuid + ':' + i, id)
        if (info != null && info.collide > 0) {
            colliders.push({ x: placed.x, z: placed.z, r: info.collide * spot.scale })
        }
    }
    treeMesh.instanceMatrix.needsUpdate = true
    if (trees.length > 0) {
        scene.add(treeMesh)
        occluders.push(treeMesh)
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

    return {
        occluders,
        canopies,
        fadeGroups,
        fadeGroupOf,
        windMats,
        cover: [],
        treeCount: trees.length,
    }
}
