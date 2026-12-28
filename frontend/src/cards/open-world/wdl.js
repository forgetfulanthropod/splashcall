/**
 * World Description Language v1.
 * Pure schema, validator, parser, normalizer, and serializer.
 * The same idea always builds the same WDL when the creator is offline.
 */

const { hashString } = require('./rng')

const WDL_VERSION = 1
const BIOMES = ['meadow', 'beach', 'dunes', 'frost', 'ember']
const TIMES = ['dawn', 'day', 'golden', 'dusk', 'night']
const ENTITY_KINDS = ['tree', 'building', 'landmark', 'chest', 'npc', 'portal', 'spawn-pad', 'collectible', 'prop', 'sign']
const ASSET_KINDS = ['texture', 'sprite', 'model']
const MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'model/gltf-binary', 'model/gltf+json']
const ATTACH = ['prop', 'sign', 'sky', 'terrain']
const SOURCES = ['upload', 'ai']
const TRIGGER_ON = ['enter', 'interact']
const TRIGGER_ACTION = ['portal', 'message', 'reward']

const BIOME_PREFIX = {
    meadow: 'MEAD',
    beach: 'BEAH',
    dunes: 'DUNE',
    frost: 'FROS',
    ember: 'EMBR',
}

function asString(value, fallback) {
    return typeof value === 'string' ? value : (fallback == null ? '' : fallback)
}

function asNumber(value, fallback) {
    const n = Number(value)
    return Number.isFinite(n) ? n : fallback
}

function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n))
}

function slug(text, fallback) {
    const clean = asString(text).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32)
    return clean.length > 0 ? clean : fallback
}

function knownBiome(value) {
    if (typeof value !== 'string') return null
    const text = value.toLowerCase()
    if (text === 'desert' || text === 'dune') return 'dunes'
    if (text === 'snow' || text === 'winter') return 'frost'
    if (text === 'volcanic' || text === 'lava') return 'ember'
    if (BIOMES.indexOf(text) >= 0) return text
    return null
}

function biomeOf(value) {
    const known = knownBiome(value)
    return known == null ? 'meadow' : known
}

function resolveTerrainBiome(terrainBiome, fallbackBiome) {
    // Callers that want a playable default only get one when the biome is omitted.
    if (terrainBiome === undefined) return biomeOf(fallbackBiome)
    const known = knownBiome(terrainBiome)
    if (known) return known
    return terrainBiome
}

function hexOf(seed) {
    return ('0000' + (seed >>> 0).toString(16).toUpperCase()).slice(-4)
}

function worldCodeFor(input) {
    const biome = biomeOf(input && (input.biome || (input.terrain && input.terrain.biome) || (input.meta && input.meta.biome)))
    const seed = asNumber(input && (input.seed != null ? input.seed : (input.terrain && input.terrain.seed)), hashString(asString(input && (input.name || (input.meta && input.meta.name)), 'world')))
    return BIOME_PREFIX[biome] + '-' + hexOf(seed)
}

function defaultSpawn() {
    return { x: 0, y: 0, z: 4, yaw: 0 }
}

function emptyWdl(partial) {
    const src = partial && typeof partial === 'object' ? partial : {}
    const name = asString(src.name || (src.meta && src.meta.name), 'Meadow').slice(0, 40) || 'Meadow'
    const biome = biomeOf(src.biome || (src.terrain && src.terrain.biome))
    const seed = asNumber(src.seed != null ? src.seed : (src.terrain && src.terrain.seed), hashString(name + ':' + biome))
    return {
        wdlVersion: 1,
        meta: {
            id: asString(src.id || (src.meta && src.meta.id), ''),
            code: asString(src.code || (src.meta && src.meta.code), worldCodeFor({ biome: biome, seed: seed, name: name })),
            name: name,
            description: asString(src.description || (src.meta && src.meta.description), ''),
            creator: asString(src.creator || (src.meta && src.meta.creator), ''),
            tags: Array.isArray(src.tags) ? src.tags : (src.meta && Array.isArray(src.meta.tags) ? src.meta.tags : []),
            spawn: defaultSpawn(),
        },
        atmosphere: {
            sky: '',
            timeOfDay: 'day',
            fog: '',
            sun: '',
            mood: '',
        },
        terrain: {
            biome: biome,
            seed: seed >>> 0,
            elevation: 0.35,
            waterLevel: 0,
            paths: [],
        },
        entities: [],
        assets: [],
    }
}

