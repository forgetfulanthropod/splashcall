import * as THREE from 'three'
import { WorldSpec } from './spec'

const MAX_WATERS = 6

export type TerrainBiome =
    | 'meadow'
    | 'beach'
    | 'ember'
    | 'frost'
    | 'dunes'
    | 'bazaar'
    | 'swamp'
    | 'village'
    | 'coast'

export type TerrainMark = { kind: string, x: number, z: number, r: number }

export type TerrainLook = {
    low: string
    high: string
    slope: string
    dirt: string
    rock: string
    haze: string
    wet: string
}

type TerrainUniforms = {
    uLow: THREE.IUniform
    uHigh: THREE.IUniform
    uSlope: THREE.IUniform
    uDirt: THREE.IUniform
    uRock: THREE.IUniform
    uHaze: THREE.IUniform
    uWet: THREE.IUniform
    uKind: THREE.IUniform
    uWater: THREE.IUniform
    uWaterCount: THREE.IUniform
}

function lin(hex: string): THREE.Color {
    return new THREE.Color(hex).convertSRGBToLinear()
}

function kindIndex(kind: TerrainBiome): number {
    if (kind === 'beach') return 1
    if (kind === 'ember') return 2
    if (kind === 'frost') return 3
    if (kind === 'dunes' || kind === 'bazaar') return 4
    if (kind === 'swamp') return 5
    return 0
}

function paintFromPalette(look: TerrainLook, spec: WorldSpec, fallbackLow: string): TerrainLook {
    const low = (spec.palette.low || '').toLowerCase()
    if (low.length === 0 || low === fallbackLow) return look
    return {
        low: spec.palette.low,
        high: spec.palette.high || look.high,
        slope: spec.palette.low,
        dirt: spec.palette.rock || spec.palette.low,
        rock: spec.palette.rock || look.rock,
        haze: spec.palette.fog || look.haze,
        wet: spec.palette.rock || look.wet,
    }
}

export function terrainLookFor(kind: TerrainBiome, spec: WorldSpec): TerrainLook {
    const haze = spec.dressing != null ? spec.dressing.fog.color : spec.palette.fog
    if (kind === 'beach') {
        return paintFromPalette({
            low: spec.palette.low || '#e3cca0',
            high: spec.palette.high || '#e3cca0',
            slope: '#ad956e',
            dirt: '#ad956e',
            rock: spec.palette.rock || '#b9b19e',
            haze: haze || '#dceceb',
            wet: '#ad956e',
        }, spec, '#e3cca0')
    }
    if (kind === 'ember') {
        return paintFromPalette({
            low: spec.palette.low || '#4c444c',
            high: '#5c5158',
            slope: '#4c444c',
            dirt: '#534a50',
            rock: spec.palette.rock || '#343038',
            haze: haze || '#ea9b68',
            wet: '#3a3238',
        }, spec, '#4c444c')
    }
    if (kind === 'frost') {
        return paintFromPalette({
            low: spec.palette.low || '#e6eef4',
            high: spec.palette.high || '#e6eef4',
            slope: '#b3cbe0',
            dirt: '#7f8084',
            rock: spec.palette.rock || '#5e6873',
            haze: haze || '#e8edf2',
            wet: '#70b3c0',
        }, spec, '#e6eef4')
    }
    if (kind === 'dunes' || kind === 'bazaar') {
        return paintFromPalette({
            low: spec.palette.low || '#c4a15a',
            high: spec.palette.high || '#e2a86b',
            slope: '#bd8557',
            dirt: '#bd8557',
            rock: spec.palette.rock || '#a86448',
            haze: haze || '#f0d2a0',
            wet: '#3f9f9a',
        }, spec, '#c4a15a')
    }
    if (kind === 'swamp') {
        return paintFromPalette({
            low: spec.palette.low,
            high: spec.palette.high,
            slope: '#4b6334',
            dirt: '#6d6248',
            rock: spec.palette.rock,
            haze: haze,
            wet: '#3e6a38',
        }, spec, (spec.palette.low || '').toLowerCase())
    }
    return paintFromPalette({
        low: spec.palette.low || '#6e8b45',
        high: spec.palette.high || '#99ae52',
        slope: '#4b6334',
        dirt: '#c4a57b',
        rock: spec.palette.rock || '#8c897e',
        haze: haze || '#eedcc0',
        wet: '#8a7a58',
    }, spec, '#6e8b45')
}

