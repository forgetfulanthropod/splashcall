/**
 * Ask xAI for an Open World spec, or hand back a built-in practice world.
 * The key is passed in. This file never reads it from disk.
 */

const { MAX_IDEA_CHARS, completeStructured, createRateLimiter } = require('./imagine')
const { generateWorldArt } = require('./spacexsi')
const { clampToBudget, sanitizeItemDef } = require('../src/cards/open-world/items')
const { validateQuest, offlineQuests } = require('../src/cards/open-world/quests')
const { generateWorld } = require('../src/cards/open-world/worldgen')
const {
    buildWorldChatRequest,
    buildWorldLayerRequest,
    practiceWorldFor,
    sanitizeWorld,
    skeletonOf,
} = require('../src/cards/open-world/spec')

const MODEL = 'grok-4.7'
const LAYER_CACHE = new Map()
const LAYER_CACHE_MAX = 30

const BLOCKED = [
    /\b(kill|murder|suicide|rape|porn|nude|naked|sex|sexy|drug|cocaine|heroin)\b/i,
    /\b(blood|gore|torture|nazi|hitler)\b/i,
    /https?:\/\//i,
    /\bwww\./i,
]

function artEnabled(env) {
    const source = env || process.env
    return source.OW_ART_ENABLED !== '0'
}

function aiEnabled(env) {
    const source = env || process.env
    return source.OW_AI_ENABLED !== '0'
}

function capability(apiKey, env) {
    const key = typeof apiKey === 'string' ? apiKey.trim() : ''
    const present = key.length > 0
    return {
        ok: true,
        mock: !present,
        model: MODEL,
        ai: present && aiEnabled(env),
        art: present && artEnabled(env),
        schemaVersions: [1, 2],
    }
}

function scrub(message, apiKey) {
    const text = String(message || '')
    if (!apiKey) return text
    return text.split(apiKey).join('[redacted]')
}

