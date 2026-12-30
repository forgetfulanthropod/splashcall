import * as THREE from 'three'
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils'
import { normalizeAvatarLook, tunicPaint } from './avatar-look'

export type TravelerRole = 'player' | 'npc' | 'remote'

export type TravelerLook = {
    color?: string
    accent?: string
    parts?: { hat?: string, face?: string, tunic?: string }
    body?: string
    hat?: string
    tunic?: string
    face?: string
}

export type TravelerOpts = {
    role: TravelerRole
    name?: string
    id?: string
    biome?: string
    tint?: string
    accessory?: string
    look?: TravelerLook | null
}

export type TravelerClips = {
    idle: THREE.AnimationAction
    walk: THREE.AnimationAction
    run: THREE.AnimationAction
    jumpStart: THREE.AnimationAction
    jumpLoop: THREE.AnimationAction
    jumpLand: THREE.AnimationAction
}

export type TravelerRig = {
    root: THREE.Group
    mixer: THREE.AnimationMixer
    clips: TravelerClips
}

type Outfit = {
    skin: string
    hair: string
    tunic: string
    cloak: string
    scarf: string
    trim: string
    pants: string
    leather: string
    hat: 'brim' | 'hood' | 'leaf' | 'scarf' | 'goggles' | 'cap'
    extra: 'pack' | 'basket' | 'apron' | 'none'
}

const SKINS = ['#f0c7a0', '#e0b089', '#c68642', '#8d5524', '#f3d1b0', '#a86b3c']

function lin(hex: string): THREE.Color {
    return new THREE.Color(hex).convertSRGBToLinear()
}

function hashName(text: string): number {
    let h = 2166136261
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
    return h >>> 0
}

function cloth(hex: string, rim: string): THREE.MeshStandardMaterial {
    const color = lin(hex)
    const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.86,
        metalness: 0.02,
        emissive: lin(rim),
        emissiveIntensity: 0.03,
    })
    applyRim(mat, rim)
    return mat
}

export function applyRim(mat: THREE.MeshStandardMaterial, rimHex: string): void {
    const rim = lin(rimHex)
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uRim = { value: rim }
        shader.fragmentShader = 'uniform vec3 uRim;\n' + shader.fragmentShader
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <output_fragment>',
            [
                '#include <output_fragment>',
                'float owRim = pow(1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0), 1.85);',
                'gl_FragColor.rgb += uRim * owRim * 0.54;',
                'gl_FragColor.rgb += vec3(1.0, 0.86, 0.62) * owRim * 0.08;',
                '#ifdef USE_COLOR',
                'vec3 owKeep = vColor;',
                '#else',
                'vec3 owKeep = vec3(0.17, 0.21, 0.32);',
                '#endif',
                'float owLuma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));',
                'vec3 owFill = owKeep * 0.78 + vec3(0.07, 0.08, 0.10);',
                'gl_FragColor.rgb = mix(gl_FragColor.rgb, owFill, 0.08);',
                'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(owLuma), 0.03);',
                'if (owLuma < 0.22) gl_FragColor.rgb *= 0.62;',
            ].join('\n')
        )
    }
    mat.customProgramCacheKey = () => 'ow-traveler-rim-v6'
}

function playerOutfit(): Outfit {
    return {
        skin: '#e8b892',
        hair: '#3a2a22',
        tunic: '#121826',
        cloak: '#05070e',
        scarf: '#f2e6cf',
        trim: '#efe4cc',
        pants: '#060910',
        leather: '#3A2B24',
        hat: 'leaf',
        extra: 'pack',
    }
}

