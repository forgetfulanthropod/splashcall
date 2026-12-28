import * as THREE from 'three'
import { SKIRT_INNER, SKIRT_OUTER } from './constants'
import { mulberry32 } from './rng'
import { WorldSpec } from './spec'

export type SkyBiome =
    | 'meadow'
    | 'beach'
    | 'ember'
    | 'frost'
    | 'dunes'
    | 'bazaar'
    | 'swamp'
    | 'village'
    | 'coast'

export type SkyTick = {
    time: number
    reduceMotion: boolean
    sunDir: THREE.Vector3
    camera: THREE.Camera
}

export type SkyRig = {
    sky: THREE.Mesh
    sun: THREE.Mesh
    moon: THREE.Mesh
    root: THREE.Group
    tick: (state: SkyTick) => void
    setSky: (sky: WorldSpec['sky'], cycle: number, dusk: boolean) => void
    setBiome: (kind: SkyBiome) => void
    dispose: () => void
}

const LOOK_X = -Math.sin(0.62)
const LOOK_Z = -Math.cos(0.62)
const SKY_RADIUS = 920
const VISTA_RADIUS = 520

type VistaLook = {
    near: string
    mid: string
    far: string
    haze: string
    peak: string
    accent: string
    ocean: string | null
}

function lin(hex: string): THREE.Color {
    return new THREE.Color(hex).convertSRGBToLinear()
}

function vistaLook(kind: SkyBiome, sky: WorldSpec['sky']): VistaLook {
    if (kind === 'beach') {
        return { near: '#7a9454', mid: '#b9b19e', far: '#8a9aa0', haze: sky.horizon || '#dceceb', peak: '#6d7c78', accent: '#c4b49a', ocean: '#1d6782' }
    }
    if (kind === 'ember') {
        return { near: '#5e5250', mid: '#443d44', far: '#2e2a33', haze: sky.horizon || '#ea9b68', peak: '#3a3238', accent: '#f05b24', ocean: null }
    }
    if (kind === 'frost') {
        return { near: '#b3cbe0', mid: '#8ba0b4', far: '#5e6873', haze: sky.horizon || '#e8edf2', peak: '#e6eef4', accent: '#d7c4d4', ocean: null }
    }
    if (kind === 'dunes' || kind === 'bazaar') {
        return { near: '#bd8557', mid: '#a86448', far: '#8a5340', haze: sky.horizon || '#f2c99a', peak: '#e2a86b', accent: '#f0c68c', ocean: null }
    }
        return { near: '#3f6a32', mid: '#4a6270', far: '#5a7080', haze: sky.horizon || '#eedcc0', peak: '#d7e4ee', accent: '#8c897e', ocean: null }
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
    'uniform float uStars;',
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
    '  vec3 col = mix(uHorizon, uMid, smoothstep(-0.02, 0.28, h));',
    '  col = mix(col, uTop, smoothstep(0.16, 0.78, h));',
    '  float glow = pow(1.0 - clamp(abs(h) * 1.55, 0.0, 1.0), 2.1);',
    '  col = mix(col, uHorizon, glow * 0.48);',
    '  float goldBand = pow(1.0 - clamp(abs(h) * 1.85, 0.0, 1.0), 1.7);',
    '  col = mix(col, mix(uHorizon, uSunColor, 0.42), goldBand * 0.28 * (1.0 - uNight));',
    '  if (h < 0.0) col = mix(uHorizon, uGround, clamp(-h * 2.2, 0.0, 1.0));',
    '  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);',
    '  float disc = smoothstep(0.9964, 0.9992, sunDot);',
    '  float halo = pow(sunDot, 12.0) * 0.78 + pow(sunDot, 4.0) * 0.28;',
    '  col += uSunColor * (disc * 1.55 + halo) * (1.0 - uNight * 0.72);',
    '  vec3 moonDir = normalize(-uSunDir + vec3(0.15, 0.35, -0.1));',
    '  float moonDot = max(dot(dir, moonDir), 0.0);',
    '  float moon = smoothstep(0.9968, 0.9992, moonDot);',
    '  col += uMoonColor * moon * (0.18 + uNight * 0.95);',
    '  float star = step(0.992, hash(floor(dir.xz * 180.0 + dir.y * 90.0)));',
    '  col += vec3(0.85, 0.9, 1.0) * star * uStars * smoothstep(0.08, 0.42, h);',
    '  float band = smoothstep(-0.02, 0.18, h) * (1.0 - smoothstep(0.26, 0.64, h));',
    '  vec2 cloudUv = dir.xz / max(0.18, h + 0.42) * 1.55 + vec2(uTime * 0.01, uTime * 0.006);',
    '  float n = noise(cloudUv * 2.2) * 0.55 + noise(cloudUv * 4.8 + 8.0) * 0.3 + noise(cloudUv * 10.0) * 0.15;',
    '  float clouds = smoothstep(0.54, 0.8, n) * band;',
    '  vec3 cloudCol = mix(vec3(1.0, 0.96, 0.90), uHorizon, 0.22);',
    '  col = mix(col, cloudCol, clouds * 0.42);',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <encodings_fragment>',
    '}',
].join('\n')

