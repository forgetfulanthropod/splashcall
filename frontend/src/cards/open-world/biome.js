/**
 * Keyword dressing for an imagined world. Pure: the same normalized idea
 * and seed always lay down the same fog, palette, and props.
 */

const { PLAY_RADIUS } = require('./gems')
const { fork, normalizeIdea } = require('./rng')
const { ASSET_INFO, buildPlacements } = require('./spec')

const MEADOW_FOG = { color: '#d7eefc', near: 36, far: 92, density: 1 }
const MIST_FOG = { color: '#e7eef2', near: 6, far: 20, density: 4.6 }
const DUSK_FOG = { color: '#2a3344', near: 10, far: 34, density: 2.7 }
const DESERT_FOG = { color: '#f0d2a0', near: 16, far: 46, density: 2 }

const DESERT_GROUND = '#c4a15a'
const COAST_GROUND = '#7d8c78'

const DESERT_PALETTE = {
    ground: DESERT_GROUND,
    foliage: '#8d8a4a',
    sky: '#f0c98a',
    rock: '#a87848',
    fog: DESERT_FOG.color,
}
const COAST_PALETTE = {
    ground: COAST_GROUND,
    foliage: '#5e7358',
    sky: '#b7c6c2',
    rock: '#8d9288',
    fog: '#d5e3e0',
}
const DUSK_PALETTE = {
    ground: '#3c4638',
    foliage: '#2c3b32',
    sky: '#243044',
    rock: '#4a463c',
    fog: DUSK_FOG.color,
}

const DESERT_SKY = { top: '#e8b56a', horizon: '#f6e2bc', ground: '#c4a15a' }
const COAST_SKY = { top: '#8fafb8', horizon: '#d5e4e6', ground: '#8a9484' }
const DUSK_SKY = { top: '#1b2436', horizon: '#3c4a5e', ground: '#241e18' }

const KIND = {
    hut: { collide: 1.05, color: '#c4a07a', accent: '#8d5a3c' },
    dock: { collide: 1.3, color: '#8d6a45', accent: '#6e5438' },
    stall: { collide: 0.95, color: '#d7c4a2', accent: '#d24b3a' },
    tuft: { collide: 0.45, color: '#6e9a45', accent: '#d5e2b4' },
}

const AWNINGS = ['#d24b3a', '#3d7eb5', '#e2b13c', '#5c8f45']

function round3(value) {
    return Math.round(value * 1000) / 1000
}

function meadowFog() {
    return {
        color: MEADOW_FOG.color,
        near: MEADOW_FOG.near,
        far: MEADOW_FOG.far,
        density: MEADOW_FOG.density,
    }
}

function readKeywords(idea) {
    const text = normalizeIdea(idea)
    return {
        mist: /mist|fog/.test(text),
        dusk: /dusk|night|midnight/.test(text),
        desert: /desert|dune|sand|arid/.test(text),
        coast: /coast|harbour|harbor|fishing|ocean|island|bay/.test(text),
        village: /village|hamlet|fishing/.test(text),
        bazaar: /bazaar|market/.test(text),
    }
}

function pickKits(keys) {
    const kits = []
    if (keys.village) kits.push('village')
    if (keys.bazaar) kits.push('bazaar')
    if (kits.length === 0) kits.push('meadow')
    return kits
}

function fogFor(keys, world) {
    if (keys.mist) return copyFog(MIST_FOG)
    if (keys.dusk) return copyFog(DUSK_FOG)
    if (keys.desert) return copyFog(DESERT_FOG)
    const color = world != null && world.palette != null && typeof world.palette.fog === 'string'
        ? world.palette.fog
        : MEADOW_FOG.color
    return { color: color, near: MEADOW_FOG.near, far: MEADOW_FOG.far, density: MEADOW_FOG.density }
}

function copyFog(fog) {
    return { color: fog.color, near: fog.near, far: fog.far, density: fog.density }
}