function npcOutfit(name: string, id: string, biome: string, tint: string): Outfit {
    const key = (name || id || 'npc').toLowerCase()
    const skin = SKINS[hashName(key) % SKINS.length]
    if (key.indexOf('lina') >= 0) {
        return { skin: '#e8b892', hair: '#4a3024', tunic: '#eae0ce', cloak: '#52704a', scarf: '#b6553e', trim: '#eae0ce', pants: '#6a5340', leather: '#4a3528', hat: 'scarf', extra: 'basket' }
    }
    if (key.indexOf('tide') >= 0 || key.indexOf('coral') >= 0) {
        return { skin: '#c68642', hair: '#1c1a18', tunic: '#1e3a5f', cloak: '#d8c48a', scarf: '#e2c14a', trim: '#f2ede2', pants: '#c4b07a', leather: '#4a3528', hat: 'cap', extra: 'none' }
    }
    if (key.indexOf('bram') >= 0) {
        return { skin: '#c68642', hair: '#2a1c14', tunic: '#6b4a32', cloak: '#3d4a38', scarf: '#c4a07a', trim: '#d7c4a2', pants: '#3a3228', leather: '#4a3528', hat: 'hood', extra: 'pack' }
    }
    if (key.indexOf('nia') >= 0) {
        return { skin: '#f0c7a0', hair: '#6a3a22', tunic: '#dce6c8', cloak: '#5e8a4a', scarf: '#e8c468', trim: '#f4efe4', pants: '#5a4a38', leather: '#4a3528', hat: 'leaf', extra: 'basket' }
    }
    if (key.indexOf('pip') >= 0) {
        return { skin: '#e0b089', hair: '#3a2a22', tunic: '#c4a07a', cloak: '#6a5844', scarf: '#7aa0b8', trim: '#efe4cc', pants: '#4a4034', leather: '#4a3528', hat: 'cap', extra: 'pack' }
    }
    if (biome === 'ember' || key.indexOf('smith') >= 0 || key.indexOf('cinder') >= 0) {
        return { skin, hair: '#1a1412', tunic: '#8a3a28', cloak: '#3a3238', scarf: '#c46a32', trim: '#d7b15a', pants: '#2a2422', leather: '#4a3528', hat: 'goggles', extra: 'apron' }
    }
    if (biome === 'dunes' || biome === 'bazaar' || key.indexOf('merchant') >= 0) {
        return { skin, hair: '#2a1c14', tunic: '#e8c468', cloak: '#2e7e7b', scarf: '#b6553e', trim: '#f2ede2', pants: '#c4a15a', leather: '#4a3528', hat: 'scarf', extra: 'basket' }
    }
    if (biome === 'frost' || key.indexOf('keeper') >= 0 || key.indexOf('frost') >= 0) {
        return { skin, hair: '#d9c4a8', tunic: '#3d5a78', cloak: '#c8433b', scarf: '#f2c56a', trim: '#e6eef4', pants: '#2f3d52', leather: '#4a3528', hat: 'hood', extra: 'pack' }
    }
    if (biome === 'beach') {
        return { skin, hair: '#2a2218', tunic: '#2a6a78', cloak: '#e3cca0', scarf: '#f2ede2', trim: '#f4efe4', pants: '#8a684c', leather: '#4a3528', hat: 'cap', extra: 'none' }
    }
    const palettes: Outfit[] = [
        { skin, hair: '#3a2a22', tunic: '#c46a4a', cloak: '#3d5a48', scarf: '#e8c468', trim: '#efe4cc', pants: '#4a4034', leather: '#4a3528', hat: 'brim', extra: 'pack' },
        { skin, hair: '#1c1a18', tunic: '#d7c4a2', cloak: '#3d5a78', scarf: '#b6553e', trim: '#f4efe4', pants: '#3a3228', leather: '#4a3528', hat: 'cap', extra: 'basket' },
        { skin, hair: '#6a3a22', tunic: '#5e8a4a', cloak: '#8a5a32', scarf: '#eae0ce', trim: '#f2ede2', pants: '#3d4a38', leather: '#4a3528', hat: 'leaf', extra: 'none' },
        { skin, hair: '#4a3024', tunic: '#7a4e6a', cloak: '#c4a07a', scarf: '#2e7e7b', trim: '#efe4cc', pants: '#3a3228', leather: '#4a3528', hat: 'brim', extra: 'pack' },
    ]
    const pick = palettes[hashName(key + tint) % palettes.length]
    return pick
}

function paintGeo(geo: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
    const color = lin(hex)
    const count = geo.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
        colors[i * 3] = color.r
        colors[i * 3 + 1] = color.g
        colors[i * 3 + 2] = color.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    if (geo.index != null) return geo.toNonIndexed()
    return geo
}

function mergePainted(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const ready: THREE.BufferGeometry[] = []
    for (let i = 0; i < parts.length; i++) {
        const geo = parts[i]
        if (geo.getAttribute('normal') == null) geo.computeVertexNormals()
        ready.push(geo)
    }
    const merged = BufferGeometryUtils.mergeBufferGeometries(ready, false)
    for (let i = 0; i < ready.length; i++) ready[i].dispose()
    if (merged == null) return new THREE.BoxGeometry(0.1, 0.1, 0.1)
    merged.computeVertexNormals()
    return merged
}

function addMesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    parent.add(mesh)
    return mesh
}

function dummyClips(): TravelerClips {
    const make = (name: string, duration: number, once: boolean): THREE.AnimationClip => (
        new THREE.AnimationClip(name, duration, [])
    )
    const mixerRoot = new THREE.Object3D()
    const mixer = new THREE.AnimationMixer(mixerRoot)
    const loop = (clip: THREE.AnimationClip): THREE.AnimationAction => {
        const action = mixer.clipAction(clip)
        action.setLoop(THREE.LoopRepeat, Infinity)
        return action
    }
    const once = (clip: THREE.AnimationClip): THREE.AnimationAction => {
        const action = mixer.clipAction(clip)
        action.setLoop(THREE.LoopOnce, 1)
        action.clampWhenFinished = true
        return action
    }
    return {
        idle: loop(make('Idle_Loop', 1.2, false)),
        walk: loop(make('Walk_Loop', 0.8, false)),
        run: loop(make('Sprint_Loop', 0.55, false)),
        jumpStart: once(make('Jump_Start', 0.34, true)),
        jumpLoop: loop(make('Jump_Loop', 0.6, false)),
        jumpLand: once(make('Jump_Land', 0.42, true)),
    }
}

function bindClips(root: THREE.Object3D): { mixer: THREE.AnimationMixer, clips: TravelerClips } {
    const mixer = new THREE.AnimationMixer(root)
    const loop = (name: string, duration: number): THREE.AnimationAction => {
        const action = mixer.clipAction(new THREE.AnimationClip(name, duration, []))
        action.setLoop(THREE.LoopRepeat, Infinity)
        return action
    }
    const once = (name: string, duration: number): THREE.AnimationAction => {
        const action = mixer.clipAction(new THREE.AnimationClip(name, duration, []))
        action.setLoop(THREE.LoopOnce, 1)
        action.clampWhenFinished = true
        return action
    }
    return {
        mixer,
        clips: {
            idle: loop('Idle_Loop', 1.2),
            walk: loop('Walk_Loop', 0.8),
            run: loop('Sprint_Loop', 0.55),
            jumpStart: once('Jump_Start', 0.34),
            jumpLoop: loop('Jump_Loop', 0.6),
            jumpLand: once('Jump_Land', 0.42),
        },
    }
}

