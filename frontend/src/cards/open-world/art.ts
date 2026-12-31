import * as THREE from 'three'
import { BufferGeometryUtils } from 'three/examples/jsm/utils/BufferGeometryUtils'
import { mulberry32 } from './rng'
import { createSkyRig, paintSkyUniforms as paintRigSky, SkyRig } from './sky'
import { TEXTURE_SIZE, WorldSpec } from './spec'
import { currentPhoneRender, dressCount } from './phone-render'

export type BiomeKind =
    | 'meadow'
    | 'beach'
    | 'ember'
    | 'frost'
    | 'dunes'
    | 'bazaar'
    | 'swamp'
    | 'village'
    | 'coast'

export type LandmarkSpot = { id: string, kind: string, x: number, z: number, r: number }

export type ArtTick = {
    time: number
    reduceMotion: boolean
    sunDir: THREE.Vector3
    camera: THREE.Camera
}

type WaterBody = {
    mesh: THREE.Mesh
    material: THREE.ShaderMaterial
    lava: boolean
}

type ParticleField = {
    points: THREE.Points
    material: THREE.ShaderMaterial
    origins: Float32Array
    speeds: Float32Array
    kind: BiomeKind
}

export type WorldArtHandle = {
    sky: THREE.Mesh
    sun: THREE.Mesh
    moon: THREE.Mesh
    waters: WaterBody[]
    particles: ParticleField | null
    windMats: THREE.MeshStandardMaterial[]
    groundLife: THREE.Object3D[]
    tick: (state: ArtTick) => void
    setSky: (sky: WorldSpec['sky'], cycle: number, dusk: boolean) => void
    setBiome: (kind: BiomeKind) => void
    dispose: () => void
}

const WATER_VERT = [
    'precision highp float;',
    'uniform float uTime;',
    'uniform float uAmp;',
    'varying vec2 vUv;',
    'varying vec3 vWorld;',
    'varying float vWave;',
    'void main() {',
    '  vUv = uv;',
    '  vec3 p = position;',
    '  float w = sin(p.x * 2.4 + uTime * 1.6) * 0.045 + sin(p.y * 3.1 - uTime * 1.2) * 0.03;',
    '  w += sin((p.x + p.y) * 1.7 + uTime * 0.9) * 0.02;',
    '  p.z += w * uAmp;',
    '  vWave = w;',
    '  vec4 world = modelMatrix * vec4(p, 1.0);',
    '  vWorld = world.xyz;',
    '  gl_Position = projectionMatrix * viewMatrix * world;',
    '}',
].join('\n')

const WATER_FRAG = [
    'precision highp float;',
    'uniform vec3 uShallow;',
    'uniform vec3 uDeep;',
    'uniform vec3 uFoam;',
    'uniform vec3 uSunDir;',
    'uniform vec3 uSunColor;',
    'uniform float uTime;',
    'uniform float uLava;',
    'varying vec2 vUv;',
    'varying vec3 vWorld;',
    'varying float vWave;',
    'void main() {',
    '  vec2 p = vUv * 2.0 - 1.0;',
    '  float r = length(p);',
    '  if (r > 1.0) discard;',
    '  float depth = smoothstep(0.02, 0.98, r);',
    '  vec3 col = mix(uDeep, uShallow, depth * 0.78);',
    '  col = mix(col, uShallow * 1.08, (1.0 - depth) * 0.18);',
    '  vec2 cell = vWorld.xz * 3.8;',
    '  vec2 id = floor(cell);',
    '  vec2 f = fract(cell);',
    '  float h1 = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);',
    '  float h2 = fract(sin(dot(id, vec2(39.346, 11.135))) * 24634.6345);',
    '  vec2 center = vec2(0.28 + h1 * 0.44, 0.28 + h2 * 0.44);',
    '  vec2 delta = f - center;',
    '  delta.x *= 1.18;',
    '  float d = length(delta);',
    '  float chance = smoothstep(0.40, 0.58, h1);',
    '  float pebble = smoothstep(0.26, 0.10, d) * chance;',
    '  col = mix(col, mix(uDeep, vec3(0.420, 0.455, 0.430), 0.45), pebble * (1.0 - depth) * 0.34);',
    '  float ripple = sin((vWorld.x + vWorld.z) * 3.4 + uTime * 2.1) * 0.5 + 0.5;',
    '  float caustic = sin((vWorld.x * 2.2 - vWorld.z * 1.7) + uTime * 1.6) * 0.5 + 0.5;',
    '  float caustic2 = sin((vWorld.x * 3.6 + vWorld.z * 2.4) - uTime * 2.2) * 0.5 + 0.5;',
    '  col += ripple * 0.05 + caustic * 0.04 + caustic2 * 0.025;',
    '  vec3 view = normalize(cameraPosition - vWorld);',
    '  vec3 n = normalize(vec3(vWave * 1.8, 1.0, vWave * 1.4));',
    '  float spec = pow(max(dot(reflect(-normalize(uSunDir), n), view), 0.0), 36.0);',
    '  float spark = pow(max(dot(reflect(-normalize(uSunDir), n), view), 0.0), 90.0);',
    '  float glitter = fract(sin(dot(floor(vWorld.xz * 18.0), vec2(12.9898, 78.233))) * 43758.5453);',
    '  float twinkle = smoothstep(0.78, 0.96, glitter) * (0.45 + 0.55 * sin(uTime * 7.0 + glitter * 20.0));',
    '  col += uSunColor * spec * (0.55 + uLava * 0.4);',
    '  col += uSunColor * spark * 0.85;',
    '  col += vec3(1.0, 0.92, 0.72) * twinkle * spec * 1.4;',
    '  float foamWave = 0.55 + 0.45 * sin(r * 26.0 - uTime * 2.6 + vWorld.x * 1.4);',
    '  float foam = smoothstep(0.84, 0.995, r) * (0.16 + 0.18 * foamWave);',
    '  col = mix(col, uFoam, foam * (1.0 - uLava * 0.35));',
    '  if (uLava > 0.5) {',
    '    float vein = abs(sin((vWorld.x * 1.7 + vWorld.z * 1.3) + uTime * 0.7) * cos(vWorld.z * 2.1 - uTime * 0.45));',
    '    float crack = smoothstep(0.42, 0.86, vein);',
    '    vec3 core = vec3(1.0, 0.722, 0.188);',
    '    vec3 rim = vec3(1.0, 0.353, 0.122);',
    '    col = mix(rim, core, crack);',
    '    col += core * (0.22 + 0.18 * sin(uTime * 1.7 + r * 9.0));',
    '    float crust = smoothstep(0.52, 0.97, r) * (0.55 + 0.28 * sin(r * 16.0 + uTime * 0.8 + vein * 4.0));',
    '    col = mix(col, vec3(0.145, 0.125, 0.130), crust);',
    '    float glow = (1.0 - r) * 0.28;',
    '    col += rim * glow;',
    '  }',
    '  float fres = pow(1.0 - max(dot(view, n), 0.0), 2.2);',
    '  col += uFoam * fres * 0.08;',
    '  float alpha = mix(0.78, 0.58, depth) + fres * 0.06;',
    '  alpha *= 1.0 - smoothstep(0.92, 1.0, r) * 0.35;',
    '  gl_FragColor = vec4(col, alpha);',
    '  #include <encodings_fragment>',
    '}',
].join('\n')

