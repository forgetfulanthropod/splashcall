import * as THREE from 'three'
import { lookEquals, lookFromPresence, normalizeAvatarLook } from './avatar-look'
import { ellipsizeName, wrapSpeechText } from './speech-clamp'
import { findTraveler, makeTraveler, poseTraveler } from './traveler'

export type RemoteEmoteAnim = 'wave' | 'dance' | 'cheer'

export type RemotePlayerInput = {
    id: string
    name?: string
    color?: string | number
    x: number
    y?: number
    z: number
    yaw: number
    anim?: number // 0 idle, 1 walk, 2 run, 3 jump
    moving?: boolean // if anim is omitted, moving === true -> walk (1), false -> idle (0)
    emote?: string | null
    emoteAnim?: RemoteEmoteAnim | null
    emoteAt?: number
    chat?: string | null
    isHost?: boolean
    look?: { color?: string, accent?: string, parts?: { hat?: string, face?: string, tunic?: string }, body?: string, hat?: string, tunic?: string, face?: string } | null
    avatar?: { color?: string, accent?: string, parts?: { hat?: string, face?: string, tunic?: string } } | null
    body?: string
    hat?: string
    tunic?: string
    face?: string
}

export type RemotePlayerState = {
    id: string
    name: string
    x: number
    y: number
    z: number
    emote: string | null
}

export type HeightAt = (x: number, z: number) => number

type SpeechSprite = {
    sprite: THREE.Sprite
    texture: THREE.CanvasTexture
    born: number
    life: number
}

type RemoteAvatar = {
    id: string
    name: string
    color: string
    isHost: boolean
    root: THREE.Group
    traveler: THREE.Object3D
    mixer: THREE.AnimationMixer
    from: { x: number, y: number, z: number, yaw: number }
    to: { x: number, y: number, z: number, yaw: number }
    started: number
    anim: number
    movingHint: boolean
    lastX: number
    lastZ: number
    emote: string | null
    emoteAnim: RemoteEmoteAnim | null
    emoteAt: number
    chat: string | null
    nameplate: THREE.Sprite | null
    bubble: SpeechSprite | null
    bubbleText: string | null
    look: { color: string, accent: string, parts: { hat: string, face: string, tunic: string } } | null
    shadowIndex: number
}

const JEWELS = ['#c43e6a', '#2e7e9a', '#d4a017', '#5b4db0', '#1f8a5b', '#d4652f', '#3d6fd4', '#b03d8a']
const SPEECH_LIFE = 4.5

function lin(hex: string): THREE.Color {
    return new THREE.Color(hex).convertSRGBToLinear()
}

function hashId(text: string): number {
    let h = 2166136261
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
    return h >>> 0
}

export function jewelToneFor(id: string, color?: string | number): string {
    if (typeof color === 'number' && Number.isFinite(color)) {
        const hex = '#' + ('000000' + (color >>> 0).toString(16)).slice(-6)
        return hex
    }
    if (typeof color === 'string' && color.length > 0) {
        if (color.charAt(0) === '#') return color
        const named = new THREE.Color(color)
        return '#' + named.getHexString()
    }
    return JEWELS[hashId(id || 'visitor') % JEWELS.length]
}

export function detectEmoteAnim(emote?: string | null, explicit?: RemoteEmoteAnim | null): RemoteEmoteAnim | null {
    if (explicit === 'wave' || explicit === 'dance' || explicit === 'cheer') return explicit
    if (emote == null) return null
    const text = String(emote).trim().toLowerCase().replace(/^\/e\s+/, '')
    if (text === 'wave' || text.indexOf('wave') === 0) return 'wave'
    if (text === 'dance' || text.indexOf('dance') === 0) return 'dance'
    if (text === 'cheer' || text.indexOf('cheer') === 0) return 'cheer'
    return null
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const radius = Math.min(r, w / 2, h / 2)
    ctx.beginPath()
    ctx.moveTo(x + radius, y)
    ctx.arcTo(x + w, y, x + w, y + h, radius)
    ctx.arcTo(x + w, y + h, x, y + h, radius)
    ctx.arcTo(x, y + h, x, y, radius)
    ctx.arcTo(x, y, x + w, y, radius)
    ctx.closePath()
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D } | null {
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (ctx == null) return null
    return { canvas, ctx }
}

