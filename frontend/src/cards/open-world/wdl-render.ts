import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader'
import { WorldPortalDef } from './architecture'

export type WdlSpawn = { x: number, y?: number, z: number, yaw?: number }

export type WdlMeta = {
    id?: string
    code?: string
    name: string
    description?: string
    creator?: string
    tags?: string[]
    spawn?: WdlSpawn
}

export type WdlAtmosphere = {
    sky?: string
    timeOfDay?: string | number
    fog?: string | { color?: string, near?: number, far?: number }
    sun?: string | { color?: string, intensity?: number }
    mood?: string
}

export type WdlTerrain = {
    biome?: string
    seed?: number
    elevation?: number
    waterLevel?: number
    paths?: unknown
}

export type WdlEntityKind =
    | 'tree'
    | 'building'
    | 'landmark'
    | 'chest'
    | 'npc'
    | 'portal'
    | 'spawn-pad'
    | 'collectible'
    | 'prop'
    | 'sign'

export type WdlEntity = {
    id: string
    kind: WdlEntityKind
    name?: string
    x: number
    y?: number
    z: number
    yaw?: number
    scale?: number
    assetId?: string
    targetWorld?: string
    trigger?: unknown
}

export type WdlAsset = {
    id: string
    name?: string
    kind: 'texture' | 'sprite' | 'model'
    mimeType?: string
    attachTo?: 'prop' | 'sign' | 'sky' | 'terrain'
    source?: 'upload' | 'ai'
    dataUrl?: string
    url?: string
    sizeBytes?: number
}

export type WdlV1 = {
    wdlVersion: 1
    meta?: WdlMeta
    atmosphere?: WdlAtmosphere
    terrain?: WdlTerrain
    entities?: WdlEntity[] | { [key: string]: unknown }
    assets?: WdlAsset[]
}

export type HeightAt = (x: number, z: number) => number

export type WdlHost = {
    scene: THREE.Scene
    heightAt: HeightAt
    applyAtmosphere: (atmosphere: WdlAtmosphere) => void
    applyTerrainTint: (terrain: WdlTerrain) => void
    setPortals: (portals: WorldPortalDef[]) => void
    placeSpawnPad: (x: number, z: number) => void
}

type LoadedBit = {
    root: THREE.Object3D
    textures: THREE.Texture[]
}

function lin(hex: string): THREE.Color {
    return new THREE.Color(hex).convertSRGBToLinear()
}

function isObj(value: unknown): value is { [key: string]: unknown } {
    return value != null && typeof value === 'object'
}