function limb(hex: string, radius: number, length: number): THREE.BufferGeometry {
    const geo = new THREE.CylinderGeometry(radius * 0.82, radius, length, 6)
    geo.translate(0, -length / 2, 0)
    return paintGeo(geo, hex)
}

export function makeTraveler(opts: TravelerOpts): TravelerRig {
    const biome = opts.biome || 'meadow'
    const outfit = opts.role === 'player' || opts.role === 'remote'
        ? playerOutfit()
        : npcOutfit(opts.name || '', opts.id || '', biome, opts.tint || '')
    if (opts.role === 'remote') {
        outfit.tunic = '#1b2438'
        outfit.cloak = '#121826'
        outfit.scarf = '#f2e6cf'
        outfit.trim = '#efe4cc'
    }
    if ((opts.role === 'player' || opts.role === 'remote') && biome === 'ember' && opts.look == null) {
        outfit.cloak = '#f2e6cf'
        outfit.tunic = '#d7c4a2'
        outfit.pants = '#e8d2b0'
        outfit.scarf = '#f2e6cf'
        outfit.trim = '#efe4cc'
    }
    let rootLookFace = 'smile'
    if (opts.look != null && (opts.role === 'player' || opts.role === 'remote')) {
        const look = normalizeAvatarLook(opts.look)
        const tunic = tunicPaint(look.accent)
        outfit.skin = look.color
        outfit.tunic = tunic.hex
        outfit.cloak = tunic.cloak
        if (look.parts.hat === 'leaf' || look.parts.hat === 'cap' || look.parts.hat === 'brim') outfit.hat = look.parts.hat
        rootLookFace = look.parts.face
    }
    const rim = opts.role === 'player' ? '#ffd089' : '#f0d2a0'
    const bodyMat = cloth('#ffffff', rim)
    bodyMat.vertexColors = true
    bodyMat.emissiveIntensity = opts.role === 'player' ? 0.08 : 0.03
    const root = new THREE.Group()
    root.name = 'traveler'
    root.userData.traveler = true
    root.userData.role = opts.role
    root.userData.outfit = outfit
    root.userData.look = opts.look == null ? null : normalizeAvatarLook(opts.look)
    root.userData.face = rootLookFace

    const pelvis = new THREE.Group()
    pelvis.name = 'pelvis'
    pelvis.position.y = 0.78
    root.add(pelvis)

    const spine = new THREE.Group()
    spine.name = 'spine_02'
    pelvis.add(spine)
    const chest = new THREE.Group()
    chest.name = 'spine_03'
    chest.position.y = 0.22
    spine.add(chest)

    const tunic = new THREE.CylinderGeometry(0.2, 0.28, 0.52, 8)
    tunic.translate(0, 0.02, 0)
    const skirt = new THREE.CylinderGeometry(0.3, 0.36, 0.28, 8)
    skirt.translate(0, -0.28, 0)
    const cloak = new THREE.CylinderGeometry(0.16, 0.34, 0.46, 8, 1, true, Math.PI * 0.18, Math.PI * 1.64)
    cloak.translate(0, 0.0, -0.02)
    const shoulderL = new THREE.SphereGeometry(0.09, 6, 5)
    shoulderL.scale(1.15, 0.55, 0.85)
    shoulderL.translate(-0.16, 0.2, -0.02)
    const shoulderR = shoulderL.clone()
    shoulderR.translate(0.32, 0, 0)
    const belt = new THREE.TorusGeometry(0.2, 0.028, 5, 10)
    belt.rotateX(Math.PI / 2)
    belt.translate(0, -0.16, 0)
    const buckle = new THREE.BoxGeometry(0.06, 0.05, 0.03)
    buckle.translate(0, -0.16, 0.2)
    const strap = new THREE.BoxGeometry(0.05, 0.42, 0.03)
    strap.rotateZ(0.55)
    strap.translate(0.04, 0.04, 0.12)
    const collar = new THREE.CylinderGeometry(0.12, 0.16, 0.08, 8)
    collar.translate(0, 0.26, 0)
    const bodyParts = [
        paintGeo(tunic, outfit.tunic),
        paintGeo(skirt, outfit.cloak),
        paintGeo(cloak, outfit.cloak),
        paintGeo(shoulderL, outfit.cloak),
        paintGeo(shoulderR, outfit.cloak),
        paintGeo(belt, outfit.leather),
        paintGeo(buckle, '#d7b15a'),
        paintGeo(strap, outfit.leather),
        paintGeo(collar, outfit.trim),
    ]
    if (outfit.extra === 'pack') {
        const pack = new THREE.SphereGeometry(0.13, 7, 6)
        pack.scale(1, 0.85, 0.7)
        pack.translate(0, 0.04, -0.22)
        const roll = new THREE.CylinderGeometry(0.055, 0.055, 0.28, 7)
        roll.rotateZ(Math.PI / 2)
        roll.translate(0, 0.16, -0.24)
        bodyParts.push(paintGeo(pack, '#2c2118'), paintGeo(roll, '#4a3a2c'))
    } else if (outfit.extra === 'basket') {
        const basket = new THREE.CylinderGeometry(0.1, 0.12, 0.12, 7)
        basket.translate(0.22, -0.18, 0.08)
        bodyParts.push(paintGeo(basket, '#c4a07a'))
    } else if (outfit.extra === 'apron') {
        const apron = new THREE.BoxGeometry(0.28, 0.36, 0.04)
        apron.translate(0, -0.08, 0.16)
        bodyParts.push(paintGeo(apron, '#3a3238'))
    }
    if (opts.role === 'player') {
        const blade = new THREE.BoxGeometry(0.04, 0.42, 0.08)
        blade.rotateZ(-0.4)
        blade.translate(-0.2, -0.02, -0.08)
        bodyParts.push(paintGeo(blade, '#8fbf7a'))
    }
    const head = new THREE.Group()
    head.name = 'Head'
    head.position.y = 0.42
    chest.add(head)
    const skull = new THREE.SphereGeometry(0.145, 8, 7)
    skull.translate(0, 0.46, 0)
    const hair = new THREE.SphereGeometry(0.155, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62)
    hair.translate(0, 0.49, -0.01)
    const tuft = new THREE.SphereGeometry(0.05, 6, 5)
    tuft.translate(0.02, 0.6, 0.04)
    const eyeL = new THREE.SphereGeometry(0.028, 6, 5)
    eyeL.translate(-0.045, 0.47, 0.128)
    const eyeR = new THREE.SphereGeometry(rootLookFace === 'wink' ? 0.012 : 0.028, 6, 5)
    eyeR.scale(1, rootLookFace === 'wink' ? 0.35 : 1, 1)
    eyeR.translate(0.045, 0.47, 0.128)
    const browL = new THREE.BoxGeometry(0.05, 0.012, 0.012)
    browL.translate(-0.046, 0.505, 0.132)
    const browR = new THREE.BoxGeometry(0.05, 0.012, 0.012)
    browR.translate(0.046, 0.505, 0.132)
    const mouthW = rootLookFace === 'happy' ? 0.07 : rootLookFace === 'calm' ? 0.036 : 0.052
    const mouthH = rootLookFace === 'happy' ? 0.018 : 0.01
    const mouth = new THREE.BoxGeometry(mouthW, mouthH, 0.012)
    mouth.translate(0, rootLookFace === 'calm' ? 0.418 : 0.412, 0.132)
    if (rootLookFace === 'smile' || rootLookFace === 'happy') mouth.rotateZ(0.08)
    const headParts = [
        paintGeo(skull, outfit.skin),
        paintGeo(hair, outfit.hair),
        paintGeo(tuft, outfit.hair),
        paintGeo(eyeL, '#1c1814'),
        paintGeo(eyeR, '#1c1814'),
        paintGeo(browL, outfit.hair),
        paintGeo(browR, outfit.hair),
        paintGeo(mouth, '#8a4038'),
    ]
    if (outfit.hat === 'brim' || outfit.hat === 'leaf' || outfit.hat === 'cap') {
        const brim = new THREE.CylinderGeometry(0.22, 0.22, 0.025, 10)
        brim.translate(0, 0.56, 0)
        const crown = new THREE.CylinderGeometry(0.11, 0.13, 0.12, 8)
        crown.translate(0, 0.63, 0)
        const hatHex = outfit.hat === 'leaf' ? '#3f6a38' : outfit.leather
        headParts.push(paintGeo(brim, hatHex), paintGeo(crown, hatHex))
        if (outfit.hat === 'leaf') {
            const leaf = new THREE.SphereGeometry(0.07, 6, 5)
            leaf.scale(1.4, 0.25, 0.8)
            leaf.translate(0.12, 0.62, 0.04)
            headParts.push(paintGeo(leaf, '#6f9a45'))
        }
    } else if (outfit.hat === 'hood' || outfit.hat === 'scarf') {
        const hood = new THREE.SphereGeometry(0.17, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.7)
        hood.translate(0, 0.48, -0.02)
        headParts.push(paintGeo(hood, outfit.scarf))
    } else if (outfit.hat === 'goggles') {
        const band = new THREE.TorusGeometry(0.14, 0.02, 5, 10)
        band.rotateX(Math.PI / 2)
        band.translate(0, 0.5, 0.02)
        const lens = new THREE.SphereGeometry(0.04, 6, 5)
        lens.translate(-0.05, 0.5, 0.13)
        const lensR = lens.clone()
        lensR.translate(0.1, 0, 0)
        headParts.push(paintGeo(band, outfit.leather), paintGeo(lens, '#d7b15a'), paintGeo(lensR, '#d7b15a'))
    }
    for (let i = 0; i < headParts.length; i++) bodyParts.push(headParts[i])
    addMesh(chest, mergePainted(bodyParts), bodyMat, true)

    const scarfRoot = new THREE.Group()
    scarfRoot.name = 'scarf-tail'
    scarfRoot.position.set(0.04, 0.22, -0.08)
    chest.add(scarfRoot)
    const scarfSegs: THREE.Object3D[] = [scarfRoot]
    const scarfBits: THREE.BufferGeometry[] = []
    for (let i = 0; i < 3; i++) {
        const clothBit = new THREE.BoxGeometry(0.08, 0.03, 0.13)
        clothBit.translate(0, 0, -0.06 - i * 0.12)
        scarfBits.push(paintGeo(clothBit, outfit.scarf))
    }
    addMesh(scarfRoot, mergePainted(scarfBits), bodyMat, false)

    const hemRoot = new THREE.Group()
    hemRoot.name = 'cloak-hem'
    hemRoot.position.set(0, -0.18, -0.06)
    chest.add(hemRoot)
    const hemBit = new THREE.CylinderGeometry(0.3, 0.38, 0.16, 8, 1, true, Math.PI * 0.2, Math.PI * 1.6)
    hemBit.translate(0, -0.08, -0.02)
    addMesh(hemRoot, mergePainted([paintGeo(hemBit, opts.role === 'player' ? outfit.trim : outfit.cloak)]), bodyMat, false)

    function makeArm(side: number, name: string, handName: string): THREE.Group {
        const arm = new THREE.Group()
        arm.name = name
        arm.position.set(side * 0.24, 0.16, 0)
        chest.add(arm)
        const sleeve = limb(outfit.tunic, 0.055, 0.22)
        const lower = new THREE.CylinderGeometry(0.042, 0.048, 0.2, 6)
        lower.translate(0, -0.32, 0)
        const palm = new THREE.SphereGeometry(0.04, 6, 5)
        palm.translate(0, -0.44, 0)
        addMesh(arm, mergePainted([sleeve, paintGeo(lower, outfit.skin), paintGeo(palm, outfit.skin)]), bodyMat, false)
        const forearm = new THREE.Group()
        forearm.position.y = -0.22
        arm.add(forearm)
        const hand = new THREE.Group()
        hand.name = handName
        hand.position.y = -0.22
        if (handName === 'hand_r') hand.rotation.set(1.15, 0.12, 0.18)
        forearm.add(hand)
        arm.userData.forearm = forearm
        return arm
    }
    const armL = makeArm(-1, 'arm_l', 'hand_l')
    const armR = makeArm(1, 'arm_r', 'hand_r')

    function makeLeg(side: number, footName: string): THREE.Group {
        const leg = new THREE.Group()
        leg.name = side < 0 ? 'leg_l' : 'leg_r'
        leg.position.set(side * 0.09, -0.08, 0)
        pelvis.add(leg)
        const thigh = limb(outfit.pants, 0.065, 0.32)
        const shinMesh = limb(outfit.pants, 0.055, 0.28)
        shinMesh.translate(0, -0.32, 0)
        const boot = new THREE.BoxGeometry(0.1, 0.1, 0.18)
        boot.translate(0, -0.62, 0.04)
        const cuff = new THREE.CylinderGeometry(0.06, 0.065, 0.08, 6)
        cuff.translate(0, -0.56, 0)
        addMesh(leg, mergePainted([thigh, shinMesh, paintGeo(boot, outfit.leather), paintGeo(cuff, outfit.leather)]), bodyMat, false)
        const shin = new THREE.Group()
        shin.position.y = -0.32
        leg.add(shin)
        const foot = new THREE.Group()
        foot.name = footName
        foot.position.y = -0.28
        shin.add(foot)
        leg.userData.shin = shin
        return leg
    }
    const legL = makeLeg(-1, 'foot_l')
    const legR = makeLeg(1, 'foot_r')

    const bound = bindClips(root)
    root.userData.rig = {
        pelvis, spine, chest, head, armL, armR, legL, legR, scarfSegs, hemRoot,
        phase: 0,
        anim: 'idle',
    }
    root.userData.pose = (anim: string, time: number, speed: number, swing: number): void => {
        poseTraveler(root, anim, time, speed, swing)
    }
    return { root, mixer: bound.mixer, clips: bound.clips }
}

