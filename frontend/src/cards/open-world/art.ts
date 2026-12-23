import * as THREE from 'three'
import { mulberry32 } from './rng'
import { TEXTURE_SIZE, WorldSpec } from './spec'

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

const SKY_VERT = [
    'precision highp float;',
    'varying vec3 vDir;',
    'void main() {',
    '  vDir = normalize(position);',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}',
].join('\n')

const SKY_FRAG = [
    'precision highp float;',
    'varying vec3 vDir;',
    'uniform vec3 uTop;',
    'uniform vec3 uMid;',
    'uniform vec3 uHorizon;',
    'uniform vec3 uGround;',
    'uniform vec3 uSunDir;',
    'uniform vec3 uSunColor;',
    'uniform vec3 uMoonColor;',
    'uniform float uTime;',
    'uniform float uNight;',
    'float hash(vec2 p) {',
    '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);',
    '}',
    'float noise(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  float a = hash(i);',
    '  float b = hash(i + vec2(1.0, 0.0));',
    '  float c = hash(i + vec2(0.0, 1.0));',
    '  float d = hash(i + vec2(1.0, 1.0));',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
    '}',
    'void main() {',
    '  vec3 dir = normalize(vDir);',
    '  float h = dir.y;',
    '  vec3 col = mix(uHorizon, uTop, clamp(h * 1.35, 0.0, 1.0));',
    '  col = mix(col, uMid, clamp(1.0 - abs(h - 0.18) * 3.2, 0.0, 1.0) * 0.35);',
    '  if (h < 0.0) col = mix(uHorizon, uGround, clamp(-h * 2.4, 0.0, 1.0));',
    '  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);',
    '  float disc = smoothstep(0.9972, 0.9994, sunDot);',
    '  float halo = pow(sunDot, 18.0) * 0.55 + pow(sunDot, 6.0) * 0.18;',
    '  col += uSunColor * (disc * 1.35 + halo) * (1.0 - uNight * 0.75);',
    '  vec3 moonDir = normalize(-uSunDir + vec3(0.15, 0.35, -0.1));',
    '  float moonDot = max(dot(dir, moonDir), 0.0);',
    '  float moon = smoothstep(0.9968, 0.9992, moonDot);',
    '  col += uMoonColor * moon * (0.25 + uNight * 0.9);',
    '  float band = smoothstep(-0.02, 0.22, h) * (1.0 - smoothstep(0.28, 0.62, h));',
    '  vec2 cloudUv = dir.xz / max(0.18, h + 0.42) * 1.6 + vec2(uTime * 0.012, uTime * 0.007);',
    '  float n = noise(cloudUv * 2.4) * 0.55 + noise(cloudUv * 5.1 + 8.0) * 0.3 + noise(cloudUv * 11.0) * 0.15;',
    '  float clouds = smoothstep(0.52, 0.78, n) * band;',
    '  vec3 cloudCol = mix(vec3(1.0, 0.97, 0.92), uHorizon, 0.25);',
    '  col = mix(col, cloudCol, clouds * 0.55);',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <encodings_fragment>',
    '}',
].join('\n')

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
    '  float depth = smoothstep(0.08, 0.92, r);',
    '  vec3 col = mix(uDeep, uShallow, depth);',
    '  float ripple = sin((vWorld.x + vWorld.z) * 3.4 + uTime * 2.1) * 0.5 + 0.5;',
    '  col += ripple * 0.06;',
    '  vec3 view = normalize(cameraPosition - vWorld);',
    '  vec3 n = normalize(vec3(vWave * 1.8, 1.0, vWave * 1.4));',
    '  float spec = pow(max(dot(reflect(-normalize(uSunDir), n), view), 0.0), 28.0);',
    '  col += uSunColor * spec * (0.55 + uLava * 0.4);',
    '  float foam = smoothstep(0.78, 0.98, r) * (0.55 + 0.45 * sin(r * 28.0 - uTime * 2.4));',
    '  col = mix(col, uFoam, foam * (1.0 - uLava * 0.35));',
    '  if (uLava > 0.5) {',
    '    float crack = smoothstep(0.35, 0.8, ripple);',
    '    col = mix(col, vec3(1.0, 0.72, 0.22), crack * 0.55);',
    '    col += vec3(0.55, 0.22, 0.04) * (0.55 + 0.35 * sin(uTime * 2.0 + r * 8.0));',
    '    float crust = smoothstep(0.55, 0.95, r) * (0.35 + 0.25 * sin(r * 18.0 + uTime));',
    '    col = mix(col, vec3(0.18, 0.1, 0.08), crust);',
    '  }',
    '  float alpha = mix(0.78, 0.94, depth);',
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
            const n = fbm(x / 28, y / 28, seed)
            const n2 = fbm(x / 11 + 4, y / 11, seed + 3)
            let r = mixByte(low[0], high[0], n)
            let g = mixByte(low[1], high[1], n)
            let b = mixByte(low[2], high[2], n)
            if (kind === 'meadow' || kind === 'village' || kind === 'swamp') {
                const patch = n2 > 0.58 ? 0.18 : 0
                r = mixByte(r, high[0], patch)
                g = mixByte(g, Math.min(255, high[1] + 18), patch + 0.08)
                b = mixByte(b, high[2], patch * 0.4)
                if (kind === 'swamp') {
                    r = mixByte(r, 42, 0.18)
                    g = mixByte(g, 78, 0.12)
                    b = mixByte(b, 36, 0.16)
                }
            } else if (kind === 'beach' || kind === 'dunes' || kind === 'bazaar') {
                const ripple = 0.5 + 0.5 * Math.sin((x * 0.22) + Math.sin(y * 0.07) * 2.4)
                r = mixByte(r, high[0], ripple * 0.28)
                g = mixByte(g, high[1], ripple * 0.22)
                b = mixByte(b, rock[2], (1 - ripple) * 0.12)
                r = mixByte(r, 232, 0.22)
                g = mixByte(g, 206, 0.16)
                b = mixByte(b, 138, 0.2)
                if (kind === 'beach' && n2 < 0.22) {
                    r = mixByte(r, 176, 0.28)
                    g = mixByte(g, 158, 0.22)
                    b = mixByte(b, 112, 0.18)
                }
            } else if (kind === 'ember') {
                r = mixByte(rock[0], low[0], n)
                g = mixByte(rock[1], low[1], n * 0.7)
                b = mixByte(rock[2], low[2], n * 0.6)
                const crack = Math.abs(Math.sin(x * 0.19 + n * 6.0) * Math.cos(y * 0.17 - n2 * 5.0))
                if (crack > 0.88) {
                    r = mixByte(r, 255, 0.9)
                    g = mixByte(g, 132, 0.78)
                    b = mixByte(b, 32, 0.6)
                }
                r = mixByte(r, 118, 0.18)
                g = mixByte(g, 62, 0.12)
            } else if (kind === 'frost') {
                r = mixByte(r, 236, 0.35 + n * 0.2)
                g = mixByte(g, 244, 0.35 + n * 0.2)
                b = mixByte(b, 252, 0.4)
                if (n2 > 0.86) {
                    r = 255
                    g = 255
                    b = 255
                }
            }
            const i = (y * size + x) * 4
            pixels[i] = r
            pixels[i + 1] = g
            pixels[i + 2] = b
            pixels[i + 3] = 255
        }
    }
    const flecks = kind === 'ember' ? 90 : 220
    for (let f = 0; f < flecks; f++) {
        const x = (rand() * size) | 0
        const y = (rand() * size) | 0
        const i = (y * size + x) * 4
        if (kind === 'meadow' || kind === 'village') {
            if (rand() > 0.55) {
                pixels[i] = mixByte(high[0], 255, 0.15)
                pixels[i + 1] = mixByte(high[1], 210, 0.1)
                pixels[i + 2] = mixByte(40, high[2], 0.3)
            } else {
                pixels[i] = rand() > 0.5 ? 232 : 214
                pixels[i + 1] = rand() > 0.5 ? 92 : 196
                pixels[i + 2] = rand() > 0.5 ? 118 : 64
            }
        } else if (kind === 'beach') {
            pixels[i] = 236
            pixels[i + 1] = 226
            pixels[i + 2] = 206
        } else if (kind === 'frost' && rand() > 0.4) {
            pixels[i] = 255
            pixels[i + 1] = 255
            pixels[i + 2] = 255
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

function skyUniforms(sky: WorldSpec['sky'], cycle: number, dusk: boolean): { [key: string]: THREE.IUniform } {
    const top = lin(sky.top)
    const horizon = lin(sky.horizon)
    const ground = lin(sky.ground)
    const mid = horizon.clone().lerp(top, 0.45)
    return {
        uTop: { value: top },
        uMid: { value: mid },
        uHorizon: { value: horizon },
        uGround: { value: ground },
        uSunDir: { value: new THREE.Vector3(0.35, 0.72, 0.28).normalize() },
        uSunColor: { value: lin(dusk ? '#ffb070' : '#ffe6b0') },
        uMoonColor: { value: lin('#dce6ff') },
        uTime: { value: 0 },
        uNight: { value: dusk ? 0.55 : Math.max(0, 0.35 - cycle) },
    }
}

export function makePainterlySky(sky: WorldSpec['sky']): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
        uniforms: skyUniforms(sky, 0.6, false),
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
    })
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(180, 28, 18), mat)
    mesh.frustumCulled = false
    mesh.renderOrder = -2
    mesh.name = 'sky'
    return mesh
}