function num(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function str(value: unknown): string | undefined {
    return typeof value === 'string' && value.length > 0 ? value : undefined
}

function asArrayEntities(raw: unknown): WdlEntity[] {
    if (Array.isArray(raw)) {
        const out: WdlEntity[] = []
        for (let i = 0; i < raw.length; i++) {
            const item = raw[i]
            if (!isObj(item)) continue
            const kind = str(item.kind) as WdlEntityKind | undefined
            if (kind == null) continue
            out.push({
                id: str(item.id) || ('ent-' + i),
                kind,
                name: str(item.name),
                x: num(item.x, 0),
                y: typeof item.y === 'number' ? item.y : undefined,
                z: num(item.z, 0),
                yaw: typeof item.yaw === 'number' ? item.yaw : undefined,
                scale: typeof item.scale === 'number' ? item.scale : undefined,
                assetId: str(item.assetId),
                targetWorld: str(item.targetWorld),
                trigger: item.trigger,
            })
        }
        return out
    }
    if (!isObj(raw)) return []
    const out: WdlEntity[] = []
    const portals = raw.portals
    if (Array.isArray(portals)) {
        for (let i = 0; i < portals.length; i++) {
            const item = portals[i]
            if (!isObj(item)) continue
            out.push({
                id: str(item.id) || ('portal-' + i),
                kind: 'portal',
                name: str(item.label) || str(item.name),
                x: num(item.x, 0),
                z: num(item.z, 0),
                targetWorld: str(item.targetWorldId) || str(item.targetWorld),
            })
        }
    }
    const landmarks = raw.landmarks
    if (Array.isArray(landmarks)) {
        for (let i = 0; i < landmarks.length; i++) {
            const item = landmarks[i]
            if (!isObj(item)) continue
            out.push({
                id: str(item.id) || ('landmark-' + i),
                kind: 'landmark',
                name: str(item.name) || str(item.label),
                x: num(item.x, 0),
                z: num(item.z, 0),
            })
        }
    }
    const props = raw.props
    if (Array.isArray(props)) {
        for (let i = 0; i < props.length; i++) {
            const item = props[i]
            if (!isObj(item)) continue
            out.push({
                id: str(item.id) || ('prop-' + i),
                kind: 'prop',
                name: str(item.name),
                x: num(item.x, 0),
                z: num(item.z, 0),
                assetId: str(item.assetId),
            })
        }
    }
    return out
}

function asAssets(raw: unknown): WdlAsset[] {
    if (!Array.isArray(raw)) return []
    const out: WdlAsset[] = []
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i]
        if (!isObj(item) || str(item.id) == null) continue
        const kindRaw = str(item.kind) || 'texture'
        const kind: WdlAsset['kind'] = kindRaw === 'model' || kindRaw === 'glb' || kindRaw === 'gltf'
            ? 'model'
            : kindRaw === 'sprite' || kindRaw === 'image'
                ? 'sprite'
                : 'texture'
        out.push({
            id: String(item.id),
            name: str(item.name),
            kind,
            mimeType: str(item.mimeType),
            attachTo: (str(item.attachTo) || str(item.target)) as WdlAsset['attachTo'],
            source: str(item.source) as WdlAsset['source'],
            dataUrl: str(item.dataUrl),
            url: str(item.url),
            sizeBytes: typeof item.sizeBytes === 'number' ? item.sizeBytes : undefined,
        })
    }
    return out
}

function assetSrc(asset: WdlAsset): string | null {
    if (asset.dataUrl != null && asset.dataUrl.length > 0) return asset.dataUrl
    if (asset.url != null && asset.url.length > 0) return asset.url
    return null
}

function makeSign(label: string, texture: THREE.Texture | null): THREE.Group {
    const group = new THREE.Group()
    group.name = 'wdl-sign'
    const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.07, 1.35, 6),
        new THREE.MeshStandardMaterial({ color: lin('#6b4a2e'), roughness: 0.86 })
    )
    post.position.y = 0.67
    const board = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.72, 0.08),
        new THREE.MeshStandardMaterial({
            color: lin('#c4a07a'),
            roughness: 0.78,
            map: texture,
        })
    )
    board.position.y = 1.28
    if (texture != null) {
        const face = new THREE.Mesh(
            new THREE.PlaneGeometry(1.02, 0.6),
            new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
        )
        face.position.set(0, 1.28, 0.05)
        group.add(face)
    }
    group.add(post, board)
    group.userData.label = label
    return group
}

function makeBanner(texture: THREE.Texture | null): THREE.Mesh {
    const mat = new THREE.MeshStandardMaterial({
        color: texture == null ? lin('#d4652f') : lin('#ffffff'),
        map: texture,
        side: THREE.DoubleSide,
        roughness: 0.82,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.15), mat)
    mesh.position.y = 1.35
    mesh.name = 'wdl-banner'
    return mesh
}

function makeBillboard(texture: THREE.Texture | null): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
        map: texture,
        color: texture == null ? lin('#f2e6cf') : lin('#ffffff'),
        side: THREE.DoubleSide,
        toneMapped: false,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9), mat)
    mesh.position.y = 1.2
    mesh.name = 'wdl-billboard'
    return mesh
}

function makeGroundPatch(texture: THREE.Texture | null): THREE.Mesh {
    const mat = new THREE.MeshStandardMaterial({
        map: texture,
        color: texture == null ? lin('#c4a57b') : lin('#ffffff'),
        roughness: 0.92,
        transparent: texture != null,
    })
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1.15, 16), mat)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = 0.04
    mesh.name = 'wdl-ground'
    return mesh
}