const VISTA_VERT = [
    'precision highp float;',
    'varying vec3 vWorld;',
    'varying vec3 vColor;',
    'varying float vShade;',
    'void main() {',
    '  vColor = color;',
    '  vec4 world = modelMatrix * vec4(position, 1.0);',
    '  vWorld = world.xyz;',
    '  vShade = 0.62 + 0.38 * clamp(normal.y, 0.0, 1.0);',
    '  gl_Position = projectionMatrix * viewMatrix * world;',
    '}',
].join('\n')

const VISTA_FRAG = [
    'precision highp float;',
    'uniform vec3 uHaze;',
    'uniform vec3 uSunDir;',
    'uniform vec3 uSunColor;',
    'uniform float uHazeAmt;',
    'varying vec3 vWorld;',
    'varying vec3 vColor;',
    'varying float vShade;',
    'void main() {',
    '  vec3 col = vColor * vShade;',
    '  float rim = pow(max(dot(normalize(uSunDir), vec3(0.0, 0.35, 0.0)), 0.0), 1.4);',
    '  col += uSunColor * rim * 0.08;',
    '  float dist = length(vWorld.xz - cameraPosition.xz);',
    '  float air = smoothstep(70.0, 480.0, dist);',
    '  float luma = dot(col, vec3(0.299, 0.587, 0.114));',
    '  col = mix(col, vec3(luma), air * uHazeAmt * 0.62);',
    '  col = mix(col, mix(uHaze, uSunColor, 0.18), air * uHazeAmt);',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <encodings_fragment>',
    '}',
].join('\n')

function skyUniforms(sky: WorldSpec['sky'], cycle: number, dusk: boolean, kind: SkyBiome): { [key: string]: THREE.IUniform } {
    const top = lin(sky.top)
    const horizon = lin(sky.horizon)
    const ground = lin(sky.ground)
    const midHex = kind === 'ember' ? '#9c5145'
        : kind === 'beach' ? '#7dbcd6'
            : kind === 'frost' ? '#8baad0'
                : kind === 'dunes' || kind === 'bazaar' ? '#84a4c4'
                    : '#89b4d2'
    const mid = lin(midHex).lerp(horizon.clone().lerp(top, 0.45), 0.18)
    const night = dusk || kind === 'ember' ? 0.62 : Math.max(0, 0.28 - cycle)
    const stars = kind === 'ember' || kind === 'frost' || dusk ? 0.85 : 0.08
    return {
        uTop: { value: top },
        uMid: { value: mid },
        uHorizon: { value: horizon },
        uGround: { value: ground },
        uSunDir: { value: new THREE.Vector3(LOOK_X * 0.72, 0.48, LOOK_Z * 0.72).normalize() },
        uSunColor: { value: lin(dusk || kind === 'ember' ? '#ffb873' : '#ffd089') },
        uMoonColor: { value: lin('#dce6ff') },
        uTime: { value: 0 },
        uNight: { value: night },
        uStars: { value: stars },
    }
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

function pushTri(
    positions: number[],
    colors: number[],
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    tint: THREE.Color
): void {
    pushTriV(positions, colors, ax, ay, az, bx, by, bz, cx, cy, cz, tint, tint, tint)
}

function pushTriV(
    positions: number[],
    colors: number[],
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    ca: THREE.Color,
    cb: THREE.Color,
    cc: THREE.Color
): void {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz)
    colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b)
}