function safeText(value, max, fallback) {
    const raw = typeof value === 'string' ? value : ''
    let text = raw.replace(/<[^>]*>/g, '').replace(/[<>&]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
    for (let i = 0; i < BLOCKED.length; i++) {
        if (BLOCKED[i].test(text)) return fallback
    }
    return text.length > 0 ? text : fallback
}

function cssHex(value, fallback) {
    if (typeof value !== 'string') return fallback
    const text = value.trim().toLowerCase()
    if (/^#[0-9a-f]{6}$/.test(text)) return text
    if (/^#[0-9a-f]{3}$/.test(text)) {
        return '#' + text.charAt(1) + text.charAt(1) + text.charAt(2) + text.charAt(2) + text.charAt(3) + text.charAt(3)
    }
    return fallback
}

function cacheKey(seed, idea) {
    return String(seed >>> 0) + ':' + String(idea || '').trim().toLowerCase()
}

function cacheGet(key) {
    if (!LAYER_CACHE.has(key)) return null
    const hit = LAYER_CACHE.get(key)
    LAYER_CACHE.delete(key)
    LAYER_CACHE.set(key, hit)
    return hit
}

function cacheSet(key, value) {
    if (LAYER_CACHE.has(key)) LAYER_CACHE.delete(key)
    LAYER_CACHE.set(key, value)
    while (LAYER_CACHE.size > LAYER_CACHE_MAX) {
        const first = LAYER_CACHE.keys().next().value
        LAYER_CACHE.delete(first)
    }
}

function knownIds(skeleton, layer) {
    const ids = {}
    const bones = skeletonOf(skeleton)
    const lists = [bones.npcIds, bones.landmarkIds, bones.itemIds]
    for (let i = 0; i < lists.length; i++) {
        for (let j = 0; j < lists[i].length; j++) ids[lists[i][j]] = true
    }
    const npcs = layer && Array.isArray(layer.npcs) ? layer.npcs : []
    for (let i = 0; i < npcs.length; i++) {
        if (npcs[i] && typeof npcs[i].id === 'string') ids[npcs[i].id] = true
    }
    const marks = layer && Array.isArray(layer.landmarks) ? layer.landmarks : []
    for (let i = 0; i < marks.length; i++) {
        if (marks[i] && typeof marks[i].id === 'string') ids[marks[i].id] = true
    }
    const items = layer && Array.isArray(layer.items) ? layer.items : []
    for (let i = 0; i < items.length; i++) {
        if (items[i] && typeof items[i].id === 'string') ids[items[i].id] = true
    }
    return ids
}

function validateRefs(layer, skeleton) {
    const ids = knownIds(skeleton, { npcs: [], landmarks: [], items: [] })
    const bones = skeletonOf(skeleton)
    const errors = []
    const npcs = layer && Array.isArray(layer.npcs) ? layer.npcs : []
    for (let i = 0; i < npcs.length; i++) {
        const id = npcs[i] && npcs[i].id
        if (typeof id !== 'string' || bones.npcIds.indexOf(id) < 0) errors.push('npc')
    }
    const quests = layer && Array.isArray(layer.quests) ? layer.quests : []
    for (let i = 0; i < quests.length; i++) {
        const quest = quests[i] || {}
        if (quest.giver && bones.npcIds.indexOf(quest.giver) < 0 && ids[quest.giver] !== true) errors.push('giver')
        if (quest.turnIn && bones.npcIds.indexOf(quest.turnIn) < 0 && ids[quest.turnIn] !== true) errors.push('turnIn')
    }
    return { ok: errors.length === 0, errors: errors }
}

function offlinePalette(idea) {
    const world = generateWorld(idea)
    return world.palette
}

function sanitizeNpcPersona(raw, skeleton) {
    if (raw == null || typeof raw !== 'object') return null
    const bones = skeletonOf(skeleton)
    const id = typeof raw.id === 'string' ? raw.id.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) : ''
    if (id.length === 0 || bones.npcIds.indexOf(id) < 0) return null
    const name = safeText(raw.name, 18, '')
    if (name.length === 0) return null
    const role = safeText(raw.role, 28, 'Friend')
    const tint = cssHex(raw.tint, '')
    if (tint.length === 0) return null
    const accessories = ['none', 'hat', 'cape', 'horns', 'halo', 'scarf', 'pack']
    const accessory = accessories.indexOf(raw.accessory) >= 0 ? raw.accessory : 'none'
    const lines = []
    const rawLines = Array.isArray(raw.lines) ? raw.lines : []
    for (let i = 0; i < rawLines.length && lines.length < 3; i++) {
        const line = safeText(rawLines[i], 80, '')
        if (line.length > 0) lines.push(line)
    }
    const barks = []
    const rawBarks = Array.isArray(raw.barks) ? raw.barks : []
    for (let i = 0; i < rawBarks.length && barks.length < 2; i++) {
        const line = safeText(rawBarks[i], 80, '')
        if (line.length > 0) barks.push(line)
    }
    if (lines.length === 0 && barks.length === 0) return null
    return { id, name, role, tint, accessory, lines, barks }
}

function questFromLayer(raw) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const objectives = Array.isArray(source.objectives) ? source.objectives.map(function (item, index) {
        const row = item && typeof item === 'object' ? item : {}
        const cond = { kind: typeof row.kind === 'string' ? row.kind : 'has' }
        if (typeof row.item === 'string') cond.item = row.item
        if (row.n != null) cond.n = row.n
        if (typeof row.npc === 'string') cond.npc = row.npc
        if (typeof row.landmark === 'string') cond.landmark = row.landmark
        return {
            id: typeof row.id === 'string' ? row.id : 'o' + index,
            text: safeText(row.text, 80, 'Keep going.'),
            cond: cond,
        }
    }) : []
    return {
        id: source.id,
        title: safeText(source.title, 40, 'A quiet job'),
        summary: safeText(source.summary, 160, 'A small kindness in the field.'),
        type: source.type,
        giver: source.giver,
        turnIn: source.turnIn,
        template: source.template,
        objectives: objectives,
        ordered: false,
        prerequisites: [],
        rewards: { gems: 3 },
        source: 'ai',
    }
}

