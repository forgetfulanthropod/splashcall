import * as THREE from 'three'
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils'
import { BiomeKind } from './art'
import { LOOK_X, LOOK_Z, WEENIE_POI_M } from './constants'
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
        0, 0, 0.28, -0.48, 0.06, -0.02, 0, 0.02, -0.18,
        0, 0, 0.28, 0, 0.02, -0.18, 0.48, 0.06, -0.02,
        0, 0, 0.28, 0, -0.03, -0.24, 0, 0.045, -0.02,
    ], 3))
    geo.computeVertexNormals()
    return geo
}

function butterflyGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
        0, 0, 0.04, -0.11, 0.01, 0.05, -0.08, 0, -0.05,
        0, 0, 0.04, 0.08, 0, -0.05, 0.11, 0.01, 0.05,
        0, 0, -0.01, -0.07, 0.008, -0.02, -0.05, 0, -0.08,
        0, 0, -0.01, 0.05, 0, -0.08, 0.07, 0.008, -0.02,
    ], 3))
    geo.computeVertexNormals()
    return geo
}

function ribbonGeometry(): THREE.BufferGeometry {
    return new THREE.PlaneGeometry(1.8, 0.08, 6, 1)
}

function birdTint(biome: BiomeKind): string {
    if (biome === 'beach' || biome === 'coast') return '#f4f0e6'
    if (biome === 'frost') return '#e8eef4'
    if (biome === 'ember') return '#4a3a38'
    if (biome === 'dunes' || biome === 'bazaar') return '#c4a06a'
    return '#3d4a3a'
}

