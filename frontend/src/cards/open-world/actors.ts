import * as THREE from 'three'
import { Accessory, WeaponSpec } from './spec'
import { makeLockChevron as makeVfxLockChevron } from './vfx'

export { makeLockChevron } from './vfx'

export type WildFoeKind = 'moss-slime' | 'ember-slime' | 'frost-slime' | 'ruin-construct' | 'dune-beetle' | 'training-golem'

export function findBone(root: THREE.Object3D, name: string): THREE.Object3D | null {
    const found = root.getObjectByName(name)
    return found == null ? null : found
}

export function accessoryBone(kind: Accessory): string {
    if (kind === 'cape' || kind === 'scarf' || kind === 'pack') return 'spine_03'
    return 'Head'
}

function punchy(hex: string): THREE.Color {
    const color = new THREE.Color(hex)
    const lum = color.r * 0.299 + color.g * 0.587 + color.b * 0.114
    if (lum > 0.75) color.multiplyScalar(0.48)
    return color
}

function litMaterial(hex: string, metalness: number): THREE.MeshStandardMaterial {
    const color = punchy(hex).convertSRGBToLinear()
    return new THREE.MeshStandardMaterial({
        color,
        emissive: color.clone().multiplyScalar(0.28),
        emissiveIntensity: 0.45,
        roughness: 0.4,
        metalness,
    })
}

/**
 * The shipped mannequin only has idle, walk, run, and jump.
 * Weapons are a small solid mesh parented to the hand, and the swing is procedural.
 */
export function makeWeapon(weapon: WeaponSpec): THREE.Group {
    const mat = litMaterial(weapon.color, 0.35)
    const grip = litMaterial('#6b4a2e', 0.05)
    const group = new THREE.Group()
    group.name = 'weapon'
    if (weapon.type === 'staff') {
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.85, 8), grip)
        shaft.rotation.x = Math.PI / 2
        shaft.position.z = 0.4
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mat)
        orb.position.z = 0.86
        group.add(shaft, orb)
    } else if (weapon.type === 'bow') {
        const wood = litMaterial('#8a5a32', 0.08)
        const limb = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 8, 18, Math.PI), wood)
        limb.position.set(0, -0.02, 0.05)
        const string = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), litMaterial('#f7f4ee', 0.05))
        string.position.set(0.02, -0.02, 0.05)
        const nock = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), mat)
        nock.position.set(0, 0.16, 0.05)
        group.add(limb, string, nock)
    } else if (weapon.type === 'blaster') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.26), mat)
        body.position.set(0, 0, 0.16)
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.2, 8), mat)
        barrel.rotation.x = Math.PI / 2
        barrel.position.set(0, 0, 0.36)
        group.add(body, barrel)
    } else {
        addStylizedBlade(group, mat, grip)
    }
    group.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh !== true) return
        mesh.castShadow = false
        mesh.frustumCulled = false
    })
    return group
}

/**
 * The idle hand's local +Y points down the dangling arm, so a mesh built along +Y
 * ends up in the ground. Local +Z points forward. Tip the mesh so +Y becomes +Z.
 */
export function placeWeaponInHand(weapon: THREE.Group): void {
    weapon.position.set(0.02, 0.03, 0.02)
    // Rest pose lives on the child meshes so the swing can still write group rotation.
    weapon.rotation.set(0, 0, 0)
    weapon.scale.setScalar(1)
}

function addStylizedBlade(group: THREE.Group, bladeMat: THREE.Material, gripMat: THREE.Material): void {
    const metal = bladeMat as THREE.MeshStandardMaterial
    if (metal.metalness != null) {
        metal.metalness = 0.62
        metal.roughness = 0.28
        if (metal.emissive != null) metal.emissiveIntensity = 0.22
    }
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.86), bladeMat)
    blade.position.set(0.04, 0.42, 0.1)
    blade.rotation.set(-0.35, 0.22, -0.55)
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 4), bladeMat)
    tip.position.set(0.08, 0.86, 0.02)
    tip.rotation.set(-0.35, 0.22, -0.55)
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.014, 0.62), litMaterial('#f4efe4', 0.7))
    fuller.position.set(0.04, 0.42, 0.12)
    fuller.rotation.set(-0.35, 0.22, -0.55)
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.035, 0.05), litMaterial('#d7b15a', 0.45))
    guard.position.set(0.01, 0.08, 0.04)
    guard.rotation.set(-0.2, 0.1, -0.2)
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.18, 7), gripMat)
    handle.position.set(0, -0.02, 0.02)
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 5, 10), litMaterial('#c4a07a', 0.08))
    wrap.rotation.x = Math.PI / 2
    wrap.position.set(0, 0.02, 0.02)
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), litMaterial('#d7b15a', 0.4))
    pommel.position.set(0, -0.12, 0.02)
    group.add(blade, tip, fuller, guard, handle, wrap, pommel)
}