export function makeNameplateSprite(name: string, isHost: boolean, look?: { color?: string, accent?: string, parts?: { hat?: string, face?: string, tunic?: string } } | null): THREE.Sprite | null {
    const made = makeCanvas(512, 128)
    if (made == null) return null
    const ctx = made.ctx
    ctx.clearRect(0, 0, 512, 128)
    const label = ellipsizeName(name || 'Visitor', 16)
    ctx.font = 'bold 44px sans-serif'
    const textW = Math.min(420, ctx.measureText(label).width)
    const pillW = Math.max(160, textW + (isHost ? 78 : 48) + (look != null ? 36 : 0))
    const x = (512 - pillW) / 2
    ctx.fillStyle = 'rgba(28, 24, 20, 0.72)'
    roundRect(ctx, x, 28, pillW, 72, 36)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 236, 196, 0.9)'
    ctx.lineWidth = 4
    roundRect(ctx, x, 28, pillW, 72, 36)
    ctx.stroke()
    if (isHost) {
        ctx.fillStyle = '#f2c14e'
        ctx.font = 'bold 40px sans-serif'
        ctx.fillText('★', x + 18, 80)
    }
    let textX = x + (isHost ? 62 : 24)
    if (look != null) {
        const clean = normalizeAvatarLook(look)
        ctx.fillStyle = clean.accent
        ctx.beginPath()
        ctx.arc(textX + 12, 64, 12, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = clean.color
        ctx.beginPath()
        ctx.arc(textX + 12, 64, 7, 0, Math.PI * 2)
        ctx.fill()
        textX += 28
    }
    ctx.fillStyle = '#fff8ea'
    ctx.font = 'bold 40px sans-serif'
    ctx.fillText(label, textX, 80)
    const texture = new THREE.CanvasTexture(made.canvas)
    texture.encoding = THREE.sRGBEncoding
    texture.needsUpdate = true
    const mat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        fog: false,
    })
    const sprite = new THREE.Sprite(mat)
    sprite.scale.set(1.55, 0.39, 1)
    sprite.center.set(0.5, 0)
    sprite.name = 'remote-nameplate'
    sprite.renderOrder = 6
    return sprite
}

export function makeSpeechSprite(text: string): SpeechSprite | null {
    const made = makeCanvas(640, 220)
    if (made == null) return null
    const ctx = made.ctx
    const lines = wrapSpeechText(text, 22)
    ctx.clearRect(0, 0, 640, 220)
    ctx.font = 'bold 36px sans-serif'
    let textW = 120
    for (let i = 0; i < lines.length; i++) textW = Math.max(textW, ctx.measureText(lines[i]).width)
    const pillW = Math.max(180, Math.min(560, textW + 56))
    const pillH = 46 + lines.length * 40
    const x = (640 - pillW) / 2
    ctx.fillStyle = '#fff6e4'
    roundRect(ctx, x, 18, pillW, pillH, 28)
    ctx.fill()
    ctx.strokeStyle = '#d7c4a2'
    ctx.lineWidth = 5
    roundRect(ctx, x, 18, pillW, pillH, 28)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(320 - 16, 18 + pillH - 4)
    ctx.lineTo(320, 18 + pillH + 32)
    ctx.lineTo(320 + 16, 18 + pillH - 4)
    ctx.closePath()
    ctx.fillStyle = '#fff6e4'
    ctx.fill()
    ctx.fillStyle = '#2a241c'
    ctx.font = 'bold 36px sans-serif'
    ctx.textAlign = 'center'
    for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], 320, 58 + i * 38)
    const texture = new THREE.CanvasTexture(made.canvas)
    texture.encoding = THREE.sRGBEncoding
    texture.needsUpdate = true
    const mat = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        fog: false,
    })
    const sprite = new THREE.Sprite(mat)
    sprite.scale.set(1.85, 0.64, 1)
    sprite.center.set(0.5, 0)
    sprite.name = 'speech-bubble'
    sprite.renderOrder = 7
    return { sprite, texture, born: 0, life: SPEECH_LIFE }
}