function fallbackPedestal(): THREE.Group {
    const group = new THREE.Group()
    group.name = 'wdl-fallback-prop'
    const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.46, 0.22, 8),
        new THREE.MeshStandardMaterial({ color: lin('#8c897e'), roughness: 0.9 })
    )
    base.position.y = 0.11
    const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.18, 0),
        new THREE.MeshStandardMaterial({ color: lin('#7ad0c8'), emissive: lin('#3aa8a0'), emissiveIntensity: 0.35, roughness: 0.4 })
    )
    gem.position.y = 0.42
    group.add(base, gem)
    return group
}

function normalizeModel(root: THREE.Object3D, scale: number): void {
    const box = new THREE.Box3().setFromObject(root)
    const size = new THREE.Vector3()
    box.getSize(size)
    const longest = Math.max(size.x, size.y, size.z, 0.001)
    const fit = (1.35 * scale) / longest
    root.scale.multiplyScalar(fit)
    const fitted = new THREE.Box3().setFromObject(root)
    root.position.y -= fitted.min.y
}

export type WdlRenderer = {
    apply: (wdl: WdlV1 | null) => void
    tick: (time: number, reduceMotion: boolean) => void
    dispose: () => void
}

export function createWdlRenderer(host: WdlHost): WdlRenderer {
    const root = new THREE.Group()
    root.name = 'wdl-root'
    host.scene.add(root)
    const bits: LoadedBit[] = []
    const loader = new THREE.TextureLoader()
    const gltf = new GLTFLoader()
    let token = 0

    function clearBits(): void {
        for (let i = 0; i < bits.length; i++) {
            const bit = bits[i]
            if (bit.root.parent != null) bit.root.parent.remove(bit.root)
            bit.root.traverse((obj) => {
                const mesh = obj as THREE.Mesh
                if (mesh.isMesh !== true) return
                if (mesh.geometry != null) mesh.geometry.dispose()
                const mat = mesh.material as THREE.Material | THREE.Material[]
                if (Array.isArray(mat)) {
                    for (let m = 0; m < mat.length; m++) mat[m].dispose()
                } else if (mat != null) mat.dispose()
            })
            for (let t = 0; t < bit.textures.length; t++) bit.textures[t].dispose()
        }
        bits.length = 0
    }

    function addBit(obj: THREE.Object3D, textures?: THREE.Texture[]): void {
        root.add(obj)
        bits.push({ root: obj, textures: textures || [] })
    }

    function loadTexture(src: string, done: (tex: THREE.Texture | null) => void): void {
        loader.load(
            src,
            (tex) => {
                tex.encoding = THREE.sRGBEncoding
                tex.needsUpdate = true
                done(tex)
            },
            undefined,
            () => done(null)
        )
    }

    function placeTextured(
        asset: WdlAsset,
        x: number,
        z: number,
        yaw: number,
        scale: number,
        attach: string,
        label: string,
        live: number
    ): void {
        const y = host.heightAt(x, z)
        const src = assetSrc(asset)
        const finish = (tex: THREE.Texture | null): void => {
            if (live !== token) {
                if (tex != null) tex.dispose()
                return
            }
            let obj: THREE.Object3D
            if (attach === 'banner') obj = makeBanner(tex)
            else if (attach === 'billboard' || attach === 'sky') obj = makeBillboard(tex)
            else if (attach === 'ground' || attach === 'terrain') obj = makeGroundPatch(tex)
            else obj = makeSign(label, tex)
            obj.position.set(x, y, z)
            obj.rotation.y = yaw
            obj.scale.setScalar(scale)
            addBit(obj, tex != null ? [tex] : [])
        }
        if (src == null) finish(null)
        else loadTexture(src, finish)
    }

    function placeModel(asset: WdlAsset, x: number, z: number, yaw: number, scale: number, live: number): void {
        const y = host.heightAt(x, z)
        const src = assetSrc(asset)
        const fail = (): void => {
            if (live !== token) return
            const prop = fallbackPedestal()
            prop.position.set(x, y, z)
            prop.rotation.y = yaw
            addBit(prop)
        }
        if (src == null) {
            fail()
            return
        }
        gltf.load(
            src,
            (pack) => {
                if (live !== token) return
                const model = pack.scene
                normalizeModel(model, scale)
                model.position.x = x
                model.position.z = z
                model.position.y += y
                model.rotation.y = yaw
                model.name = 'wdl-model'
                addBit(model)
            },
            undefined,
            fail
        )
    }

    function defaultSpot(index: number): { x: number, z: number } {
        const ang = 0.7 + index * 0.85
        return { x: Math.cos(ang) * 4.4, z: Math.sin(ang) * 4.4 }
    }

    return {
        apply(wdl: WdlV1 | null): void {
            token += 1
            const live = token
            clearBits()
            if (wdl == null) {
                host.setPortals([])
                return
            }
            try {
                if (wdl.atmosphere != null) host.applyAtmosphere(wdl.atmosphere)
                if (wdl.terrain != null) host.applyTerrainTint(wdl.terrain)
                const spawn = wdl.meta != null ? wdl.meta.spawn : undefined
                if (spawn != null && Number.isFinite(spawn.x) && Number.isFinite(spawn.z)) {
                    host.placeSpawnPad(spawn.x, spawn.z)
                }
                const entities = asArrayEntities(wdl.entities)
                const assets = asAssets(wdl.assets)
                const byId: { [id: string]: WdlAsset } = {}
                for (let i = 0; i < assets.length; i++) byId[assets[i].id] = assets[i]
                const used: { [id: string]: boolean } = {}
                const portals: WorldPortalDef[] = []
                for (let i = 0; i < entities.length; i++) {
                    const ent = entities[i]
                    if (ent.kind === 'portal') {
                        portals.push({
                            id: ent.id,
                            name: ent.name || ent.targetWorld || 'World Gate',
                            x: ent.x,
                            y: ent.y,
                            z: ent.z,
                            targetWorld: ent.targetWorld || '',
                        })
                    } else if (ent.kind === 'spawn-pad') {
                        host.placeSpawnPad(ent.x, ent.z)
                    }
                    if (ent.assetId != null && byId[ent.assetId] != null) {
                        used[ent.assetId] = true
                        const asset = byId[ent.assetId]
                        const yaw = typeof ent.yaw === 'number' ? ent.yaw : 0
                        const scale = typeof ent.scale === 'number' ? ent.scale : 1
                        if (asset.kind === 'model') placeModel(asset, ent.x, ent.z, yaw, scale, live)
                        else placeTextured(asset, ent.x, ent.z, yaw, scale, ent.kind === 'sign' ? 'sign' : (asset.attachTo || 'sign'), ent.name || asset.name || 'Sign', live)
                    } else if (ent.kind === 'sign' || ent.kind === 'prop' || ent.kind === 'landmark') {
                        const sign = makeSign(ent.name || ent.kind, null)
                        sign.position.set(ent.x, host.heightAt(ent.x, ent.z), ent.z)
                        sign.rotation.y = typeof ent.yaw === 'number' ? ent.yaw : 0
                        addBit(sign)
                    }
                }
                host.setPortals(portals)
                let loose = 0
                for (let i = 0; i < assets.length; i++) {
                    const asset = assets[i]
                    if (used[asset.id]) continue
                    const attach = asset.attachTo || (asset.kind === 'model' ? 'prop' : 'sign')
                    const spot = defaultSpot(loose)
                    loose += 1
                    if (asset.kind === 'model') placeModel(asset, spot.x, spot.z, 0.2, 1, live)
                    else placeTextured(asset, spot.x, spot.z, 0.3, 1, attach, asset.name || 'Village sign', live)
                }
            } catch (_err) {
                // Partial WDL must never throw into the frame loop.
            }
        },
        tick(_time: number, _reduceMotion: boolean): void {
            // Asset motions stay cheap; signs and models are static after load.
        },
        dispose(): void {
            token += 1
            clearBits()
            if (root.parent != null) root.parent.remove(root)
        },
    }
}