export function poseTraveler(root: THREE.Object3D, anim: string, time: number, speed: number, swing: number): void {
    const rig = root.userData.rig as {
        pelvis: THREE.Object3D
        spine: THREE.Object3D
        chest: THREE.Object3D
        head: THREE.Object3D
        armL: THREE.Object3D
        armR: THREE.Object3D
        legL: THREE.Object3D
        legR: THREE.Object3D
        scarfSegs: THREE.Object3D[]
        hemRoot?: THREE.Object3D
        phase: number
    } | undefined
    if (rig == null) return
    dressNpcHipWeapon(root)
    const walk = anim === 'walk' || anim === 'run'
    const run = anim === 'run'
    const jump = anim === 'jump' || anim === 'jumpLoop' || anim === 'jumpStart' || anim === 'jumpLand'
    const freq = run ? 10 : walk ? 7 : 1.6
    const amp = run ? 0.72 : walk ? 0.48 : 0.06
    const phase = time * freq
    rig.phase = phase
    rig.armL.rotation.y = 0
    rig.armL.rotation.z = 0
    rig.armR.rotation.y = 0
    rig.pelvis.rotation.set(0, 0, 0)
    rig.spine.rotation.set(0, 0, 0)
    rig.chest.rotation.z = 0
    rig.head.rotation.z = 0
    const ability = poseAbility(rig, anim, time, swing)
    if (!ability) {
        const swingLeg = Math.sin(phase) * amp
        const swingArm = Math.sin(phase) * amp * 0.85
        rig.legL.rotation.x = jump ? -0.35 : swingLeg
        rig.legR.rotation.x = jump ? 0.25 : -swingLeg
        const shinL = rig.legL.userData.shin as THREE.Object3D
        const shinR = rig.legR.userData.shin as THREE.Object3D
        if (shinL != null) shinL.rotation.x = jump ? 0.45 : Math.max(0, -swingLeg) * 0.7
        if (shinR != null) shinR.rotation.x = jump ? 0.35 : Math.max(0, swingLeg) * 0.7
        rig.armL.rotation.x = jump ? -0.8 : -swingArm + swing * 0.2
        rig.armR.rotation.x = jump ? -0.6 : swingArm - swing * 1.15
        rig.armR.rotation.z = -swing * 0.35
        rig.chest.rotation.y = walk ? Math.sin(phase) * 0.08 : 0
        rig.chest.rotation.x = run ? 0.12 : 0
        rig.head.rotation.x = Math.sin(time * 1.4) * 0.03
        rig.head.rotation.y = walk ? 0 : Math.sin(time * 0.7) * 0.04
        rig.pelvis.position.y = 0.78 + (walk ? Math.abs(Math.sin(phase)) * 0.03 : Math.sin(time * 1.55) * 0.014)
        rig.chest.rotation.x = walk ? rig.chest.rotation.x : Math.sin(time * 1.55) * 0.018
        if (anim === 'glide' || anim === 'fall') {
            rig.armL.rotation.z = 0.85
            rig.armR.rotation.z = -0.85
            rig.armL.rotation.x = -0.2
            rig.armR.rotation.x = -0.2
            rig.chest.rotation.x = anim === 'fall' ? 0.28 : -0.08
        } else if (anim === 'hurt') {
            rig.chest.rotation.x = -0.22
            rig.head.rotation.x = -0.18
            rig.armL.rotation.x = -0.4
        } else if (anim === 'attack' && swing <= 0) {
            rig.armR.rotation.x = -1.15
            rig.armR.rotation.z = -0.45
            rig.chest.rotation.y = 0.18
        }
    }
    if (anim === 'wave') {
        rig.armR.rotation.x = -2.35
        rig.armR.rotation.z = -0.35 + Math.sin(time * 8.0) * 0.45
        rig.armL.rotation.x = -0.15
        rig.head.rotation.z = 0.12
        rig.head.rotation.x = -0.06
        rig.pelvis.position.y = 0.78
    } else if (anim === 'dance') {
        const beat = Math.sin(time * 8.0)
        rig.pelvis.position.y = 0.78 + Math.abs(beat) * 0.06
        rig.armL.rotation.x = -0.4 + beat * 0.7
        rig.armR.rotation.x = -0.4 - beat * 0.7
        rig.armL.rotation.z = 0.35
        rig.armR.rotation.z = -0.35
        rig.chest.rotation.y = beat * 0.18
        rig.head.rotation.z = beat * 0.08
    } else if (anim === 'cheer') {
        const hop = Math.abs(Math.sin(time * 7.0))
        rig.pelvis.position.y = 0.78 + hop * 0.12
        rig.armL.rotation.x = -2.7
        rig.armR.rotation.x = -2.7
        rig.armL.rotation.z = 0.45
        rig.armR.rotation.z = -0.45
        rig.head.rotation.x = -0.12
    }
    const flutter = walk || run || anim === 'spin' || anim === 'gale' || anim === 'dance' ? 0.48 + speed * 0.05 : 0.18
    const scarfBoost = anim === 'spin' || anim === 'gale' || anim === 'glide' ? 1.35 : 1
    for (let i = 0; i < rig.scarfSegs.length; i++) {
        rig.scarfSegs[i].rotation.x = 0.32 + Math.sin(time * 5.4 + i) * flutter * scarfBoost
        rig.scarfSegs[i].rotation.z = Math.sin(time * 3.6 + i * 0.7) * (walk || run ? 0.28 : 0.16) * scarfBoost
        rig.scarfSegs[i].rotation.y = Math.sin(time * 2.8 + i) * (walk || run ? 0.18 : 0.06)
    }
    if (rig.hemRoot != null) {
        const bounce = walk || run ? Math.abs(Math.sin(phase)) * (run ? 0.07 : 0.045) : Math.sin(time * 1.6) * 0.008
        rig.hemRoot.position.y = -0.18 - bounce
        rig.hemRoot.rotation.x = walk || run ? Math.sin(phase) * 0.08 : (anim === 'gale' || anim === 'glide' ? -0.35 : 0)
        rig.hemRoot.rotation.z = walk || run ? Math.sin(phase * 0.5) * 0.05 : (anim === 'spin' ? Math.sin(time * 14) * 0.2 : 0)
        if (anim === 'gale' || anim === 'glide') rig.hemRoot.scale.set(1.15, 1.2, 1.15)
        else rig.hemRoot.scale.set(1, 1, 1)
    }
}