function sanitizeLayer(raw, idea, skeleton) {
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
    const bones = skeletonOf(skeleton)
    const world = generateWorld(idea)
    const fallbackPalette = world.palette
    const paletteSource = source.palette && typeof source.palette === 'object' ? source.palette : null
    let palette = fallbackPalette
    let paletteOk = false
    if (paletteSource != null) {
        const low = cssHex(paletteSource.low, '')
        const high = cssHex(paletteSource.high, '')
        const rock = cssHex(paletteSource.rock, '')
        const fog = cssHex(paletteSource.fog, '')
        if (low && high && rock && fog) {
            palette = { low, high, rock, fog }
            paletteOk = true
        }
    }
    const npcs = []
    const seen = {}
    const rawNpcs = Array.isArray(source.npcs) ? source.npcs : []
    for (let i = 0; i < rawNpcs.length; i++) {
        const persona = sanitizeNpcPersona(rawNpcs[i], bones)
        if (persona == null || seen[persona.id] === true) continue
        seen[persona.id] = true
        npcs.push(persona)
    }
    const landmarks = []
    const rawMarks = Array.isArray(source.landmarks) ? source.landmarks : []
    for (let i = 0; i < rawMarks.length && landmarks.length < 5; i++) {
        const row = rawMarks[i]
        if (row == null || typeof row !== 'object') continue
        const id = typeof row.id === 'string' ? row.id.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 16) : ''
        if (id.length === 0 || bones.landmarkIds.indexOf(id) < 0) continue
        const name = safeText(row.name, 20, '')
        if (name.length === 0) continue
        landmarks.push({ id, name })
    }
    const items = []
    const rawItems = Array.isArray(source.items) ? source.items : []
    for (let i = 0; i < rawItems.length && items.length < 16; i++) {
        const row = rawItems[i]
        if (row == null || typeof row !== 'object') continue
        const id = typeof row.id === 'string' ? row.id.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 16) : ''
        if (id.length === 0 || bones.itemIds.indexOf(id) < 0) continue
        const name = safeText(row.name, 18, '')
        if (name.length === 0) continue
        items.push({ id, name })
        const existing = (world.itemDefs || []).filter(function (def) { return def.id === id })[0]
        if (existing != null) clampToBudget(Object.assign({}, existing, { name: name }))
        else {
            const made = sanitizeItemDef({ id: id, name: name, kind: 'food', stack: 4, heal: 6 }, palette)
            if (made != null) clampToBudget(made)
        }
    }
    const quests = []
    const rawQuests = Array.isArray(source.quests) ? source.quests : []
    for (let i = 0; i < rawQuests.length && quests.length < 3; i++) {
        const drafted = questFromLayer(rawQuests[i])
        const checked = validateQuest(drafted, world)
        if (checked.ok !== true) continue
        const refs = validateRefs({ npcs: [], quests: [checked.repaired] }, bones)
        if (refs.ok !== true) continue
        quests.push(checked.repaired)
    }
    if (quests.length === 0) {
        const templates = offlineQuests(world, function () { return 0.3 })
        for (let i = 0; i < templates.length && quests.length < 2; i++) {
            const copy = Object.assign({}, templates[i], {
                title: safeText(templates[i].title, 40, 'A quiet job'),
                summary: safeText(templates[i].summary, 160, 'A small kindness in the field.'),
                source: 'ai',
            })
            quests.push(copy)
        }
    }
    const needed = Math.max(1, bones.npcIds.length)
    if (npcs.length / needed < 0.5) {
        return { ok: false, reason: 'layer-invalid', layer: null }
    }
    const layer = {
        schemaVersion: 2,
        name: safeText(source.name, 28, world.name),
        palette: paletteOk ? palette : fallbackPalette,
        npcs: npcs,
        landmarks: landmarks,
        items: items,
        quests: quests,
    }
    return { ok: true, reason: '', layer: layer }
}