const PARTICLE_VERT = [
    'precision highp float;',
    'attribute float aSize;',
    'attribute float aPhase;',
    'uniform float uTime;',
    'uniform float uPixel;',
    'varying float vPhase;',
    'void main() {',
    '  vPhase = aPhase;',
    '  vec3 p = position;',
    '  p.x += sin(uTime * 0.7 + aPhase * 6.2) * 0.35;',
    '  p.y += sin(uTime * 0.9 + aPhase * 4.1) * 0.22;',
    '  p.z += cos(uTime * 0.6 + aPhase * 5.3) * 0.35;',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  gl_PointSize = min(10.0, aSize * uPixel * (42.0 / max(1.0, -mv.z)));',
    '  gl_Position = projectionMatrix * mv;',
    '}',
].join('\n')

const PARTICLE_FRAG = [
    'precision highp float;',
    'uniform vec3 uColor;',
    'uniform float uTime;',
    'varying float vPhase;',
    'void main() {',
    '  vec2 uv = gl_PointCoord * 2.0 - 1.0;',
    '  float d = dot(uv, uv);',
    '  if (d > 1.0) discard;',
    '  float glow = smoothstep(1.0, 0.15, d);',
    '  float twinkle = 0.55 + 0.45 * sin(uTime * 3.0 + vPhase * 12.0);',
    '  gl_FragColor = vec4(uColor, glow * twinkle * 0.42);',
    '  #include <encodings_fragment>',
    '}',
].join('\n')

export function biomeKind(spec: WorldSpec): BiomeKind {
    const kits = spec.dressing != null ? spec.dressing.kits : []
    if (kits.indexOf('bazaar') >= 0) return 'bazaar'
    if (kits.indexOf('village') >= 0) return 'village'
    if (spec.biome === 'volcanic') return 'ember'
    if (spec.biome === 'beach') return 'beach'
    if (spec.biome === 'snow') return 'frost'
    if (spec.biome === 'desert') return 'dunes'
    if (spec.biome === 'swamp') return 'swamp'
    return 'meadow'
}

export function isWaterKind(kind: string): boolean {
    return kind === 'pond' || kind === 'dock'
}

export function inWater(x: number, z: number, marks: LandmarkSpot[], pad: number): boolean {
    for (let i = 0; i < marks.length; i++) {
        const mark = marks[i]
        if (!isWaterKind(mark.kind)) continue
        const radius = Math.max(1.5, mark.r) + pad
        if (Math.hypot(x - mark.x, z - mark.z) < radius) return true
    }
    return false
}

function hexToRgb(hex: string): [number, number, number] {
    const text = typeof hex === 'string' && hex.charAt(0) === '#' ? hex : '#888888'
    return [
        parseInt(text.slice(1, 3), 16) || 0,
        parseInt(text.slice(3, 5), 16) || 0,
        parseInt(text.slice(5, 7), 16) || 0,
    ]
}

function mixByte(a: number, b: number, t: number): number {
    return Math.max(0, Math.min(255, Math.round(a + (b - a) * t)))
}

function fade(t: number): number {
    return t * t * (3 - 2 * t)
}

function valueNoise(x: number, y: number, seed: number): number {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = fade(x - x0)
    const fy = fade(y - y0)
    const n = (ix: number, iy: number): number => {
        let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + seed
        h = Math.imul(h ^ (h >>> 13), 1274126177)
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296
    }
    const a = n(x0, y0)
    const b = n(x0 + 1, y0)
    const c = n(x0, y0 + 1)
    const d = n(x0 + 1, y0 + 1)
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy
}

function fbm(x: number, y: number, seed: number): number {
    return valueNoise(x, y, seed) * 0.55
        + valueNoise(x * 2.1, y * 2.1, seed + 19) * 0.3
        + valueNoise(x * 4.3, y * 4.3, seed + 47) * 0.15
}