function disposeSprite(sprite: THREE.Sprite | null): void {
    if (sprite == null) return
    if (sprite.parent != null) sprite.parent.remove(sprite)
    const mat = sprite.material as THREE.SpriteMaterial
    if (mat.map != null) mat.map.dispose()
    mat.dispose()
}

function lerpAngle(a: number, b: number, t: number): number {
    let d = b - a
    while (d > Math.PI) d -= Math.PI * 2
    while (d < -Math.PI) d += Math.PI * 2
    return a + d * t
}

function smoothstep(t: number): number {
    const k = Math.max(0, Math.min(1, t))
    return k * k * (3 - 2 * k)
}

export type ContactShadowField = {
    mesh: THREE.InstancedMesh
    set: (index: number, x: number, y: number, z: number, scale: number) => void
    hide: (index: number) => void
    commit: () => void
}

let sharedShadowTex: THREE.CanvasTexture | null = null

export function contactShadowTexture(): THREE.CanvasTexture {
    if (sharedShadowTex != null) return sharedShadowTex
    const made = makeCanvas(128, 128)
    if (made == null) {
        const data = new Uint8Array([0, 0, 0, 0])
        const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat)
        tex.needsUpdate = true
        sharedShadowTex = tex as unknown as THREE.CanvasTexture
        return sharedShadowTex
    }
    const ctx = made.ctx
    const grd = ctx.createRadialGradient(64, 64, 6, 64, 64, 62)
    grd.addColorStop(0, 'rgba(28, 22, 16, 0.46)')
    grd.addColorStop(0.45, 'rgba(28, 22, 16, 0.22)')
    grd.addColorStop(1, 'rgba(28, 22, 16, 0)')
    ctx.fillStyle = grd
    ctx.fillRect(0, 0, 128, 128)
    sharedShadowTex = new THREE.CanvasTexture(made.canvas)
    sharedShadowTex.encoding = THREE.LinearEncoding
    sharedShadowTex.needsUpdate = true
    return sharedShadowTex
}

export function createContactShadowField(capacity: number): ContactShadowField {
    const geo = new THREE.CircleGeometry(1, 12)
    geo.rotateX(-Math.PI / 2)
    const mat = new THREE.MeshBasicMaterial({
        map: contactShadowTexture(),
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
    })
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(8, capacity))
    mesh.count = Math.max(8, capacity)
    mesh.frustumCulled = false
    mesh.name = 'contact-shadows'
    mesh.renderOrder = 1
    mesh.castShadow = false
    mesh.receiveShadow = false
    const dummy = new THREE.Object3D()
    const hideMat = new THREE.Matrix4().makeScale(0, 0, 0)
    for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, hideMat)
    mesh.instanceMatrix.needsUpdate = true
    return {
        mesh,
        set(index: number, x: number, y: number, z: number, scale: number): void {
            if (index < 0 || index >= mesh.count) return
            dummy.position.set(x, y + 0.03, z)
            dummy.rotation.set(0, 0, 0)
            dummy.scale.set(scale, 1, scale * 0.82)
            dummy.updateMatrix()
            mesh.setMatrixAt(index, dummy.matrix)
        },
        hide(index: number): void {
            if (index < 0 || index >= mesh.count) return
            mesh.setMatrixAt(index, hideMat)
        },
        commit(): void {
            mesh.instanceMatrix.needsUpdate = true
        },
    }
}