function mockLayer(idea, skeleton) {
    const world = generateWorld(idea)
    const bones = skeletonOf(skeleton)
    const npcs = []
    const cast = Array.isArray(world.npcs) ? world.npcs : []
    for (let i = 0; i < cast.length; i++) {
        const npc = cast[i]
        if (bones.npcIds.length > 0 && bones.npcIds.indexOf(npc.id) < 0) continue
        npcs.push({
            id: npc.id,
            name: npc.name,
            role: npc.role,
            tint: npc.look && npc.look.tint ? npc.look.tint : '#6ea2e0',
            accessory: npc.look && npc.look.accessory ? npc.look.accessory : 'none',
            lines: (npc.barks || []).slice(0, 2),
            barks: (npc.barks || []).slice(0, 2),
        })
    }
    return {
        schemaVersion: 2,
        name: world.name,
        palette: world.palette,
        npcs: npcs,
        landmarks: (world.landmarks || []).map(function (mark) { return { id: mark.id, name: mark.name } }),
        items: (world.itemDefs || []).slice(0, 8).map(function (item) { return { id: item.id, name: item.name } }),
        quests: (world.quests || []).slice(0, 2),
    }
}

async function maybeArt(idea, world, apiKey, settings, wantArt) {
    if (!apiKey) return null
    if (wantArt === false) return null
    if (!artEnabled(settings.env)) return null
    try {
        return await generateWorldArt(idea, world, apiKey, settings.fetchImpl)
    } catch (err) {
        return null
    }
}

async function createLayerFromIdea(payload, options) {
    const settings = options || {}
    const apiKey = typeof settings.apiKey === 'string' ? settings.apiKey.trim() : ''
    const limiter = settings.limiter
    const ip = settings.ip || 'unknown'
    if (limiter && !limiter.allow(ip)) {
        return { status: 429, body: { error: 'The creator is busy. Wait a moment and try again.' } }
    }
    const idea = payload && typeof payload.idea === 'string' ? payload.idea : ''
    const trimmed = idea.trim()
    if (trimmed.length === 0) {
        return { status: 400, body: { error: 'Type an idea first.' } }
    }
    if (trimmed.length > MAX_IDEA_CHARS) {
        return { status: 400, body: { error: 'That idea is too long. Keep it to a sentence or two.' } }
    }
    const seed = Number(payload.seed)
    if (!Number.isFinite(seed)) {
        return { status: 400, body: { error: 'Tell me what you imagine, in words.' } }
    }
    const skeleton = skeletonOf(payload.skeleton)
    if (skeleton.npcIds.length === 0) {
        return { status: 400, body: { error: 'Tell me what you imagine, in words.' } }
    }
    const key = cacheKey(seed, trimmed)
    const cached = cacheGet(key)
    if (cached != null) {
        return {
            status: 200,
            body: {
                world: cached.world,
                model: MODEL,
                schemaVersion: 2,
                cached: true,
                mock: cached.mock,
                art: cached.art,
            },
        }
    }
    try {
        let raw
        let mock = apiKey.length === 0 || !aiEnabled(settings.env)
        if (mock) {
            raw = mockLayer(trimmed, skeleton)
        } else {
            raw = await completeStructured(
                buildWorldLayerRequest(trimmed, skeleton),
                apiKey,
                settings.fetchImpl,
                { timeoutMs: 25000 }
            )
        }
        const repaired = sanitizeLayer(raw, trimmed, skeleton)
        if (repaired.ok !== true) {
            return {
                status: 200,
                body: {
                    world: null,
                    reason: 'layer-invalid',
                    model: MODEL,
                    schemaVersion: 2,
                    cached: false,
                    mock: mock,
                    art: null,
                },
            }
        }
        const world = generateWorld(trimmed)
        const art = await maybeArt(trimmed, world, mock ? '' : apiKey, settings, payload.art)
        const body = {
            world: repaired.layer,
            model: MODEL,
            schemaVersion: 2,
            cached: false,
            mock: mock,
            art: art,
        }
        cacheSet(key, { world: repaired.layer, mock: mock, art: art })
        return { status: 200, body: body }
    } catch (err) {
        const status = err && err.status ? err.status : 502
        const message = err && err.publicMessage
            ? err.publicMessage
            : 'The creator could not finish that. Try again.'
        console.error('imagine-world layer failed', scrub(err && err.message, apiKey))
        return { status, body: { error: message } }
    }
}