export function buildBiomePixels(spec: WorldSpec, seed: number): Uint8Array {
    const size = TEXTURE_SIZE
    const pixels = new Uint8Array(size * size * 4)
    const kind = biomeKind(spec)
    const low = hexToRgb(spec.palette.low)
    const high = hexToRgb(spec.palette.high)
    const rock = hexToRgb(spec.palette.rock)
    const rand = mulberry32((seed || 1) >>> 0)
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const n = fbm(x / 36, y / 36, seed)
            const n2 = fbm(x / 14 + 4, y / 14, seed + 3)
            let r = mixByte(low[0], high[0], n)
            let g = mixByte(low[1], high[1], n)
            let b = mixByte(low[2], high[2], n)
            if (kind === 'meadow' || kind === 'village' || kind === 'swamp') {
                const patch = n2 > 0.58 ? 0.16 : 0
                r = mixByte(r, high[0], patch)
                g = mixByte(g, high[1], patch + 0.06)
                b = mixByte(b, high[2], patch * 0.4)
                if (kind === 'swamp') {
                    r = mixByte(r, 42, 0.18)
                    g = mixByte(g, 78, 0.12)
                    b = mixByte(b, 36, 0.16)
                }
            } else if (kind === 'beach' || kind === 'dunes' || kind === 'bazaar') {
                const ripple = 0.5 + 0.5 * Math.sin((x * 0.16) + Math.sin(y * 0.05) * 2.4)
                r = mixByte(r, high[0], ripple * 0.22)
                g = mixByte(g, high[1], ripple * 0.18)
                b = mixByte(b, rock[2], (1 - ripple) * 0.1)
                if (kind === 'beach') {
                    r = mixByte(r, 227, 0.18)
                    g = mixByte(g, 204, 0.14)
                    b = mixByte(b, 160, 0.12)
                    if (n2 < 0.22) {
                        r = mixByte(r, 173, 0.28)
                        g = mixByte(g, 149, 0.22)
                        b = mixByte(b, 110, 0.18)
                    }
                } else {
                    r = mixByte(r, 226, 0.16)
                    g = mixByte(g, 168, 0.12)
                    b = mixByte(b, 107, 0.1)
                }
            } else if (kind === 'ember') {
                r = mixByte(rock[0], 76, n * 0.55)
                g = mixByte(rock[1], 68, n * 0.5)
                b = mixByte(rock[2], 76, n * 0.55)
                r = mixByte(r, 58, 0.28)
                g = mixByte(g, 52, 0.28)
                b = mixByte(b, 63, 0.28)
                const crack = Math.abs(Math.sin(x * 0.11 + n * 4.0) * Math.cos(y * 0.1 - n2 * 3.4))
                if (crack > 0.88) {
                    r = mixByte(r, 255, 0.72)
                    g = mixByte(g, 110, 0.58)
                    b = mixByte(b, 38, 0.34)
                } else if (n2 > 0.84) {
                    r = mixByte(r, 255, 0.28)
                    g = mixByte(g, 110, 0.2)
                    b = mixByte(b, 38, 0.12)
                }
            } else if (kind === 'frost') {
                r = mixByte(r, 230, 0.28 + n * 0.16)
                g = mixByte(g, 238, 0.28 + n * 0.16)
                b = mixByte(b, 244, 0.32)
                if (n2 > 0.88) {
                    r = mixByte(r, 179, 0.35)
                    g = mixByte(g, 203, 0.35)
                    b = mixByte(b, 224, 0.4)
                }
            }
            const i = (y * size + x) * 4
            pixels[i] = r
            pixels[i + 1] = g
            pixels[i + 2] = b
            pixels[i + 3] = 255
        }
    }
    const flecks = kind === 'ember' ? 36 : 70
    for (let f = 0; f < flecks; f++) {
        const x = (rand() * size) | 0
        const y = (rand() * size) | 0
        const i = (y * size + x) * 4
        if (kind === 'meadow' || kind === 'village') {
            pixels[i] = mixByte(pixels[i], high[0], 0.18)
            pixels[i + 1] = mixByte(pixels[i + 1], high[1], 0.16)
            pixels[i + 2] = mixByte(pixels[i + 2], high[2], 0.1)
        } else if (kind === 'beach') {
            pixels[i] = mixByte(pixels[i], 227, 0.2)
            pixels[i + 1] = mixByte(pixels[i + 1], 204, 0.16)
            pixels[i + 2] = mixByte(pixels[i + 2], 160, 0.12)
        } else if (kind === 'frost' && rand() > 0.4) {
            pixels[i] = mixByte(pixels[i], 179, 0.22)
            pixels[i + 1] = mixByte(pixels[i + 1], 203, 0.22)
            pixels[i + 2] = mixByte(pixels[i + 2], 224, 0.28)
        } else if (kind === 'ember') {
            pixels[i] = mixByte(pixels[i], 255, 0.34)
            pixels[i + 1] = mixByte(pixels[i + 1], 110, 0.22)
            pixels[i + 2] = mixByte(pixels[i + 2], 38, 0.12)
        }
    }
    return pixels
}

export function bumpFromPixels(pixels: Uint8Array): Uint8Array {
    const out = new Uint8Array(pixels.length)
    for (let i = 0; i < pixels.length; i += 4) {
        const luma = (pixels[i] * 0.3 + pixels[i + 1] * 0.5 + pixels[i + 2] * 0.2) | 0
        out[i] = luma
        out[i + 1] = luma
        out[i + 2] = luma
        out[i + 3] = 255
    }
    return out
}

function lin(hex: string): THREE.Color {
    return new THREE.Color(hex).convertSRGBToLinear()
}

export { makePainterlySky } from './sky'

export function paintSkyUniforms(mesh: THREE.Mesh, sky: WorldSpec['sky'], cycle: number, dusk: boolean): void {
    paintRigSky(mesh, sky, cycle, dusk)
}

export function makeWaterSurface(
    radius: number,
    lava: boolean,
    y: number,
    x: number,
    z: number,
    kind?: BiomeKind
): WaterBody {
    const geo = new THREE.CircleGeometry(radius, 48)
    geo.rotateX(-Math.PI / 2)
    const material = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uAmp: { value: lava ? 0.55 : 1 },
            uShallow: { value: lin(lava ? '#ffb830' : kind === 'beach' ? '#3ea2ac' : kind === 'dunes' || kind === 'bazaar' ? '#348f8c' : '#38909c') },
            uDeep: { value: lin(lava ? '#ff5a1f' : kind === 'beach' ? '#1b5e76' : kind === 'dunes' || kind === 'bazaar' ? '#1e5c64' : '#1b556b') },
            uFoam: { value: lin(lava ? '#2a2428' : '#bfe6e2') },
            uSunDir: { value: new THREE.Vector3(0.35, 0.8, 0.3).normalize() },
            uSunColor: { value: lin('#fff1c8') },
            uLava: { value: lava ? 1 : 0 },
        },
        vertexShader: WATER_VERT,
        fragmentShader: WATER_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
    })
    const mesh = new THREE.Mesh(geo, material)
    mesh.position.set(x, y, z)
    mesh.name = lava ? 'lava-pool' : 'water-pool'
    mesh.renderOrder = 1
    return { mesh, material, lava }
}

