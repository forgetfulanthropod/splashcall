import * as THREE from 'three'
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils'
import { BiomeKind } from './art'
import { mulberry32 } from './rng'

export type HeightAt = (x: number, z: number) => number

export type WildlifeHandle = {
    root: THREE.Group
    tick: (time: number, reduceMotion: boolean) => void
}

function lin(hex: string): THREE.Color {
    return new THREE.Color(hex).convertSRGBToLinear()
}

function birdGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
        0, 0, 0.18, -0.28, 0.02, -0.04, 0, 0.01, -0.12,
        0, 0, 0.18, 0, 0.01, -0.12, 0.28, 0.02, -0.04,
        0, 0, 0.18, 0, -0.02, -0.16, 0, 0.03, -0.02,
    ], 3))
    geo.computeVertexNormals()
    return geo
}

function ribbonGeometry(): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(1.8, 0.08, 6, 1)
    return geo
}

export function spawnWildlife(
    scene: THREE.Scene,
    biome: BiomeKind,
    seed: number,
    heightAt: HeightAt
): WildlifeHandle {
    const root = new THREE.Group()
    root.name = 'wildlife'
    const rand = mulberry32((seed || 1) >>> 0)
    const dummy = new THREE.Object3D()

    const birdCount = 9
    const birdMat = new THREE.MeshStandardMaterial({
        color: lin(biome === 'beach' ? '#f2ede2' : biome === 'ember' ? '#3a3238' : '#3a4558'),
        roughness: 0.82,
        side: THREE.DoubleSide,
    })
    const birds = new THREE.InstancedMesh(birdGeometry(), birdMat, birdCount)
    birds.frustumCulled = false
    birds.name = 'wildlife-birds'
    const birdPhase = new Float32Array(birdCount)
    const birdRad = new Float32Array(birdCount)
    const birdH = new Float32Array(birdCount)
    for (let i = 0; i < birdCount; i++) {
        birdPhase[i] = rand() * Math.PI * 2
        birdRad[i] = 14 + rand() * 10
        birdH[i] = 9 + rand() * 4
    }
    root.add(birds)

    let flies: THREE.InstancedMesh | null = null
    const flyPhase: number[] = []
    if (biome === 'meadow' || biome === 'village') {
        const flyCount = 12
        const flyMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.7,
            side: THREE.DoubleSide,
        })
        flies = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.1), flyMat, flyCount)
        flies.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(flyCount * 3), 3)
        const colors = ['#f2d56a', '#f27cbf', '#f7f4ee', '#f08a2c']
        for (let i = 0; i < flyCount; i++) {
            flyPhase.push(rand() * Math.PI * 2)
            const tint = new THREE.Color(colors[i % colors.length]).convertSRGBToLinear()
            flies.setColorAt(i, tint)
        }
        if (flies.instanceColor != null) flies.instanceColor.needsUpdate = true
        flies.frustumCulled = false
        flies.name = 'wildlife-flies'
        root.add(flies)
    }

    const ribbonCount = biome === 'beach' ? 0 : 7
    let ribbons: THREE.InstancedMesh | null = null
    const ribPhase = new Float32Array(Math.max(1, ribbonCount))
    if (ribbonCount > 0) {
        const ribbonMat = new THREE.MeshBasicMaterial({
            color: lin('#f0d48a'),
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
            side: THREE.DoubleSide,
        })
        ribbons = new THREE.InstancedMesh(ribbonGeometry(), ribbonMat, ribbonCount)
        ribbons.frustumCulled = false
        ribbons.name = 'wildlife-ribbons'
        for (let i = 0; i < ribbonCount; i++) ribPhase[i] = rand() * Math.PI * 2
        root.add(ribbons)
    }

    scene.add(root)

    return {
        root,
        tick(time: number, reduceMotion: boolean): void {
            const t = reduceMotion ? 0 : time
            for (let i = 0; i < birdCount; i++) {
                const ang = birdPhase[i] + t * 0.18
                const x = Math.cos(ang) * birdRad[i]
                const z = Math.sin(ang) * birdRad[i]
                dummy.position.set(x, birdH[i] + Math.sin(t * 0.7 + i) * 0.35, z)
                dummy.rotation.set(0.1, -ang + Math.PI / 2, Math.sin(t * 8 + i) * 0.25)
                dummy.scale.setScalar(1)
                dummy.updateMatrix()
                birds.setMatrixAt(i, dummy.matrix)
            }
            birds.instanceMatrix.needsUpdate = true
            if (flies != null) {
                for (let i = 0; i < flies.count; i++) {
                    const ang = flyPhase[i] + t * 0.6
                    const x = Math.cos(ang * 1.3) * (4 + (i % 5))
                    const z = Math.sin(ang) * (3.5 + (i % 4))
                    dummy.position.set(x, heightAt(x, z) + 0.7 + Math.sin(t * 3 + i) * 0.2, z)
                    dummy.rotation.set(Math.sin(t * 12 + i) * 0.6, ang, 0)
                    dummy.scale.setScalar(1)
                    dummy.updateMatrix()
                    flies.setMatrixAt(i, dummy.matrix)
                }
                flies.instanceMatrix.needsUpdate = true
            }
            if (ribbons != null) {
                for (let i = 0; i < ribbonCount; i++) {
                    const drift = (t * 0.35 + ribPhase[i]) % (Math.PI * 2)
                    const x = Math.cos(drift) * 11 - 2
                    const z = Math.sin(drift * 0.8) * 9
                    dummy.position.set(x, heightAt(x, z) + 1.4 + Math.sin(t + i) * 0.2, z)
                    dummy.rotation.set(0.15, drift, 0.05)
                    dummy.scale.set(1, 1, 1)
                    dummy.updateMatrix()
                    ribbons.setMatrixAt(i, dummy.matrix)
                }
                ribbons.instanceMatrix.needsUpdate = true
            }
        },
    }
}