function waterUniforms(marks: TerrainMark[]): THREE.Vector4[] {
    const out: THREE.Vector4[] = []
    for (let i = 0; i < MAX_WATERS; i++) out.push(new THREE.Vector4(0, 0, 0, 0))
    let n = 0
    for (let i = 0; i < marks.length && n < MAX_WATERS; i++) {
        const mark = marks[i]
        if (mark.kind !== 'pond' && mark.kind !== 'dock') continue
        out[n].set(mark.x, mark.z, Math.max(1.5, mark.r), 1)
        n += 1
    }
    return out
}

function waterCount(marks: TerrainMark[]): number {
    let n = 0
    for (let i = 0; i < marks.length && n < MAX_WATERS; i++) {
        if (marks[i].kind === 'pond' || marks[i].kind === 'dock') n += 1
    }
    return n
}

const VERT_HEAD = [
    'varying vec3 vOwWorld;',
    'varying vec3 vOwNormal;',
].join('\n')

const FRAG_HEAD = [
    'varying vec3 vOwWorld;',
    'varying vec3 vOwNormal;',
    'uniform vec3 uLow;',
    'uniform vec3 uHigh;',
    'uniform vec3 uSlope;',
    'uniform vec3 uDirt;',
    'uniform vec3 uRock;',
    'uniform vec3 uHaze;',
    'uniform vec3 uWet;',
    'uniform float uKind;',
    'uniform vec4 uWater[6];',
    'uniform float uWaterCount;',
    'float owHash(vec2 p) {',
    '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);',
    '}',
    'float owNoise(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  float a = owHash(i);',
    '  float b = owHash(i + vec2(1.0, 0.0));',
    '  float c = owHash(i + vec2(0.0, 1.0));',
    '  float d = owHash(i + vec2(1.0, 1.0));',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
    '}',
    'float owFbm(vec2 p) {',
    '  return owNoise(p) * 0.57 + owNoise(p * 2.07 + 3.1) * 0.29 + owNoise(p * 4.13 - 1.7) * 0.14;',
    '}',
].join('\n')