function poseAbility(
    rig: {
        pelvis: THREE.Object3D
        spine: THREE.Object3D
        chest: THREE.Object3D
        head: THREE.Object3D
        armL: THREE.Object3D
        armR: THREE.Object3D
        legL: THREE.Object3D
        legR: THREE.Object3D
    },
    anim: string,
    time: number,
    swing: number
): boolean {
    const shinL = rig.legL.userData.shin as THREE.Object3D
    const shinR = rig.legR.userData.shin as THREE.Object3D
    if (shinL != null) shinL.rotation.x = 0
    if (shinR != null) shinR.rotation.x = 0
    if (anim === 'gale') {
        const lift = Math.min(1, 0.35 + Math.sin(time * 3) * 0.08)
        rig.pelvis.position.y = 0.66
        rig.legL.rotation.x = 0.72
        rig.legR.rotation.x = 0.48
        if (shinL != null) shinL.rotation.x = 0.85
        if (shinR != null) shinR.rotation.x = 0.7
        rig.armL.rotation.x = -2.85
        rig.armR.rotation.x = -2.85
        rig.armL.rotation.z = 0.55
        rig.armR.rotation.z = -0.55
        rig.chest.rotation.x = -0.28 * lift
        rig.head.rotation.x = -0.35
        return true
    }
    if (anim === 'spin') {
        rig.pelvis.position.y = 0.76
        rig.chest.rotation.y = time * 14
        rig.spine.rotation.y = time * 6
        rig.armR.rotation.x = -1.55
        rig.armR.rotation.z = -1.45
        rig.armL.rotation.x = -0.55
        rig.armL.rotation.z = 1.25
        rig.legL.rotation.x = 0.28
        rig.legR.rotation.x = -0.22
        return true
    }
    if (anim === 'ward' || anim === 'guard') {
        rig.pelvis.position.y = 0.7
        rig.legL.rotation.x = 0.42
        rig.legR.rotation.x = -0.18
        if (shinL != null) shinL.rotation.x = 0.28
        rig.armL.rotation.x = -1.55
        rig.armL.rotation.z = 0.85
        rig.armR.rotation.x = -0.95
        rig.armR.rotation.z = -0.35
        rig.chest.rotation.x = 0.12
        rig.head.rotation.x = 0.05
        return true
    }
    if (anim === 'pulse') {
        rig.pelvis.position.y = 0.52
        rig.legL.rotation.x = 1.25
        rig.legR.rotation.x = 0.22
        if (shinL != null) shinL.rotation.x = 1.35
        rig.armR.rotation.x = 1.15
        rig.armL.rotation.x = -0.35
        rig.chest.rotation.x = 0.62
        rig.head.rotation.x = 0.42
        return true
    }
    if (anim === 'dodge') {
        rig.pelvis.position.y = 0.52
        rig.pelvis.rotation.z = 0.62
        rig.chest.rotation.z = 0.38
        rig.legL.rotation.x = 0.95
        rig.legR.rotation.x = -0.45
        rig.armL.rotation.x = -0.85
        rig.armR.rotation.x = 0.55
        rig.armL.rotation.z = 0.4
        return true
    }
    if (anim === 'windup') {
        const lean = Math.min(1, swing > 0 ? swing : 0.7)
        rig.pelvis.position.y = 0.72
        rig.chest.rotation.y = -0.55 * lean
        rig.armR.rotation.x = 0.85 * lean
        rig.armR.rotation.z = -0.55
        rig.armL.rotation.x = -0.35
        rig.legL.rotation.x = 0.22
        rig.head.rotation.x = 0.08
        return true
    }
    if (anim === 'cast') {
        const lift = 0.55 + Math.sin(time * 3.4) * 0.06
        rig.pelvis.position.y = 0.74
        rig.legL.rotation.x = 0.18
        rig.legR.rotation.x = -0.12
        if (shinL != null) shinL.rotation.x = 0.16
        rig.armL.rotation.x = -2.15
        rig.armR.rotation.x = -2.45
        rig.armL.rotation.z = 0.42
        rig.armR.rotation.z = -0.28
        rig.chest.rotation.x = -0.18 * lift
        rig.head.rotation.x = -0.22
        return true
    }
    if (anim === 'ready') {
        rig.pelvis.position.y = 0.68
        rig.legL.rotation.x = 0.38
        rig.legR.rotation.x = -0.22
        if (shinL != null) shinL.rotation.x = 0.32
        if (shinR != null) shinR.rotation.x = 0.18
        rig.armL.rotation.x = -0.72
        rig.armL.rotation.z = 0.38
        rig.armR.rotation.x = -1.05
        rig.armR.rotation.z = -0.42
        rig.chest.rotation.x = 0.1
        rig.chest.rotation.y = 0.16
        rig.head.rotation.x = 0.04
        return true
    }
    return false
}