function ridgeHeight(kind: SkyBiome, ang: number, ring: number, hero: number, seed: number): number {
    const n = Math.sin(ang * 3.0 + seed) * 0.5 + Math.sin(ang * 7.0 - seed * 1.7) * 0.28 + Math.sin(ang * 13.0 + ring) * 0.12
    const wave = (n + 0.9) * 0.5
    const valley = 0.55 + 0.45 * Math.sin(ang * 5.0 + seed * 0.7)
    let lo = 6
    let hi = 16
    if (ring === 1) {
        lo = 14
        hi = 34
    } else if (ring === 2) {
        lo = 24
        hi = 62
    }
    let peak = Math.pow(Math.max(0, Math.cos(ang - hero)), ring === 2 ? 3.4 : 2.6)
    if (kind === 'beach') peak = Math.pow(Math.max(0, Math.cos(ang - hero)), 5.0)
    if (kind === 'dunes' || kind === 'bazaar') peak = Math.pow(Math.max(0.05, Math.cos(ang * 2.0 - hero)), 2.8)
    const h = lo + (hi - lo) * (wave * 0.42 + peak * 0.58) * valley
    return Math.max(lo * 0.72, Math.min(hi, h))
}

function buildRing(
    kind: SkyBiome,
    radius: number,
    ring: number,
    look: VistaLook,
    seed: number
): THREE.BufferGeometry {
    const segs = 128
    const hero = Math.atan2(LOOK_X, LOOK_Z)
    const positions: number[] = []
    const colors: number[] = []
    const base = lin(ring === 0 ? look.near : ring === 1 ? look.mid : look.far)
    const peak = lin(look.peak)
    const accent = lin(look.accent)
    const haze = lin(look.haze)
    const tintAt = (ang: number, height: number, lift: number): THREE.Color => {
        const tint = base.clone()
        const snow = kind === 'meadow' || kind === 'frost' ? Math.max(0, (height - 28) / 34) : 0
        tint.lerp(peak, snow)
        if (kind === 'ember' && height > 36) tint.lerp(accent, 0.28)
        if (kind === 'dunes' || kind === 'bazaar') tint.lerp(accent, 0.12 + 0.1 * Math.sin(ang * 4.0))
        tint.lerp(haze, ring === 2 ? 0.28 : ring === 1 ? 0.16 : 0.08)
        if (lift < 0.4) tint.lerp(haze, 0.12)
        return tint
    }
    const baseY = ring === 2 ? -1.5 : 0.05
    for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2
        const a1 = ((i + 1) / segs) * Math.PI * 2
        const h0 = ridgeHeight(kind, a0, ring, hero, seed)
        const h1 = ridgeHeight(kind, a1, ring, hero, seed)
        const inner = radius - (ring === 0 ? 28 : 36)
        const x0 = Math.sin(a0) * radius
        const z0 = Math.cos(a0) * radius
        const x1 = Math.sin(a1) * radius
        const z1 = Math.cos(a1) * radius
        const ix0 = Math.sin(a0) * inner
        const iz0 = Math.cos(a0) * inner
        const ix1 = Math.sin(a1) * inner
        const iz1 = Math.cos(a1) * inner
        const cBase0 = tintAt(a0, h0, 0)
        const cBase1 = tintAt(a1, h1, 0)
        const cPeak0 = tintAt(a0, h0, 1)
        const cPeak1 = tintAt(a1, h1, 1)
        pushTriV(positions, colors, ix0, baseY, iz0, x0, h0, z0, x1, h1, z1, cBase0, cPeak0, cPeak1)
        pushTriV(positions, colors, ix0, baseY, iz0, x1, h1, z1, ix1, baseY, iz1, cBase0, cPeak1, cBase1)
        const back = radius + 10
        const bx0 = Math.sin(a0) * back
        const bz0 = Math.cos(a0) * back
        const bx1 = Math.sin(a1) * back
        const bz1 = Math.cos(a1) * back
        pushTriV(positions, colors, x0, h0, z0, bx0, baseY, bz0, bx1, baseY, bz1, cPeak0, cBase0, cBase1)
        pushTriV(positions, colors, x0, h0, z0, bx1, baseY, bz1, x1, h1, z1, cPeak0, cBase1, cPeak1)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    return geo
}