export function makeSlash(color: string): THREE.Mesh {
    const geo = new THREE.TorusGeometry(0.85, 0.035, 4, 14, Math.PI * 0.7)
    const mat = new THREE.MeshBasicMaterial({
        color: punchy(color).convertSRGBToLinear(),
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.name = 'slash'
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.position.set(0.15, 1.05, 0.35)
    mesh.rotation.x = Math.PI / 2.4
    return mesh
}

export function makeAccessory(kind: Accessory, tint: string): THREE.Group | null {
    if (kind === 'none') return null
    const base = tint === 'keep' ? '#e6b15a' : tint
    const color = new THREE.Color(base).convertSRGBToLinear()
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide })
    const group = new THREE.Group()
    group.name = 'accessory'
    if (kind === 'hat') {
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.028, 12), mat)
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.14, 10), mat)
        crown.position.y = 0.08
        group.position.y = 0.18
        group.add(brim, crown)
    } else if (kind === 'cape') {
        const cape = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.36, 0.03), mat)
        cape.position.set(0, -0.02, -0.12)
        group.add(cape)
    } else if (kind === 'horns') {
        const hornMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#f4efe4').convertSRGBToLinear(), roughness: 0.4 })
        const left = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 6), hornMat)
        left.position.set(-0.1, 0.16, 0.02)
        left.rotation.z = 0.45
        const right = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 6), hornMat)
        right.position.set(0.1, 0.16, 0.02)
        right.rotation.z = -0.45
        group.add(left, right)
    } else if (kind === 'scarf') {
        const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.035, 6, 14), mat)
        wrap.rotation.x = Math.PI / 2
        wrap.position.y = 0.02
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.03), mat)
        tail.position.set(0.08, -0.12, 0.08)
        group.add(wrap, tail)
    } else if (kind === 'pack') {
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.12), mat)
        bag.position.set(0, -0.04, -0.16)
        const flap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.13), mat)
        flap.position.set(0, 0.1, -0.16)
        group.add(bag, flap)
    } else {
        const halo = new THREE.Mesh(
            new THREE.TorusGeometry(0.16, 0.018, 6, 18),
            new THREE.MeshStandardMaterial({
                color: new THREE.Color('#ffe27a').convertSRGBToLinear(),
                emissive: new THREE.Color('#ffc94a').convertSRGBToLinear(),
                emissiveIntensity: 0.55,
                roughness: 0.35,
            })
        )
        halo.rotation.x = Math.PI / 2
        halo.position.y = 0.3
        group.add(halo)
    }
    group.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh === true) mesh.frustumCulled = false
    })
    return group
}

export type WornGear = {
    head?: { name: string, color: string } | null
    weapon?: { name: string, color: string } | null
    offhand?: { name: string, color: string } | null
    accessory?: { name: string, color: string } | null
    body?: { name: string, color: string } | null
}

export function makeGearPiece(slot: 'head' | 'weapon' | 'offhand' | 'accessory' | 'body', color: string): THREE.Group {
    const mat = litMaterial(color, slot === 'weapon' ? 0.35 : 0.08)
    const group = new THREE.Group()
    group.name = 'gear-' + slot
    if (slot === 'head') {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat)
        cap.position.y = 0.16
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 12), mat)
        brim.position.y = 0.12
        group.add(cap, brim)
    } else if (slot === 'weapon') {
        addStylizedBlade(group, mat, litMaterial('#6b4a2e', 0.05))
    } else if (slot === 'offhand') {
        const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 12), mat)
        shield.rotation.x = Math.PI / 2
        shield.position.set(0, 0.02, 0.04)
        group.add(shield)
    } else if (slot === 'body') {
        const coat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.08), mat)
        coat.position.set(0, -0.02, 0.02)
        group.add(coat)
    } else {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 12), mat)
        band.rotation.x = Math.PI / 2
        group.add(band)
    }
    group.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh !== true) return
        mesh.castShadow = false
        mesh.frustumCulled = false
    })
    return group
}

export function makeCreature(tint: string): THREE.Group {
    const color = new THREE.Color(tint).convertSRGBToLinear()
    const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.58, metalness: 0 })
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.35 })
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), bodyMat)
    body.scale.y = 0.78
    body.position.y = 0.46
    body.castShadow = true
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), eyeMat)
    eyeL.position.set(-0.14, 0.56, 0.32)
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), eyeMat)
    eyeR.position.set(0.14, 0.56, 0.32)
    const group = new THREE.Group()
    group.add(body, eyeL, eyeR)
    group.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh === true) mesh.frustumCulled = false
    })
    return group
}