const FRAG_PAINT = [
    'vec2 owXz = vOwWorld.xz;',
    'float owMacro = owFbm(owXz / 22.0);',
    'float owBrush = owFbm(owXz / 3.1 + 8.4);',
    'float owFine = owNoise(owXz / 1.35 + 2.2);',
    'float owMicro = owFbm(owXz / 0.72 + 4.6);',
    'vec3 owPaint = mix(uLow, uHigh, clamp(owMacro * 0.72 + owBrush * 0.28, 0.0, 1.0));',
    'owPaint = mix(owPaint, mix(uLow, uHigh, owBrush), 0.22);',
    'owPaint *= mix(0.94, 1.06, owMicro);',
    'if (uKind < 0.5) {',
    '  float stroke = 0.5 + 0.5 * sin(owXz.x * 1.7 + owBrush * 4.0 + owXz.y * 0.35);',
    '  owPaint = mix(owPaint, mix(uLow, uHigh, stroke), 0.12);',
    '}',
    'float owHubX = -sin(0.62) * 31.0;',
    'float owHubZ = -cos(0.62) * 31.0;',
    'float owSpawnD = length(owXz);',
    'float owHubD = length(owXz - vec2(owHubX, owHubZ));',
    'vec2 owToHub = vec2(owHubX, owHubZ);',
    'float owHubLen = max(0.001, length(owToHub));',
    'float owAlong = clamp(dot(owXz, owToHub) / (owHubLen * owHubLen), 0.0, 1.0);',
    'float owPathSpawn = length(owXz - owToHub * owAlong);',
    'float owPath = 1.0 - smoothstep(1.15, 2.55, owPathSpawn);',
    'if (uWaterCount > 0.5) {',
    '  vec2 owPond = uWater[0].xy;',
    '  vec2 owHubToPond = owPond - owToHub;',
    '  float owPondLen = max(0.001, length(owHubToPond));',
    '  float owAlongP = clamp(dot(owXz - owToHub, owHubToPond) / (owPondLen * owPondLen), 0.0, 1.0);',
    '  float owPathPond = length(owXz - (owToHub + owHubToPond * owAlongP));',
    '  owPath = max(owPath, 1.0 - smoothstep(1.05, 2.35, owPathPond));',
    '}',
    'float owPlaza = 1.0 - smoothstep(5.4, 9.2, owHubD);',
    'float owDirt = max(owPath * 0.92, owPlaza * 0.55);',
    'owPaint = mix(owPaint, uDirt, owDirt * 0.78);',
    'float owCobble = step(0.52, owNoise(owXz * 2.35 + 1.7)) * owPlaza;',
    'owPaint = mix(owPaint, mix(uRock, uDirt, 0.35), owCobble * 0.42);',
    'float owFlag = step(0.62, owNoise(floor(owXz * 1.55) + 4.2)) * owPlaza;',
    'owPaint = mix(owPaint, mix(uDirt, vec3(0.72, 0.64, 0.50), 0.4), owFlag * 0.28);',
    'if (uKind > 0.5 && uKind < 1.5) {',
    '  float ripple = 0.5 + 0.5 * sin(owXz.x * 1.35 + sin(owXz.y * 0.42) * 2.6);',
    '  owPaint = mix(owPaint, uHigh, ripple * 0.1);',
    '  float shell = smoothstep(0.82, 0.94, owMicro);',
    '  owPaint = mix(owPaint, vec3(0.890, 0.800, 0.627), shell * 0.16);',
    '}',
    'if (uKind > 3.5 && uKind < 4.5) {',
    '  float dune = 0.5 + 0.5 * sin(owXz.x * 0.18 + sin(owXz.y * 0.07) * 2.2);',
    '  owPaint = mix(owPaint, vec3(0.886, 0.659, 0.420), dune * 0.28);',
    '  owPaint = mix(owPaint, vec3(0.941, 0.776, 0.549), owBrush * 0.22);',
    '  float band = 0.5 + 0.5 * sin(owXz.x * 0.42 + owXz.y * 0.11 + owMacro * 2.0);',
    '  owPaint = mix(owPaint, vec3(0.941, 0.776, 0.549), band * 0.12);',
    '}',
    'if (uKind > 1.5 && uKind < 2.5) {',
    '  owPaint = mix(uLow, uHigh, clamp(owMacro * 0.55 + owBrush * 0.32, 0.0, 1.0));',
    '  owPaint = mix(owPaint, uHigh, 0.16);',
    '  owPaint = mix(owPaint, uSlope, owBrush * 0.18);',
    '  float plate = owFbm(owXz / 2.4 + 2.2);',
    '  owPaint *= mix(0.96, 1.10, plate);',
    '  float vein = abs(sin(owXz.x * 0.21 + owMacro * 5.0) * cos(owXz.y * 0.17 - owBrush * 4.0));',
    '  float crack = smoothstep(0.90, 0.985, vein);',
    '  owPaint = mix(owPaint, vec3(1.0, 0.431, 0.149), crack * 0.78);',
    '  owPaint = mix(owPaint, vec3(1.0, 0.886, 0.439), crack * crack * 0.38);',
    '  float pool = smoothstep(0.78, 0.94, owFbm(owXz / 7.4 + 3.6));',
    '  owPaint = mix(owPaint, vec3(0.980, 0.520, 0.180), pool * 0.28);',
    '  float ash = smoothstep(0.58, 0.82, owFbm(owXz / 5.2 - 1.4));',
    '  owPaint = mix(owPaint, uHigh, ash * 0.32);',
    '  float spawnLift = 1.0 - smoothstep(2.4, 9.5, length(owXz));',
    '  owPaint = mix(owPaint, mix(uLow, uHigh, 0.48), spawnLift * 0.18);',
    '  owPaint *= mix(1.0, 1.12, spawnLift);',
    '}',
    'if (uKind > 2.5 && uKind < 3.5) {',
    '  owPaint = mix(owPaint, uSlope, (1.0 - owMacro) * 0.28);',
    '  float ice = smoothstep(0.78, 0.92, owFine);',
    '  owPaint = mix(owPaint, uWet, ice * 0.22);',
    '  float drift = owFbm(owXz / 1.8 + 6.1);',
    '  owPaint = mix(owPaint, vec3(0.902, 0.933, 0.957), drift * 0.12);',
    '  float sparkle = smoothstep(0.9, 0.98, owMicro);',
    '  owPaint = mix(owPaint, vec3(0.702, 0.796, 0.878), sparkle * 0.18);',
    '}',
    'float owNy = clamp(vOwNormal.y, 0.0, 1.0);',
    'float owCliff = 1.0 - smoothstep(0.42, 0.78, owNy);',
    'float owStrata = 1.0 - smoothstep(0.65, 0.88, owNy);',
    'float owMid = smoothstep(0.52, 0.78, owNy) * (1.0 - smoothstep(0.80, 0.96, owNy));',
    'float owUndul = sin(vOwWorld.x * 0.07 + vOwWorld.z * 0.05) * 0.38 + owMacro * 0.22;',
    'float owLayer = vOwWorld.y * 3.6 + owUndul;',
    'float owBand = 0.5 + 0.5 * sin(owLayer);',
    'float owBand2 = 0.5 + 0.5 * sin(owLayer * 0.52 + 1.7);',
    'vec3 owWarm = mix(uRock, uDirt, 0.42);',
    'vec3 owCool = mix(uRock, uSlope, 0.38);',
    'vec3 owSediment = mix(owCool, owWarm, owBand);',
    'owSediment = mix(owSediment, mix(uDirt, uRock, owBand2), 0.28);',
    'float owFract = abs(sin(vOwWorld.x * 0.55 + owFine * 3.0) * cos(vOwWorld.z * 0.48 - owBrush * 2.4));',
    'float owCrack = smoothstep(0.86, 0.97, owFract) * owStrata;',
    'owSediment *= mix(1.0, 0.72, owCrack);',
    'float owCrev = smoothstep(0.55, 0.92, 1.0 - owNy) * (0.35 + 0.65 * owCrack);',
    'owSediment *= mix(1.0, 0.78, owCrev * 0.55);',
    'vec3 owRock = mix(uRock, uDirt, owBand * 0.35);',
    'owPaint = mix(owPaint, uDirt, owMid * 0.62);',
    'owPaint = mix(owPaint, owRock, owCliff * 0.55);',
    'owPaint = mix(owPaint, owSediment, owStrata * 0.88);',
    'owPaint = mix(owPaint, uSlope, (1.0 - owNy) * 0.12);',
    'if (uKind > 1.5 && uKind < 2.5) {',
    '  vec3 owBasalt = mix(vec3(0.337, 0.290, 0.302), vec3(0.431, 0.353, 0.333), owBand);',
    '  owBasalt = mix(owBasalt, vec3(0.431, 0.353, 0.333), owNy * 0.35);',
    '  owPaint = mix(owPaint, owBasalt, owStrata * 0.72 + owCliff * 0.28);',
    '  float owMagma = owCrack * owStrata;',
    '  owPaint = mix(owPaint, vec3(1.0, 0.431, 0.149), owMagma * 0.88);',
    '  float owRim = pow(1.0 - owNy, 1.6) * 0.22;',
    '  owPaint += vec3(0.42, 0.22, 0.12) * owRim;',
    '}',
    'float owHollow = smoothstep(0.55, -0.15, vOwWorld.y);',
    'owPaint *= mix(vec3(1.0), vec3(0.78, 0.84, 0.90), owHollow * 0.34);',
    'float owCrest = smoothstep(0.35, 1.15, vOwWorld.y);',
    'owPaint = mix(owPaint, owPaint * vec3(1.10, 1.03, 0.90), owCrest * 0.28);',
    'float owSunSlope = clamp(vOwNormal.y * 0.55 + 0.45, 0.0, 1.0);',
    'owPaint *= mix(0.90, 1.08, owSunSlope);',
    'float owValley = smoothstep(0.8, -0.4, vOwWorld.y);',
    'owPaint *= mix(vec3(1.0), vec3(0.86, 0.88, 0.82), owValley * 0.22);',
    'float owWet = 0.0;',
    'if (uWaterCount > 0.5) {',
    '  float d0 = length(owXz - uWater[0].xy);',
    '  owWet = max(owWet, (1.0 - smoothstep(uWater[0].z * 0.92, uWater[0].z * 1.38, d0)) * uWater[0].w);',
    '}',
    'if (uWaterCount > 1.5) {',
    '  float d1 = length(owXz - uWater[1].xy);',
    '  owWet = max(owWet, (1.0 - smoothstep(uWater[1].z * 0.92, uWater[1].z * 1.38, d1)) * uWater[1].w);',
    '}',
    'if (uWaterCount > 2.5) {',
    '  float d2 = length(owXz - uWater[2].xy);',
    '  owWet = max(owWet, (1.0 - smoothstep(uWater[2].z * 0.92, uWater[2].z * 1.38, d2)) * uWater[2].w);',
    '}',
    'if (uWaterCount > 3.5) {',
    '  float d3 = length(owXz - uWater[3].xy);',
    '  owWet = max(owWet, (1.0 - smoothstep(uWater[3].z * 0.92, uWater[3].z * 1.38, d3)) * uWater[3].w);',
    '}',
    'if (uWaterCount > 4.5) {',
    '  float d4 = length(owXz - uWater[4].xy);',
    '  owWet = max(owWet, (1.0 - smoothstep(uWater[4].z * 0.92, uWater[4].z * 1.38, d4)) * uWater[4].w);',
    '}',
    'if (uWaterCount > 5.5) {',
    '  float d5 = length(owXz - uWater[5].xy);',
    '  owWet = max(owWet, (1.0 - smoothstep(uWater[5].z * 0.92, uWater[5].z * 1.38, d5)) * uWater[5].w);',
    '}',
    'owPaint = mix(owPaint, mix(uWet, uDirt, 0.35), owWet * 0.42);',
    'owPaint *= mix(1.0, 0.78, owWet);',
    'diffuseColor.rgb = owPaint;',
    'float owDist = length(vOwWorld - cameraPosition);',
    'float owAir = smoothstep(28.0, 92.0, owDist);',
    'float owLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));',
    'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(owLuma), owAir * 0.38);',
    'diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, owAir * 0.42);',
].join('\n')