function validateWdl(raw) {
    const errors = []
    if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
        return { ok: false, errors: ['WDL must be a JSON object.'] }
    }
    if (Number(raw.wdlVersion) !== 1) errors.push('wdlVersion must be 1.')
    if (raw.meta == null || typeof raw.meta !== 'object') errors.push('meta is required.')
    else {
        if (typeof raw.meta.name !== 'string' || raw.meta.name.trim().length === 0) errors.push('meta.name is required.')
        if (raw.meta.spawn == null || typeof raw.meta.spawn !== 'object') errors.push('meta.spawn is required.')
        else {
            if (!Number.isFinite(Number(raw.meta.spawn.x))) errors.push('meta.spawn.x must be a number.')
            if (!Number.isFinite(Number(raw.meta.spawn.z))) errors.push('meta.spawn.z must be a number.')
        }
    }
    if (raw.terrain == null || typeof raw.terrain !== 'object') errors.push('terrain is required.')
    else if (raw.terrain.biome !== undefined && knownBiome(raw.terrain.biome) == null) errors.push('terrain.biome is unknown.')
    if (raw.atmosphere != null && typeof raw.atmosphere !== 'object') errors.push('atmosphere must be an object.')
    if (raw.atmosphere && raw.atmosphere.timeOfDay && TIMES.indexOf(raw.atmosphere.timeOfDay) < 0) {
        errors.push('atmosphere.timeOfDay is unknown.')
    }
    if (!Array.isArray(raw.entities)) errors.push('entities must be an array.')
    else {
        for (let i = 0; i < raw.entities.length; i++) {
            const ent = raw.entities[i]
            if (ent == null || typeof ent !== 'object') {
                errors.push('entities[' + i + '] must be an object.')
                continue
            }
            if (typeof ent.id !== 'string' || ent.id.length === 0) errors.push('entities[' + i + '].id is required.')
            if (ENTITY_KINDS.indexOf(ent.kind) < 0) errors.push('entities[' + i + '].kind is unknown.')
            if (!Number.isFinite(Number(ent.x)) || !Number.isFinite(Number(ent.z))) errors.push('entities[' + i + '] needs x and z.')
        }
    }
    if (!Array.isArray(raw.assets)) errors.push('assets must be an array.')
    else {
        for (let i = 0; i < raw.assets.length; i++) {
            const asset = raw.assets[i]
            if (asset == null || typeof asset !== 'object') {
                errors.push('assets[' + i + '] must be an object.')
                continue
            }
            if (typeof asset.id !== 'string' || asset.id.length === 0) errors.push('assets[' + i + '].id is required.')
            if (ASSET_KINDS.indexOf(asset.kind) < 0) errors.push('assets[' + i + '].kind is unknown.')
            if (MIME_TYPES.indexOf(asset.mimeType) < 0) errors.push('assets[' + i + '].mimeType is unknown.')
        }
    }
    return { ok: errors.length === 0, errors: errors }
}

function normalizeEntity(raw, index) {
    const src = raw && typeof raw === 'object' ? raw : {}
    const kind = ENTITY_KINDS.indexOf(src.kind) >= 0 ? src.kind : 'prop'
    const trigger = src.trigger && typeof src.trigger === 'object' ? {
        on: TRIGGER_ON.indexOf(src.trigger.on) >= 0 ? src.trigger.on : 'enter',
        action: TRIGGER_ACTION.indexOf(src.trigger.action) >= 0 ? src.trigger.action : (kind === 'portal' ? 'portal' : 'message'),
        value: asString(src.trigger.value, ''),
    } : (kind === 'portal' ? { on: 'enter', action: 'portal', value: asString(src.targetWorld, '') } : undefined)
    const out = {
        id: slug(src.id, kind + '-' + index),
        kind: kind,
        name: asString(src.name, '').slice(0, 40),
        x: clamp(asNumber(src.x, 0), -140, 140),
        z: clamp(asNumber(src.z, 0), -140, 140),
    }
    if (src.y != null && Number.isFinite(Number(src.y))) out.y = asNumber(src.y, 0)
    if (src.yaw != null && Number.isFinite(Number(src.yaw))) out.yaw = asNumber(src.yaw, 0)
    if (src.scale != null && Number.isFinite(Number(src.scale))) out.scale = clamp(asNumber(src.scale, 1), 0.2, 8)
    if (typeof src.assetId === 'string' && src.assetId.length > 0) out.assetId = src.assetId.slice(0, 64)
    if (typeof src.targetWorld === 'string' && src.targetWorld.length > 0) out.targetWorld = src.targetWorld.slice(0, 240)
    if (trigger) out.trigger = trigger
    return out
}