const SHORE_VERT = [
    'precision highp float;',
    'varying vec2 vLocal;',
    'void main() {',
    '  vLocal = position.xz;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}',
].join('\n')

const SHORE_FRAG = [
    'precision highp float;',
    'uniform vec3 uWet;',
    'uniform vec3 uBank;',
    'uniform vec3 uMoss;',
    'uniform vec3 uFoam;',
    'uniform float uInner;',
    'uniform float uOuter;',
    'uniform float uLava;',
    'varying vec2 vLocal;',
    'void main() {',
    '  float rad = length(vLocal);',
    '  float t = clamp((rad - uInner) / max(0.001, uOuter - uInner), 0.0, 1.0);',
    '  float feather = smoothstep(0.0, 0.28, t) * (1.0 - smoothstep(0.42, 1.0, t));',
    '  if (feather < 0.02) discard;',
    '  vec3 col = mix(uWet, uBank, smoothstep(0.08, 0.62, t));',
    '  col = mix(col, uMoss, smoothstep(0.55, 0.96, t));',
    '  float foam = (1.0 - smoothstep(0.0, 0.22, t)) * (0.12 + 0.10 * sin(rad * 18.0 + vLocal.x * 3.0));',
    '  col = mix(col, uFoam, foam * (1.0 - uLava * 0.55));',
    '  if (uLava > 0.5) col = mix(col, vec3(0.941, 0.357, 0.141), (1.0 - t) * 0.28);',
    '  gl_FragColor = vec4(col, feather * 0.78);',
    '  #include <encodings_fragment>',
    '}',
].join('\n')

export function makeShoreRim(radius: number, lava: boolean, y: number, x: number, z: number): THREE.Mesh {
    const inner = radius * 0.92
    const outer = radius * 1.26
    const geo = new THREE.RingGeometry(inner, outer, 56, 4)
    geo.rotateX(-Math.PI / 2)
    const mat = new THREE.ShaderMaterial({
        uniforms: {
            uWet: { value: lin(lava ? '#3a3238' : '#4a5340') },
            uBank: { value: lin(lava ? '#5e5250' : '#6a5a42') },
            uMoss: { value: lin(lava ? '#756761' : '#4b6334') },
            uFoam: { value: lin(lava ? '#f05b24' : '#7d9188') },
            uInner: { value: inner },
            uOuter: { value: outer },
            uLava: { value: lava ? 1 : 0 },
        },
        vertexShader: SHORE_VERT,
        fragmentShader: SHORE_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y + 0.01, z)
    mesh.receiveShadow = false
    mesh.renderOrder = 1
    mesh.name = 'shore-rim'
    return mesh
}

function particlePalette(kind: BiomeKind): { color: string, count: number, size: number, rise: number } {
    if (kind === 'ember') return { color: '#ff9a3c', count: 180, size: 2.4, rise: 0.55 }
    if (kind === 'beach') return { color: '#f0d2a0', count: 110, size: 1.5, rise: 0.08 }
    if (kind === 'frost') return { color: '#f4f8ff', count: 200, size: 1.7, rise: -0.35 }
    if (kind === 'dunes' || kind === 'bazaar') return { color: '#f0d2a0', count: 120, size: 1.8, rise: 0.08 }
    if (kind === 'village' || kind === 'coast' || kind === 'swamp') return { color: '#e7eef2', count: 110, size: 2.6, rise: 0.06 }
    return { color: '#ffe27a', count: 150, size: 2.1, rise: 0.1 }
}

export function makeParticles(kind: BiomeKind, seed: number): ParticleField {
    const pal = particlePalette(kind)
    const rand = mulberry32((seed || 1) >>> 0)
    const positions = new Float32Array(pal.count * 3)
    const sizes = new Float32Array(pal.count)
    const phases = new Float32Array(pal.count)
    const origins = new Float32Array(pal.count * 3)
    const speeds = new Float32Array(pal.count)
    for (let i = 0; i < pal.count; i++) {
        const ang = rand() * Math.PI * 2
        const rad = 2 + rand() * 18
        const x = Math.cos(ang) * rad
        const z = Math.sin(ang) * rad
        const y = 0.4 + rand() * 3.4
        positions[i * 3] = x
        positions[i * 3 + 1] = y
        positions[i * 3 + 2] = z
        origins[i * 3] = x
        origins[i * 3 + 1] = y
        origins[i * 3 + 2] = z
        sizes[i] = pal.size * (0.55 + rand() * 0.8)
        phases[i] = rand()
        speeds[i] = pal.rise * (0.4 + rand())
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    const material = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uPixel: { value: 1 },
            uColor: { value: lin(pal.color) },
        },
        vertexShader: PARTICLE_VERT,
        fragmentShader: PARTICLE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        fog: false,
    })
    const points = new THREE.Points(geo, material)
    points.frustumCulled = false
    points.name = 'biome-particles'
    points.renderOrder = 3
    return { points, material, origins, speeds, kind }
}

function cloudPalette(kind: BiomeKind): { crown: string, belly: string, glow: string } {
    if (kind === 'ember') return { crown: '#ffe6cc', belly: '#e8b8a4', glow: '#c47858' }
    if (kind === 'frost') return { crown: '#ffffff', belly: '#e6f0fa', glow: '#d5e4f2' }
    if (kind === 'dunes' || kind === 'bazaar') return { crown: '#fffaf0', belly: '#f6ebd6', glow: '#f2c99a' }
    if (kind === 'beach') return { crown: '#ffffff', belly: '#e2eff6', glow: '#dceceb' }
    return { crown: '#fffcf4', belly: '#dde8f4', glow: '#d7e4f0' }
}