function fillUniforms(uniforms: TerrainUniforms, spec: WorldSpec, kind: TerrainBiome, marks: TerrainMark[]): void {
    const look = terrainLookFor(kind, spec)
    uniforms.uLow.value.copy(lin(look.low))
    uniforms.uHigh.value.copy(lin(look.high))
    uniforms.uSlope.value.copy(lin(look.slope))
    uniforms.uDirt.value.copy(lin(look.dirt))
    uniforms.uRock.value.copy(lin(look.rock))
    uniforms.uHaze.value.copy(lin(look.haze))
    uniforms.uWet.value.copy(lin(look.wet))
    uniforms.uKind.value = kindIndex(kind)
    const waters = waterUniforms(marks)
    const packed = uniforms.uWater.value as THREE.Vector4[]
    for (let i = 0; i < MAX_WATERS; i++) packed[i].copy(waters[i])
    uniforms.uWaterCount.value = waterCount(marks)
}

export function applyTerrainArt(
    mat: THREE.MeshStandardMaterial,
    spec: WorldSpec,
    marks: TerrainMark[],
    kind: TerrainBiome
): void {
    mat.roughness = 0.9
    mat.metalness = 0.02
    mat.vertexColors = true
    const uniforms: TerrainUniforms = {
        uLow: { value: lin('#6e8b45') },
        uHigh: { value: lin('#99ae52') },
        uSlope: { value: lin('#4b6334') },
        uDirt: { value: lin('#c4a57b') },
        uRock: { value: lin('#8c897e') },
        uHaze: { value: lin('#eedcc0') },
        uWet: { value: lin('#8a7a58') },
        uKind: { value: 0 },
        uWater: { value: waterUniforms(marks) },
        uWaterCount: { value: 0 },
    }
    fillUniforms(uniforms, spec, kind, marks)
    mat.userData.owTerrain = uniforms
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uLow = uniforms.uLow
        shader.uniforms.uHigh = uniforms.uHigh
        shader.uniforms.uSlope = uniforms.uSlope
        shader.uniforms.uDirt = uniforms.uDirt
        shader.uniforms.uRock = uniforms.uRock
        shader.uniforms.uHaze = uniforms.uHaze
        shader.uniforms.uWet = uniforms.uWet
        shader.uniforms.uKind = uniforms.uKind
        shader.uniforms.uWater = uniforms.uWater
        shader.uniforms.uWaterCount = uniforms.uWaterCount
        shader.vertexShader = VERT_HEAD + '\n' + shader.vertexShader
        shader.vertexShader = shader.vertexShader.replace(
            '#include <begin_vertex>',
            [
                '#include <begin_vertex>',
                'vOwWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;',
                'vOwNormal = normalize(mat3(modelMatrix) * objectNormal);',
            ].join('\n')
        )
        shader.fragmentShader = FRAG_HEAD + '\n' + shader.fragmentShader
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            '#include <color_fragment>\n' + FRAG_PAINT
        )
        mat.userData.owShader = shader
    }
    mat.customProgramCacheKey = () => 'ow-terrain-paint-v8'
    mat.needsUpdate = true
}