async function createWdlFromIdea(idea, options) {
    const settings = options || {}
    const { proceduralWdl, normalizeWdl, validateWdl, parseWdl } = require('../src/cards/open-world/wdl')
    const apiKey = typeof settings.apiKey === 'string' ? settings.apiKey.trim() : ''
    const limiter = settings.limiter
    const ip = settings.ip || 'unknown'
    if (limiter && !limiter.allow(ip)) {
        return { status: 429, body: { error: 'The creator is busy. Wait a moment and try again.' } }
    }
    const trimmed = typeof idea === 'string' ? idea.trim() : ''
    const fallback = proceduralWdl({ name: trimmed || 'Meadow', prompt: trimmed, biome: trimmed })
    if (trimmed.length === 0) {
        return { status: 400, body: { error: 'Type an idea first.' } }
    }
    if (trimmed.length > MAX_IDEA_CHARS) {
        return { status: 400, body: { error: 'That idea is too long. Keep it to a sentence or two.' } }
    }
    if (!apiKey) {
        return { status: 200, body: { wdl: fallback, mock: true, format: 'wdl', notice: 'The creator is offline. Playing a local WDL world.' } }
    }
    try {
        const raw = await completeStructured({
            model: MODEL,
            messages: [
                { role: 'system', content: 'Return one JSON object for World Description Language v1 with wdlVersion 1, meta, atmosphere, terrain, entities, and assets. Keep names short and Everyone-rated.' },
                { role: 'user', content: trimmed },
            ],
        }, apiKey, settings.fetchImpl, { timeoutMs: 45000 })
        const parsed = parseWdl(raw)
        const wdl = parsed.ok ? parsed.wdl : normalizeWdl(raw)
        const check = validateWdl(wdl)
        return { status: 200, body: { wdl: check.ok ? wdl : fallback, mock: false, format: 'wdl' } }
    } catch (err) {
        const status = err && err.status ? err.status : 502
        if (status === 403) {
            return { status: 200, body: { wdl: fallback, mock: true, format: 'wdl', notice: 'The creator needs credits. Playing a local WDL world.' } }
        }
        return { status: 200, body: { wdl: fallback, mock: true, format: 'wdl', notice: 'The creator could not finish that. Playing a local WDL world.' } }
    }
}

async function createWorldFromIdea(idea, options) {
    const settings = options || {}
    const payload = settings.payload && typeof settings.payload === 'object' ? settings.payload : null
    if (payload != null && (payload.format === 'wdl' || payload.wdl === true)) {
        return createWdlFromIdea(idea, settings)
    }
    if (payload != null && Number(payload.schemaVersion) === 2) {
        return createLayerFromIdea(payload, settings)
    }
    const apiKey = typeof settings.apiKey === 'string' ? settings.apiKey.trim() : ''
    const limiter = settings.limiter
    const ip = settings.ip || 'unknown'
    if (limiter && !limiter.allow(ip)) {
        return { status: 429, body: { error: 'The creator is busy. Wait a moment and try again.' } }
    }
    if (typeof idea !== 'string') {
        return { status: 400, body: { error: 'Tell me what you imagine, in words.' } }
    }
    const trimmed = idea.trim()
    if (trimmed.length === 0) {
        return { status: 400, body: { error: 'Type an idea first.' } }
    }
    if (trimmed.length > MAX_IDEA_CHARS) {
        return { status: 400, body: { error: 'That idea is too long. Keep it to a sentence or two.' } }
    }
    try {
        const raw = apiKey
            ? await completeStructured(buildWorldChatRequest(trimmed), apiKey, settings.fetchImpl, { timeoutMs: 45000 })
            : practiceWorldFor(trimmed)
        const world = sanitizeWorld(raw)
        const art = await maybeArt(trimmed, world, apiKey, settings, true)
        return { status: 200, body: { world, art, mock: apiKey.length === 0, model: MODEL } }
    } catch (err) {
        const status = err && err.status ? err.status : 502
        const message = err && err.publicMessage
            ? err.publicMessage
            : 'The creator could not finish that. Try again.'
        console.error('imagine-world failed', scrub(err && err.message, apiKey))
        return { status, body: { error: message } }
    }
}

module.exports = {
    MODEL,
    artEnabled,
    aiEnabled,
    capability,
    createRateLimiter,
    createWorldFromIdea,
    createWdlFromIdea,
    createLayerFromIdea,
    sanitizeLayer,
    validateRefs,
    safeText,
    mockLayer,
}