function buildSkirt(kind: SkyBiome, look: VistaLook): THREE.BufferGeometry {
    const segs = 128
    const inner = SKIRT_INNER
    const outer = SKIRT_OUTER
    const positions: number[] = []
    const colors: number[] = []
    const innerHex = kind === 'beach' ? '#e3cca0'
        : kind === 'dunes' || kind === 'bazaar' ? '#c4a15a'
            : kind === 'ember' ? '#443d44'
                : kind === 'frost' ? '#e6eef4'
                    : '#6e8b45'
    const innerTint = lin(innerHex)
    const outerTint = lin(kind === 'beach' ? '#d7c49a' : look.near)
    const hazeTint = lin(look.haze)
    outerTint.lerp(hazeTint, 0.42)
    for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2
        const a1 = ((i + 1) / segs) * Math.PI * 2
        const yInner0 = -1.35 + Math.sin(a0 * 3.0) * 0.18
        const yInner1 = -1.35 + Math.sin(a1 * 3.0) * 0.18
        const yOuter0 = -3.4 + Math.sin(a0 * 2.0) * 0.22
        const yOuter1 = -3.4 + Math.sin(a1 * 2.0) * 0.22
        const ix0 = Math.sin(a0) * inner
        const iz0 = Math.cos(a0) * inner
        const ix1 = Math.sin(a1) * inner
        const iz1 = Math.cos(a1) * inner
        const ox0 = Math.sin(a0) * outer
        const oz0 = Math.cos(a0) * outer
        const ox1 = Math.sin(a1) * outer
        const oz1 = Math.cos(a1) * outer
        pushTriV(positions, colors, ix0, yInner0, iz0, ox0, yOuter0, oz0, ox1, yOuter1, oz1, innerTint, outerTint, outerTint)
        pushTriV(positions, colors, ix0, yInner0, iz0, ox1, yOuter1, oz1, ix1, yInner1, iz1, innerTint, outerTint, innerTint)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    return geo
}