export function updateTerrainArt(
    mat: THREE.MeshStandardMaterial,
    spec: WorldSpec,
    marks: TerrainMark[],
    kind: TerrainBiome
): void {
    const uniforms = mat.userData.owTerrain as TerrainUniforms | undefined
    if (uniforms == null) {
        applyTerrainArt(mat, spec, marks, kind)
        return
    }
    fillUniforms(uniforms, spec, kind, marks)
    const shader = mat.userData.owShader as { uniforms: TerrainUniforms } | undefined
    if (shader != null && shader.uniforms != null && shader.uniforms.uLow != null) {
        shader.uniforms.uLow.value.copy(uniforms.uLow.value)
        shader.uniforms.uHigh.value.copy(uniforms.uHigh.value)
        shader.uniforms.uSlope.value.copy(uniforms.uSlope.value)
        shader.uniforms.uDirt.value.copy(uniforms.uDirt.value)
        shader.uniforms.uRock.value.copy(uniforms.uRock.value)
        shader.uniforms.uHaze.value.copy(uniforms.uHaze.value)
        shader.uniforms.uWet.value.copy(uniforms.uWet.value)
        shader.uniforms.uKind.value = uniforms.uKind.value
        shader.uniforms.uWaterCount.value = uniforms.uWaterCount.value
        const src = uniforms.uWater.value as THREE.Vector4[]
        const dst = shader.uniforms.uWater.value as THREE.Vector4[]
        if (dst != null) {
            for (let i = 0; i < MAX_WATERS; i++) dst[i].copy(src[i])
        }
    }
}
