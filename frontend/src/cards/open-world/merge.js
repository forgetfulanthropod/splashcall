/**
 * Merge an AI layer onto an offline world. Pure data.
 * Positions stay put. Held items stay. Active quest objectives stay.
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { validateQuest } = require('./quests')
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { sanitizeWorld } = require('./spec')

function copy(value) {
    return JSON.parse(JSON.stringify(value))
}

function listOf(value) {
    return Array.isArray(value) ? value : []
}

function heldIds(held) {
    const ids = {}
    const source = held && typeof held === 'object' ? held : {}
    const stacks = source.bag && Array.isArray(source.bag.stacks) ? source.bag.stacks : listOf(source.held)
    for (let i = 0; i < stacks.length; i++) {
        const row = stacks[i]
        if (typeof row === 'string' && row.length > 0) ids[row] = true
        else if (row && typeof row.id === 'string') ids[row.id] = true
    }
    const loadout = source.loadout && typeof source.loadout === 'object' ? source.loadout : {}
    const slots = Object.keys(loadout)
    for (let i = 0; i < slots.length; i++) {
        const id = loadout[slots[i]]
        if (typeof id === 'string' && id.length > 0) ids[id] = true
    }
    return ids
}

function activeQuestIds(progress) {
    const ids = {}
    const rows = Array.isArray(progress) ? progress : []
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        if (row == null || typeof row.id !== 'string') continue
        if (row.state === 'active' || row.state === 'ready') ids[row.id] = true
    }
    return ids
}

function mergeLayer(offline, layer, options) {
    const settings = options && typeof options === 'object' ? options : {}
    const base = sanitizeWorld(offline && typeof offline === 'object' ? offline : {})
    const world = copy(base)
    if (offline && Array.isArray(offline.landmarks)) world.landmarks = copy(offline.landmarks)
    if (offline && Array.isArray(offline.gems)) world.gems = copy(offline.gems)
    if (offline && Array.isArray(offline.npcs)) world.npcs = copy(offline.npcs)
    if (offline && Array.isArray(offline.quests)) world.quests = copy(offline.quests)
    if (offline && Array.isArray(offline.itemDefs)) world.itemDefs = copy(offline.itemDefs)
    if (offline && Array.isArray(offline.pickups)) world.pickups = copy(offline.pickups)
    if (offline && typeof offline.seed === 'number') world.seed = offline.seed
    if (offline && offline.dressing) world.dressing = copy(offline.dressing)

    const patch = layer && typeof layer === 'object' ? layer : {}
    if (typeof patch.name === 'string' && patch.name.trim().length > 0) {
        world.name = patch.name.trim().slice(0, 28)
    }
    if (patch.palette && typeof patch.palette === 'object') {
        const next = {
            low: typeof patch.palette.low === 'string' ? patch.palette.low : world.palette.low,
            high: typeof patch.palette.high === 'string' ? patch.palette.high : world.palette.high,
            rock: typeof patch.palette.rock === 'string' ? patch.palette.rock : world.palette.rock,
            fog: typeof patch.palette.fog === 'string' ? patch.palette.fog : world.palette.fog,
        }
        world.palette = next
    }

    const npcPatch = {}
    const layerNpcs = listOf(patch.npcs)
    for (let i = 0; i < layerNpcs.length; i++) {
        const row = layerNpcs[i]
        if (row && typeof row.id === 'string') npcPatch[row.id] = row
    }
    const npcs = listOf(world.npcs)
    for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i]
        const row = npcPatch[npc.id]
        if (row == null) continue
        if (typeof row.name === 'string' && row.name.trim().length > 0) npc.name = row.name.trim().slice(0, 18)
        if (typeof row.role === 'string' && row.role.trim().length > 0) npc.role = row.role.trim().slice(0, 28)
        if (Array.isArray(row.barks) && row.barks.length > 0) npc.barks = row.barks.slice(0, 2)
        else if (Array.isArray(row.lines) && row.lines.length > 0) npc.barks = row.lines.slice(0, 2)
        npc.look = npc.look && typeof npc.look === 'object' ? npc.look : { model: 'procedural', tint: '#6ea2e0', accessory: 'none', scale: 1 }
        if (typeof row.tint === 'string' && /^#[0-9a-fA-F]{6}$/.test(row.tint)) npc.look.tint = row.tint.toLowerCase()
        if (typeof row.accessory === 'string') npc.look.accessory = row.accessory
        // Positions stay on the offline persona.
    }
    world.npcs = npcs

    const enemies = listOf(world.enemies)
    for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i]
        const row = npcPatch[enemy.npcId]
        if (row == null) continue
        if (typeof row.name === 'string' && row.name.trim().length > 0) enemy.name = row.name.trim().slice(0, 18)
        if (typeof row.tint === 'string' && /^#[0-9a-fA-F]{6}$/.test(row.tint)) enemy.tint = row.tint.toLowerCase()
        if (Array.isArray(row.barks) && row.barks.length > 0) enemy.dialogue = row.barks.slice(0, 2)
        else if (Array.isArray(row.lines) && row.lines.length > 0) enemy.dialogue = row.lines.slice(0, 2)
    }
    world.enemies = enemies

    const markPatch = {}
    const layerMarks = listOf(patch.landmarks)
    for (let i = 0; i < layerMarks.length; i++) {
        const row = layerMarks[i]
        if (row && typeof row.id === 'string') markPatch[row.id] = row
    }
    const marks = listOf(world.landmarks)
    for (let i = 0; i < marks.length; i++) {
        const row = markPatch[marks[i].id]
        if (row && typeof row.name === 'string' && row.name.trim().length > 0) {
            marks[i].name = row.name.trim().slice(0, 20)
        }
    }
    world.landmarks = marks

    const keep = heldIds(settings)
    const itemPatch = {}
    const layerItems = listOf(patch.items)
    for (let i = 0; i < layerItems.length; i++) {
        const row = layerItems[i]
        if (row && typeof row.id === 'string') itemPatch[row.id] = row
    }
    const defs = listOf(world.itemDefs)
    for (let i = 0; i < defs.length; i++) {
        const row = itemPatch[defs[i].id]
        if (row && typeof row.name === 'string' && row.name.trim().length > 0) {
            defs[i].name = row.name.trim().slice(0, 18)
        }
    }
    // Held items stay in the catalog even if a layer omitted them.
    const have = {}
    for (let i = 0; i < defs.length; i++) have[defs[i].id] = true
    const heldKeys = Object.keys(keep)
    const offlineDefs = listOf(offline && offline.itemDefs)
    for (let i = 0; i < heldKeys.length; i++) {
        if (have[heldKeys[i]] === true) continue
        for (let j = 0; j < offlineDefs.length; j++) {
            if (offlineDefs[j].id === heldKeys[i]) {
                defs.push(copy(offlineDefs[j]))
                have[heldKeys[i]] = true
                break
            }
        }
    }
    world.itemDefs = defs

    const active = activeQuestIds(settings.progress)
    const quests = listOf(world.quests)
    const byId = {}
    for (let i = 0; i < quests.length; i++) byId[quests[i].id] = i
    const layerQuests = listOf(patch.quests)
    for (let i = 0; i < layerQuests.length; i++) {
        const incoming = layerQuests[i]
        if (incoming == null || typeof incoming !== 'object') continue
        const incomingId = typeof incoming.id === 'string' ? incoming.id : ''
        const existing = incomingId.length > 0 ? byId[incomingId] : null
        if (existing != null) {
            if (typeof incoming.title === 'string' && incoming.title.trim().length > 0) {
                quests[existing].title = incoming.title.trim().slice(0, 40)
            }
            if (typeof incoming.summary === 'string' && incoming.summary.trim().length > 0) {
                quests[existing].summary = incoming.summary.trim().slice(0, 160)
            }
            // Active and known quests keep their objectives.
            continue
        }
        const drafted = copy(incoming)
        const objectives = listOf(drafted.objectives)
        for (let o = 0; o < objectives.length; o++) {
            const row = objectives[o] && typeof objectives[o] === 'object' ? objectives[o] : {}
            if (row.cond == null || typeof row.cond !== 'object') {
                row.cond = { kind: typeof row.kind === 'string' ? row.kind : 'talked' }
                if (typeof row.item === 'string') row.cond.item = row.item
                if (row.n != null) row.cond.n = row.n
                if (typeof row.npc === 'string') row.cond.npc = row.npc
                if (typeof row.landmark === 'string') row.cond.landmark = row.landmark
            }
            objectives[o] = row
        }
        drafted.objectives = objectives
        drafted.source = 'ai'
        const checked = validateQuest(drafted, world)
        if (checked.ok !== true) continue
        const quest = checked.repaired
        const templateId = typeof incoming.template === 'string' ? incoming.template : ''
        if (templateId.length > 0 && byId[templateId] != null) {
            const at = byId[templateId]
            quests[at].title = quest.title
            quests[at].summary = quest.summary
            continue
        }
        quest.id = quest.id || ('ai-' + i)
        quest.source = 'ai'
        if (byId[quest.id] != null) continue
        quests.push(quest)
        byId[quest.id] = quests.length - 1
    }
    world.quests = quests
    return world
}

function skeletonFromWorld(world) {
    const spec = world && typeof world === 'object' ? world : {}
    const landmarkIds = listOf(spec.landmarks).map(function (mark) { return mark.id }).filter(Boolean)
    const npcIds = listOf(spec.npcs).map(function (npc) { return npc.id }).filter(Boolean)
    const archetypes = listOf(spec.npcs).map(function (npc) { return npc.archetype }).filter(Boolean)
    const itemIds = listOf(spec.itemDefs).map(function (item) { return item.id }).filter(Boolean)
    return {
        biome: spec.biome || 'meadow',
        landmarkIds: landmarkIds,
        npcIds: npcIds,
        archetypes: archetypes,
        itemIds: itemIds,
    }
}

module.exports = {
    mergeLayer,
    skeletonFromWorld,
}