function normalizeAsset(raw, index) {
    const src = raw && typeof raw === 'object' ? raw : {}
    const mime = MIME_TYPES.indexOf(src.mimeType) >= 0 ? src.mimeType : 'image/png'
    const kind = ASSET_KINDS.indexOf(src.kind) >= 0 ? src.kind : (mime.indexOf('model/') === 0 ? 'model' : 'texture')
    const out = {
        id: slug(src.id, 'asset-' + index),
        name: asString(src.name, 'Asset').slice(0, 40) || 'Asset',
        kind: kind,
        mimeType: mime,
        source: SOURCES.indexOf(src.source) >= 0 ? src.source : 'upload',
    }
    if (ATTACH.indexOf(src.attachTo) >= 0) out.attachTo = src.attachTo
    if (typeof src.dataUrl === 'string' && src.dataUrl.length > 0) out.dataUrl = src.dataUrl
    if (typeof src.url === 'string' && src.url.length > 0) out.url = src.url.slice(0, 400)
    if (src.sizeBytes != null && Number.isFinite(Number(src.sizeBytes))) out.sizeBytes = Math.max(0, Math.round(Number(src.sizeBytes)))
    return out
}

function normalizeWdl(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
    const base = emptyWdl(src)
    const meta = src.meta && typeof src.meta === 'object' ? src.meta : {}
    const atmosphere = src.atmosphere && typeof src.atmosphere === 'object' ? src.atmosphere : {}
    const terrain = src.terrain && typeof src.terrain === 'object' ? src.terrain : {}
    const spawn = meta.spawn && typeof meta.spawn === 'object' ? meta.spawn : {}
    const biome = resolveTerrainBiome(terrain.biome, src.biome)
    const seed = asNumber(terrain.seed != null ? terrain.seed : src.seed, hashString(asString(meta.name, base.meta.name) + ':' + biome)) >>> 0
    const name = asString(meta.name, base.meta.name).replace(/\s+/g, ' ').trim().slice(0, 40) || 'World'
    const tags = []
    const rawTags = Array.isArray(meta.tags) ? meta.tags : []
    for (let i = 0; i < rawTags.length && tags.length < 8; i++) {
        const tag = asString(rawTags[i]).replace(/\s+/g, ' ').trim().slice(0, 16)
        if (tag.length > 0) tags.push(tag)
    }
    const paths = []
    const rawPaths = Array.isArray(terrain.paths) ? terrain.paths : []
    for (let i = 0; i < rawPaths.length && paths.length < 24; i++) {
        const path = rawPaths[i]
        if (path == null || !Array.isArray(path.from) || !Array.isArray(path.to)) continue
        paths.push({
            from: [asNumber(path.from[0], 0), asNumber(path.from[1], 0)],
            to: [asNumber(path.to[0], 0), asNumber(path.to[1], 0)],
            style: asString(path.style, 'dirt').slice(0, 16),
        })
    }
    const entities = []
    const rawEntities = Array.isArray(src.entities) ? src.entities : []
    for (let i = 0; i < rawEntities.length && entities.length < 64; i++) entities.push(normalizeEntity(rawEntities[i], i))
    const assets = []
    const rawAssets = Array.isArray(src.assets) ? src.assets : []
    for (let i = 0; i < rawAssets.length && assets.length < 24; i++) assets.push(normalizeAsset(rawAssets[i], i))
    const code = asString(meta.code, '').toUpperCase() || worldCodeFor({ biome: biome, seed: seed, name: name })
    return {
        wdlVersion: 1,
        meta: {
            id: asString(meta.id, '').slice(0, 64),
            code: code,
            name: name,
            description: asString(meta.description, '').slice(0, 240),
            creator: asString(meta.creator, '').slice(0, 40),
            tags: tags,
            spawn: {
                x: clamp(asNumber(spawn.x, 0), -140, 140),
                y: spawn.y == null ? 0 : asNumber(spawn.y, 0),
                z: clamp(asNumber(spawn.z, 4), -140, 140),
                yaw: asNumber(spawn.yaw, 0),
            },
        },
        atmosphere: {
            sky: asString(atmosphere.sky, '').slice(0, 16),
            timeOfDay: TIMES.indexOf(atmosphere.timeOfDay) >= 0 ? atmosphere.timeOfDay : 'day',
            fog: asString(atmosphere.fog, '').slice(0, 16),
            sun: asString(atmosphere.sun, '').slice(0, 16),
            mood: asString(atmosphere.mood, '').slice(0, 40),
        },
        terrain: {
            biome: biome,
            seed: seed,
            elevation: clamp(asNumber(terrain.elevation, 0.35), 0, 2),
            waterLevel: clamp(asNumber(terrain.waterLevel, 0), -4, 8),
            paths: paths,
        },
        entities: entities,
        assets: assets,
    }
}

