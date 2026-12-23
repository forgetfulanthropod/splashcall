import * as THREE from 'three'

export type SpiritTarget = {
    x: number
    y?: number
    z: number
    kind?: string
}

export type VfxSystem = {
    triggerGaleLift: (x: number, y: number, z: number) => void
    triggerSpinSlash: (x: number, y: number, z: number, radius?: number) => void
    triggerAegisWard: (followTarget: THREE.Object3D | null, x: number, y: number, z: number, duration?: number) => void
    flashAegisHit: () => void
    triggerSpiritPulse: (x: number, y: number, z: number, targets?: SpiritTarget[], maxRadius?: number) => void
    triggerHitBurst: (x: number, y: number, z: number, opts?: { crit?: boolean, color?: string }) => void
    triggerDizzyStars: (followTarget: THREE.Object3D | null, x: number, y: number, z: number, duration?: number) => void
    triggerTelegraphRing: (x: number, y: number, z: number, radius?: number, duration?: number) => void
    triggerDefeatPop: (x: number, y: number, z: number) => void
    spawnGlideRibbons: (x: number, y: number, z: number, dirX: number, dirZ: number) => void
    tick: (dt: number) => void
    dispose: () => void
}

type HeightAt = (x: number, z: number) => number

type Slot = {
    active: boolean
    age: number
    life: number
    x: number
    y: number
    z: number
}

const GALE_LIFE = 0.9
const SPIN_LIFE = 0.5
const PULSE_LIFE = 4
const HIT_LIFE = 0.38
const POP_LIFE = 0.55
const RIBBON_LIFE = 0.42
const STAR_COUNT = 5
const MOTE_COUNT = 18
const SPARK_COUNT = 14
const GLIDE_POOL = 10
const HIT_POOL = 4
const POP_POOL = 3
const RING_SEGS = 48
const BEACON_POOL = 12

const dummy = new THREE.Object3D()
const scratchColor = new THREE.Color()
const scratchVec = new THREE.Vector3()

function lin(hex: string): THREE.Color {
    return new THREE.Color(hex).convertSRGBToLinear()
}

function fadeMat(hex: string, opacity: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
        color: lin(hex),
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
    })
}

function markMesh(mesh: THREE.Object3D): void {
    mesh.castShadow = false
    mesh.frustumCulled = false
    const asMesh = mesh as THREE.Mesh
    if (asMesh.isMesh === true) asMesh.receiveShadow = false
}

function prefersReduceMotion(): boolean {
    if (typeof window === 'undefined' || window.matchMedia == null) return false
    try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    } catch (_err) {
        return false
    }
}

function clamp01(value: number): number {
    if (value < 0) return 0
    if (value > 1) return 1
    return value
}

function easeOut(t: number): number {
    const u = 1 - clamp01(t)
    return 1 - u * u
}

function setOpacity(mat: THREE.Material, opacity: number): void {
    const basic = mat as THREE.MeshBasicMaterial
    if (basic.opacity == null) return
    basic.opacity = opacity
    basic.transparent = true
}

/** Real extruded 5-point cartoon star. Shared by dizzy stars and UI lock-on. */
export function makeStarGeometry(): THREE.BufferGeometry {
    const shape = new THREE.Shape()
    const spikes = 5
    const outer = 0.13
    const inner = 0.052
    for (let i = 0; i < spikes * 2; i++) {
        const radius = i % 2 === 0 ? outer : inner
        const angle = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2
        const x = Math.cos(angle) * radius
        const y = Math.sin(angle) * radius
        if (i === 0) shape.moveTo(x, y)
        else shape.lineTo(x, y)
    }
    shape.closePath()
    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.028,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.006,
        bevelSegments: 1,
    })
    geo.center()
    geo.computeVertexNormals()
    return geo
}

function chevronShape(): THREE.Shape {
    const shape = new THREE.Shape()
    shape.moveTo(0, -0.16)
    shape.lineTo(0.15, 0.1)
    shape.lineTo(0.07, 0.1)
    shape.lineTo(0, -0.02)
    shape.lineTo(-0.07, 0.1)
    shape.lineTo(-0.15, 0.1)
    shape.closePath()
    return shape
}