function puffLobe(x: number, y: number, z: number, sx: number, sy: number, sz: number, hex: string): THREE.BufferGeometry {
    const geo = new THREE.SphereGeometry(1, 6, 5)
    geo.scale(sx, sy, sz)
    geo.translate(x, y, z)
    const src = geo.index != null ? geo.toNonIndexed() : geo
    const count = src.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    const pos = src.getAttribute('position')
    const crown = lin(hex)
    const belly = lin(hex).clone().multiplyScalar(0.96)
    for (let i = 0; i < count; i++) {
        const up = pos.getY(i) > y ? 0.18 : 0
        colors[i * 3] = Math.min(1, crown.r + up)
        colors[i * 3 + 1] = Math.min(1, crown.g + up)
        colors[i * 3 + 2] = Math.min(1, crown.b + up * 0.6)
        if (pos.getY(i) < y - sy * 0.15) {
            colors[i * 3] = belly.r
            colors[i * 3 + 1] = belly.g
            colors[i * 3 + 2] = belly.b
        }
    }
    src.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    if (src.getAttribute('normal') == null) src.computeVertexNormals()
    if (src !== geo) geo.dispose()
    return src
}

function cumulusGeometry(kind: BiomeKind): THREE.BufferGeometry {
    const pal = cloudPalette(kind)
    const parts = [
        puffLobe(0, 0.22, 0, 1.35, 1.05, 1.15, pal.crown),
        puffLobe(0.85, 0.08, 0.18, 0.95, 0.88, 0.88, pal.crown),
        puffLobe(-0.78, 0.02, -0.12, 0.9, 0.82, 0.84, pal.belly),
        puffLobe(0.18, 0.72, -0.22, 0.78, 0.78, 0.72, pal.crown),
        puffLobe(-0.22, -0.18, 0.28, 1.05, 0.58, 0.9, pal.belly),
        puffLobe(0.42, -0.08, -0.38, 0.7, 0.55, 0.66, pal.belly),
    ]
    const merged = BufferGeometryUtils.mergeBufferGeometries(parts, false)
    for (let i = 0; i < parts.length; i++) parts[i].dispose()
    if (merged == null) return new THREE.SphereGeometry(1, 6, 5)
    merged.computeVertexNormals()
    return merged
}

function makeCumulusClouds(kind: BiomeKind, seed: number): THREE.InstancedMesh {
    const count = 14
    const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        color: 0xffffff,
        fog: false,
    })
    mat.toneMapped = false
    const mesh = new THREE.InstancedMesh(cumulusGeometry(kind), mat, count)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
    const dummy = new THREE.Object3D()
    const rand = mulberry32((seed ^ 0x51f2) >>> 0)
    const lookX = -Math.sin(0.62)
    const lookZ = -Math.cos(0.62)
    const lookAng = Math.atan2(lookX, lookZ)
    for (let i = 0; i < count; i++) {
        let ang = rand() * Math.PI * 2
        let guard = 0
        while (guard < 8) {
            let delta = ang - lookAng
            while (delta > Math.PI) delta -= Math.PI * 2
            while (delta < -Math.PI) delta += Math.PI * 2
            if (Math.abs(delta) > 0.56) break
            ang += 0.7 + rand() * 0.4
            guard += 1
        }
        const rad = 118 + rand() * 160
        dummy.position.set(Math.cos(ang) * rad, 62 + rand() * 40, Math.sin(ang) * rad)
        dummy.scale.set(5.2 + rand() * 5.4, 1.9 + rand() * 1.4, 4.4 + rand() * 4.2)
        dummy.rotation.set((rand() - 0.5) * 0.1, rand() * Math.PI, (rand() - 0.5) * 0.08)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
        const tint = new THREE.Color(0.94 + rand() * 0.05, 0.95 + rand() * 0.04, 0.96 + rand() * 0.03)
        mesh.setColorAt(i, tint)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor != null) mesh.instanceColor.needsUpdate = true
    mesh.frustumCulled = false
    mesh.name = 'cumulus-clouds'
    mesh.renderOrder = -1
    mesh.castShadow = false
    return mesh
}