function buildOcean(color: string): THREE.Mesh {
    const geo = new THREE.RingGeometry(SKIRT_INNER, VISTA_RADIUS + 40, 64, 1)
    geo.rotateX(-Math.PI / 2)
    const mat = new THREE.MeshBasicMaterial({
        color: lin(color),
        fog: false,
        depthWrite: false,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.y = -1.55
    mesh.name = 'vista-ocean'
    mesh.renderOrder = -1
    mesh.frustumCulled = false
    return mesh
}

function puffGeometry(): THREE.BufferGeometry {
    const geo = new THREE.IcosahedronGeometry(1, 0)
    geo.scale(1.35, 0.72, 1.15)
    return geo
}

function makeClouds(kind: SkyBiome, seed: number): THREE.InstancedMesh {
    const count = 18
    const geo = puffGeometry()
    const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.94,
        metalness: 0,
        fog: false,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        emissive: lin(kind === 'ember' ? '#9c5145' : '#d7e4f0'),
        emissiveIntensity: 0.045,
    })
    const mesh = new THREE.InstancedMesh(geo, mat, count)
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3)
    const dummy = new THREE.Object3D()
    const rand = mulberry32((seed || 1) >>> 0)
    const crown = new THREE.Color(kind === 'ember' ? '#f0c8a8' : '#f4efe6')
    const belly = new THREE.Color(kind === 'ember' ? '#8a7088' : '#c5d0de')
    crown.convertSRGBToLinear()
    belly.convertSRGBToLinear()
    const lookAng = Math.atan2(LOOK_X, LOOK_Z)
    for (let i = 0; i < count; i++) {
        let ang = rand() * Math.PI * 2 + i * 0.37
        let guard = 0
        while (guard < 10) {
            let delta = ang - lookAng
            while (delta > Math.PI) delta -= Math.PI * 2
            while (delta < -Math.PI) delta += Math.PI * 2
            if (Math.abs(delta) > 0.56) break
            ang += 0.62 + rand() * 0.35
            guard += 1
        }
        const rad = 115 + rand() * 175
        dummy.position.set(Math.cos(ang) * rad, 62 + rand() * 44, Math.sin(ang) * rad)
        dummy.rotation.set((rand() - 0.5) * 0.12, rand() * Math.PI, (rand() - 0.5) * 0.1)
        dummy.scale.set(5 + rand() * 6, 1.8 + rand() * 1.6, 4 + rand() * 5)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
        const tint = crown.clone().lerp(belly, 0.18 + rand() * 0.38)
        mesh.setColorAt(i, tint)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor != null) mesh.instanceColor.needsUpdate = true
    mesh.frustumCulled = false
    mesh.name = 'sky-clouds'
    mesh.renderOrder = -1
    return mesh
}

function makeVistaMaterial(haze: string, hazeAmt: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        uniforms: {
            uHaze: { value: lin(haze) },
            uSunDir: { value: new THREE.Vector3(LOOK_X, 0.5, LOOK_Z).normalize() },
            uSunColor: { value: lin('#ffd089') },
            uHazeAmt: { value: hazeAmt },
        },
        vertexShader: VISTA_VERT,
        fragmentShader: VISTA_FRAG,
        vertexColors: true,
        fog: false,
        side: THREE.DoubleSide,
        toneMapped: false,
    })
}

export function paintSkyUniforms(mesh: THREE.Mesh, sky: WorldSpec['sky'], cycle: number, dusk: boolean, kind?: SkyBiome): void {
    const mat = mesh.material as THREE.ShaderMaterial
    if (mat.uniforms == null) return
    const next = skyUniforms(sky, cycle, dusk, kind || 'meadow')
    mat.uniforms.uTop.value.copy(next.uTop.value)
    mat.uniforms.uMid.value.copy(next.uMid.value)
    mat.uniforms.uHorizon.value.copy(next.uHorizon.value)
    mat.uniforms.uGround.value.copy(next.uGround.value)
    mat.uniforms.uSunColor.value.copy(next.uSunColor.value)
    mat.uniforms.uNight.value = next.uNight.value
    if (mat.uniforms.uStars != null) mat.uniforms.uStars.value = next.uStars.value
}