export type RemoteAvatarSystem = {
    root: THREE.Group
    upsert: (player: RemotePlayerInput) => void
    remove: (id: string) => void
    clear: () => void
    list: () => RemotePlayerState[]
    tick: (dt: number, time: number, reduceMotion: boolean) => void
    bubbles: () => { id: string, text: string, x: number, y: number, z: number }[]
    plates: () => { id: string, name: string, x: number, y: number, z: number, color: string }[]
    sceneIds: () => string[]
    bindShadows: (field: ContactShadowField, startIndex: number) => void
    dispose: () => void
}

export function createRemoteAvatarSystem(
    scene: THREE.Scene,
    heightAt: HeightAt,
    biome: string
): RemoteAvatarSystem {
    const root = new THREE.Group()
    root.name = 'remote-avatars'
    scene.add(root)
    const avatars = new Map<string, RemoteAvatar>()
    let shadows: ContactShadowField | null = null
    let shadowBase = 0
    const freeSlots: number[] = []
    let nextSlot = 0

    function allocSlot(): number {
        if (freeSlots.length > 0) return freeSlots.pop() as number
        const slot = nextSlot
        nextSlot += 1
        return slot
    }

    function groundY(player: RemotePlayerInput): number {
        if (typeof player.y === 'number' && Number.isFinite(player.y)) return player.y
        return heightAt(player.x, player.z)
    }

    function resolveAnim(player: RemotePlayerInput, prev: RemoteAvatar | null): number {
        if (typeof player.anim === 'number' && Number.isFinite(player.anim)) {
            return Math.max(0, Math.min(3, player.anim | 0))
        }
        if (player.moving === true) return 1
        if (player.moving === false) return 0
        if (prev != null) {
            const dist = Math.hypot(player.x - prev.lastX, player.z - prev.lastZ)
            if (dist > 0.045) return dist > 0.22 ? 2 : 1
        }
        return 0
    }

    function speechText(player: RemotePlayerInput): string | null {
        if (typeof player.chat === 'string' && player.chat.length > 0) return player.chat
        if (typeof player.emote === 'string' && player.emote.length > 0) return player.emote
        return null
    }

    function ensureNameplate(avatar: RemoteAvatar): void {
        if (avatar.nameplate != null) return
        const plate = makeNameplateSprite(avatar.name, avatar.isHost, avatar.look)
        if (plate == null) return
        plate.position.set(0, 2.12, 0)
        plate.visible = false
        avatar.root.add(plate)
        avatar.nameplate = plate
    }

    function showBubble(avatar: RemoteAvatar, text: string, now: number): void {
        if (avatar.bubble != null) {
            disposeSprite(avatar.bubble.sprite)
            avatar.bubble = null
        }
        const bubble = makeSpeechSprite(text)
        if (bubble == null) return
        bubble.born = now
        bubble.sprite.position.set(0, 2.52, 0)
        bubble.sprite.visible = false
        avatar.root.add(bubble.sprite)
        avatar.bubble = bubble
        avatar.bubbleText = text
    }

    function tintTraveler(traveler: THREE.Object3D, hex: string): void {
        const tint = lin(hex)
        traveler.traverse((obj) => {
            const mesh = obj as THREE.Mesh
            if (mesh.isMesh !== true) return
            const mat = mesh.material as THREE.MeshStandardMaterial
            if (mat == null || mat.emissive == null) return
            mat.emissive.copy(tint).multiplyScalar(0.18)
            mat.emissiveIntensity = 0.22
        })
    }

    const system: RemoteAvatarSystem = {
        root,
        upsert(player: RemotePlayerInput): void {
            if (player == null || typeof player.id !== 'string' || player.id.length === 0) return
            const now = performance.now()
            const y = groundY(player)
            let avatar = avatars.get(player.id) || null
            const incomingLook = lookFromPresence(player)
            if (avatar == null) {
                const built = makeTraveler({
                    role: 'remote',
                    name: player.name,
                    id: player.id,
                    biome,
                    tint: jewelToneFor(player.id, player.color),
                    look: incomingLook,
                })
                const group = new THREE.Group()
                group.name = 'remote-' + player.id
                group.add(built.root)
                root.add(group)
                const color = jewelToneFor(player.id, player.color)
                tintTraveler(built.root, color)
                avatar = {
                    id: player.id,
                    name: player.name || 'Visitor',
                    color,
                    isHost: player.isHost === true,
                    root: group,
                    traveler: built.root,
                    mixer: built.mixer,
                    from: { x: player.x, y, z: player.z, yaw: player.yaw },
                    to: { x: player.x, y, z: player.z, yaw: player.yaw },
                    started: now,
                    anim: resolveAnim(player, null),
                    movingHint: player.moving === true,
                    lastX: player.x,
                    lastZ: player.z,
                    emote: player.emote == null ? null : player.emote,
                    emoteAnim: detectEmoteAnim(player.emote, player.emoteAnim),
                    emoteAt: typeof player.emoteAt === 'number' ? player.emoteAt : now,
                    chat: player.chat == null ? null : player.chat,
                    nameplate: null,
                    bubble: null,
                    bubbleText: null,
                    look: incomingLook,
                    shadowIndex: allocSlot(),
                }
                avatars.set(player.id, avatar)
                group.position.set(player.x, y, player.z)
                group.rotation.y = player.yaw
                ensureNameplate(avatar)
                const spoken = speechText(player)
                if (spoken != null) showBubble(avatar, spoken, now)
                return
            }
            const rendered = currentPose(avatar, now)
            avatar.from = rendered
            avatar.to = { x: player.x, y, z: player.z, yaw: player.yaw }
            avatar.started = now
            avatar.anim = resolveAnim(player, avatar)
            avatar.movingHint = player.moving === true
            avatar.lastX = player.x
            avatar.lastZ = player.z
            if (player.name != null && player.name !== avatar.name) {
                avatar.name = player.name
                disposeSprite(avatar.nameplate)
                avatar.nameplate = null
                ensureNameplate(avatar)
            }
            if (player.isHost === true && !avatar.isHost) {
                avatar.isHost = true
                disposeSprite(avatar.nameplate)
                avatar.nameplate = null
                ensureNameplate(avatar)
            }
            if (player.color != null) {
                avatar.color = jewelToneFor(player.id, player.color)
                tintTraveler(avatar.traveler, avatar.color)
            }
            if (incomingLook != null && !lookEquals(incomingLook, avatar.look)) {
                avatar.look = incomingLook
                const rebuilt = makeTraveler({
                    role: 'remote',
                    name: avatar.name,
                    id: avatar.id,
                    biome,
                    tint: avatar.color,
                    look: incomingLook,
                })
                avatar.root.remove(avatar.traveler)
                avatar.root.add(rebuilt.root)
                avatar.traveler = rebuilt.root
                avatar.mixer = rebuilt.mixer
                disposeSprite(avatar.nameplate)
                avatar.nameplate = null
                ensureNameplate(avatar)
            }
            const nextEmote = player.emote == null ? null : player.emote
            const nextChat = player.chat == null ? null : player.chat
            const nextAt = typeof player.emoteAt === 'number' ? player.emoteAt : avatar.emoteAt
            const spoken = speechText(player)
            const retrigger = spoken != null && (
                nextEmote !== avatar.emote
                || nextChat !== avatar.chat
                || nextAt !== avatar.emoteAt
                || player.emoteAnim !== avatar.emoteAnim
            )
            avatar.emote = nextEmote
            avatar.chat = nextChat
            avatar.emoteAt = nextAt
            avatar.emoteAnim = detectEmoteAnim(player.emote, player.emoteAnim)
            if (retrigger && spoken != null) showBubble(avatar, spoken, now)
        },
        remove(id: string): void {
            const avatar = avatars.get(id)
            if (avatar == null) return
            disposeSprite(avatar.nameplate)
            avatar.nameplate = null
            if (avatar.bubble != null) disposeSprite(avatar.bubble.sprite)
            avatar.bubble = null
            avatar.bubbleText = null
            avatar.root.traverse((obj) => {
                const mesh = obj as THREE.Mesh
                if (mesh.isMesh !== true) return
                if (mesh.geometry != null) mesh.geometry.dispose()
                const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
                for (let i = 0; i < list.length; i++) {
                    if (list[i] != null) list[i].dispose()
                }
            })
            if (avatar.root.parent != null) avatar.root.parent.remove(avatar.root)
            if (shadows != null) shadows.hide(shadowBase + avatar.shadowIndex)
            freeSlots.push(avatar.shadowIndex)
            avatars.delete(id)
        },
        clear(): void {
            const ids: string[] = []
            avatars.forEach((_avatar, id) => ids.push(id))
            for (let i = 0; i < ids.length; i++) system.remove(ids[i])
        },
        list(): RemotePlayerState[] {
            const out: RemotePlayerState[] = []
            const now = performance.now()
            avatars.forEach((avatar) => {
                const pose = currentPose(avatar, now)
                out.push({
                    id: avatar.id,
                    name: avatar.name,
                    x: pose.x,
                    y: pose.y,
                    z: pose.z,
                    emote: avatar.emote,
                })
            })
            return out
        },
        plates(): { id: string, name: string, x: number, y: number, z: number, color: string }[] {
            const out: { id: string, name: string, x: number, y: number, z: number, color: string }[] = []
            const now = performance.now()
            avatars.forEach((avatar) => {
                const pose = currentPose(avatar, now)
                const color = avatar.look != null ? avatar.look.color : avatar.color
                out.push({ id: avatar.id, name: avatar.name, x: pose.x, y: pose.y, z: pose.z, color })
            })
            return out
        },
        sceneIds(): string[] {
            const ids: string[] = []
            avatars.forEach((_avatar, id) => ids.push(id))
            for (let i = 0; i < root.children.length; i++) {
                const name = root.children[i].name || ''
                if (name.indexOf('remote-') === 0) {
                    const id = name.slice(7)
                    if (ids.indexOf(id) < 0) ids.push(id)
                }
            }
            return ids
        },
        tick(dt: number, time: number, reduceMotion: boolean): void {
            const now = performance.now()
            avatars.forEach((avatar) => {
                const pose = currentPose(avatar, now)
                avatar.root.position.set(pose.x, pose.y, pose.z)
                avatar.root.rotation.y = pose.yaw
                const dist = Math.hypot(avatar.to.x - avatar.from.x, avatar.to.z - avatar.from.z)
                let animName = avatar.anim === 3 ? 'jump' : avatar.anim === 2 ? 'run' : avatar.anim === 1 ? 'walk' : 'idle'
                if (avatar.anim !== 3 && dist > 0.045 && now - avatar.started < 180) {
                    animName = dist > 0.22 || avatar.anim === 2 ? 'run' : 'walk'
                }
                if (avatar.emoteAnim != null && now - avatar.emoteAt < 2800) animName = avatar.emoteAnim
                const speed = animName === 'run' ? 4.2 : animName === 'walk' ? 2.2 : 0
                poseTraveler(avatar.traveler, animName, time, speed, 0)
                avatar.mixer.update(dt)
                if (avatar.bubble != null) {
                    const age = (now - avatar.bubble.born) / 1000
                    const mat = avatar.bubble.sprite.material as THREE.SpriteMaterial
                    if (age >= avatar.bubble.life) {
                        disposeSprite(avatar.bubble.sprite)
                        avatar.bubble = null
                        avatar.bubbleText = null
                    } else {
                        const fade = age > avatar.bubble.life - 0.55 ? Math.max(0, (avatar.bubble.life - age) / 0.55) : 1
                        const pop = age < 0.16 ? 0.72 + age / 0.16 * 0.28 : 1
                        mat.opacity = fade
                        avatar.bubble.sprite.scale.set(1.85 * pop, 0.64 * pop, 1)
                        avatar.bubble.sprite.position.y = 2.52 + (reduceMotion ? 0 : Math.sin(time * 2.2) * 0.03)
                    }
                }
                if (shadows != null) {
                    shadows.set(shadowBase + avatar.shadowIndex, pose.x, heightAt(pose.x, pose.z), pose.z, 0.62)
                }
            })
            if (shadows != null) shadows.commit()
        },
        bubbles(): { id: string, text: string, x: number, y: number, z: number }[] {
            const out: { id: string, text: string, x: number, y: number, z: number }[] = []
            const now = performance.now()
            avatars.forEach((avatar) => {
                if (avatar.bubble == null || avatar.bubbleText == null) return
                const pose = currentPose(avatar, now)
                out.push({ id: avatar.id, text: avatar.bubbleText, x: pose.x, y: pose.y, z: pose.z })
            })
            return out
        },
        bindShadows(field: ContactShadowField, startIndex: number): void {
            shadows = field
            shadowBase = startIndex
        },
        dispose(): void {
            system.clear()
            if (root.parent != null) root.parent.remove(root)
        },
    }
    return system
}