function grassGeometry(): THREE.BufferGeometry {
    const positions: number[] = []
    for (let i = 0; i < 4; i++) {
        const yaw = i * 0.85
        const ox = Math.cos(yaw) * 0.04
        const oz = Math.sin(yaw) * 0.04
        const leanX = Math.sin(yaw) * 0.1
        const leanZ = Math.cos(yaw) * 0.1
        const midX = ox + leanX * 0.45
        const midZ = oz + leanZ * 0.45
        const tipX = ox + leanX
        const tipZ = oz + leanZ
        positions.push(
            ox - 0.028, 0, oz, ox + 0.028, 0, oz, midX + 0.016, 0.16, midZ,
            ox - 0.028, 0, oz, midX + 0.016, 0.16, midZ, midX - 0.016, 0.16, midZ,
            midX - 0.014, 0.16, midZ, midX + 0.014, 0.16, midZ, tipX, 0.32, tipZ
        )
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.computeVertexNormals()
    return geo
}

export function makeGroundLife(
    spec: WorldSpec,
    marks: LandmarkSpot[],
    heightAt: (x: number, z: number) => number
): THREE.Object3D[] {
    const kind = biomeKind(spec)
    const seed = typeof spec.seed === 'number' ? spec.seed : 1
    const rand = mulberry32((seed ^ 0x9e3779b9) >>> 0)
    const dummy = new THREE.Object3D()
    const out: THREE.Object3D[] = []
    const phone = currentPhoneRender()
    const grassCount = dressCount(kind === 'frost' ? 70 : kind === 'ember' || kind === 'dunes' || kind === 'bazaar' ? 90 : 140, phone.detail)
    const grassMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.86,
        metalness: 0,
        side: THREE.DoubleSide,
    })
    if (phone.wind) {
        grassMat.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = { value: 0 }
            grassMat.userData.windShader = shader
            shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader
            shader.vertexShader = shader.vertexShader.replace(
                '#include <begin_vertex>',
                [
                    '#include <begin_vertex>',
                    'float swayPhase = 0.0;',
                    '#ifdef USE_INSTANCING',
                    'swayPhase = instanceMatrix[3][0] * 0.55 + instanceMatrix[3][2] * 0.37;',
                    '#endif',
                    'float sway = sin(uTime * 1.35 + swayPhase) * 0.08 * max(transformed.y, 0.0);',
                    'transformed.x += sway;',
                    'transformed.z += sway * 0.45;',
                ].join('\n')
            )
        }
        grassMat.customProgramCacheKey = () => 'ow-ground-wind'
    }
    const grass = new THREE.InstancedMesh(grassGeometry(), grassMat, grassCount)
    grass.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(grassCount * 3), 3)
    grass.userData.windMat = grassMat
    let placed = 0
    let guard = 0
    while (placed < grassCount && guard < grassCount * 12) {
        guard += 1
        const ang = rand() * Math.PI * 2
        const rad = 1.6 + Math.sqrt(rand()) * 36
        const x = Math.cos(ang) * rad
        const z = Math.sin(ang) * rad
        if (inWater(x, z, marks, 0.35)) continue
        dummy.position.set(x, heightAt(x, z), z)
        dummy.rotation.set(0, rand() * Math.PI * 2, 0)
        dummy.scale.set(1.15 + rand() * 0.7, 1.05 + rand() * 0.55, 1.15 + rand() * 0.7)
        dummy.updateMatrix()
        grass.setMatrixAt(placed, dummy.matrix)
        const tint = new THREE.Color(kind === 'beach' ? '#7a9454' : kind === 'dunes' || kind === 'bazaar' ? '#c89b62' : kind === 'ember' ? '#4a403c' : kind === 'frost' ? '#d9e6f0' : spec.palette.high)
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
    out.push(grass)

    const flowerCount = dressCount(kind === 'frost' ? 28 : 48, phone.detail)
    const flowerGeo = new THREE.IcosahedronGeometry(0.055, 0)
    flowerGeo.translate(0, 0.16, 0)
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 })
    if (phone.wind) {
        flowerMat.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = { value: 0 }
            flowerMat.userData.windShader = shader
            shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader
            shader.vertexShader = shader.vertexShader.replace(
                '#include <begin_vertex>',
                [
                    '#include <begin_vertex>',
                    'float swayPhase = 0.0;',
                    '#ifdef USE_INSTANCING',
                    'swayPhase = instanceMatrix[3][0] * 0.62 + instanceMatrix[3][2] * 0.41;',
                    '#endif',
                    'float sway = sin(uTime * 1.55 + swayPhase) * 0.06 * max(transformed.y, 0.0);',
                    'transformed.x += sway;',
                    'transformed.z += sway * 0.5;',
                ].join('\n')
            )
        }
        flowerMat.customProgramCacheKey = () => 'ow-bloom-wind'
    }
    const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount)
    flowers.userData.windMat = flowerMat
    flowers.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(flowerCount * 3), 3)
    const petals = kind === 'beach' ? ['#f27cbf', '#f4a0c8', '#de6b55', '#f7d0dc']
        : kind === 'dunes' || kind === 'bazaar' ? ['#c4b48a', '#d24b3a', '#e8a838', '#c4a15a']
            : kind === 'ember' ? ['#e87a2e', '#d4894a', '#c45a28', '#b66e3e']
                : kind === 'frost' ? ['#dce6ff', '#c5d8f0', '#eef4ff', '#b7cce4']
                    : ['#f7f4ee', '#f2d56a', '#6a8ad4', '#f7f4ee', '#dce6ff']
    let blooms = 0
    guard = 0
    while (blooms < flowerCount && guard < flowerCount * 14) {
        guard += 1
        const ang = rand() * Math.PI * 2
        const rad = 2 + Math.sqrt(rand()) * 36
        const x = Math.cos(ang) * rad
        const z = Math.sin(ang) * rad
        if (inWater(x, z, marks, 0.4)) continue
        dummy.position.set(x, heightAt(x, z) + 0.12, z)
        dummy.rotation.set(0, rand() * Math.PI, 0)
        dummy.scale.setScalar(0.8 + rand() * 0.7)
        dummy.updateMatrix()
        flowers.setMatrixAt(blooms, dummy.matrix)
        const tint = new THREE.Color(petals[(rand() * petals.length) | 0])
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
    return out
}