export function makeTravelerAbilityAura(kind: string): THREE.Group {
    const group = new THREE.Group()
    group.name = 'traveler-ability-aura'
    const hex = kind === 'gale' ? '#4fd1c5'
        : kind === 'spin' ? '#f6ad55'
            : kind === 'ward' || kind === 'guard' ? '#63b3ed'
                : kind === 'pulse' ? '#d6bcfa'
                    : '#e6fffa'
    const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.55, 20),
        new THREE.MeshBasicMaterial({
            color: new THREE.Color(hex).convertSRGBToLinear(),
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
            side: THREE.DoubleSide,
        })
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.04
    ring.castShadow = false
    group.add(ring)
    return group
}

function dressNpcHipWeapon(root: THREE.Object3D): void {
    if (root.userData.role !== 'npc') return
    const weapon = root.getObjectByName('weapon')
    if (weapon == null) return
    if (weapon.userData.owHipDressed !== true) {
        weapon.userData.owHipDressed = true
        const steel = lin('#c5c0b6')
        const wood = lin('#6b4a2e')
        weapon.traverse((obj) => {
            const mesh = obj as THREE.Mesh
            if (mesh.isMesh !== true) return
            const mat = mesh.material as THREE.MeshStandardMaterial
            if (mat == null || mat.color == null) return
            const luma = mat.color.r * 0.3 + mat.color.g * 0.5 + mat.color.b * 0.2
            if (luma > 0.45) mat.color.copy(steel)
            else mat.color.copy(wood)
            if (mat.emissive != null) {
                mat.emissive.copy(mat.color).multiplyScalar(0.08)
                mat.emissiveIntensity = 0.12
            }
            mesh.castShadow = false
        })
        mergeNpcWeapon(weapon)
        weapon.scale.setScalar(0.7)
    }
    weapon.position.set(0.05, -0.04, 0.01)
}