/** Glowing golden Z-target lock-on chevron. Hover this over a locked foe. */
export function makeLockChevron(color?: string): THREE.Group {
    const hex = color == null || color.length === 0 ? '#f6d56a' : color
    const group = new THREE.Group()
    group.name = 'lock-chevron'
    const fill = new THREE.Mesh(
        new THREE.ExtrudeGeometry(chevronShape(), { depth: 0.03, bevelEnabled: false }),
        new THREE.MeshBasicMaterial({
            color: lin(hex),
            transparent: true,
            opacity: 0.94,
            depthWrite: false,
            side: THREE.DoubleSide,
        })
    )
    fill.rotation.x = Math.PI
    fill.position.z = -0.015
    const glow = new THREE.Mesh(
        new THREE.RingGeometry(0.16, 0.2, 16),
        fadeMat('#fff4c4', 0.45)
    )
    glow.rotation.x = Math.PI / 2
    glow.position.y = 0.02
    group.add(fill, glow)
    group.traverse((obj) => markMesh(obj))
    return group
}

function helixRibbonGeometry(radius: number, height: number, turns: number, width: number, phase: number): THREE.BufferGeometry {
    const steps = 36
    const positions: number[] = []
    const indices: number[] = []
    for (let i = 0; i <= steps; i++) {
        const t = i / steps
        const ang = phase + t * turns * Math.PI * 2
        const y = t * height
        const cx = Math.cos(ang) * radius
        const cz = Math.sin(ang) * radius
        const nx = Math.cos(ang)
        const nz = Math.sin(ang)
        positions.push(cx - nx * width, y, cz - nz * width)
        positions.push(cx + nx * width, y, cz + nz * width)
        if (i < steps) {
            const a = i * 2
            indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
        }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    return geo
}

function leafGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
        0, 0.07, 0,
        -0.035, 0, 0.01,
        0, -0.06, 0,
        0, 0.07, 0,
        0, -0.06, 0,
        0.035, 0, -0.01,
    ], 3))
    geo.computeVertexNormals()
    return geo
}

function triangleSparkGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
        0, 0.07, 0,
        -0.05, -0.04, 0,
        0.05, -0.04, 0,
    ], 3))
    geo.computeVertexNormals()
    return geo
}