export function makeBiomeAccents(
    spec: WorldSpec,
    marks: LandmarkSpot[],
    heightAt: (x: number, z: number) => number
): THREE.Mesh | null {
    const kind = biomeKind(spec)
    const seed = typeof spec.seed === 'number' ? spec.seed : 1
    const rand = mulberry32((seed ^ 0x51f2a) >>> 0)
    const positions: number[] = []
    const colors: number[] = []
    const pushBox = (x: number, y: number, z: number, sx: number, sy: number, sz: number, hex: string, yaw: number): void => {
        const geo = new THREE.BoxGeometry(sx, sy, sz)
        geo.translate(0, sy / 2, 0)
        geo.rotateY(yaw)
        geo.translate(x, y, z)
        const flat = geo.toNonIndexed()
        const pos = flat.getAttribute('position')
        const tint = lin(hex)
        for (let i = 0; i < pos.count; i++) {
            positions.push(pos.getX(i), pos.getY(i), pos.getZ(i))
            colors.push(tint.r, tint.g, tint.b)
        }
        geo.dispose()
        flat.dispose()
    }
    const pushCyl = (x: number, y: number, z: number, r: number, h: number, hex: string, sides = 6): void => {
        const geo = new THREE.CylinderGeometry(r * 0.7, r, h, sides)
        geo.translate(x, y + h / 2, z)
        const flat = geo.toNonIndexed()
        const pos = flat.getAttribute('position')
        const tint = lin(hex)
        for (let i = 0; i < pos.count; i++) {
            positions.push(pos.getX(i), pos.getY(i), pos.getZ(i))
            colors.push(tint.r, tint.g, tint.b)
        }
        geo.dispose()
        flat.dispose()
    }
    const pushPalm = (x: number, y: number, z: number, yaw: number, height: number): void => {
        const lean = 0.18
        for (let s = 0; s < 5; s++) {
            const t = s / 5
            const px = x + Math.sin(yaw) * lean * t * t * 1.4
            const pz = z + Math.cos(yaw) * lean * t * t * 1.4
            pushCyl(px, y + t * height, pz, 0.13 - t * 0.05, height / 5 + 0.04, s % 2 === 0 ? '#8a5a32' : '#7a4e2c', 7)
        }
        const crownY = y + height
        const crownX = x + Math.sin(yaw) * lean * 1.4
        const crownZ = z + Math.cos(yaw) * lean * 1.4
        for (let f = 0; f < 6; f++) {
            const fang = yaw + f / 6 * Math.PI * 2
            const geo = new THREE.BoxGeometry(0.16, 0.04, 1.35)
            geo.translate(0, 0, 0.62)
            geo.rotateX(0.42 + (f % 2) * 0.12)
            geo.rotateY(fang)
            geo.translate(crownX, crownY, crownZ)
            const flat = geo.toNonIndexed()
            const pos = flat.getAttribute('position')
            const tint = lin(f % 2 === 0 ? '#5e8f45' : '#6fa050')
            for (let i = 0; i < pos.count; i++) {
                positions.push(pos.getX(i), pos.getY(i), pos.getZ(i))
                colors.push(tint.r, tint.g, tint.b)
            }
            geo.dispose()
            flat.dispose()
        }
    }

    if (kind === 'beach') {
        for (let i = 0; i < 10; i++) {
            const ang = rand() * Math.PI * 2
            const rad = 8 + rand() * 8
            const x = Math.cos(ang) * rad
            const z = Math.sin(ang) * rad
            if (inWater(x, z, marks, 0.2)) continue
            pushPalm(x, heightAt(x, z), z, rand() * Math.PI * 2, 2.5 + rand() * 0.7)
        }
        for (let i = 0; i < 18; i++) {
            const ang = rand() * Math.PI * 2
            const rad = 6 + rand() * 10
            const x = Math.cos(ang) * rad
            const z = Math.sin(ang) * rad
            pushBox(x, heightAt(x, z), z, 0.16, 0.06, 0.12, '#f4efe4', rand())
        }
    } else if (kind === 'ember') {
        for (let i = 0; i < 8; i++) {
            const ang = rand() * Math.PI * 2
            const rad = 6 + rand() * 11
            const x = Math.cos(ang) * rad
            const z = Math.sin(ang) * rad
            if (inWater(x, z, marks, 0.3)) continue
            const y = heightAt(x, z)
            const heights = [1.55 + rand() * 0.7, 1.15 + rand() * 0.5, 0.85 + rand() * 0.4]
            const offsets = [[0, 0], [0.32, 0.1], [-0.26, 0.16]]
            for (let c = 0; c < 3; c++) {
                const h = heights[c]
                const px = x + offsets[c][0]
                const pz = z + offsets[c][1]
                pushCyl(px, y, pz, 0.2 + rand() * 0.06, h, '#4a4248', 6)
                pushCyl(px, y + h, pz, 0.16, 0.08, '#ff8a32', 6)
            }
        }
    } else if (kind === 'meadow' || kind === 'village' || kind === 'bazaar') {
        for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * Math.PI * 2 + 0.3
            const rad = 7.5 + (i % 3)
            const x = Math.cos(ang) * rad
            const z = Math.sin(ang) * rad
            if (inWater(x, z, marks, 0.5)) continue
            const y = heightAt(x, z)
            pushCyl(x, y, z, 0.06, 1.15, '#6b4a2e')
            pushBox(x, y + 1.15, z, 0.16, 0.18, 0.16, '#ffe27a', 0)
        }
    } else if (kind === 'frost') {
        for (let i = 0; i < 10; i++) {
            const ang = rand() * Math.PI * 2
            const rad = 5 + rand() * 12
            const x = Math.cos(ang) * rad
            const z = Math.sin(ang) * rad
            pushBox(x, heightAt(x, z), z, 0.7, 0.18, 0.5, '#e8f2fb', rand())
        }
    }
    if (positions.length === 0) return null
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.04,
        emissive: kind === 'ember' ? lin('#ff6a22') : kind === 'meadow' || kind === 'village' || kind === 'bazaar' ? lin('#ffcc66') : new THREE.Color(0x000000),
        emissiveIntensity: kind === 'ember' ? 0.08 : kind === 'meadow' || kind === 'village' || kind === 'bazaar' ? 0.18 : 0,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.name = 'biome-accents'
    return mesh
}

export function foliageTintFor(kind: BiomeKind, fallback: string): string {
    if (kind === 'frost') return '#2f5a52'
    if (kind === 'ember') return '#855a3d'
    if (kind === 'dunes' || kind === 'bazaar') return '#7d8a52'
    if (kind === 'beach') return '#7a9454'
    return fallback
}

export function applyFoliageLook(mat: THREE.MeshStandardMaterial, foliageHex: string, wind: boolean): void {
    mat.color.set(0xffffff)
    mat.roughness = 0.82
    if (foliageHex === '#4d8c7f' || foliageHex === '#2f5a52') {
        mat.emissive.copy(lin('#1f3f3a'))
        mat.emissiveIntensity = 0.08
    }
    if (!wind) return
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

export function varyInstanceColors(mesh: THREE.InstancedMesh, baseHex: string, seed: number): void {
    const count = mesh.count
    if (count <= 0) return
    const rand = mulberry32((seed || 1) >>> 0)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(count, mesh.instanceMatrix.count) * 3), 3)
    const color = new THREE.Color()
    for (let i = 0; i < mesh.instanceMatrix.count; i++) {
        color.set(baseHex)
        color.offsetHSL((rand() - 0.5) * 0.07, (rand() - 0.5) * 0.16, (rand() - 0.5) * 0.12)
        color.convertSRGBToLinear()
        mesh.setColorAt(i, color)
    }
    if (mesh.instanceColor != null) mesh.instanceColor.needsUpdate = true
}