export function makeHealthBar(): { group: THREE.Group, fill: THREE.Mesh } {
    const group = new THREE.Group()
    const bg = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 0.14),
        new THREE.MeshBasicMaterial({ color: 0x1b1b1b, depthTest: false })
    )
    const fill = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 0.14),
        new THREE.MeshBasicMaterial({ color: 0x3ddc6a, depthTest: false })
    )
    bg.renderOrder = 2
    fill.renderOrder = 3
    fill.position.z = 0.01
    group.add(bg, fill)
    group.visible = false
    return { group, fill }
}

export function makeBolt(color: string, radius: number): THREE.Mesh {
    const size = Math.max(0.16, radius)
    const geo = new THREE.ConeGeometry(size, size * 3.1, 7)
    geo.rotateX(Math.PI / 2)
    const mat = new THREE.MeshBasicMaterial({ color: punchy(color).convertSRGBToLinear() })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    return mesh
}

export function setFlash(root: THREE.Object3D, amount: number): void {
    root.traverse((obj) => {
        if (ownedBy(obj, 'accessory') || ownedBy(obj, 'weapon') || ownedBy(obj, 'outfit') || ownedBy(obj, 'gear-weapon')) return
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh !== true) return
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (let i = 0; i < list.length; i++) {
            const mat = list[i] as THREE.MeshStandardMaterial
            if (mat == null || mat.emissive == null) continue
            if (amount > 0) {
                mat.emissive.setHex(0xff4422)
                mat.emissiveIntensity = 0.65
            } else {
                mat.emissive.setHex(0x000000)
                mat.emissiveIntensity = 0
            }
        }
    })
}

type MeleeFlashSave = { hex: number, intensity: number }

export function setMeleeRangeFlash(root: THREE.Object3D, inRange: boolean, time?: number): void {
    const pulse = inRange
        ? (time == null || !Number.isFinite(time) ? 0.55 : 0.38 + (Math.sin(time * 8.4) * 0.5 + 0.5) * 0.3)
        : 0
    root.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh !== true) return
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (let i = 0; i < list.length; i++) {
            const mat = list[i] as THREE.MeshStandardMaterial
            if (mat == null || mat.emissive == null) continue
            const key = 'meleeFlashSave' + i
            const saved = mesh.userData[key] as MeleeFlashSave | undefined
            if (inRange) {
                if (saved == null) {
                    mesh.userData[key] = { hex: mat.emissive.getHex(), intensity: mat.emissiveIntensity }
                }
                mat.emissive.setHex(0xffffff)
                mat.emissiveIntensity = pulse
            } else if (saved != null) {
                mat.emissive.setHex(saved.hex)
                mat.emissiveIntensity = saved.intensity
                delete mesh.userData[key]
            }
        }
    })
}

export function dressAdventurer(root: THREE.Object3D, tint: string): void {
    if (root.userData.traveler === true) return
    let walk: THREE.Object3D | null = root
    while (walk != null) {
        if (walk.userData.traveler === true) return
        walk = walk.parent
    }
    const stale: THREE.Object3D[] = []
    root.traverse((obj) => {
        if (obj.name === 'outfit') stale.push(obj)
    })
    for (let i = 0; i < stale.length; i++) {
        if (stale[i].parent != null) stale[i].parent.remove(stale[i])
    }
    const cloth = punchy(tint).convertSRGBToLinear()
    const tunic = new THREE.MeshStandardMaterial({
        color: cloth,
        roughness: 0.62,
        metalness: 0.04,
        emissive: cloth.clone().multiplyScalar(0.12),
        emissiveIntensity: 0.2,
    })
    const leather = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#6b4a2e').convertSRGBToLinear(),
        roughness: 0.7,
        metalness: 0.05,
    })
    const boot = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#3d2a1c').convertSRGBToLinear(),
        roughness: 0.66,
        metalness: 0.04,
    })
    const accent = new THREE.MeshStandardMaterial({
        color: cloth.clone().offsetHSL(0.08, 0.1, 0.08),
        roughness: 0.5,
        metalness: 0.08,
    })
    const outfit = new THREE.Group()
    outfit.name = 'outfit'
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.2), tunic)
    vest.position.set(0, 0.04, 0.01)
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.16), accent)
    collar.position.set(0, 0.24, 0.02)
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.026, 6, 14), leather)
    belt.rotation.x = Math.PI / 2
    belt.position.y = -0.16
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.03), accent)
    buckle.position.set(0, -0.16, 0.15)
    const capelet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.04), accent)
    capelet.position.set(0, 0.16, -0.12)
    outfit.add(vest, collar, belt, buckle, capelet)
    const torso = findBone(root, 'spine_02') || findBone(root, 'spine_01') || findBone(root, 'pelvis') || root
    torso.add(outfit)
    const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.16), boot)
    bootL.name = 'outfit'
    bootL.position.set(0, -0.02, 0.04)
    const bootR = bootL.clone()
    bootR.name = 'outfit'
    const footL = findBone(root, 'foot_l')
    const footR = findBone(root, 'foot_r')
    ;(footL == null ? outfit : footL).add(bootL)
    ;(footR == null ? outfit : footR).add(bootR)
    const dressBits: THREE.Object3D[] = [outfit, bootL, bootR]
    for (let i = 0; i < dressBits.length; i++) {
        dressBits[i].traverse((obj) => {
            const mesh = obj as THREE.Mesh
            if (mesh.isMesh !== true) return
            mesh.castShadow = true
            mesh.frustumCulled = false
        })
    }
}