function parseWdl(text) {
    if (text != null && typeof text === 'object') {
        const check = validateWdl(text)
        return { ok: check.ok, errors: check.errors, wdl: normalizeWdl(text) }
    }
    if (typeof text !== 'string' || text.trim().length === 0) {
        return { ok: false, errors: ['WDL JSON is empty.'], wdl: normalizeWdl({}) }
    }
    try {
        const raw = JSON.parse(text)
        const check = validateWdl(raw)
        return { ok: check.ok, errors: check.errors, wdl: normalizeWdl(raw) }
    } catch (err) {
        return { ok: false, errors: ['WDL JSON could not be parsed.'], wdl: normalizeWdl({}) }
    }
}

function serializeWdl(wdl) {
    return JSON.stringify(normalizeWdl(wdl), null, 2)
}

function ideaForBiome(biome, prompt) {
    const extra = asString(prompt).trim()
    if (biome === 'beach') return extra || 'beach'
    if (biome === 'dunes') return extra || 'dunes'
    if (biome === 'frost') return extra || 'frost'
    if (biome === 'ember') return extra || 'ember'
    return extra || 'meadow'
}

function proceduralWdl(input) {
    const src = input && typeof input === 'object' ? input : { name: String(input || 'Meadow') }
    const biome = biomeOf(src.biome)
    const name = asString(src.name, biome.charAt(0).toUpperCase() + biome.slice(1)).slice(0, 40)
    const prompt = asString(src.prompt || src.idea, '')
    const seed = asNumber(src.seed, hashString((prompt || name) + ':' + biome)) >>> 0
    const wdl = emptyWdl({ name: name, biome: biome, seed: seed, description: prompt })
    wdl.meta.id = asString(src.id, 'w-' + seed.toString(16))
    wdl.meta.code = worldCodeFor({ biome: biome, seed: seed, name: name })
    wdl.meta.description = prompt.slice(0, 240)
    wdl.terrain.seed = seed
    wdl.terrain.biome = biome
    wdl.entities = [
        { id: 'spawn-1', kind: 'spawn-pad', name: 'Spawn', x: 0, z: 4 },
        { id: 'portal-meadow', kind: 'portal', name: 'Meadow Gate', x: 6, z: -2, targetWorld: 'MEAD-0001', trigger: { on: 'enter', action: 'portal', value: 'MEAD-0001' } },
        { id: 'sign-1', kind: 'sign', name: 'Welcome', x: -3, z: 2 },
        { id: 'tree-1', kind: 'tree', name: 'Grove', x: 8, z: 3 },
    ]
    return normalizeWdl(wdl)
}

function portalsOf(wdl) {
    const clean = normalizeWdl(wdl)
    const out = []
    for (let i = 0; i < clean.entities.length; i++) {
        const ent = clean.entities[i]
        if (ent.kind !== 'portal' && ent.kind !== 'spawn-pad') continue
        out.push({
            id: ent.id,
            kind: ent.kind,
            name: ent.name || (ent.kind === 'portal' ? 'Portal' : 'Spawn'),
            x: ent.x,
            y: ent.y,
            z: ent.z,
            yaw: ent.yaw || 0,
            targetWorld: ent.targetWorld || (ent.trigger && ent.trigger.value) || '',
            trigger: ent.trigger || { on: 'enter', action: ent.kind === 'portal' ? 'portal' : 'message' },
        })
    }
    return out
}

function specBiome(biome) {
    if (biome === 'dunes') return 'desert'
    if (biome === 'frost') return 'snow'
    if (biome === 'ember') return 'volcanic'
    if (biome === 'beach') return 'beach'
    return 'meadow'
}

module.exports = {
    WDL_VERSION,
    BIOMES,
    TIMES,
    ENTITY_KINDS,
    ASSET_KINDS,
    MIME_TYPES,
    emptyWdl,
    validateWdl,
    normalizeWdl,
    parseWdl,
    serializeWdl,
    proceduralWdl,
    worldCodeFor,
    portalsOf,
    biomeOf,
    specBiome,
    ideaForBiome,
}