function paletteFor(keys, world) {
    if (keys.desert) return copyPalette(DESERT_PALETTE)
    if (keys.coast) return copyPalette(COAST_PALETTE)
    if (keys.dusk) return copyPalette(DUSK_PALETTE)
    const palette = world != null && world.palette != null ? world.palette : {}
    const sky = world != null && world.sky != null ? world.sky : {}
    return {
        ground: palette.low || '#4e9a3c',
        foliage: palette.high || '#8bc85a',
        sky: sky.top || '#6eb6f5',
        rock: palette.rock || '#c6ae74',
        fog: palette.fog || MEADOW_FOG.color,
    }
}

function copyPalette(palette) {
    return {
        ground: palette.ground,
        foliage: palette.foliage,
        sky: palette.sky,
        rock: palette.rock,
        fog: palette.fog,
    }
}

function skyFor(keys, world) {
    if (keys.desert) return { top: DESERT_SKY.top, horizon: DESERT_SKY.horizon, ground: DESERT_SKY.ground }
    if (keys.coast) return { top: COAST_SKY.top, horizon: COAST_SKY.horizon, ground: COAST_SKY.ground }
    if (keys.dusk) return { top: DUSK_SKY.top, horizon: DUSK_SKY.horizon, ground: DUSK_SKY.ground }
    const sky = world != null && world.sky != null ? world.sky : {}
    return {
        top: sky.top || '#6eb6f5',
        horizon: sky.horizon || '#e7f6ff',
        ground: sky.ground || '#d5e7b0',
    }
}

function collideOf(spot) {
    if (spot == null) return 0
    const info = ASSET_INFO[spot.asset]
    if (info == null || !(info.collide > 0)) return 0
    const scale = typeof spot.scale === 'number' && Number.isFinite(spot.scale) ? spot.scale : 1
    return info.collide * scale
}

function copyMarks(world) {
    const source = world != null && Array.isArray(world.landmarks) ? world.landmarks : []
    const marks = []
    for (let i = 0; i < source.length; i++) {
        const mark = source[i]
        if (mark == null) continue
        marks.push({
            id: mark.id,
            name: mark.name,
            kind: mark.kind,
            x: mark.x,
            z: mark.z,
            r: mark.r,
        })
    }
    return marks
}

function pondId(marks) {
    const used = {}
    for (let i = 0; i < marks.length; i++) used[marks[i].id] = true
    if (used['lm-pond'] !== true) return 'lm-pond'
    let n = 2
    while (used['lm-pond-' + n] === true) n += 1
    return 'lm-pond-' + n
}

function pondOk(x, z, marks, spots, gems, npcs) {
    const origin = Math.hypot(x, z)
    if (origin < 5 || origin > 14) return false
    if (Math.abs(x) > 16 || Math.abs(z) > 16) return false
    for (let i = 0; i < marks.length; i++) {
        if (Math.hypot(x - marks[i].x, z - marks[i].z) < 7.2) return false
    }
    for (let i = 0; i < spots.length; i++) {
        if (Math.hypot(x - spots[i].x, z - spots[i].z) < 2.15) return false
    }
    for (let i = 0; i < gems.length; i++) {
        if (Math.hypot(x - gems[i].x, z - gems[i].z) < 4.2) return false
    }
    for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i]
        if (npc == null || !Number.isFinite(npc.x) || !Number.isFinite(npc.z)) continue
        if (Math.hypot(x - npc.x, z - npc.z) < 3.2) return false
    }
    return true
}

function findPond(world, marks, rand) {
    const spots = buildPlacements(world)
    const gems = world != null && Array.isArray(world.gems) ? world.gems : []
    const npcs = world != null && Array.isArray(world.npcs) ? world.npcs : []
    for (let n = 0; n < 80; n++) {
        const ang = rand() * Math.PI * 2
        const radius = 6 + Math.sqrt(rand()) * 8
        const x = round3(Math.cos(ang) * radius)
        const z = round3(Math.sin(ang) * radius)
        if (!pondOk(x, z, marks, spots, gems, npcs)) continue
        return { x: x, z: z }
    }
    for (let ix = -12; ix <= 12; ix += 3) {
        for (let iz = -12; iz <= 12; iz += 3) {
            if (!pondOk(ix, iz, marks, spots, gems, npcs)) continue
            return { x: ix, z: iz }
        }
    }
    return null
}