function ownedBy(obj: THREE.Object3D, name: string): boolean {
    let current: THREE.Object3D | null = obj
    while (current != null) {
        if (current.name === name) return true
        current = current.parent
    }
    return false
}

export function standOnGround(object: THREE.Object3D, height: number): void {
    object.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(object)
    const size = new THREE.Vector3()
    box.getSize(size)
    const fit = height / Math.max(0.001, size.y)
    object.scale.multiplyScalar(fit)
    object.updateMatrixWorld(true)
    const fitted = new THREE.Box3().setFromObject(object)
    object.position.y -= fitted.min.y
}

function foeMat(hex: string, extras?: { transparent?: boolean, opacity?: number, emissive?: string, emit?: number, roughness?: number, metalness?: number }): THREE.MeshStandardMaterial {
    const color = new THREE.Color(hex).convertSRGBToLinear()
    const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: extras != null && extras.roughness != null ? extras.roughness : 0.42,
        metalness: extras != null && extras.metalness != null ? extras.metalness : 0.04,
        transparent: extras != null && extras.transparent === true,
        opacity: extras != null && extras.opacity != null ? extras.opacity : 1,
        emissive: extras != null && extras.emissive != null ? new THREE.Color(extras.emissive).convertSRGBToLinear() : new THREE.Color(0x000000),
        emissiveIntensity: extras != null && extras.emit != null ? extras.emit : 0,
    })
    return mat
}

function foeMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.frustumCulled = false
    return mesh
}

function paintTeardrop(geo: THREE.BufferGeometry, topHex: string, botHex: string): void {
    const top = new THREE.Color(topHex).convertSRGBToLinear()
    const bot = new THREE.Color(botHex).convertSRGBToLinear()
    const pos = geo.getAttribute('position')
    const colors = new Float32Array(pos.count * 3)
    let minY = Infinity
    let maxY = -Infinity
    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i)
        if (y < minY) minY = y
        if (y > maxY) maxY = y
    }
    const span = Math.max(0.001, maxY - minY)
    for (let i = 0; i < pos.count; i++) {
        const t = (pos.getY(i) - minY) / span
        colors[i * 3] = bot.r + (top.r - bot.r) * t
        colors[i * 3 + 1] = bot.g + (top.g - bot.g) * t
        colors[i * 3 + 2] = bot.b + (top.b - bot.b) * t
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

function sculptTeardrop(geo: THREE.SphereGeometry): void {
    const pos = geo.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i)
        let y = pos.getY(i)
        let z = pos.getZ(i)
        const ny = y / 0.42
        if (ny > 0) {
            y *= 1.22
            x *= 1 - ny * 0.28
            z *= 1 - ny * 0.28
        } else {
            y *= 0.78
            x *= 1.08
            z *= 1.08
        }
        pos.setXYZ(i, x, y, z)
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
}

function addCuteEyes(parent: THREE.Object3D, y: number, z: number, spread: number, size: number): void {
    const eyeMat = foeMat('#1c1c1c', { roughness: 0.28 })
    const shineMat = foeMat('#ffffff', { roughness: 0.12, emissive: '#ffffff', emit: 0.35 })
    const left = foeMesh(new THREE.SphereGeometry(size, 8, 7), eyeMat)
    left.position.set(-spread, y, z)
    left.scale.set(1, 1.15, 0.7)
    const right = foeMesh(new THREE.SphereGeometry(size, 8, 7), eyeMat)
    right.position.set(spread, y, z)
    right.scale.set(1, 1.15, 0.7)
    const shineL = foeMesh(new THREE.SphereGeometry(size * 0.32, 6, 5), shineMat)
    shineL.position.set(-spread + size * 0.28, y + size * 0.28, z + size * 0.45)
    const shineR = foeMesh(new THREE.SphereGeometry(size * 0.32, 6, 5), shineMat)
    shineR.position.set(spread + size * 0.28, y + size * 0.28, z + size * 0.45)
    parent.add(left, right, shineL, shineR)
}