function flockCenter(biome: BiomeKind): { x: number, z: number, y: number } {
    const along = biome === 'village' ? 28 : 52
    return {
        x: LOOK_X * along,
        z: LOOK_Z * along,
        y: biome === 'frost' ? 18 : biome === 'beach' ? 14 : 16,
    }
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
    const flock = flockCenter(biome)
    const landmark = { x: LOOK_X * WEENIE_POI_M, z: LOOK_Z * WEENIE_POI_M }

    const birdCount = 14
    const birdMat = new THREE.MeshStandardMaterial({
        color: lin(birdTint(biome)),
        roughness: 0.82,
        side: THREE.DoubleSide,
    })
    const birds = new THREE.InstancedMesh(birdGeometry(), birdMat, birdCount)
    birds.frustumCulled = false
    birds.castShadow = false
    birds.name = 'wildlife-birds'
    const birdPhase = new Float32Array(birdCount)
    const birdRad = new Float32Array(birdCount)
    const birdH = new Float32Array(birdCount)
    const birdHome = new Float32Array(birdCount)
    for (let i = 0; i < birdCount; i++) {
        birdPhase[i] = rand() * Math.PI * 2
        birdRad[i] = 10 + rand() * 12
        birdH[i] = flock.y + rand() * 5
        birdHome[i] = i < 9 ? 0 : 1
    }
    root.add(birds)

    let micro: THREE.InstancedMesh | null = null
    const microPhase: number[] = []
    const microKind = biome === 'frost' ? 'snow'
        : biome === 'ember' ? 'ember'
            : biome === 'dunes' || biome === 'bazaar' ? 'dust'
                : biome === 'beach' || biome === 'coast' ? 'butter'
                    : 'meadow'
    const microCount = microKind === 'snow' ? 28 : microKind === 'meadow' ? 18 : 16
    if (microKind === 'butter' || microKind === 'meadow') {
        const flyMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.62,
            side: THREE.DoubleSide,
            emissive: lin('#f7e8ff'),
            emissiveIntensity: 0.08,
        })
        micro = new THREE.InstancedMesh(butterflyGeometry(), flyMat, microCount)
        micro.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(microCount * 3), 3)
        const colors = ['#f2d56a', '#f2a0c8', '#f7f4ee', '#c9b6f2', '#f08a2c']
        for (let i = 0; i < microCount; i++) {
            microPhase.push(rand() * Math.PI * 2)
            micro.setColorAt(i, lin(colors[i % colors.length]))
        }
        if (micro.instanceColor != null) micro.instanceColor.needsUpdate = true
        micro.name = 'wildlife-butterflies'
    } else {
        const sparkHex = microKind === 'snow' ? '#f4f8fc' : microKind === 'ember' ? '#ffb15a' : '#f0d48a'
        const sparkMat = new THREE.MeshBasicMaterial({
            color: lin(sparkHex),
            transparent: true,
            opacity: microKind === 'snow' ? 0.7 : 0.8,
            depthWrite: false,
        })
        micro = new THREE.InstancedMesh(new THREE.SphereGeometry(microKind === 'snow' ? 0.035 : 0.028, 4, 3), sparkMat, microCount)
        for (let i = 0; i < microCount; i++) microPhase.push(rand() * Math.PI * 2)
        micro.name = microKind === 'snow' ? 'wildlife-snow' : 'wildlife-sparks'
    }
    micro.frustumCulled = false
    micro.castShadow = false
    root.add(micro)

    let fireflies: THREE.InstancedMesh | null = null
    const flyPhase: number[] = []
    if (biome === 'meadow' || biome === 'village' || biome === 'ember' || biome === 'swamp') {
        const flyCount = 14
        const flyMat = new THREE.MeshBasicMaterial({
            color: lin(biome === 'ember' ? '#ffb15a' : '#ffe27a'),
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
        })
        fireflies = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 4, 3), flyMat, flyCount)
        fireflies.frustumCulled = false
        fireflies.castShadow = false
        fireflies.name = 'wildlife-fireflies'
        for (let i = 0; i < flyCount; i++) flyPhase.push(rand() * Math.PI * 2)
        root.add(fireflies)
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
        ribbons.castShadow = false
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
                const homeX = birdHome[i] < 0.5 ? flock.x : landmark.x
                const homeZ = birdHome[i] < 0.5 ? flock.z : landmark.z
                const ang = birdPhase[i] + t * (biome === 'frost' ? 0.12 : 0.18)
                const flap = reduceMotion ? 0.15 : Math.sin(t * (biome === 'frost' ? 5 : 9) + i) * 0.35
                dummy.position.set(
                    homeX + Math.cos(ang) * birdRad[i],
                    birdH[i] + Math.sin(t * 0.7 + i) * 0.4,
                    homeZ + Math.sin(ang) * birdRad[i]
                )
                dummy.rotation.set(0.08, -ang + Math.PI / 2, flap)
                dummy.scale.set(1, 1 + Math.abs(flap) * 0.15, 1)
                dummy.updateMatrix()
                birds.setMatrixAt(i, dummy.matrix)
            }
            birds.instanceMatrix.needsUpdate = true
            if (micro != null) {
                for (let i = 0; i < micro.count; i++) {
                    const ang = microPhase[i] + t * (microKind === 'snow' ? 0.15 : 0.55)
                    const x = Math.cos(ang * 1.3) * (4.5 + (i % 5)) + flock.x * 0.08
                    const z = Math.sin(ang) * (3.8 + (i % 4)) + flock.z * 0.08
                    const ground = heightAt(x, z)
                    if (microKind === 'snow') {
                        dummy.position.set(x, ground + 1.2 + ((t * 0.4 + i) % 3), z)
                        dummy.scale.setScalar(1)
                        dummy.rotation.set(0, ang, 0)
                    } else if (microKind === 'ember' || microKind === 'dust') {
                        dummy.position.set(x, ground + 0.3 + ((t * 0.55 + i * 0.2) % 2.2), z)
                        dummy.scale.setScalar(0.8 + (i % 3) * 0.2)
                        dummy.rotation.set(0, 0, 0)
                    } else {
                        dummy.position.set(x, ground + 0.75 + Math.sin(t * 3 + i) * 0.22, z)
                        dummy.rotation.set(Math.sin(t * 12 + i) * 0.7, ang, 0)
                        dummy.scale.setScalar(1.55)
                    }
                    dummy.updateMatrix()
                    micro.setMatrixAt(i, dummy.matrix)
                }
                micro.instanceMatrix.needsUpdate = true
            }
            if (fireflies != null) {
                for (let i = 0; i < fireflies.count; i++) {
                    const ang = flyPhase[i] + t * 0.4
                    const x = Math.cos(ang) * (3.5 + (i % 4))
                    const z = Math.sin(ang * 1.2) * (3 + (i % 3))
                    dummy.position.set(x, heightAt(x, z) + 0.9 + Math.sin(t * 2.2 + i) * 0.25, z)
                    dummy.scale.setScalar(0.8 + Math.sin(t * 5 + i) * 0.25)
                    dummy.rotation.set(0, 0, 0)
                    dummy.updateMatrix()
                    fireflies.setMatrixAt(i, dummy.matrix)
                }
                fireflies.instanceMatrix.needsUpdate = true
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
    const crystalMesh = new THREE.Mesh(
        crystalGeo == null ? new THREE.OctahedronGeometry(radius, 0) : crystalGeo,
        new THREE.MeshStandardMaterial({
            color: lin('#5ad4de'),
            emissive: lin('#2fc6d6'),
            emissiveIntensity: 0.48,
            roughness: 0.28,
            metalness: 0.12,
        })
    )
    crystalMesh.castShadow = false
    crystalMesh.position.y = -0.26
    const crystal = new THREE.Group()
    crystal.name = 'gem-crystal'
    const ring = makeGemPlinth(radius)
    ring.position.y = -0.52
    ring.castShadow = false
    ring.receiveShadow = true
    ring.name = 'gem-ring'
    const glint = new THREE.Object3D()
    glint.name = 'gem-glint'
    crystalMesh.add(glint)
    crystal.add(crystalMesh)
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
    const carved = lin('#6f6b62')
    const base = new THREE.CylinderGeometry(radius * 2.05, radius * 2.28, 0.11, 12)
    const tier = new THREE.CylinderGeometry(radius * 1.48, radius * 1.78, 0.08, 12)
    tier.translate(0, 0.08, 0)
    const lip = new THREE.CylinderGeometry(radius * 1.22, radius * 1.38, 0.045, 12)
    lip.translate(0, 0.13, 0)
    const skirt = new THREE.CylinderGeometry(radius * 1.15, radius * 1.85, 1.5, 10)
    skirt.translate(0, -0.75 - 0.055, 0)
    const geos = [base, tier, lip, skirt]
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
            let tint = stone
            if (py < -0.08) tint = rad > radius * 1.45 ? moss : carved
            else if (rad > radius * 1.7) tint = moss
            else if (py > 0.08) tint = rim
            colors.push(tint.r, tint.g, tint.b)
        }
        if (flat !== geos[g]) flat.dispose()
        geos[g].dispose()
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    // world.ts lays gem-ring onto the slope with rotation.x = PI/2 (torus convention).
    // Bake the opposite tilt so the plinth and the -1.5 m skirt sit on the ground.
    geo.rotateX(-Math.PI / 2)
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.03,
    }))
    mesh.castShadow = false
    mesh.receiveShadow = true
    return mesh
}