function pushProp(props, kind, x, z, yaw, scale, accent) {
    const info = KIND[kind]
    const size = round3(scale)
    props.push({
        id: kind + '-' + props.length,
        kind: kind,
        x: round3(x),
        z: round3(z),
        yaw: round3(yaw),
        scale: size,
        collide: round3(info.collide * size),
        color: info.color,
        accent: accent || info.accent,
    })
}

function placeProps(kits, world, marks, pond, rand) {
    const props = []
    const spots = buildPlacements(world)
    const gems = world != null && Array.isArray(world.gems) ? world.gems : []
    const npcs = world != null && Array.isArray(world.npcs) ? world.npcs : []
    const homes = []
    for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i]
        if (npc == null || typeof npc.home !== 'string') continue
        for (let m = 0; m < marks.length; m++) {
            if (marks[m].id === npc.home) {
                homes.push(marks[m])
                break
            }
        }
    }
    const trees = []
    for (let i = 0; i < spots.length; i++) {
        const radius = collideOf(spots[i])
        if (radius > 0) trees.push({ x: spots[i].x, z: spots[i].z, r: radius })
    }

    function blocked(x, z, radius, ignoreId) {
        if (!Number.isFinite(x) || !Number.isFinite(z)) return true
        const origin = Math.hypot(x, z)
        if (origin + radius > PLAY_RADIUS - 0.4) return true
        if (origin < 2.2 + radius) return true
        for (let i = 0; i < trees.length; i++) {
            const tree = trees[i]
            if (Math.hypot(x - tree.x, z - tree.z) < tree.r + radius + 0.15) return true
        }
        for (let i = 0; i < marks.length; i++) {
            const mark = marks[i]
            if (ignoreId != null && mark.id === ignoreId) {
                if (Math.hypot(x - mark.x, z - mark.z) < radius + 0.45) return true
                continue
            }
            const clear = Math.max(mark.r, radius + 2.4)
            if (Math.hypot(x - mark.x, z - mark.z) < clear) return true
        }
        for (let i = 0; i < gems.length; i++) {
            if (Math.hypot(x - gems[i].x, z - gems[i].z) < radius + 0.45) return true
        }
        for (let i = 0; i < homes.length; i++) {
            if (ignoreId != null && homes[i].id === ignoreId) continue
            if (Math.hypot(x - homes[i].x, z - homes[i].z) < radius + 0.45) return true
        }
        for (let i = 0; i < npcs.length; i++) {
            const npc = npcs[i]
            if (npc == null || !Number.isFinite(npc.x) || !Number.isFinite(npc.z)) continue
            if (Math.hypot(x - npc.x, z - npc.z) < radius + 0.8) return true
        }
        for (let i = 0; i < props.length; i++) {
            const other = props[i]
            if (Math.hypot(x - other.x, z - other.z) < radius + other.collide + 0.45) return true
        }
        return false
    }

    function scatter(kind, count, accentAt) {
        const info = KIND[kind]
        let placed = 0
        let guard = 0
        while (placed < count && guard < count * 70) {
            guard += 1
            const ang = rand() * Math.PI * 2
            const ring = 5 + Math.sqrt(rand()) * 12
            const x = round3(Math.cos(ang) * ring)
            const z = round3(Math.sin(ang) * ring)
            const scale = round3(0.92 + rand() * 0.16)
            const radius = info.collide * scale
            if (blocked(x, z, radius, null)) continue
            pushProp(props, kind, x, z, rand() * Math.PI * 2, scale, accentAt == null ? null : accentAt(placed))
            placed += 1
        }
        for (let ix = -16; ix <= 16 && placed < count; ix += 3) {
            for (let iz = -16; iz <= 16 && placed < count; iz += 3) {
                if ((ix + iz) % 6 !== 0) continue
                const scale = 1
                if (blocked(ix, iz, info.collide, null)) continue
                pushProp(props, kind, ix, iz, 0.4, scale, accentAt == null ? null : accentAt(placed))
                placed += 1
            }
        }
    }

    function placeDock() {
        const info = KIND.dock
        if (pond != null) {
            const face = Math.atan2(pond.x, pond.z)
            const dist = round3(Math.max(pond.r * 0.92, info.collide + 0.5))
            for (let i = 0; i < 12; i++) {
                const ang = face + (i === 0 ? 0 : (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 0.35)
                const x = round3(pond.x + Math.sin(ang) * dist)
                const z = round3(pond.z + Math.cos(ang) * dist)
                if (blocked(x, z, info.collide, pond.id)) continue
                pushProp(props, 'dock', x, z, ang, 1, null)
                return
            }
        }
        scatter('dock', 1, null)
    }

    function placeHutBeside() {
        if (pond == null) return
        const info = KIND.hut
        const face = Math.atan2(pond.x, pond.z)
            const dist = round3(pond.r + 0.45)
        for (let side = 0; side < 2; side++) {
            const sign = side === 0 ? 1 : -1
            for (let i = 0; i < 6; i++) {
                const ang = face + sign * (1.35 + i * 0.16)
                const x = round3(pond.x + Math.sin(ang) * dist)
                const z = round3(pond.z + Math.cos(ang) * dist)
                if (blocked(x, z, info.collide, null)) continue
                pushProp(props, 'hut', x, z, ang + Math.PI, 1, null)
                break
            }
        }
    }

    if (kits.indexOf('village') >= 0) {
        placeDock()
        placeHutBeside()
        scatter('hut', 2, null)
    }
    if (kits.indexOf('bazaar') >= 0) {
        const mark = marks.length > 0 ? marks[0] : null
        if (mark != null) {
            const face = Math.atan2(mark.x, mark.z)
            const dist = round3(mark.r + KIND.stall.collide + 0.7)
            for (let i = 0; i < 8; i++) {
                const ang = face + 0.35 + i * 0.3
                const x = round3(mark.x + Math.sin(ang) * dist)
                const z = round3(mark.z + Math.cos(ang) * dist)
                if (blocked(x, z, KIND.stall.collide, null)) continue
                pushProp(props, 'stall', x, z, ang, 1, AWNINGS[0])
                break
            }
        }
        scatter('stall', 4, function (index) { return AWNINGS[index % AWNINGS.length] })
    }
    if (kits.indexOf('meadow') >= 0) scatter('tuft', 4, null)
    return props
}