function makeSlime(kind: 'moss-slime' | 'ember-slime' | 'frost-slime', tintOverride?: string): THREE.Group {
    const palette = kind === 'ember-slime'
        ? { top: '#ffb15a', bot: '#e25a28', core: '#ffd27a', accent: '#ff7a32' }
        : kind === 'frost-slime'
            ? { top: '#d7f3ff', bot: '#6aa8d8', core: '#eef9ff', accent: '#9ad4f0' }
            : { top: '#8ee0a0', bot: '#2f8a58', core: '#c8f5c0', accent: '#6fbf62' }
    if (tintOverride != null && tintOverride.length > 0) {
        palette.top = tintOverride
        palette.bot = tintOverride
    }
    const root = new THREE.Group()
    root.name = 'wild-foe'
    root.userData.wildFoe = kind
    const body = new THREE.Group()
    body.name = 'foe-body'
    const jellyGeo = new THREE.SphereGeometry(0.42, 14, 12)
    sculptTeardrop(jellyGeo)
    paintTeardrop(jellyGeo, palette.top, palette.bot)
    const jelly = foeMesh(jellyGeo, new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.22,
        metalness: 0.06,
        transparent: true,
        opacity: 0.88,
        emissive: new THREE.Color(palette.core).convertSRGBToLinear(),
        emissiveIntensity: 0.12,
    }))
    jelly.position.y = 0.4
    const core = foeMesh(new THREE.SphereGeometry(0.18, 8, 7), foeMat(palette.core, {
        transparent: true,
        opacity: 0.55,
        emissive: palette.core,
        emit: 0.35,
        roughness: 0.3,
    }))
    core.position.y = 0.36
    body.add(jelly, core)
    const eyes = new THREE.Group()
    eyes.name = 'foe-eyes'
    addCuteEyes(eyes, 0.46, 0.3, 0.12, 0.075)
    const accent = new THREE.Group()
    accent.name = 'foe-accent'
    if (kind === 'moss-slime') {
        const stem = foeMesh(new THREE.CylinderGeometry(0.018, 0.024, 0.12, 5), foeMat('#3f6a38'))
        stem.position.set(0.02, 0.86, 0)
        const leaf = foeMesh(new THREE.SphereGeometry(0.08, 6, 5), foeMat('#6fbf62'))
        leaf.scale.set(1.5, 0.28, 0.8)
        leaf.position.set(0.08, 0.92, 0.02)
        leaf.rotation.z = -0.4
        accent.add(stem, leaf)
    } else if (kind === 'ember-slime') {
        const horn = foeMesh(new THREE.ConeGeometry(0.06, 0.18, 5), foeMat('#ffd27a', { emissive: '#ff9a3a', emit: 0.45 }))
        horn.position.set(0, 0.9, 0)
        accent.add(horn)
    } else {
        const crown = foeMesh(new THREE.ConeGeometry(0.11, 0.1, 5), foeMat('#eef9ff', { emissive: '#9ad4f0', emit: 0.25 }))
        crown.position.set(0, 0.88, 0)
        const spikeL = foeMesh(new THREE.ConeGeometry(0.035, 0.1, 4), foeMat('#d7f3ff'))
        spikeL.position.set(-0.08, 0.84, 0)
        const spikeR = foeMesh(new THREE.ConeGeometry(0.035, 0.1, 4), foeMat('#d7f3ff'))
        spikeR.position.set(0.08, 0.84, 0)
        accent.add(crown, spikeL, spikeR)
    }
    const arms = new THREE.Group()
    arms.name = 'foe-arms'
    root.add(body, eyes, accent, arms)
    root.userData.foeRest = { bodyY: 0.4 }
    return root
}