function mergeNpcWeapon(weapon: THREE.Object3D): void {
    if (weapon.userData.owWeaponMerged === true) return
    weapon.updateMatrixWorld(true)
    const inv = new THREE.Matrix4().copy(weapon.matrixWorld).invert()
    const parts: THREE.BufferGeometry[] = []
    const doomed: THREE.Object3D[] = []
    weapon.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (mesh.isMesh !== true || mesh.geometry == null) return
        const geo = mesh.geometry.clone()
        if (geo.getAttribute('uv') != null) geo.deleteAttribute('uv')
        const local = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld)
        geo.applyMatrix4(local)
        const mat = mesh.material as THREE.MeshStandardMaterial
        const hexColor = mat != null && mat.color != null ? mat.color : lin('#c5c0b6')
        const count = geo.getAttribute('position').count
        const colors = new Float32Array(count * 3)
        for (let i = 0; i < count; i++) {
            colors[i * 3] = hexColor.r
            colors[i * 3 + 1] = hexColor.g
            colors[i * 3 + 2] = hexColor.b
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        if (geo.index != null) {
            const flat = geo.toNonIndexed()
            geo.dispose()
            parts.push(flat)
        } else {
            parts.push(geo)
        }
        doomed.push(mesh)
    })
    if (parts.length === 0) return
    for (let i = 0; i < parts.length; i++) {
        if (parts[i].getAttribute('normal') == null) parts[i].computeVertexNormals()
    }
    const merged = BufferGeometryUtils.mergeBufferGeometries(parts, false)
    for (let i = 0; i < parts.length; i++) parts[i].dispose()
    if (merged == null) return
    merged.computeVertexNormals()
    for (let i = 0; i < doomed.length; i++) {
        const mesh = doomed[i] as THREE.Mesh
        if (mesh.parent != null) mesh.parent.remove(mesh)
        if (mesh.geometry != null) mesh.geometry.dispose()
    }
    const blade = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.42,
        metalness: 0.38,
    }))
    blade.castShadow = false
    blade.frustumCulled = false
    blade.name = 'weapon-merged'
    weapon.add(blade)
    weapon.userData.owWeaponMerged = true
}

