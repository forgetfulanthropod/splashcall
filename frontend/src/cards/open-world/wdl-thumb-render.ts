import * as THREE from 'three'
import { WdlV1 } from './wdl'
import { BIOME_PLACEHOLDER, biomeOf, hashWdl, placeholderDataUrl, readCachedThumb, webglAvailable, writeCachedThumb } from './wdl-thumb'

const WIDTH = 160
const HEIGHT = 90

function colorOf(hex: string): THREE.Color {
    return new THREE.Color(hex).convertSRGBToLinear()
}

function entityColor(kind: string, accent: string): string {
    if (kind === 'tree') return '#3f6a32'
    if (kind === 'building') return accent
    if (kind === 'portal') return '#7ad0c8'
    if (kind === 'spawn-pad') return '#e0b85a'
    if (kind === 'npc') return '#c68642'
    if (kind === 'chest' || kind === 'collectible') return '#f2c14e'
    return '#8c897e'
}

export async function renderWdlThumbnail(wdl: WdlV1 | unknown): Promise<string> {
    const hash = hashWdl(wdl)
    const cached = await readCachedThumb(hash)
    if (cached != null) return cached
    if (!webglAvailable()) {
        const fallback = placeholderDataUrl(wdl)
        await writeCachedThumb(hash, fallback)
        return fallback
    }
    const biome = biomeOf(wdl)
    const pal = BIOME_PLACEHOLDER[biome] || BIOME_PLACEHOLDER.meadow
    const canvas = document.createElement('canvas')
    canvas.width = WIDTH
    canvas.height = HEIGHT
    let renderer: THREE.WebGLRenderer | null = null
    try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true })
        renderer.setSize(WIDTH, HEIGHT, false)
        renderer.setClearColor(colorOf(pal.sky), 1)
        const scene = new THREE.Scene()
        scene.fog = new THREE.Fog(colorOf(pal.sky), 18, 42)
        const camera = new THREE.PerspectiveCamera(48, WIDTH / HEIGHT, 0.1, 80)
        camera.position.set(9.5, 7.2, 11.5)
        camera.lookAt(0, 0.6, 0)
        scene.add(new THREE.HemisphereLight(colorOf('#fff4dc'), colorOf(pal.ground), 0.95))
        const sun = new THREE.DirectionalLight(colorOf('#ffe2b0'), 0.7)
        sun.position.set(4, 8, 3)
        scene.add(sun)
        const ground = new THREE.Mesh(
            new THREE.CircleGeometry(16, 20),
            new THREE.MeshLambertMaterial({ color: colorOf(pal.ground) })
        )
        ground.rotation.x = -Math.PI / 2
        scene.add(ground)
        const water = new THREE.Mesh(
            new THREE.CircleGeometry(2.4, 16),
            new THREE.MeshLambertMaterial({ color: colorOf('#3a8aaa') })
        )
        water.rotation.x = -Math.PI / 2
        water.position.set(-3.2, 0.04, 2.1)
        scene.add(water)
        const src = wdl as WdlV1
        const entities = src != null && Array.isArray(src.entities) ? src.entities : []
        const count = Math.min(18, entities.length)
        for (let i = 0; i < count; i++) {
            const ent = entities[i]
            const kind = ent && ent.kind ? ent.kind : 'prop'
            const mesh = new THREE.Mesh(
                kind === 'tree' ? new THREE.ConeGeometry(0.55, 1.6, 6) : new THREE.BoxGeometry(0.7, kind === 'building' ? 1.1 : 0.45, 0.7),
                new THREE.MeshLambertMaterial({ color: colorOf(entityColor(kind, pal.accent)) })
            )
            const x = Number(ent && ent.x) || 0
            const z = Number(ent && ent.z) || 0
            mesh.position.set(Math.max(-10, Math.min(10, x * 0.35)), kind === 'tree' ? 0.8 : 0.3, Math.max(-10, Math.min(10, z * 0.35)))
            scene.add(mesh)
        }
        if (count === 0) {
            const hut = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.2), new THREE.MeshLambertMaterial({ color: colorOf(pal.accent) }))
            hut.position.set(1.6, 0.55, -1.2)
            scene.add(hut)
            const tree = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.8, 6), new THREE.MeshLambertMaterial({ color: colorOf('#3f6a32') }))
            tree.position.set(-1.8, 0.9, -0.6)
            scene.add(tree)
        }
        renderer.render(scene, camera)
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72)
        scene.traverse(obj => {
            const mesh = obj as THREE.Mesh
            if (mesh.isMesh) {
                mesh.geometry.dispose()
                const mat = mesh.material as THREE.Material
                mat.dispose()
            }
        })
        renderer.dispose()
        await writeCachedThumb(hash, dataUrl)
        return dataUrl
    } catch (err) {
        if (renderer != null) renderer.dispose()
        const fallback = placeholderDataUrl(wdl)
        await writeCachedThumb(hash, fallback)
        return fallback
    }
}

export function scheduleThumb(wdl: WdlV1 | unknown, onReady: (url: string) => void): void {
    const run = (): void => {
        renderWdlThumbnail(wdl).then(onReady).catch(() => onReady(placeholderDataUrl(wdl)))
    }
    window.setTimeout(run, 16)
}