function makeRuinConstruct(tintOverride?: string): THREE.Group {
    const stoneHex = tintOverride != null && tintOverride.length > 0 ? tintOverride : '#8c897e'
    const root = new THREE.Group()
    root.name = 'wild-foe'
    root.userData.wildFoe = 'ruin-construct'
    const body = new THREE.Group()
    body.name = 'foe-body'
    const stone = foeMat(stoneHex, { roughness: 0.88 })
    const moss = foeMat('#6a7a52', { roughness: 0.9 })
    const torso = foeMesh(new THREE.BoxGeometry(0.52, 0.46, 0.36), stone)
    torso.position.y = 0.62
    const seam = foeMesh(new THREE.BoxGeometry(0.54, 0.05, 0.38), moss)
    seam.position.y = 0.62
    const hip = foeMesh(new THREE.BoxGeometry(0.4, 0.16, 0.3), stone)
    hip.position.y = 0.34
    const rune = foeMesh(new THREE.TorusGeometry(0.12, 0.025, 6, 12), foeMat('#63d2c8', { emissive: '#4fd1c5', emit: 0.7, roughness: 0.3 }))
    rune.position.set(0, 0.64, 0.19)
    const runeCore = foeMesh(new THREE.CircleGeometry(0.07, 10), foeMat('#f6ad55', { emissive: '#f6ad55', emit: 0.55 }))
    runeCore.position.set(0, 0.64, 0.195)
    body.add(torso, seam, hip, rune, runeCore)
    const head = new THREE.Group()
    head.name = 'foe-eyes'
    head.position.y = 1.08
    const skull = foeMesh(new THREE.SphereGeometry(0.2, 8, 7), stone)
    skull.scale.set(1.05, 0.9, 0.95)
    const visor = foeMesh(new THREE.SphereGeometry(0.08, 8, 6), foeMat('#7ef0ff', { emissive: '#4fd1c5', emit: 0.85, roughness: 0.2 }))
    visor.position.set(0, 0.02, 0.16)
    visor.scale.set(1.3, 0.7, 0.5)
    head.add(skull, visor)
    const accent = new THREE.Group()
    accent.name = 'foe-accent'
    const mossCap = foeMesh(new THREE.SphereGeometry(0.12, 6, 5), moss)
    mossCap.scale.set(1.3, 0.35, 1)
    mossCap.position.set(0.04, 1.24, -0.02)
    accent.add(mossCap)
    const arms = new THREE.Group()
    arms.name = 'foe-arms'
    const armL = new THREE.Group()
    armL.name = 'foe-arm-l'
    armL.position.set(-0.34, 0.78, 0)
    const upperL = foeMesh(new THREE.BoxGeometry(0.12, 0.22, 0.12), stone)
    upperL.position.y = -0.1
    const fistL = foeMesh(new THREE.SphereGeometry(0.09, 6, 5), stone)
    fistL.position.y = -0.26
    armL.add(upperL, fistL)
    const armR = armL.clone()
    armR.name = 'foe-arm-r'
    armR.position.x = 0.34
    arms.add(armL, armR)
    root.add(body, head, accent, arms)
    return root
}

function makeTrainingGolem(tintOverride?: string): THREE.Group {
    const woodHex = tintOverride != null && tintOverride.length > 0 ? tintOverride : '#b08958'
    const root = new THREE.Group()
    root.name = 'wild-foe'
    root.userData.wildFoe = 'training-golem'
    const body = new THREE.Group()
    body.name = 'foe-body'
    const wood = foeMat(woodHex, { roughness: 0.78 })
    const moss = foeMat('#6f8a4e', { roughness: 0.9 })
    const stone = foeMat('#9a9488', { roughness: 0.86 })
    const lift = 0.12
    const torso = foeMesh(new THREE.CylinderGeometry(0.26, 0.3, 0.5, 8), wood)
    torso.position.y = 0.62 + lift
    const belly = foeMesh(new THREE.SphereGeometry(0.28, 8, 7), wood)
    belly.scale.set(1, 0.85, 0.8)
    belly.position.y = 0.58 + lift
    const mossBelt = foeMesh(new THREE.TorusGeometry(0.27, 0.035, 5, 12), moss)
    mossBelt.rotation.x = Math.PI / 2
    mossBelt.position.y = 0.42 + lift
    const targetOuter = foeMesh(new THREE.RingGeometry(0.13, 0.18, 16), foeMat('#c8433b', { roughness: 0.5 }))
    targetOuter.position.set(0, 0.64 + lift, 0.27)
    const targetMid = foeMesh(new THREE.RingGeometry(0.07, 0.12, 16), foeMat('#f2ede2', { roughness: 0.5 }))
    targetMid.position.set(0, 0.64 + lift, 0.272)
    const targetBull = foeMesh(new THREE.CircleGeometry(0.065, 14), foeMat('#c8433b', { roughness: 0.45 }))
    targetBull.position.set(0, 0.64 + lift, 0.274)
    const footL = foeMesh(new THREE.SphereGeometry(0.1, 6, 5), stone)
    footL.scale.set(1.1, 0.55, 1.3)
    footL.position.set(-0.12, 0.08 + lift, 0.04)
    const footR = footL.clone()
    footR.position.x = 0.12
    body.add(torso, belly, mossBelt, targetOuter, targetMid, targetBull, footL, footR)
    const head = new THREE.Group()
    head.name = 'foe-eyes'
    head.position.y = 1.05 + lift
    const helmet = foeMesh(new THREE.SphereGeometry(0.2, 8, 7), stone)
    helmet.scale.set(1.05, 0.92, 1)
    const brim = foeMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 10), wood)
    brim.position.y = -0.04
    head.add(helmet, brim)
    addCuteEyes(head, 0.02, 0.16, 0.07, 0.045)
    const accent = new THREE.Group()
    accent.name = 'foe-accent'
    const leaf = foeMesh(new THREE.SphereGeometry(0.07, 6, 5), moss)
    leaf.scale.set(1.4, 0.3, 0.8)
    leaf.position.set(0.1, 1.22 + lift, 0.02)
    accent.add(leaf)
    const arms = new THREE.Group()
    arms.name = 'foe-arms'
    function springArm(side: number, name: string): THREE.Group {
        const arm = new THREE.Group()
        arm.name = name
        arm.position.set(side * 0.32, 0.74 + lift, 0)
        const coil = foeMesh(new THREE.TorusGeometry(0.055, 0.02, 5, 8), foeMat('#d7b15a', { roughness: 0.4 }))
        coil.rotation.y = Math.PI / 2
        const upper = foeMesh(new THREE.CylinderGeometry(0.045, 0.05, 0.16, 6), wood)
        upper.position.set(side * 0.04, -0.1, 0)
        const nub = foeMesh(new THREE.SphereGeometry(0.08, 6, 5), wood)
        nub.position.set(side * 0.08, -0.2, 0)
        arm.add(coil, upper, nub)
        return arm
    }
    arms.add(springArm(-1, 'foe-arm-l'), springArm(1, 'foe-arm-r'))
    root.add(body, head, accent, arms)
    return root
}