export function redressTraveler(root: THREE.Object3D, opts: TravelerOpts): void {
    const next = makeTraveler(opts)
    const parent = root.parent
    if (parent == null) return
    const pos = root.position.clone()
    const rot = root.rotation.clone()
    const scale = root.scale.clone()
    parent.remove(root)
    next.root.position.copy(pos)
    next.root.rotation.copy(rot)
    next.root.scale.copy(scale)
    parent.add(next.root)
    parent.userData.replacedTraveler = next
}

type DustPuff = { mesh: THREE.Mesh, life: number }
const dustPool: DustPuff[] = []
let dustReady = false

export function ensureDust(scene: THREE.Scene): void {
    if (dustReady) return
    dustReady = true
    const mat = new THREE.MeshBasicMaterial({
        color: lin('#e8d2b0'),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
    })
    for (let i = 0; i < 4; i++) {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.08, 5, 4), mat.clone())
        mesh.visible = false
        mesh.name = 'dust-puff'
        mesh.frustumCulled = false
        scene.add(mesh)
        dustPool.push({ mesh, life: 0 })
    }
}

export function puffDust(x: number, y: number, z: number): void {
    for (let i = 0; i < dustPool.length; i++) {
        if (dustPool[i].life > 0) continue
        dustPool[i].life = 0.38
        dustPool[i].mesh.visible = true
        dustPool[i].mesh.position.set(x, y + 0.06, z)
        dustPool[i].mesh.scale.setScalar(0.6)
        return
    }
}

export function disposeDust(): void {
    for (let i = 0; i < dustPool.length; i++) {
        const mesh = dustPool[i].mesh
        if (mesh.parent != null) mesh.parent.remove(mesh)
        mesh.geometry.dispose()
        const mat = mesh.material
        if (!Array.isArray(mat)) mat.dispose()
    }
    dustPool.length = 0
    dustReady = false
}

export function tickDust(dt: number): void {
    for (let i = 0; i < dustPool.length; i++) {
        const puff = dustPool[i]
        if (puff.life <= 0) continue
        puff.life -= dt
        puff.mesh.position.y += dt * 0.35
        puff.mesh.scale.addScalar(dt * 1.4)
        const mat = puff.mesh.material as THREE.MeshBasicMaterial
        mat.opacity = Math.max(0, puff.life * 1.1)
        if (puff.life <= 0) puff.mesh.visible = false
    }
}

export function findTraveler(root: THREE.Object3D | null): THREE.Object3D | null {
    if (root == null) return null
    if (root.userData.traveler === true) return root
    for (let i = 0; i < root.children.length; i++) {
        if (root.children[i].userData.traveler === true) return root.children[i]
    }
    return root.getObjectByName('traveler')
}

// Keep a dummy export so unused helper stays referenced if a bundler tree-shakes oddly.
void dummyClips