function dressWorld(idea, world) {
    const keys = readKeywords(idea)
    const kits = pickKits(keys)
    const numeric = world != null ? Number(world.seed) : 1
    const seed = (Number.isFinite(numeric) ? numeric : 1) >>> 0 || 1
    const rand = fork(seed, 'dressing')
    const marks = copyMarks(world)
    let pond = null
    for (let i = 0; i < marks.length; i++) {
        if (marks[i].kind === 'pond') {
            pond = marks[i]
            break
        }
    }
    if (kits.indexOf('village') >= 0 && pond == null && marks.length < 5) {
        const spot = findPond(world, marks, rand)
        if (spot != null) {
            pond = {
                id: pondId(marks),
                name: 'Still pond',
                kind: 'pond',
                x: spot.x,
                z: spot.z,
                r: 3.5,
            }
            marks.push(pond)
        }
    }
    const props = placeProps(kits, world, marks, pond, rand)
    const fog = fogFor(keys, world)
    const palette = paletteFor(keys, world)
    if (keys.mist) palette.fog = fog.color
    if (keys.desert) palette.fog = fog.color
    if (keys.dusk && !keys.mist && !keys.desert) palette.fog = fog.color
    return {
        landmarks: marks,
        dressing: {
            kits: kits,
            fog: fog,
            palette: palette,
            sky: skyFor(keys, world),
            props: props,
        },
    }
}

module.exports = {
    DESERT_GROUND,
    COAST_GROUND,
    meadowFog,
    dressWorld,
}