function makeDuneBeetle(tintOverride?: string): THREE.Group {
    const shellHex = tintOverride != null && tintOverride.length > 0 ? tintOverride : '#2e8a86'
    const root = new THREE.Group()
    root.name = 'wild-foe'
    root.userData.wildFoe = 'dune-beetle'
    const lift = 0.16
    const body = new THREE.Group()
    body.name = 'foe-body'
    const shell = foeMesh(new THREE.SphereGeometry(0.4, 10, 8), foeMat(shellHex, { roughness: 0.38, metalness: 0.12 }))
    shell.scale.set(1.2, 0.68, 1.4)
    shell.position.y = 0.32 + lift
    const stripe = foeMesh(new THREE.SphereGeometry(0.3, 8, 6), foeMat('#d4a15a', { roughness: 0.5 }))
    stripe.scale.set(0.35, 0.5, 1.2)
    stripe.position.y = 0.32 + lift
    const belly = foeMesh(new THREE.SphereGeometry(0.22, 8, 6), foeMat('#c4a07a', { roughness: 0.7 }))
    belly.scale.set(1, 0.45, 1.1)
    belly.position.y = 0.16 + lift
    body.add(shell, stripe, belly)
    const eyes = new THREE.Group()
    eyes.name = 'foe-eyes'
    addCuteEyes(eyes, 0.3 + lift, 0.32, 0.1, 0.055)
    const accent = new THREE.Group()
    accent.name = 'foe-accent'
    const antL = foeMesh(new THREE.CylinderGeometry(0.012, 0.016, 0.28, 5), foeMat('#3a2a22'))
    antL.position.set(-0.1, 0.46 + lift, 0.22)
    antL.rotation.z = 0.45
    antL.rotation.x = -0.4
    const antR = antL.clone()
    antR.position.x = 0.1
    antR.rotation.z = -0.45
    const tipL = foeMesh(new THREE.SphereGeometry(0.03, 5, 4), foeMat('#f2e6cf'))
    tipL.position.set(-0.18, 0.58 + lift, 0.3)
    const tipR = tipL.clone()
    tipR.position.x = 0.18
    accent.add(antL, antR, tipL, tipR)
    const arms = new THREE.Group()
    arms.name = 'foe-arms'
    for (let i = 0; i < 6; i++) {
        const side = i < 3 ? -1 : 1
        const row = i % 3
        const leg = foeMesh(new THREE.CylinderGeometry(0.018, 0.022, 0.26, 5), foeMat('#3a3228'))
        leg.position.set(side * 0.28, 0.14 + lift, -0.16 + row * 0.16)
        leg.rotation.z = side * 0.9
        arms.add(leg)
    }
    root.add(body, eyes, accent, arms)
    return root
}

export function makeWildFoe(kind: WildFoeKind, tintOverride?: string): THREE.Group {
    if (kind === 'ruin-construct') return makeRuinConstruct(tintOverride)
    if (kind === 'training-golem') return makeTrainingGolem(tintOverride)
    if (kind === 'dune-beetle') return makeDuneBeetle(tintOverride)
    return makeSlime(kind, tintOverride)
}