function currentPose(avatar: RemoteAvatar, now: number): { x: number, y: number, z: number, yaw: number } {
    const t = smoothstep((now - avatar.started) / 140)
    return {
        x: avatar.from.x + (avatar.to.x - avatar.from.x) * t,
        y: avatar.from.y + (avatar.to.y - avatar.from.y) * t,
        z: avatar.from.z + (avatar.to.z - avatar.from.z) * t,
        yaw: lerpAngle(avatar.from.yaw, avatar.to.yaw, t),
    }
}

export type LocalSpeechHandle = {
    set: (text: string | null) => void
    tick: (time: number, x: number, y: number, z: number, reduceMotion: boolean) => void
    current: () => string | null
    dispose: () => void
}

export function createLocalSpeech(scene: THREE.Scene): LocalSpeechHandle {
    let bubble: SpeechSprite | null = null
    let spoken: string | null = null
    return {
        set(text: string | null): void {
            if (bubble != null) {
                disposeSprite(bubble.sprite)
                bubble = null
            }
            spoken = text == null || text.length === 0 ? null : text
            if (spoken == null) return
            bubble = makeSpeechSprite(spoken)
            if (bubble == null) return
            bubble.born = performance.now()
            bubble.sprite.visible = false
            scene.add(bubble.sprite)
        },
        tick(time: number, x: number, y: number, z: number, reduceMotion: boolean): void {
            if (bubble == null) return
            const age = (performance.now() - bubble.born) / 1000
            const mat = bubble.sprite.material as THREE.SpriteMaterial
            if (age >= bubble.life) {
                disposeSprite(bubble.sprite)
                bubble = null
                spoken = null
                return
            }
            const fade = age > bubble.life - 0.55 ? Math.max(0, (bubble.life - age) / 0.55) : 1
            const pop = age < 0.16 ? 0.72 + age / 0.16 * 0.28 : 1
            mat.opacity = fade
            bubble.sprite.scale.set(1.85 * pop, 0.64 * pop, 1)
            bubble.sprite.position.set(x, y + 2.48 + (reduceMotion ? 0 : Math.sin(time * 2.2) * 0.03), z)
        },
        current(): string | null {
            return bubble == null ? null : spoken
        },
        dispose(): void {
            if (bubble != null) disposeSprite(bubble.sprite)
            bubble = null
        },
    }
}

void findTraveler
void lin
