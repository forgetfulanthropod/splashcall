/**
 * Keyword dressing for an imagined world. Pure: the same normalized idea
 * and seed always lay down the same fog, palette, and props.
 */

const { PLAY_RADIUS } = require('./gems')
const { fork, normalizeIdea } = require('./rng')
const { ASSET_INFO, buildPlacements } = require('./spec')

const MEADOW_FOG = { color: '#eedcc0', near: 55, far: 160, density: 1 }
const MIST_FOG = { color: '#e7eef2', near: 6, far: 20, density: 4.6 }
const DUSK_FOG = { color: '#2a3344', near: 10, far: 34, density: 2.7 }
const DESERT_FOG = { color: '#f0d2a0', near: 55, far: 160, density: 2 }
const BEACH_FOG = { color: '#dceceb', near: 55, far: 160, density: 1.6 }
const EMBER_FOG = { color: '#ea9b68', near: 55, far: 160, density: 2.2 }
const FROST_FOG = { color: '#e8edf2', near: 55, far: 160, density: 1.4 }

const DESERT_GROUND = '#c4a15a'
const COAST_GROUND = '#7d8c78'

const MEADOW_PALETTE = {
    ground: '#6e8b45',
    foliage: '#4f7a38',
    sky: '#4a80b8',
    rock: '#8c897e',
    fog: MEADOW_FOG.color,
}
const DESERT_PALETTE = {
    ground: DESERT_GROUND,
    foliage: '#7d8a52',
    sky: '#2d5d9b',
    rock: '#a86448',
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
const BEACH_PALETTE = {
    ground: '#e3cca0',
    foliage: '#7a9454',
    sky: '#3c7faf',
    rock: '#b9b19e',
    fog: BEACH_FOG.color,
}
const EMBER_PALETTE = {
    ground: '#443d44',
    foliage: '#855a3d',
    sky: '#4a334e',
    rock: '#2e2a33',
    fog: EMBER_FOG.color,
}
const FROST_PALETTE = {
    ground: '#e6eef4',
    foliage: '#2f5a52',
    sky: '#3b5f92',
    rock: '#5e6873',
    fog: FROST_FOG.color,
}

const MEADOW_SKY = { top: '#4a80b8', horizon: '#eedcc0', ground: '#c4a57b' }
const DESERT_SKY = { top: '#2d5d9b', horizon: '#f2c99a', ground: '#c4a15a' }
const COAST_SKY = { top: '#8fafb8', horizon: '#d5e4e6', ground: '#8a9484' }
const DUSK_SKY = { top: '#1b2436', horizon: '#3c4a5e', ground: '#241e18' }
const BEACH_SKY = { top: '#3c7faf', horizon: '#dceceb', ground: '#e3cca0' }
const EMBER_SKY = { top: '#4a334e', horizon: '#ea9b68', ground: '#443d44' }
const FROST_SKY = { top: '#3b5f92', horizon: '#e8edf2', ground: '#e6eef4' }

const KIND = {
    hut: { collide: 1.05, color: '#c4a07a', accent: '#8d5a3c' },
    dock: { collide: 1.3, color: '#8d6a45', accent: '#6e5438' },
    stall: { collide: 0.95, color: '#d7c4a2', accent: '#d24b3a' },
    tuft: { collide: 0.45, color: '#6e9a45', accent: '#d5e2b4' },
}

const AWNINGS = ['#d24b3a', '#3d7eb5', '#e2b13c', '#5c8f45']

// Matches the camera at spawn: yaw 0.62, so the view looks the other way.
const LOOK_X = -Math.sin(0.62)
const LOOK_Z = -Math.cos(0.62)
const PERP_X = -LOOK_Z
const PERP_Z = LOOK_X
const LAND_RING = 4
const FOCUS_R = 2.2

function round3(value) {
    return Math.round(value * 1000) / 1000
}

function placeName(idea) {
    const text = normalizeIdea(idea)
    if (text.length === 0 || text === 'meadow' || text === 'the meadow' || text === 'a meadow') return 'Meadow'
    let words = text.split(' ').filter(function (word) { return word.length > 0 })
    if (words.length > 0 && (words[0] === 'a' || words[0] === 'an' || words[0] === 'the')) words = words.slice(1)
    if (words.length === 0) return 'Meadow'
    const titled = words.map(function (word) {
        return word.charAt(0).toUpperCase() + word.slice(1)
    }).join(' ')
    return titled.slice(0, 28).trim()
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
        beach: /beach|shore|seaside|sandbar/.test(text),
        ember: /ember|volcanic|volcano|lava/.test(text),
        frost: /snow|ice|frost|winter|frozen|tundra/.test(text),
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
    if (keys.ember) return copyFog(EMBER_FOG)
    if (keys.beach) return copyFog(BEACH_FOG)
    if (keys.desert) return copyFog(DESERT_FOG)
    if (keys.frost) return copyFog(FROST_FOG)
    return copyFog(MEADOW_FOG)
}

function copyFog(fog) {
    return { color: fog.color, near: fog.near, far: fog.far, density: fog.density }
}

function paletteFor(keys, world) {
    if (keys.ember) return copyPalette(EMBER_PALETTE)
    if (keys.beach) return copyPalette(BEACH_PALETTE)
    if (keys.desert) return copyPalette(DESERT_PALETTE)
    if (keys.frost) return copyPalette(FROST_PALETTE)
    if (keys.coast) return copyPalette(COAST_PALETTE)
    if (keys.dusk) return copyPalette(DUSK_PALETTE)
    return copyPalette(MEADOW_PALETTE)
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
    if (keys.ember) return { top: EMBER_SKY.top, horizon: EMBER_SKY.horizon, ground: EMBER_SKY.ground }
    if (keys.beach) return { top: BEACH_SKY.top, horizon: BEACH_SKY.horizon, ground: BEACH_SKY.ground }
    if (keys.desert) return { top: DESERT_SKY.top, horizon: DESERT_SKY.horizon, ground: DESERT_SKY.ground }
    if (keys.frost) return { top: FROST_SKY.top, horizon: FROST_SKY.horizon, ground: FROST_SKY.ground }
    if (keys.coast) return { top: COAST_SKY.top, horizon: COAST_SKY.horizon, ground: COAST_SKY.ground }
    if (keys.dusk) return { top: DUSK_SKY.top, horizon: DUSK_SKY.horizon, ground: DUSK_SKY.ground }
    return { top: MEADOW_SKY.top, horizon: MEADOW_SKY.horizon, ground: MEADOW_SKY.ground }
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

function spotClear(x, z, marks, skip, world, pad) {
    const origin = Math.hypot(x, z)
    if (origin < 5 || origin > 16) return false
    const need = pad == null ? 7.2 : pad
    for (let i = 0; i < marks.length; i++) {
        if (i === skip) continue
        if (Math.hypot(x - marks[i].x, z - marks[i].z) < need) return false
    }
    const spots = buildPlacements(world)
    for (let i = 0; i < spots.length; i++) {
        if (Math.hypot(x - spots[i].x, z - spots[i].z) < 2.15) return false
    }
    const gems = world != null && Array.isArray(world.gems) ? world.gems : []
    for (let i = 0; i < gems.length; i++) {
        if (Math.hypot(x - gems[i].x, z - gems[i].z) < 4.2) return false
    }
    return true
}

function pushWaterOut(marks, world) {
    for (let i = 0; i < marks.length; i++) {
        const mark = marks[i]
        if (mark.kind !== 'pond' && mark.kind !== 'dock') continue
        const origin = Math.hypot(mark.x, mark.z)
        if (origin - mark.r >= LAND_RING) continue
        const nx = origin < 0.001 ? LOOK_X : mark.x / origin
        const nz = origin < 0.001 ? LOOK_Z : mark.z / origin
        const want = mark.r + LAND_RING + 0.2
        for (let extra = 0; extra <= 8; extra += 0.7) {
            const dist = Math.min(16, want + extra)
            const x = round3(nx * dist)
            const z = round3(nz * dist)
            if (!spotClear(x, z, marks, i, world, 7.2)) continue
            mark.x = x
            mark.z = z
            break
        }
    }
}

function makeRoom(marks, world, x, z) {
    for (let i = 0; i < marks.length; i++) {
        if (Math.hypot(marks[i].x - x, marks[i].z - z) >= 7.2) continue
        const dx = marks[i].x - x
        const dz = marks[i].z - z
        const len = Math.hypot(dx, dz) || 1
        for (let extra = 0; extra <= 8; extra += 0.6) {
            const reach = 7.4 + extra
            const nx = round3(x + (dx / len) * reach)
            const nz = round3(z + (dz / len) * reach)
            const origin = Math.hypot(nx, nz)
            if (origin < 3 || origin > 18) continue
            if (!spotClear(nx, nz, marks, i, world, 7.2)) continue
            marks[i].x = nx
            marks[i].z = nz
            break
        }
    }
}

function focusPondSpot(marks, world) {
    const aheads = [0, 0.8, 1.6, 2.4]
    const lats = [0, 0.7, -0.7, 1.3, -1.3]
    for (let a = 0; a < aheads.length; a++) {
        for (let s = 0; s < lats.length; s++) {
            const dist = LAND_RING + FOCUS_R + 0.35 + aheads[a]
            const x = round3(LOOK_X * dist + PERP_X * lats[s])
            const z = round3(LOOK_Z * dist + PERP_Z * lats[s])
            if (Math.hypot(x, z) - FOCUS_R < LAND_RING) continue
            makeRoom(marks, world, x, z)
            if (!spotClear(x, z, marks, -1, world, 7.2)) continue
            return { x: x, z: z }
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
            const clear = mark.kind === 'pond' || mark.kind === 'dock'
                ? mark.r + 0.35
                : Math.max(mark.r, radius + 2.4)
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
            if (Math.hypot(x - other.x, z - other.z) < radius + other.collide + 0.15) return true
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

    function faceSpawn(x, z) {
        let yaw = Math.atan2(x, z) + Math.PI
        if (yaw > Math.PI) yaw -= Math.PI * 2
        if (yaw < -Math.PI) yaw += Math.PI * 2
        return yaw
    }

    function placeAlongView(kind, count, accentAt) {
        const info = KIND[kind]
        const aheads = [3.3, 5.7, 4.8, 3.6, 6.2]
        const lats = [2.25, -2.25, 1.8, -1.8, 2.6, -2.6]
        let placed = 0
        for (let a = 0; a < aheads.length && placed < count; a++) {
            for (let s = 0; s < lats.length && placed < count; s++) {
                const x = round3(LOOK_X * aheads[a] + PERP_X * lats[s])
                const z = round3(LOOK_Z * aheads[a] + PERP_Z * lats[s])
                if (blocked(x, z, info.collide, null)) continue
                pushProp(props, kind, x, z, faceSpawn(x, z), 1, accentAt == null ? null : accentAt(placed))
                placed += 1
            }
        }
        return placed
    }

    function placeDock() {
        const info = KIND.dock
        if (pond != null) {
            const origin = Math.hypot(pond.x, pond.z) || 1
            const near = round3(Math.max(pond.r * 0.92, info.collide + 0.45))
            for (let i = 0; i < 10; i++) {
                const side = (i === 0 ? 0 : (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 0.28)
                const along = (origin - near) / origin
                const x = round3(pond.x * along + PERP_X * side)
                const z = round3(pond.z * along + PERP_Z * side)
                if (Math.hypot(x, z) < LAND_RING) continue
                if (blocked(x, z, info.collide, pond.id)) continue
                pushProp(props, 'dock', x, z, faceSpawn(pond.x, pond.z), 1, null)
                return
            }
        }
        scatter('dock', 1, null)
    }

    if (kits.indexOf('village') >= 0) {
        placeAlongView('hut', 2, null)
        placeDock()
        scatter('hut', 1, null)
    }
    if (kits.indexOf('bazaar') >= 0) {
        placeAlongView('stall', 2, function (index) { return AWNINGS[index % AWNINGS.length] })
        scatter('stall', 3, function (index) { return AWNINGS[index % AWNINGS.length] })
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
    if (kits.indexOf('village') >= 0) pushWaterOut(marks, world)
    let pond = null
    for (let i = 0; i < marks.length; i++) {
        if (marks[i].kind !== 'pond') continue
        const edge = Math.hypot(marks[i].x, marks[i].z) - marks[i].r
        const along = marks[i].x * LOOK_X + marks[i].z * LOOK_Z
        if (edge >= LAND_RING && along > 0 && pond == null) pond = marks[i]
    }
    if (kits.indexOf('village') >= 0 && pond == null && marks.length < 5) {
        const spot = focusPondSpot(marks, world)
        if (spot != null) {
            pond = {
                id: pondId(marks),
                name: 'Still pond',
                kind: 'pond',
                x: spot.x,
                z: spot.z,
                r: FOCUS_R,
            }
            marks.push(pond)
        }
    }
    const props = placeProps(kits, world, marks, pond, rand)
    const fog = fogFor(keys, world)
    const palette = paletteFor(keys, world)
    if (keys.mist) palette.fog = fog.color
    if (keys.desert) palette.fog = fog.color
    if (keys.frost) palette.fog = fog.color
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
    LAND_RING,
    meadowFog,
    placeName,
    dressWorld,
}