function foePart(root: THREE.Object3D, name: string): THREE.Object3D | null {
    const found = root.getObjectByName(name)
    return found == null ? null : found
}

export function poseWildFoe(
    root: THREE.Object3D,
    kind: WildFoeKind,
    anim: 'idle' | 'hop' | 'windup' | 'bonked' | 'stagger' | 'defeat',
    time: number
): void {
    const body = foePart(root, 'foe-body')
    const eyes = foePart(root, 'foe-eyes')
    const accent = foePart(root, 'foe-accent')
    const arms = foePart(root, 'foe-arms')
    const armL = foePart(root, 'foe-arm-l')
    const armR = foePart(root, 'foe-arm-r')
    root.rotation.x = 0
    root.rotation.y = 0
    root.rotation.z = 0
    root.position.y = 0
    root.scale.setScalar(1)
    if (body != null) {
        body.scale.set(1, 1, 1)
        body.rotation.set(0, 0, 0)
        body.position.y = 0
    }
    if (eyes != null) eyes.rotation.set(0, 0, 0)
    if (accent != null) accent.rotation.set(0, 0, 0)
    if (arms != null) arms.rotation.set(0, 0, 0)
    if (armL != null) armL.rotation.set(0, 0, 0)
    if (armR != null) armR.rotation.set(0, 0, 0)

    const bounce = Math.sin(time * 3.2)
    if (anim === 'idle') {
        const squash = kind.indexOf('slime') >= 0 ? 1 + bounce * 0.06 : 1 + bounce * 0.025
        root.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash))
        root.position.y = Math.abs(bounce) * (kind === 'dune-beetle' ? 0.03 : 0.04)
        if (accent != null) accent.rotation.z = Math.sin(time * 2.4) * 0.12
        if (arms != null && kind === 'dune-beetle') arms.position.y = Math.sin(time * 8) * 0.015
        if (armL != null) armL.rotation.z = Math.sin(time * 2.2) * 0.12
        if (armR != null) armR.rotation.z = -Math.sin(time * 2.2) * 0.12
        if (eyes != null && (kind === 'ruin-construct' || kind === 'training-golem')) {
            const blink = Math.sin(time * 1.7) > 0.92 ? 0.15 : 1
            eyes.scale.y = blink
        } else if (eyes != null) {
            eyes.scale.y = 1
        }
        return
    }
    if (anim === 'hop') {
        const hop = Math.abs(Math.sin(time * 7))
        const stretch = 1 + hop * 0.18
        root.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch))
        root.position.y = hop * 0.28
        if (accent != null) accent.rotation.x = -hop * 0.3
        return
    }
    if (anim === 'windup') {
        const lean = Math.min(1, (time % 0.65) / 0.65)
        root.rotation.x = -0.28 * lean
        root.scale.set(1.08, 0.9, 1.08)
        if (armL != null) armL.rotation.x = -0.8 * lean
        if (armR != null) armR.rotation.x = -0.8 * lean
        if (eyes != null) eyes.rotation.x = 0.15 * lean
        return
    }
    if (anim === 'bonked' || anim === 'stagger') {
        const spin = anim === 'bonked' ? time * 10 : time * 5
        root.rotation.z = Math.sin(spin) * (anim === 'bonked' ? 0.7 : 0.35)
        root.rotation.x = Math.cos(spin * 0.8) * 0.25
        root.position.y = Math.abs(Math.sin(spin)) * 0.12
        root.scale.set(1.12, 0.82, 1.12)
        if (eyes != null) eyes.rotation.z = Math.sin(spin * 1.4) * 0.4
        if (armL != null) armL.rotation.z = 0.6
        if (armR != null) armR.rotation.z = -0.6
        return
    }
    const pop = Math.max(0.15, 1 - Math.min(1, time) * 0.7)
    const joy = 1 + Math.abs(Math.sin(time * 9)) * 0.12
    root.scale.set(pop * joy, pop / joy, pop * joy)
    root.position.y = Math.abs(Math.sin(time * 9)) * 0.1
    root.rotation.y = time * 4
}

/** Re-export keeps a local binding for bundlers that tree-shake unused imports. */
void makeVfxLockChevron

export function cloneProp(root: THREE.Object3D, name: string): THREE.Object3D | null {
    const node = root.getObjectByName(name)
    if (node == null) return null
    const copy = node.clone(true)
    copy.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh !== true) return
        mesh.geometry = mesh.geometry.clone()
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        const cloned = list.map((mat) => mat.clone())
        mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]
        mesh.castShadow = true
        mesh.frustumCulled = false
    })
    return copy
}