export function paintSkyUniforms(mesh: THREE.Mesh, sky: WorldSpec['sky'], cycle: number, dusk: boolean): void {
    const mat = mesh.material as THREE.ShaderMaterial
    if (mat.uniforms == null) return
    const next = skyUniforms(sky, cycle, dusk)
    mat.uniforms.uTop.value.copy(next.uTop.value)
    mat.uniforms.uMid.value.copy(next.uMid.value)
    mat.uniforms.uHorizon.value.copy(next.uHorizon.value)
    mat.uniforms.uGround.value.copy(next.uGround.value)
    mat.uniforms.uSunColor.value.copy(next.uSunColor.value)
    mat.uniforms.uNight.value = next.uNight.value
}

function makeOrb(color: string, size: number): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
        color: lin(color),
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        fog: false,
    })
    mat.toneMapped = false
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 12), mat)
    mesh.frustumCulled = false
    mesh.renderOrder = -1
    return mesh
}

export function makeWaterSurface(
    radius: number,
    lava: boolean,
    y: number,
    x: number,
    z: number
): WaterBody {
    const geo = new THREE.CircleGeometry(radius, 48)
    geo.rotateX(-Math.PI / 2)
    const material = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uAmp: { value: lava ? 0.55 : 1 },
            uShallow: { value: lin(lava ? '#ffd27a' : '#7fd4c8') },
            uDeep: { value: lin(lava ? '#ff6a1a' : '#1d6f8a') },
            uFoam: { value: lin(lava ? '#3a2420' : '#e8fff8') },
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

export function makeShoreRim(radius: number, lava: boolean, y: number, x: number, z: number): THREE.Mesh {
    const geo = new THREE.RingGeometry(radius * 0.94, radius * 1.12, 48)
    geo.rotateX(-Math.PI / 2)
    const mat = new THREE.MeshStandardMaterial({
        color: lin(lava ? '#3a2a24' : '#d8c8a4'),
        roughness: 0.96,
        metalness: 0.01,
        emissive: lava ? lin('#ff6a22') : new THREE.Color(0x000000),
        emissiveIntensity: lava ? 0.28 : 0,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.receiveShadow = true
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

function grassGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    const positions = new Float32Array([
        -0.04, 0, 0, 0.04, 0, 0, 0.0, 0.42, 0.02,
        0, 0, -0.04, 0, 0, 0.04, 0.02, 0.38, 0,
    ])
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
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
    const grassCount = kind === 'ember' || kind === 'dunes' || kind === 'frost' ? 90 : 280
    const grassMat = new THREE.MeshStandardMaterial({
        color: lin(kind === 'beach' || kind === 'dunes' ? '#cbb56a' : kind === 'ember' ? '#6a4030' : kind === 'frost' ? '#d5e4ef' : spec.palette.high),
        roughness: 0.85,
        metalness: 0,
        side: THREE.DoubleSide,
    })
    const grass = new THREE.InstancedMesh(grassGeometry(), grassMat, grassCount)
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
        dummy.scale.setScalar(0.7 + rand() * 0.7)
        dummy.updateMatrix()
        grass.setMatrixAt(placed, dummy.matrix)
        const tint = new THREE.Color(kind === 'beach' || kind === 'dunes' ? '#d8c48a' : kind === 'ember' ? '#7a4030' : spec.palette.high)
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

    const flowerCount = kind === 'meadow' || kind === 'village' ? 70 : kind === 'beach' ? 36 : 18
    const flowerGeo = new THREE.SphereGeometry(0.07, 6, 5)
    const flowerMat = new THREE.MeshStandardMaterial({ color: lin('#f2d56a'), roughness: 0.55 })
    const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount)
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
        dummy.position.set(x, heightAt(x, z) + 0.12, z)
        dummy.rotation.set(0, rand() * Math.PI, 0)
        dummy.scale.setScalar(0.8 + rand() * 0.7)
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
            geo.rotateX(-0.55 - (f % 2) * 0.12)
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
        for (let i = 0; i < 12; i++) {
            const ang = rand() * Math.PI * 2
            const rad = 6 + rand() * 11
            const x = Math.cos(ang) * rad
            const z = Math.sin(ang) * rad
            if (inWater(x, z, marks, 0.3)) continue
            const h = 1.2 + rand() * 1.5
            const y = heightAt(x, z)
            pushCyl(x, y, z, 0.26 + rand() * 0.12, h, '#2a2422', 6)
            pushCyl(x, y + 0.08, z, 0.3, 0.12, '#ff6a22', 6)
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
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.name = 'biome-accents'
    return mesh
}

export function applyFoliageLook(mat: THREE.MeshStandardMaterial, foliageHex: string, wind: boolean): void {
    const tint = lin(foliageHex)
    mat.color.lerp(tint, 0.18)
    mat.roughness = 0.78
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
    const sky = makePainterlySky(spec.sky)
    scene.add(sky)
    const sun = makeOrb('#ffe7a8', 4.2)
    sun.name = 'sun-disc'
    scene.add(sun)
    const moon = makeOrb('#dce6ff', 2.8)
    moon.name = 'moon-disc'
    scene.add(moon)
    const waters: WaterBody[] = []
    const particles = makeParticles(kind, typeof spec.seed === 'number' ? spec.seed : 1)
    scene.add(particles.points)
    const groundLife = makeGroundLife(spec, marks, heightAt)
    for (let i = 0; i < groundLife.length; i++) scene.add(groundLife[i])
    const accents = makeBiomeAccents(spec, marks, heightAt)
    if (accents != null) {
        scene.add(accents)
        groundLife.push(accents)
    }
    const windMats: THREE.MeshStandardMaterial[] = []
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
            const skyMat = sky.material as THREE.ShaderMaterial
            skyMat.uniforms.uTime.value = t
            skyMat.uniforms.uSunDir.value.copy(state.sunDir)
            sun.position.copy(state.camera.position).addScaledVector(state.sunDir, 140)
            const moonDir = state.sunDir.clone().multiplyScalar(-1)
            moonDir.y = Math.abs(moonDir.y) * 0.6 + 0.25
            moon.position.copy(state.camera.position).addScaledVector(moonDir.normalize(), 145)
            for (let i = 0; i < waters.length; i++) {
                waters[i].material.uniforms.uTime.value = t
                waters[i].material.uniforms.uSunDir.value.copy(state.sunDir)
            }
            if (particles != null) {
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
            paintSkyUniforms(sky, nextSky, cycle, dusk)
        },
        setBiome(next: BiomeKind): void {
            if (particles == null) return
            const pal = particlePalette(next)
            particles.kind = next
            particles.material.uniforms.uColor.value.copy(lin(pal.color))
        },
        dispose(): void {
            // Scene dispose walks meshes later.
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
} {
    if (kind === 'ember') {
        return { sun: '#ffb070', sunIntensity: 1.18, hemiSky: '#e08a58', hemiGround: '#6a4030', hemiIntensity: 0.95, ambient: 0.38, fogNear: 18, fogFar: 58 }
    }
    if (kind === 'beach') {
        return { sun: '#ffe2b0', sunIntensity: 1.22, hemiSky: '#bfe4ff', hemiGround: '#d8c48a', hemiIntensity: 0.92, ambient: 0.32, fogNear: 22, fogFar: 70 }
    }
    if (kind === 'frost') {
        return { sun: '#f4f7ff', sunIntensity: 1.08, hemiSky: '#d5e4ef', hemiGround: '#c5d4e0', hemiIntensity: 0.95, ambient: 0.34, fogNear: 18, fogFar: 62 }
    }
    if (kind === 'dunes' || kind === 'bazaar') {
        return { sun: '#ffd9a0', sunIntensity: 1.18, hemiSky: '#f0c98a', hemiGround: '#c4a15a', hemiIntensity: 0.84, ambient: 0.3, fogNear: 18, fogFar: 58 }
    }
    if (kind === 'swamp') {
        return { sun: '#e6f0b0', sunIntensity: 0.98, hemiSky: '#c9d5b0', hemiGround: '#3e6a38', hemiIntensity: 0.8, ambient: 0.3, fogNear: 12, fogFar: 42 }
    }
    if (kind === 'village') {
        return { sun: '#ffe6c0', sunIntensity: 1.05, hemiSky: '#e7eef2', hemiGround: '#7d8c78', hemiIntensity: 0.88, ambient: 0.32, fogNear: 8, fogFar: 28 }
    }
    return { sun: '#ffe2b0', sunIntensity: 1.02, hemiSky: '#cfe8ff', hemiGround: '#7cb85a', hemiIntensity: 0.78, ambient: 0.18, fogNear: 28, fogFar: 88 }
}