export function createSkyRig(scene: THREE.Scene, spec: WorldSpec, kind: SkyBiome): SkyRig {
    const root = new THREE.Group()
    root.name = 'sky-rig'
    const mat = new THREE.ShaderMaterial({
        uniforms: skyUniforms(spec.sky, 0.6, kind === 'ember', kind),
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        toneMapped: false,
    })
    const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 28, 18), mat)
    sky.frustumCulled = false
    sky.renderOrder = -3
    sky.name = 'sky'
    root.add(sky)

    const sun = makeOrb('#ffd089', 8.1)
    sun.name = 'sun-disc'
    root.add(sun)
    const moon = makeOrb('#dce6ff', 3.4)
    moon.name = 'moon-disc'
    root.add(moon)

    const seed = typeof spec.seed === 'number' ? spec.seed : 1
    let look = vistaLook(kind, spec.sky)
    const skirtMat = makeVistaMaterial(look.haze, 0.22)
    const ringMats = [
        makeVistaMaterial(look.haze, 0.24),
        makeVistaMaterial(look.haze, 0.42),
        makeVistaMaterial(look.haze, 0.70),
    ]
    const vista = new THREE.Group()
    vista.name = 'vista-rig'
    const rings: THREE.Mesh[] = []
    const radii = [185, 315, VISTA_RADIUS]
    const skirt = new THREE.Mesh(buildSkirt(kind, look), skirtMat)
    skirt.frustumCulled = false
    skirt.name = 'vista-skirt'
    vista.add(skirt)
    for (let i = 0; i < radii.length; i++) {
        const mesh = new THREE.Mesh(buildRing(kind, radii[i], i, look, seed + i * 17), ringMats[i])
        mesh.frustumCulled = false
        mesh.name = 'vista-ring-' + i
        mesh.renderOrder = -2
        rings.push(mesh)
        vista.add(mesh)
    }
    let ocean: THREE.Mesh | null = look.ocean != null ? buildOcean(look.ocean) : null
    if (ocean != null) vista.add(ocean)
    const clouds = makeClouds(kind, seed ^ 0x51f2)
    root.add(clouds)
    scene.add(vista)
    scene.add(root)

    const handle: SkyRig = {
        sky,
        sun,
        moon,
        root,
        tick(state: SkyTick): void {
            const t = state.reduceMotion ? 0 : state.time
            const skyMat = sky.material as THREE.ShaderMaterial
            skyMat.uniforms.uTime.value = t
            skyMat.uniforms.uSunDir.value.copy(state.sunDir)
            skirtMat.uniforms.uSunDir.value.copy(state.sunDir)
            for (let i = 0; i < ringMats.length; i++) ringMats[i].uniforms.uSunDir.value.copy(state.sunDir)
            root.position.set(state.camera.position.x, 0, state.camera.position.z)
            sun.position.copy(state.sunDir).multiplyScalar(420)
            const moonDir = state.sunDir.clone().multiplyScalar(-1)
            moonDir.y = Math.abs(moonDir.y) * 0.6 + 0.28
            moon.position.copy(moonDir.normalize()).multiplyScalar(430)
            moon.visible = kind === 'ember' || kind === 'frost' || skyMat.uniforms.uNight.value > 0.4
            if (!state.reduceMotion) {
                clouds.rotation.y = t * 0.008
            }
        },
        setSky(nextSky: WorldSpec['sky'], cycle: number, dusk: boolean): void {
            paintSkyUniforms(sky, nextSky, cycle, dusk, kind)
            look = vistaLook(kind, nextSky)
            skirtMat.uniforms.uHaze.value.copy(lin(look.haze))
            for (let i = 0; i < ringMats.length; i++) ringMats[i].uniforms.uHaze.value.copy(lin(look.haze))
        },
        setBiome(next: SkyBiome): void {
            kind = next
            look = vistaLook(kind, spec.sky)
            skirtMat.uniforms.uHaze.value.copy(lin(look.haze))
            for (let i = 0; i < ringMats.length; i++) ringMats[i].uniforms.uHaze.value.copy(lin(look.haze))
            skirt.geometry.dispose()
            skirt.geometry = buildSkirt(kind, look)
            for (let i = 0; i < rings.length; i++) {
                rings[i].geometry.dispose()
                rings[i].geometry = buildRing(kind, radii[i], i, look, seed + i * 17)
            }
            if (ocean != null) {
                vista.remove(ocean)
                ocean.geometry.dispose()
                ;(ocean.material as THREE.Material).dispose()
                ocean = null
            }
            if (look.ocean != null) {
                ocean = buildOcean(look.ocean)
                vista.add(ocean)
            }
            paintSkyUniforms(sky, spec.sky, 0.6, kind === 'ember', kind)
        },
        dispose(): void {
            // Scene dispose walks meshes later.
        },
    }
    return handle
}

export function makePainterlySky(sky: WorldSpec['sky']): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
        uniforms: skyUniforms(sky, 0.6, false, 'meadow'),
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
    })
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 28, 18), mat)
    mesh.frustumCulled = false
    mesh.renderOrder = -2
    mesh.name = 'sky'
    return mesh
}