function terrainRingGeometry(): THREE.BufferGeometry {
    const positions = new Float32Array(RING_SEGS * 2 * 3)
    const indices: number[] = []
    for (let i = 0; i < RING_SEGS; i++) {
        const a = i * 2
        const b = ((i + 1) % RING_SEGS) * 2
        indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setIndex(indices)
    return geo
}

function writeTerrainRing(
    geo: THREE.BufferGeometry,
    cx: number,
    cz: number,
    radius: number,
    width: number,
    fallbackY: number,
    heightAt: HeightAt | undefined
): void {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    const inner = Math.max(0.05, radius - width)
    const outer = radius + width
    for (let i = 0; i < RING_SEGS; i++) {
        const ang = (i / RING_SEGS) * Math.PI * 2
        const c = Math.cos(ang)
        const s = Math.sin(ang)
        const ix = cx + c * inner
        const iz = cz + s * inner
        const ox = cx + c * outer
        const oz = cz + s * outer
        const iy = (heightAt == null ? fallbackY : heightAt(ix, iz)) + 0.08
        const oy = (heightAt == null ? fallbackY : heightAt(ox, oz)) + 0.08
        pos.setXYZ(i * 2, ix, iy, iz)
        pos.setXYZ(i * 2 + 1, ox, oy, oz)
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
}

function beaconTint(kind: string | undefined): string {
    if (kind === 'chest') return '#f6d56a'
    if (kind === 'shrine') return '#9ae6b4'
    if (kind === 'gem') return '#7ee0ea'
    if (kind === 'foe') return '#f6ad55'
    return '#e9d5ff'
}

function makeSlot(): Slot {
    return { active: false, age: 0, life: 0, x: 0, y: 0, z: 0 }
}

function claim(slots: Slot[]): Slot {
    for (let i = 0; i < slots.length; i++) {
        if (!slots[i].active) return slots[i]
    }
    let oldest = slots[0]
    for (let i = 1; i < slots.length; i++) {
        if (slots[i].age > oldest.age) oldest = slots[i]
    }
    return oldest
}

export function createVfxSystem(scene: THREE.Scene, heightAt?: HeightAt): VfxSystem {
    const root = new THREE.Group()
    root.name = 'ow-vfx'
    scene.add(root)

    const reduceMotion = prefersReduceMotion()
    const motion = reduceMotion ? 0.35 : 1

    const galeRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.82, 28), fadeMat('#4fd1c5', 0.0))
    galeRing.rotation.x = -Math.PI / 2
    galeRing.visible = false
    const galeHelixA = new THREE.Mesh(helixRibbonGeometry(0.78, 10, 2.4, 0.13, 0), fadeMat('#4fd1c5', 0.0))
    const galeHelixB = new THREE.Mesh(helixRibbonGeometry(0.78, 10, 2.4, 0.13, Math.PI), fadeMat('#e6fffa', 0.0))
    galeHelixA.visible = false
    galeHelixB.visible = false
    const galeMotes = new THREE.InstancedMesh(leafGeometry(), fadeMat('#e6fffa', 0.85), MOTE_COUNT)
    galeMotes.visible = false
    galeMotes.frustumCulled = false
    const gale = makeSlot()
    root.add(galeRing, galeHelixA, galeHelixB, galeMotes)

    const spinFlash = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), fadeMat('#fff5d6', 0.0))
    const spinArc = new THREE.Mesh(new THREE.TorusGeometry(1, 0.11, 6, 28, Math.PI * 1.65), fadeMat('#f6ad55', 0.0))
    spinArc.rotation.x = Math.PI / 2
    const spinSparks = new THREE.InstancedMesh(triangleSparkGeometry(), fadeMat('#fff5d6', 0.9), SPARK_COUNT)
    spinSparks.frustumCulled = false
    spinFlash.visible = false
    spinArc.visible = false
    spinSparks.visible = false
    const spin = makeSlot()
    let spinRadius = 3.6
    root.add(spinFlash, spinArc, spinSparks)

    const aegisFill = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.45, 1),
        new THREE.MeshBasicMaterial({
            color: lin('#63b3ed'),
            transparent: true,
            opacity: 0.0,
            depthWrite: false,
            side: THREE.DoubleSide,
        })
    )
    const aegisWire = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.47, 1),
        new THREE.MeshBasicMaterial({
            color: lin('#bee3f8'),
            transparent: true,
            opacity: 0.0,
            wireframe: true,
            depthWrite: false,
        })
    )
    const aegisRipple = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.38, 24), fadeMat('#bee3f8', 0.0))
    aegisRipple.rotation.x = -Math.PI / 2
    aegisFill.visible = false
    aegisWire.visible = false
    aegisRipple.visible = false
    const aegis = makeSlot()
    let aegisFollow: THREE.Object3D | null = null
    let aegisFlash = 0
    let aegisPulse = 0
    root.add(aegisFill, aegisWire, aegisRipple)

    const pulseRingGeo = terrainRingGeometry()
    const pulseRing = new THREE.Mesh(pulseRingGeo, fadeMat('#d6bcfa', 0.0))
    pulseRing.visible = false
    const pulse = makeSlot()
    let pulseMax = 42
    const beacons: THREE.Group[] = []
    const beaconLife: number[] = []
    for (let i = 0; i < BEACON_POOL; i++) {
        const group = new THREE.Group()
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 3.4, 6, 1, true), fadeMat('#d6bcfa', 0.0))
        pillar.position.y = 1.7
        const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), fadeMat('#f7e8ff', 0.0))
        diamond.position.y = 3.55
        group.add(pillar, diamond)
        group.visible = false
        group.traverse((obj) => markMesh(obj))
        beacons.push(group)
        beaconLife.push(0)
        root.add(group)
    }
    root.add(pulseRing)

    const hitSlots: Slot[] = []
    const hitFlash: THREE.Mesh[] = []
    const hitSparks: THREE.InstancedMesh[] = []
    const hitDust: THREE.Mesh[] = []
    for (let i = 0; i < HIT_POOL; i++) {
        hitSlots.push(makeSlot())
        const flash = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), fadeMat('#ffffff', 0.0))
        const sparks = new THREE.InstancedMesh(triangleSparkGeometry(), fadeMat('#f6ad55', 0.9), 10)
        sparks.frustumCulled = false
        const dust = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5), fadeMat('#e8d2b0', 0.0))
        flash.visible = false
        sparks.visible = false
        dust.visible = false
        hitFlash.push(flash)
        hitSparks.push(sparks)
        hitDust.push(dust)
        root.add(flash, sparks, dust)
    }

    const starGeo = makeStarGeometry()
    const starMat = new THREE.MeshBasicMaterial({
        color: lin('#f6d56a'),
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
    })
    const stars: THREE.Mesh[] = []
    for (let i = 0; i < STAR_COUNT; i++) {
        const star = new THREE.Mesh(starGeo, starMat)
        star.visible = false
        markMesh(star)
        stars.push(star)
        root.add(star)
    }
    const dizzy = makeSlot()
    let dizzyFollow: THREE.Object3D | null = null

    const telegraph = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.0, 28), fadeMat('#f6ad55', 0.0))
    telegraph.rotation.x = -Math.PI / 2
    telegraph.visible = false
    const telegraphSlot = makeSlot()
    let telegraphRadius = 1.6
    root.add(telegraph)

    const popSlots: Slot[] = []
    const popPuffs: THREE.Mesh[] = []
    const popBits: THREE.InstancedMesh[] = []
    for (let i = 0; i < POP_POOL; i++) {
        popSlots.push(makeSlot())
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 6), fadeMat('#fff5d6', 0.0))
        const bits = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.06, 0), fadeMat('#f6d56a', 0.92), 8)
        bits.frustumCulled = false
        puff.visible = false
        bits.visible = false
        popPuffs.push(puff)
        popBits.push(bits)
        root.add(puff, bits)
    }

    const glideSlots: Slot[] = []
    const glideMeshes: THREE.Mesh[] = []
    for (let i = 0; i < GLIDE_POOL; i++) {
        glideSlots.push(makeSlot())
        const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.08), fadeMat(i % 2 === 0 ? '#e6fffa' : '#4fd1c5', 0.0))
        ribbon.visible = false
        glideMeshes.push(ribbon)
        root.add(ribbon)
    }

    root.traverse((obj) => markMesh(obj))

    function groundY(x: number, y: number, z: number): number {
        if (heightAt == null) return y
        const sampled = heightAt(x, z)
        return Number.isFinite(sampled) ? sampled : y
    }

    function placeFollow(slot: Slot, follow: THREE.Object3D | null): void {
        if (follow == null) return
        follow.getWorldPosition(scratchVec)
        slot.x = scratchVec.x
        slot.y = scratchVec.y
        slot.z = scratchVec.z
    }

    function hideGale(): void {
        gale.active = false
        galeRing.visible = false
        galeHelixA.visible = false
        galeHelixB.visible = false
        galeMotes.visible = false
    }

    function hideSpin(): void {
        spin.active = false
        spinFlash.visible = false
        spinArc.visible = false
        spinSparks.visible = false
    }

    function hideAegis(): void {
        aegis.active = false
        aegisFollow = null
        aegisFill.visible = false
        aegisWire.visible = false
        aegisRipple.visible = false
        aegisFlash = 0
        aegisPulse = 0
    }

    function hidePulse(): void {
        pulse.active = false
        pulseRing.visible = false
        for (let i = 0; i < beacons.length; i++) {
            beacons[i].visible = false
            beaconLife[i] = 0
        }
    }

    function tickGale(dt: number): void {
        if (!gale.active) return
        gale.age += dt
        const t = gale.age / GALE_LIFE
        if (t >= 1) {
            hideGale()
            return
        }
        const rise = easeOut(t)
        const fade = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3
        const ringScale = 1.35 - t * 0.85
        galeRing.visible = true
        galeRing.position.set(gale.x, groundY(gale.x, gale.y, gale.z) + 0.05, gale.z)
        galeRing.scale.setScalar(Math.max(0.2, ringScale))
        setOpacity(galeRing.material as THREE.Material, 0.72 * fade)
        galeHelixA.visible = true
        galeHelixB.visible = true
        galeHelixA.position.set(gale.x, gale.y, gale.z)
        galeHelixB.position.set(gale.x, gale.y, gale.z)
        galeHelixA.rotation.y = gale.age * 3.4 * motion
        galeHelixB.rotation.y = -gale.age * 3.1 * motion
        galeHelixA.scale.set(1, Math.max(0.08, rise), 1)
        galeHelixB.scale.set(1, Math.max(0.08, rise), 1)
        setOpacity(galeHelixA.material as THREE.Material, 0.88 * fade)
        setOpacity(galeHelixB.material as THREE.Material, 0.78 * fade)
        galeMotes.visible = true
        galeMotes.position.set(gale.x, gale.y, gale.z)
        for (let i = 0; i < MOTE_COUNT; i++) {
            const ang = i * 0.7 + gale.age * 4.2 * motion
            const rad = 0.35 + (i % 5) * 0.12
            dummy.position.set(Math.cos(ang) * rad, rise * (2.2 + (i % 6) * 1.15), Math.sin(ang) * rad)
            dummy.rotation.set(gale.age * 2 + i, ang, 0.4)
            dummy.scale.setScalar(0.7 + (i % 3) * 0.15)
            dummy.updateMatrix()
            galeMotes.setMatrixAt(i, dummy.matrix)
        }
        galeMotes.instanceMatrix.needsUpdate = true
        setOpacity(galeMotes.material as THREE.Material, 0.8 * fade)
    }

    function tickSpin(dt: number): void {
        if (!spin.active) return
        spin.age += dt
        const t = spin.age / SPIN_LIFE
        if (t >= 1) {
            hideSpin()
            return
        }
        const fade = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35
        spinFlash.visible = t < 0.18
        spinFlash.position.set(spin.x, spin.y + 0.9, spin.z)
        spinFlash.scale.setScalar(0.6 + t * 2.2)
        setOpacity(spinFlash.material as THREE.Material, (1 - t / 0.18) * 0.9)
        spinArc.visible = true
        spinArc.position.set(spin.x, spin.y + 0.85, spin.z)
        const sweep = 0.45 + easeOut(t) * spinRadius
        spinArc.scale.setScalar(sweep)
        spinArc.rotation.z = spin.age * 14 * motion
        setOpacity(spinArc.material as THREE.Material, 0.88 * fade)
        spinSparks.visible = true
        spinSparks.position.set(spin.x, spin.y + 0.85, spin.z)
        for (let i = 0; i < SPARK_COUNT; i++) {
            const ang = spin.age * 12 * motion + i * (Math.PI * 2 / SPARK_COUNT)
            const rad = sweep * (0.72 + (i % 3) * 0.08)
            dummy.position.set(Math.cos(ang) * rad, Math.sin(i + spin.age * 8) * 0.12, Math.sin(ang) * rad)
            dummy.rotation.set(0.4, ang, spin.age * 6)
            dummy.scale.setScalar(0.8)
            dummy.updateMatrix()
            spinSparks.setMatrixAt(i, dummy.matrix)
        }
        spinSparks.instanceMatrix.needsUpdate = true
        setOpacity(spinSparks.material as THREE.Material, 0.9 * fade)
    }

    function tickAegis(dt: number): void {
        if (!aegis.active) return
        aegis.age += dt
        if (aegis.age >= aegis.life) {
            hideAegis()
            return
        }
        placeFollow(aegis, aegisFollow)
        const fadeIn = clamp01(aegis.age / 0.18)
        const fadeOut = aegis.life - aegis.age < 0.35 ? (aegis.life - aegis.age) / 0.35 : 1
        const fade = fadeIn * fadeOut
        if (aegisFlash > 0) aegisFlash = Math.max(0, aegisFlash - dt)
        if (aegisPulse > 0) aegisPulse = Math.max(0, aegisPulse - dt)
        const flash = aegisFlash > 0 ? aegisFlash / 0.22 : 0
        const boing = aegisPulse > 0 ? 1 + Math.sin((1 - aegisPulse / 0.28) * Math.PI) * 0.12 : 1
        const breath = reduceMotion ? 1 : 1 + Math.sin(aegis.age * 2.2) * 0.015
        aegisFill.visible = true
        aegisWire.visible = true
        aegisFill.position.set(aegis.x, aegis.y + 0.95, aegis.z)
        aegisWire.position.copy(aegisFill.position)
        aegisFill.scale.setScalar(boing * breath)
        aegisWire.scale.setScalar(boing * breath)
        aegisWire.rotation.y = aegis.age * 0.35 * motion
        const fillMat = aegisFill.material as THREE.MeshBasicMaterial
        const wireMat = aegisWire.material as THREE.MeshBasicMaterial
        scratchColor.copy(lin(flash > 0 ? '#bee3f8' : '#63b3ed'))
        fillMat.color.copy(scratchColor)
        fillMat.opacity = (0.18 + flash * 0.38) * fade
        wireMat.opacity = (0.72 + flash * 0.25) * fade
        if (aegisPulse > 0) {
            aegisRipple.visible = true
            const grow = 1.2 + (1 - aegisPulse / 0.28) * 1.1
            aegisRipple.position.set(aegis.x, groundY(aegis.x, aegis.y, aegis.z) + 0.06, aegis.z)
            aegisRipple.scale.setScalar(grow)
            setOpacity(aegisRipple.material as THREE.Material, aegisPulse / 0.28 * 0.7)
        } else {
            aegisRipple.visible = false
        }
    }

    function tickPulse(dt: number): void {
        if (!pulse.active) return
        pulse.age += dt
        if (pulse.age >= PULSE_LIFE) {
            hidePulse()
            return
        }
        const t = pulse.age / PULSE_LIFE
        const radius = 1.2 + easeOut(Math.min(1, pulse.age / 1.6)) * pulseMax
        const fade = t < 0.75 ? 0.85 : 0.85 * (1 - (t - 0.75) / 0.25)
        pulseRing.visible = true
        writeTerrainRing(pulseRingGeo, pulse.x, pulse.z, radius, 0.55, pulse.y, heightAt)
        setOpacity(pulseRing.material as THREE.Material, fade)
        for (let i = 0; i < beacons.length; i++) {
            if (beaconLife[i] <= 0) continue
            beaconLife[i] -= dt
            const group = beacons[i]
            if (beaconLife[i] <= 0) {
                group.visible = false
                continue
            }
            const bob = reduceMotion ? 0 : Math.sin(pulse.age * 3 + i) * 0.08
            group.position.y += 0
            group.children[1].position.y = 3.55 + bob
            const opacity = Math.min(1, beaconLife[i] / 0.4) * 0.8
            setOpacity((group.children[0] as THREE.Mesh).material as THREE.Material, opacity * 0.55)
            setOpacity((group.children[1] as THREE.Mesh).material as THREE.Material, opacity)
        }
    }

    function tickHits(dt: number): void {
        for (let i = 0; i < HIT_POOL; i++) {
            const slot = hitSlots[i]
            if (!slot.active) continue
            slot.age += dt
            const t = slot.age / HIT_LIFE
            if (t >= 1) {
                slot.active = false
                hitFlash[i].visible = false
                hitSparks[i].visible = false
                hitDust[i].visible = false
                continue
            }
            const fade = 1 - t
            hitFlash[i].visible = true
            hitSparks[i].visible = true
            hitDust[i].visible = true
            hitFlash[i].position.set(slot.x, slot.y, slot.z)
            hitFlash[i].scale.setScalar(0.5 + t * 1.8)
            setOpacity(hitFlash[i].material as THREE.Material, fade * 0.95)
            hitDust[i].position.set(slot.x, slot.y - 0.1 + t * 0.2, slot.z)
            hitDust[i].scale.setScalar(0.7 + t * 1.6)
            setOpacity(hitDust[i].material as THREE.Material, fade * 0.45)
            hitSparks[i].position.set(slot.x, slot.y, slot.z)
            for (let s = 0; s < 10; s++) {
                const ang = s * 0.63
                const dist = t * (0.55 + (s % 3) * 0.18)
                dummy.position.set(Math.cos(ang) * dist, t * 0.45 - t * t * 0.3, Math.sin(ang) * dist)
                dummy.rotation.set(t * 4, ang, 0)
                dummy.scale.setScalar(1 - t * 0.4)
                dummy.updateMatrix()
                hitSparks[i].setMatrixAt(s, dummy.matrix)
            }
            hitSparks[i].instanceMatrix.needsUpdate = true
            setOpacity(hitSparks[i].material as THREE.Material, fade)
        }
    }

    function tickDizzy(dt: number): void {
        if (!dizzy.active) return
        dizzy.age += dt
        if (dizzy.age >= dizzy.life) {
            dizzy.active = false
            dizzyFollow = null
            for (let i = 0; i < stars.length; i++) stars[i].visible = false
            return
        }
        placeFollow(dizzy, dizzyFollow)
        const fade = dizzy.life - dizzy.age < 0.25 ? (dizzy.life - dizzy.age) / 0.25 : 1
        starMat.opacity = 0.95 * fade
        for (let i = 0; i < stars.length; i++) {
            const ang = dizzy.age * 3.2 * motion + i * (Math.PI * 2 / STAR_COUNT)
            stars[i].visible = true
            stars[i].position.set(
                dizzy.x + Math.cos(ang) * 0.38,
                dizzy.y + 1.55 + Math.sin(dizzy.age * 4 + i) * 0.05,
                dizzy.z + Math.sin(ang) * 0.38
            )
            stars[i].rotation.y = ang
            stars[i].rotation.z = Math.sin(dizzy.age * 5 + i) * 0.3
        }
    }

    function tickTelegraph(dt: number): void {
        if (!telegraphSlot.active) return
        telegraphSlot.age += dt
        const t = telegraphSlot.age / telegraphSlot.life
        if (t >= 1) {
            telegraphSlot.active = false
            telegraph.visible = false
            return
        }
        const pulseAmt = reduceMotion ? 0.7 : 0.55 + Math.sin(telegraphSlot.age * 10) * 0.2
        telegraph.visible = true
        telegraph.position.set(
            telegraphSlot.x,
            groundY(telegraphSlot.x, telegraphSlot.y, telegraphSlot.z) + 0.05,
            telegraphSlot.z
        )
        telegraph.scale.setScalar(telegraphRadius * (0.92 + t * 0.12))
        setOpacity(telegraph.material as THREE.Material, pulseAmt * (1 - t * 0.25))
    }

    function tickPops(dt: number): void {
        for (let i = 0; i < POP_POOL; i++) {
            const slot = popSlots[i]
            if (!slot.active) continue
            slot.age += dt
            const t = slot.age / POP_LIFE
            if (t >= 1) {
                slot.active = false
                popPuffs[i].visible = false
                popBits[i].visible = false
                continue
            }
            const fade = 1 - t
            popPuffs[i].visible = true
            popBits[i].visible = true
            popPuffs[i].position.set(slot.x, slot.y + t * 0.35, slot.z)
            popPuffs[i].scale.setScalar(0.6 + t * 1.8)
            setOpacity(popPuffs[i].material as THREE.Material, fade * 0.7)
            popBits[i].position.set(slot.x, slot.y, slot.z)
            for (let s = 0; s < 8; s++) {
                const ang = s * 0.8
                const dist = t * 0.7
                dummy.position.set(Math.cos(ang) * dist, t * 0.9 - t * t * 1.1, Math.sin(ang) * dist)
                dummy.rotation.set(t * 5, ang, 0)
                dummy.scale.setScalar(1)
                dummy.updateMatrix()
                popBits[i].setMatrixAt(s, dummy.matrix)
            }
            popBits[i].instanceMatrix.needsUpdate = true
            setOpacity(popBits[i].material as THREE.Material, fade)
        }
    }

    function tickGlide(dt: number): void {
        for (let i = 0; i < GLIDE_POOL; i++) {
            const slot = glideSlots[i]
            if (!slot.active) continue
            slot.age += dt
            const t = slot.age / RIBBON_LIFE
            if (t >= 1) {
                slot.active = false
                glideMeshes[i].visible = false
                continue
            }
            glideMeshes[i].visible = true
            glideMeshes[i].position.set(slot.x, slot.y, slot.z)
            glideMeshes[i].scale.set(1 + t * 0.4, 1, 1)
            setOpacity(glideMeshes[i].material as THREE.Material, (1 - t) * 0.45)
        }
    }

    const api: VfxSystem = {
        triggerGaleLift(x: number, y: number, z: number): void {
            gale.active = true
            gale.age = 0
            gale.life = GALE_LIFE
            gale.x = x
            gale.y = y
            gale.z = z
        },
        triggerSpinSlash(x: number, y: number, z: number, radius?: number): void {
            spin.active = true
            spin.age = 0
            spin.life = SPIN_LIFE
            spin.x = x
            spin.y = y
            spin.z = z
            spinRadius = radius == null || radius <= 0 ? 3.6 : radius
        },
        triggerAegisWard(followTarget: THREE.Object3D | null, x: number, y: number, z: number, duration?: number): void {
            aegis.active = true
            aegis.age = 0
            aegis.life = duration == null || duration <= 0 ? 4 : duration
            aegis.x = x
            aegis.y = y
            aegis.z = z
            aegisFollow = followTarget
            aegisFlash = 0
            aegisPulse = 0
        },
        flashAegisHit(): void {
            if (!aegis.active) return
            aegisFlash = 0.22
            aegisPulse = 0.28
        },
        triggerSpiritPulse(x: number, y: number, z: number, targets?: SpiritTarget[], maxRadius?: number): void {
            pulse.active = true
            pulse.age = 0
            pulse.life = PULSE_LIFE
            pulse.x = x
            pulse.y = y
            pulse.z = z
            pulseMax = maxRadius == null || maxRadius <= 0 ? 42 : maxRadius
            for (let i = 0; i < beacons.length; i++) {
                beacons[i].visible = false
                beaconLife[i] = 0
            }
            if (targets == null) return
            const count = Math.min(BEACON_POOL, targets.length)
            for (let i = 0; i < count; i++) {
                const target = targets[i]
                const ty = target.y == null ? groundY(target.x, y, target.z) : target.y
                const group = beacons[i]
                group.visible = true
                group.position.set(target.x, ty, target.z)
                beaconLife[i] = PULSE_LIFE
                const tint = beaconTint(target.kind)
                const pillar = group.children[0] as THREE.Mesh
                const diamond = group.children[1] as THREE.Mesh
                ;(pillar.material as THREE.MeshBasicMaterial).color.copy(lin(tint))
                ;(diamond.material as THREE.MeshBasicMaterial).color.copy(lin('#f7e8ff'))
            }
        },
        triggerHitBurst(x: number, y: number, z: number, opts?: { crit?: boolean, color?: string }): void {
            const slot = claim(hitSlots)
            const index = hitSlots.indexOf(slot)
            slot.active = true
            slot.age = 0
            slot.life = HIT_LIFE
            slot.x = x
            slot.y = y
            slot.z = z
            const sparkHex = opts != null && opts.color != null ? opts.color : (opts != null && opts.crit === true ? '#fff5d6' : '#f6ad55')
            ;(hitSparks[index].material as THREE.MeshBasicMaterial).color.copy(lin(sparkHex))
            const scale = opts != null && opts.crit === true ? 1.25 : 1
            hitFlash[index].scale.setScalar(scale)
        },
        triggerDizzyStars(followTarget: THREE.Object3D | null, x: number, y: number, z: number, duration?: number): void {
            dizzy.active = true
            dizzy.age = 0
            dizzy.life = duration == null || duration <= 0 ? 1.6 : duration
            dizzy.x = x
            dizzy.y = y
            dizzy.z = z
            dizzyFollow = followTarget
        },
        triggerTelegraphRing(x: number, y: number, z: number, radius?: number, duration?: number): void {
            telegraphSlot.active = true
            telegraphSlot.age = 0
            telegraphSlot.life = duration == null || duration <= 0 ? 0.65 : duration
            telegraphSlot.x = x
            telegraphSlot.y = y
            telegraphSlot.z = z
            telegraphRadius = radius == null || radius <= 0 ? 1.6 : radius
        },
        triggerDefeatPop(x: number, y: number, z: number): void {
            const slot = claim(popSlots)
            slot.active = true
            slot.age = 0
            slot.life = POP_LIFE
            slot.x = x
            slot.y = y
            slot.z = z
        },
        spawnGlideRibbons(x: number, y: number, z: number, dirX: number, dirZ: number): void {
            const slot = claim(glideSlots)
            const index = glideSlots.indexOf(slot)
            slot.active = true
            slot.age = 0
            slot.life = RIBBON_LIFE
            const len = Math.hypot(dirX, dirZ)
            const nx = len < 0.001 ? 0 : dirX / len
            const nz = len < 0.001 ? 1 : dirZ / len
            slot.x = x - nx * 0.4
            slot.y = y
            slot.z = z - nz * 0.4
            glideMeshes[index].rotation.set(0.15, Math.atan2(nx, nz), 0.08)
        },
        tick(dt: number): void {
            const step = dt < 0 ? 0 : dt > 0.08 ? 0.08 : dt
            tickGale(step)
            tickSpin(step)
            tickAegis(step)
            tickPulse(step)
            tickHits(step)
            tickDizzy(step)
            tickTelegraph(step)
            tickPops(step)
            tickGlide(step)
        },
        dispose(): void {
            hideGale()
            hideSpin()
            hideAegis()
            hidePulse()
            dizzy.active = false
            telegraphSlot.active = false
            if (root.parent != null) root.parent.remove(root)
            root.traverse((obj) => {
                const mesh = obj as THREE.Mesh
                if (mesh.isMesh !== true) return
                if (mesh.geometry != null) mesh.geometry.dispose()
                const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
                for (let i = 0; i < list.length; i++) {
                    if (list[i] != null) list[i].dispose()
                }
            })
            starGeo.dispose()
            starMat.dispose()
        },
    }
    return api
}