export function styleGemMesh(value: number): THREE.Group {
    const group = new THREE.Group()
    const radius = value >= 5 ? 0.3 : value >= 3 ? 0.24 : 0.18
    const body = new THREE.OctahedronGeometry(radius, 0)
    const spark = new THREE.OctahedronGeometry(radius * 0.34, 0)
    spark.translate(0.08, 0.12, 0.06)
    const crystalGeo = BufferGeometryUtils.mergeBufferGeometries([body, spark], false)
    body.dispose()
    spark.dispose()
    const crystal = new THREE.Mesh(
        crystalGeo == null ? new THREE.OctahedronGeometry(radius, 0) : crystalGeo,
        new THREE.MeshStandardMaterial({
            color: lin('#5ad4de'),
            emissive: lin('#2fc6d6'),
            emissiveIntensity: 0.48,
            roughness: 0.28,
            metalness: 0.12,
        })
    )
    crystal.rotation.z = 0.35
    crystal.castShadow = false
    crystal.name = 'gem-crystal'
    const ring = makeGemPlinth(radius)
    ring.position.y = -0.52
    ring.castShadow = false
    ring.receiveShadow = true
    ring.name = 'gem-ring'
    const glint = new THREE.Object3D()
    glint.name = 'gem-glint'
    crystal.add(glint)
    group.add(crystal, ring)
    group.castShadow = false
    group.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh === true) mesh.castShadow = false
    })
    return group
}

function makeGemPlinth(radius: number): THREE.Mesh {
    const stone = lin('#8c897e')
    const moss = lin('#6a7a52')
    const rim = lin('#7a756c')
    const base = new THREE.CylinderGeometry(radius * 2.05, radius * 2.28, 0.11, 12)
    const tier = new THREE.CylinderGeometry(radius * 1.48, radius * 1.78, 0.08, 12)
    tier.translate(0, 0.08, 0)
    const lip = new THREE.CylinderGeometry(radius * 1.22, radius * 1.38, 0.045, 12)
    lip.translate(0, 0.13, 0)
    const geos = [base, tier, lip]
    const positions: number[] = []
    const colors: number[] = []
    for (let g = 0; g < geos.length; g++) {
        const flat = geos[g].index != null ? geos[g].toNonIndexed() : geos[g]
        const pos = flat.getAttribute('position')
        for (let i = 0; i < pos.count; i++) {
            const px = pos.getX(i)
            const py = pos.getY(i)
            const pz = pos.getZ(i)
            positions.push(px, py, pz)
            const rad = Math.hypot(px, pz)
            const tint = rad > radius * 1.7 ? moss : py > 0.08 ? rim : stone
            colors.push(tint.r, tint.g, tint.b)
        }
        if (flat !== geos[g]) flat.dispose()
        geos[g].dispose()
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.03,
    }))
    mesh.castShadow = false
    mesh.receiveShadow = true
    return mesh
}