export function createWorldArt(
    scene: THREE.Scene,
    spec: WorldSpec,
    marks: LandmarkSpot[],
    heightAt: (x: number, z: number) => number
): WorldArtHandle {
    const kind = biomeKind(spec)
    const rig: SkyRig = createSkyRig(scene, spec, kind)
    const sky = rig.sky
    const sun = rig.sun
    const moon = rig.moon
    const waters: WaterBody[] = []
    const particles = makeParticles(kind, typeof spec.seed === 'number' ? spec.seed : 1)
    scene.add(particles.points)
    const pancake = scene.getObjectByName('sky-clouds')
    if (pancake != null) {
        pancake.visible = false
        pancake.scale.setScalar(0.001)
    }
    const cumulus = makeCumulusClouds(kind, typeof spec.seed === 'number' ? spec.seed : 1)
    const skyRoot = scene.getObjectByName('sky-rig')
    if (skyRoot != null) skyRoot.add(cumulus)
    else scene.add(cumulus)
    const groundLife = makeGroundLife(spec, marks, heightAt)
    for (let i = 0; i < groundLife.length; i++) scene.add(groundLife[i])
    const accents = makeBiomeAccents(spec, marks, heightAt)
    if (accents != null) {
        scene.add(accents)
        groundLife.push(accents)
    }
    const windMats: THREE.MeshStandardMaterial[] = []
    for (let i = 0; i < groundLife.length; i++) {
        const windMat = groundLife[i].userData.windMat as THREE.MeshStandardMaterial | undefined
        if (windMat != null) windMats.push(windMat)
    }
    const handle: WorldArtHandle = {
        sky,
        sun,
        moon,
        waters,
        particles,
        windMats,
        groundLife,
        tick(state: ArtTick): void {
            const t = state.reduceMotion ? 0 : state.time
            rig.tick(state)
            if (!state.reduceMotion) cumulus.rotation.y = t * 0.007
            for (let i = 0; i < waters.length; i++) {
                waters[i].material.uniforms.uTime.value = t
                waters[i].material.uniforms.uSunDir.value.copy(state.sunDir)
            }
            if (particles != null && particles.points.visible) {
                particles.material.uniforms.uTime.value = t
                const pos = particles.points.geometry.getAttribute('position') as THREE.BufferAttribute
                for (let i = 0; i < particles.speeds.length; i++) {
                    let y = particles.origins[i * 3 + 1] + (state.reduceMotion ? 0 : Math.sin(t * 0.4 + i) * 0.15) + particles.speeds[i] * ((t * 0.35 + i) % 4)
                    if (particles.kind === 'frost') y = 3.6 - ((t * 0.45 + i * 0.07) % 3.4)
                    if (particles.kind === 'ember') y = 0.3 + ((t * 0.55 + i * 0.05) % 3.8)
                    pos.setY(i, y)
                }
                pos.needsUpdate = true
            }
            for (let i = 0; i < windMats.length; i++) {
                const shader = windMats[i].userData.windShader as { uniforms: { uTime: { value: number } } } | undefined
                if (shader != null) shader.uniforms.uTime.value = t
            }
        },
        setSky(nextSky: WorldSpec['sky'], cycle: number, dusk: boolean): void {
            rig.setSky(nextSky, cycle, dusk)
        },
        setBiome(next: BiomeKind): void {
            rig.setBiome(next)
            if (particles == null) return
            const pal = particlePalette(next)
            particles.kind = next
            particles.material.uniforms.uColor.value.copy(lin(pal.color))
        },
        dispose(): void {
            cumulus.geometry.dispose()
            const cloudMat = cumulus.material as THREE.Material
            cloudMat.dispose()
            rig.dispose()
            if (particles != null) {
                particles.points.geometry.dispose()
                particles.material.dispose()
            }
            for (let i = 0; i < waters.length; i++) {
                waters[i].mesh.geometry.dispose()
                waters[i].material.dispose()
            }
            for (let i = 0; i < groundLife.length; i++) {
                const mesh = groundLife[i] as THREE.Mesh
                if (mesh.geometry != null) mesh.geometry.dispose()
                const mat = mesh.material as THREE.Material | THREE.Material[]
                if (Array.isArray(mat)) {
                    for (let m = 0; m < mat.length; m++) mat[m].dispose()
                } else if (mat != null) mat.dispose()
            }
        },
    }
    return handle
}

export function lightingFor(kind: BiomeKind): {
    sun: string
    sunIntensity: number
    hemiSky: string
    hemiGround: string
    hemiIntensity: number
    ambient: number
    fogNear: number
    fogFar: number
    sunElev: number
} {
    if (kind === 'ember') {
        return { sun: '#ffc090', sunIntensity: 1.08, hemiSky: '#6a5878', hemiGround: '#8a4a38', hemiIntensity: 0.94, ambient: 0.26, fogNear: 42, fogFar: 138, sunElev: 12 }
    }
    if (kind === 'beach') {
        return { sun: '#ffe0a8', sunIntensity: 1.28, hemiSky: '#6eb4d8', hemiGround: '#d2b07a', hemiIntensity: 0.92, ambient: 0.22, fogNear: 46, fogFar: 152, sunElev: 15 }
    }
    if (kind === 'frost') {
        return { sun: '#ffe6c4', sunIntensity: 1.18, hemiSky: '#8eb0d4', hemiGround: '#c5b89a', hemiIntensity: 0.96, ambient: 0.24, fogNear: 44, fogFar: 148, sunElev: 13 }
    }
    if (kind === 'dunes' || kind === 'bazaar') {
        return { sun: '#ffcc88', sunIntensity: 1.26, hemiSky: '#7aa0c4', hemiGround: '#d4a05a', hemiIntensity: 0.9, ambient: 0.20, fogNear: 48, fogFar: 156, sunElev: 12 }
    }
    if (kind === 'swamp') {
        return { sun: '#f0d090', sunIntensity: 1.02, hemiSky: '#b7c8b0', hemiGround: '#6a5a38', hemiIntensity: 0.84, ambient: 0.26, fogNear: 12, fogFar: 42, sunElev: 16 }
    }
    if (kind === 'village') {
        return { sun: '#ffd9a4', sunIntensity: 1.1, hemiSky: '#d7e4ee', hemiGround: '#c4a57b', hemiIntensity: 0.9, ambient: 0.28, fogNear: 8, fogFar: 28, sunElev: 14 }
    }
    return { sun: '#ffd089', sunIntensity: 1.24, hemiSky: '#7eafd4', hemiGround: '#c4a06a', hemiIntensity: 0.94, ambient: 0.20, fogNear: 42, fogFar: 146, sunElev: 14 }
}
