/**
 * NPC personas. Pure data: a cast, its relationships, and the adapter
 * that turns one persona into the enemy record the world already mounts.
 */

const { fork } = require('./rng')
const { LINA_PATH_M, LOOK_X, LOOK_Z, PERP_X, PERP_Z, PLAY_RADIUS } = require('./constants')

const ARCHETYPES = ['keeper', 'guard', 'herbalist', 'trader', 'fisher', 'smith', 'bard', 'elder', 'child', 'wanderer']
const TRAITS = ['kind', 'shy', 'proud', 'curious', 'grumpy', 'cheerful', 'anxious', 'brave', 'lazy', 'generous', 'greedy', 'dreamy']
const REGISTERS = ['plain', 'formal', 'folksy', 'poetic', 'terse']
const REL_KINDS = ['friend', 'family', 'rival', 'crush']
const TEMPERAMENTS = ['calm', 'wary', 'loyal', 'pack']
const ACCESSORIES = ['none', 'hat', 'cape', 'horns', 'halo', 'scarf', 'pack']
const TINTS = ['#6ea2e0', '#d08a4a', '#7dba6a', '#c47ad4', '#e6b15a', '#8a6bb5']

const ARCHETYPE_INFO = {
    keeper: { temperament: 'calm', affinity: 10, accessory: 'hat', scale: 1, fight: 'chase', role: 'Grove keeper', goals: ['Keep the grove tidy', 'Find what was lost'] },
    guard: { temperament: 'loyal', affinity: 0, accessory: 'cape', scale: 1.08, fight: 'chase', role: 'Path guard', goals: ['Protect friends', 'Patrol the path'] },
    herbalist: { temperament: 'calm', affinity: 5, accessory: 'scarf', scale: 1, fight: 'chase', role: 'Plant tender', goals: ['Find rare plants', 'Tend the garden'] },
    trader: { temperament: 'wary', affinity: 0, accessory: 'pack', scale: 1, fight: 'chase', role: 'Gem trader', goals: ['Make a fair trade', 'Deliver a parcel'] },
    fisher: { temperament: 'calm', affinity: 5, accessory: 'hat', scale: 1, fight: 'chase', role: 'River fisher', goals: ['Mend the nets', 'Read the weather'] },
    smith: { temperament: 'pack', affinity: 0, accessory: 'horns', scale: 1.05, fight: 'chase', role: 'Tool smith', goals: ['Find good ore', 'Finish the tools'] },
    bard: { temperament: 'calm', affinity: 15, accessory: 'cape', scale: 1, fight: 'chase', role: 'Story bard', goals: ['Collect a story', 'Share good news'] },
    elder: { temperament: 'wary', affinity: 5, accessory: 'halo', scale: 0.96, fight: 'chase', role: 'Village elder', goals: ['Remember the place', 'Name the old paths'] },
    child: { temperament: 'calm', affinity: 15, accessory: 'none', scale: 0.82, fight: 'chase', role: 'Young child', goals: ['Find a lost pet', 'Play a short game'] },
    wanderer: { temperament: 'wary', affinity: 0, accessory: 'pack', scale: 1, fight: 'chase', role: 'Road wanderer', goals: ['Find the next road', 'Ask for directions'] },
}

const VOICES = {
    keeper: { register: 'plain', quirks: ['names the flowers', 'hums while working'], catchphrase: 'The grove keeps us.' },
    guard: { register: 'terse', quirks: ['stands up straight', 'counts the gates'], catchphrase: 'I watch the path.' },
    herbalist: { register: 'folksy', quirks: ['sniffs the leaves', 'speaks to plants'], catchphrase: 'Plants remember kind hands.' },
    trader: { register: 'plain', quirks: ['counts on fingers', 'taps the pack'], catchphrase: 'Fair trade beats loud talk.' },
    fisher: { register: 'folksy', quirks: ['squints at the sky', 'ends with eh'], catchphrase: 'The river tells truth.' },
    smith: { register: 'terse', quirks: ['claps soot off', 'names each tool'], catchphrase: 'Good tools make days.' },
    bard: { register: 'poetic', quirks: ['rhymes a little', 'bows when greeting'], catchphrase: 'Every story finds home.' },
    elder: { register: 'formal', quirks: ['pauses before names', 'quotes old paths'], catchphrase: 'Old names still matter.' },
    child: { register: 'plain', quirks: ['asks many questions', 'hops when excited'], catchphrase: 'Let us play a game.' },
    wanderer: { register: 'plain', quirks: ['points down the road', 'checks the horizon'], catchphrase: 'The road stays open.' },
}

const LIKES = ['flowers', 'stories', 'bread', 'quiet', 'songs', 'tools']
const DISLIKES = ['noise', 'litter', 'hurry', 'storms', 'mud']

const NAME_POOLS = {
    meadow: ['Lina', 'Bram', 'Nia', 'Pip', 'Sora', 'Wren', 'Otto', 'Mira', 'Cal', 'June', 'Ned', 'Ada'],
    desert: ['Sable', 'Rafi', 'Dune', 'Cinder', 'Maro', 'Vesper', 'Kade', 'Sirocco', 'Nim', 'Tarin', 'Oro', 'Paz'],
    snow: ['Freya', 'Holt', 'Ivy', 'Snow', 'Bryn', 'Eira', 'Karel', 'Nils', 'Ylva', 'Tor', 'Sigrid', 'Leif'],
    swamp: ['Moss', 'Reed', 'Bog', 'Fern', 'Marrow', 'Newt', 'Cress', 'Pike', 'Vela', 'Marsh', 'Od', 'Quill'],
    beach: ['Coral', 'Bay', 'Shell', 'Tide', 'Marin', 'Cove', 'Pearl', 'Drift', 'Nerine', 'Sol', 'Kai', 'Lark'],
    volcanic: ['Ember', 'Ash', 'Flint', 'Magma', 'Soot', 'Basalt', 'Pyre', 'Rook', 'Scoria', 'Vex', 'Coal', 'Hearth'],
}

function round3(value) {
    return Math.round(value * 1000) / 1000
}

function clamp(value, min, max, fallback) {
    const number = Number(value)
    if (!Number.isFinite(number)) return fallback
    return Math.min(max, Math.max(min, number))
}

function cleanText(value, max) {
    const raw = typeof value === 'string' ? value : ''
    return raw.replace(/<[^>]*>/g, '').replace(/[<>&{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function oneOf(list, value, fallback) {
    return list.indexOf(value) >= 0 ? value : fallback
}

function slugId(name, index) {
    const base = String(name || 'friend').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18)
    const body = base.length > 0 ? base : 'friend'
    const id = index > 0 ? 'npc-' + body + '-' + index : 'npc-' + body
    return id.slice(0, 24)
}

function barkLine(archetype, name) {
    if (archetype === 'keeper') return 'The place is quiet. Nobody swings first.'
    const who = cleanText(name, 12)
    const line = who + ' keeps the peace and does not swing first.'
    return line.length <= 60 ? line : 'Nobody here swings first.'
}

function pickArchetypes(rand, count) {
    const kinds = [rand() < 0.5 ? 'keeper' : 'bard']
    let traders = 0
    let spins = 0
    while (kinds.length < count && spins < 48) {
        spins += 1
        const pick = ARCHETYPES[Math.floor(rand() * ARCHETYPES.length)]
        if (pick === 'trader') {
            if (traders >= 1) continue
            traders += 1
        }
        kinds.push(pick)
    }
    while (kinds.length < count) kinds.push('wanderer')
    return kinds
}

function drawNames(rand, biome, count) {
    const pool = (NAME_POOLS[biome] || NAME_POOLS.meadow).slice()
    const out = []
    while (out.length < count && pool.length > 0) {
        const index = Math.floor(rand() * pool.length)
        out.push(pool.splice(index, 1)[0])
    }
    return out
}

function pickTraits(rand) {
    const bag = TRAITS.slice()
    const count = 2 + Math.floor(rand() * 2)
    const out = []
    while (out.length < count && bag.length > 0) {
        const index = Math.floor(rand() * bag.length)
        out.push(bag.splice(index, 1)[0])
    }
    return out
}

function pickTags(rand, list, max, avoid) {
    const bag = list.filter(function (tag) { return avoid == null || avoid.indexOf(tag) < 0 })
    const count = Math.floor(rand() * (max + 1))
    const out = []
    while (out.length < count && bag.length > 0) {
        const index = Math.floor(rand() * bag.length)
        out.push(bag.splice(index, 1)[0])
    }
    return out
}

function shuffle(rand, list) {
    const copy = list.slice()
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1))
        const tmp = copy[i]
        copy[i] = copy[j]
        copy[j] = tmp
    }
    return copy
}

function pushRel(rels, index, npcId, kind, strength) {
    const list = rels[index]
    for (let i = 0; i < list.length; i++) {
        if (list[i].npcId === npcId && list[i].kind === kind) return
    }
    list.push({ npcId: npcId, kind: kind, strength: strength })
}

function link(rels, ids, i, j, kind, strength) {
    if (i === j || i < 0 || j < 0 || i >= ids.length || j >= ids.length) return
    pushRel(rels, i, ids[j], kind, strength)
    if (kind !== 'crush') pushRel(rels, j, ids[i], kind, strength)
}

function relate(rand, ids) {
    const rels = ids.map(function () { return [] })
    const n = ids.length
    link(rels, ids, 0, 1, 'family', 3)
    link(rels, ids, 1, 2, 'friend', 2)
    if (n >= 4) link(rels, ids, 2, 3, 'friend', 2)
    if (n >= 5) link(rels, ids, 3, 4, 'friend', 1)
    if (n >= 6) link(rels, ids, 4, 5, 'friend', 2)
    if (rand() < 0.5 && n >= 4) link(rels, ids, 0, n - 1, 'rival', 2)
    return rels
}

function placeNear(mark, rand) {
    const x0 = Number(mark && mark.x)
    const z0 = Number(mark && mark.z)
    const baseX = Number.isFinite(x0) ? x0 : 0
    const baseZ = Number.isFinite(z0) ? z0 : 0
    const ang = rand() * Math.PI * 2
    const dist = 1.6 + rand() * 2.2
    const edge = PLAY_RADIUS - 3
    return {
        x: round3(clamp(baseX + Math.cos(ang) * dist, -edge, edge, 0)),
        z: round3(clamp(baseZ + Math.sin(ang) * dist, -edge, edge, 0)),
    }
}

function marksOf(landmarks) {
    if (Array.isArray(landmarks) && landmarks.length > 0) return landmarks
    return [{ id: 'lm-grove', name: 'Grove', kind: 'grove', x: 8, z: 0 }]
}

function generateCast(seed, biome, landmarks) {
    const numeric = Number(seed)
    const stable = (Number.isFinite(numeric) ? numeric : 1) >>> 0 || 1
    const biomeName = NAME_POOLS[biome] != null ? biome : 'meadow'
    const rand = fork(stable, 'npcs')
    const marks = marksOf(landmarks)
    const count = 4 + Math.floor(rand() * 3)
    const kinds = pickArchetypes(rand, count)
    if (kinds.indexOf('trader') < 0) kinds[kinds.length - 1] = 'trader'
    const names = drawNames(rand, biomeName, count)
    const tints = shuffle(rand, TINTS)
    const rels = relate(rand, names.map(function (name) { return slugId(name, 0) }))
    const loose = []
    for (let i = 0; i < count; i++) {
        const archetype = kinds[i]
        const info = ARCHETYPE_INFO[archetype]
        const voice = VOICES[archetype]
        const name = names[i]
        const spot = i === 0 ? linaSpot() : placeNear(marks[i % marks.length], rand)
        const likes = pickTags(rand, LIKES, 2, null)
        loose.push({
            id: slugId(name, 0),
            name: name,
            archetype: archetype,
            role: info.role,
            traits: pickTraits(rand),
            voice: {
                register: voice.register,
                quirk: voice.quirks[Math.floor(rand() * voice.quirks.length)],
                catchphrase: voice.catchphrase,
            },
            goals: info.goals.slice(0, 1 + Math.floor(rand() * 2)),
            likes: likes,
            dislikes: pickTags(rand, DISLIKES, 2, null),
            schedule: [],
            home: marks[i % marks.length].id,
            relationships: rels[i],
            temperament: info.temperament,
            fight: info.fight,
            look: {
                model: 'character',
                tint: tints[i % tints.length],
                accessory: info.accessory,
                scale: info.scale,
            },
            stats: statsFor(archetype),
            inventory: [],
            questHooks: [],
            barks: [barkLine(archetype, name)],
            affinity: info.affinity,
            x: spot.x,
            z: spot.z,
        })
    }
    return sanitizeCast(loose, marks)
}

function statsFor(archetype) {
    if (archetype === 'guard') return { health: 28, speed: 1.6, damage: 7 }
    if (archetype === 'smith') return { health: 30, speed: 1.2, damage: 8 }
    if (archetype === 'child') return { health: 12, speed: 1.7, damage: 3 }
    if (archetype === 'elder') return { health: 20, speed: 1.1, damage: 4 }
    if (archetype === 'trader') return { health: 16, speed: 1.3, damage: 4 }
    if (archetype === 'wanderer') return { health: 18, speed: 1.8, damage: 5 }
    if (archetype === 'herbalist' || archetype === 'fisher') return { health: 18, speed: 1.4, damage: 5 }
    if (archetype === 'bard') return { health: 16, speed: 1.5, damage: 4 }
    return { health: 22, speed: 1.5, damage: 5 }
}

function meadowSpot(index, landmarks) {
    const marks = marksOf(landmarks)
    const mark = marks[index % marks.length]
    const ang = index * 2.399963 + 0.7
    const dist = 2.4 + (index % 3) * 0.8
    const edge = PLAY_RADIUS - 3
    return {
        x: round3(clamp((Number(mark.x) || 0) + Math.cos(ang) * dist, -edge, edge, 0)),
        z: round3(clamp((Number(mark.z) || 0) + Math.sin(ang) * dist, -edge, edge, 0)),
    }
}

function linaSpot() {
    return {
        x: round3(LOOK_X * LINA_PATH_M + PERP_X * 0.55),
        z: round3(LOOK_Z * LINA_PATH_M + PERP_Z * 0.55),
    }
}

function homeId(landmarks, kind) {
    const marks = marksOf(landmarks)
    for (let i = 0; i < marks.length; i++) {
        if (marks[i].kind === kind) return marks[i].id
    }
    return marks[0].id
}

function practicePersonas(worldName, landmarks) {
    if (worldName !== 'Meadow') return null
    const marks = marksOf(landmarks)
    const grove = homeId(marks, 'grove')
    const pond = homeId(marks, 'pond')
    const well = homeId(marks, 'well')
    const lina = linaSpot()
    const bram = meadowSpot(1, marks)
    const nia = meadowSpot(2, marks)
    const pip = meadowSpot(3, marks)
    return sanitizeCast([
        {
            id: 'npc-lina',
            name: 'Lina',
            archetype: 'keeper',
            role: 'Meadow keeper',
            traits: ['kind', 'cheerful', 'generous'],
            voice: { register: 'plain', quirk: 'names the flowers', catchphrase: 'The grove keeps us.' },
            goals: ['Keep the grove tidy'],
            likes: ['flowers'],
            dislikes: ['litter'],
            schedule: [],
            home: grove,
            relationships: [
                { npcId: 'npc-bram', kind: 'friend', strength: 2 },
                { npcId: 'npc-pip', kind: 'family', strength: 3 },
            ],
            temperament: 'calm',
            fight: 'chase',
            look: { model: 'character', tint: '#6ea2e0', accessory: 'hat', scale: 1 },
            stats: { health: 22, speed: 1.5, damage: 5 },
            inventory: [],
            questHooks: [],
            barks: ['The meadow is quiet. Nobody here swings first.'],
            affinity: 10,
            x: lina.x,
            z: lina.z,
        },
        {
            id: 'npc-bram',
            name: 'Bram',
            archetype: 'guard',
            role: 'Grove guard',
            traits: ['proud', 'brave'],
            voice: { register: 'terse', quirk: 'stands up straight', catchphrase: 'I watch the path.' },
            goals: ['Protect friends'],
            likes: ['quiet'],
            dislikes: ['noise'],
            schedule: [],
            home: grove,
            relationships: [
                { npcId: 'npc-lina', kind: 'friend', strength: 2 },
                { npcId: 'npc-nia', kind: 'friend', strength: 3 },
            ],
            temperament: 'loyal',
            fight: 'chase',
            look: { model: 'character', tint: '#d08a4a', accessory: 'cape', scale: 1 },
            stats: { health: 18, speed: 1.6, damage: 6 },
            inventory: [],
            questHooks: [],
            barks: ['We keep to the grove unless someone starts a fight.'],
            affinity: 0,
            x: bram.x,
            z: bram.z,
        },
        {
            id: 'npc-nia',
            name: 'Nia',
            archetype: 'herbalist',
            role: 'Grove herbalist',
            traits: ['kind', 'brave'],
            voice: { register: 'folksy', quirk: 'sniffs the leaves', catchphrase: 'Plants remember kind hands.' },
            goals: ['Tend the garden'],
            likes: ['flowers'],
            dislikes: ['litter'],
            schedule: [],
            home: pond,
            relationships: [
                { npcId: 'npc-bram', kind: 'friend', strength: 3 },
                { npcId: 'npc-lina', kind: 'friend', strength: 2 },
            ],
            temperament: 'loyal',
            fight: 'chase',
            look: { model: 'character', tint: '#7dba6a', accessory: 'scarf', scale: 1 },
            stats: { health: 18, speed: 1.4, damage: 5 },
            inventory: [],
            questHooks: [],
            barks: ['I stand with Bram.'],
            affinity: 5,
            x: round3(bram.x + 3.4),
            z: round3(bram.z + 0.6),
        },
        {
            id: 'npc-pip',
            name: 'Pip',
            archetype: 'wanderer',
            role: 'Path wanderer',
            traits: ['shy', 'curious'],
            voice: { register: 'plain', quirk: 'points down the road', catchphrase: 'The road stays open.' },
            goals: ['Watch the path'],
            likes: ['stories'],
            dislikes: ['noise'],
            schedule: [],
            home: well,
            relationships: [
                { npcId: 'npc-lina', kind: 'family', strength: 3 },
            ],
            temperament: 'wary',
            fight: 'chase',
            look: { model: 'character', tint: '#c47ad4', accessory: 'pack', scale: 0.9 },
            stats: { health: 14, speed: 1.4, damage: 4 },
            inventory: [],
            questHooks: [],
            barks: ['I watch the path. I do not strike first.'],
            affinity: 0,
            x: pip.x,
            z: pip.z,
        },
        {
            id: 'npc-tess',
            name: 'Tess',
            archetype: 'trader',
            role: 'Gem trader',
            traits: ['cheerful', 'curious'],
            voice: { register: 'plain', quirk: 'counts on fingers', catchphrase: 'Fair trade beats loud talk.' },
            goals: ['Make a fair trade'],
            likes: ['bread'],
            dislikes: ['hurry'],
            schedule: [],
            home: well,
            relationships: [
                { npcId: 'npc-lina', kind: 'friend', strength: 2 },
            ],
            temperament: 'calm',
            fight: 'chase',
            look: { model: 'character', tint: '#e6b15a', accessory: 'pack', scale: 1 },
            stats: { health: 16, speed: 1.3, damage: 4 },
            inventory: [],
            questHooks: [],
            barks: ['I trade fair near the well.'],
            affinity: 0,
            x: meadowSpot(4, marks).x,
            z: meadowSpot(4, marks).z,
        },
    ], marks)
}

function groupId(npc, cast) {
    const list = Array.isArray(cast) && cast.length > 0 ? cast : [npc]
    const byId = {}
    for (let i = 0; i < list.length; i++) {
        if (list[i] != null && typeof list[i].id === 'string') byId[list[i].id] = list[i]
    }
    const seen = {}
    const stack = [npc.id]
    seen[npc.id] = true
    while (stack.length > 0) {
        const id = stack.pop()
        const who = byId[id]
        if (who == null || !Array.isArray(who.relationships)) continue
        for (let i = 0; i < who.relationships.length; i++) {
            const rel = who.relationships[i]
            if (rel == null) continue
            if (rel.kind !== 'friend' && rel.kind !== 'family') continue
            if (seen[rel.npcId] === true) continue
            seen[rel.npcId] = true
            stack.push(rel.npcId)
        }
    }
    let best = npc.id
    const keys = Object.keys(seen)
    for (let i = 0; i < keys.length; i++) {
        if (keys[i] < best) best = keys[i]
    }
    return best
}

function toEnemySpec(npc, cast) {
    const who = npc && typeof npc === 'object' ? npc : {}
    const look = who.look && typeof who.look === 'object' ? who.look : {}
    const stats = who.stats && typeof who.stats === 'object' ? who.stats : {}
    const barks = Array.isArray(who.barks) ? who.barks.filter(function (line) {
        return typeof line === 'string' && line.length > 0
    }).slice(0, 2) : []
    const spec = {
        name: typeof who.name === 'string' && who.name.length > 0 ? who.name : 'Friend',
        count: 1,
        health: Number(stats.health),
        speed: Number(stats.speed),
        behavior: who.fight === 'ranged' ? 'ranged' : 'chase',
        model: 'character',
        tint: typeof look.tint === 'string' ? look.tint : '#6ea2e0',
        scale: Number(look.scale),
        damage: Number(stats.damage),
        temperament: oneOf(TEMPERAMENTS, who.temperament, 'calm'),
        group: groupId(who, cast),
        dialogue: barks.length > 0 ? barks.slice() : ['The day is quiet.'],
        loot: '',
        npcId: typeof who.id === 'string' ? who.id : 'npc-friend',
    }
    if (Number.isFinite(Number(who.x)) && Number.isFinite(Number(who.z))) {
        spec.x = Number(who.x)
        spec.z = Number(who.z)
    }
    return spec
}

function sanitizeVoice(value) {
    const source = value && typeof value === 'object' ? value : {}
    const voice = { register: oneOf(REGISTERS, source.register, 'plain') }
    const quirk = cleanText(source.quirk, 40)
    const catchphrase = cleanText(source.catchphrase, 40)
    if (quirk.length > 0) voice.quirk = quirk
    if (catchphrase.length > 0) voice.catchphrase = catchphrase
    return voice
}

function sanitizeList(value, maxItems, maxLen) {
    const source = Array.isArray(value) ? value : []
    const out = []
    for (let i = 0; i < source.length && out.length < maxItems; i++) {
        const text = cleanText(source[i], maxLen)
        if (text.length > 0) out.push(text)
    }
    return out
}

function sanitizeTraits(value) {
    const source = Array.isArray(value) ? value : []
    const out = []
    for (let i = 0; i < source.length && out.length < 3; i++) {
        if (TRAITS.indexOf(source[i]) < 0) continue
        if (out.indexOf(source[i]) >= 0) continue
        out.push(source[i])
    }
    const pad = ['kind', 'shy', 'curious']
    for (let i = 0; out.length < 2 && i < pad.length; i++) {
        if (out.indexOf(pad[i]) < 0) out.push(pad[i])
    }
    return out.slice(0, 3)
}

function canonicalNpc(item, index, homes) {
    if (item == null || typeof item !== 'object') return null
    const name = cleanText(item.name, 18)
    if (name.length === 0) return null
    const requested = cleanText(item.id, 24).toLowerCase().replace(/[^a-z0-9-]/g, '')
    const id = requested.length > 0 ? requested.slice(0, 24) : slugId(name, index)
    const archetype = oneOf(ARCHETYPES, item.archetype, 'keeper')
    const info = ARCHETYPE_INFO[archetype]
    const homeRaw = typeof item.home === 'string' ? item.home : ''
    const homeSlug = homeRaw.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24)
    let home = homeSlug
    if (homes.length > 0 && homes.indexOf(home) < 0) home = homes[0]
    if (home.length === 0) home = homes.length > 0 ? homes[0] : 'lm-grove'
    const look = item.look && typeof item.look === 'object' ? item.look : {}
    const stats = item.stats && typeof item.stats === 'object' ? item.stats : {}
    const goals = sanitizeList(item.goals, 2, 60)
    const npc = {
        id: id,
        name: name,
        archetype: archetype,
        role: cleanText(item.role, 24) || info.role,
        traits: sanitizeTraits(item.traits),
        voice: sanitizeVoice(item.voice),
        goals: goals.length > 0 ? goals : info.goals.slice(0, 1),
        likes: sanitizeList(item.likes, 3, 24),
        dislikes: sanitizeList(item.dislikes, 3, 24),
        schedule: [],
        home: home,
        relationships: [],
        temperament: oneOf(TEMPERAMENTS, item.temperament, info.temperament),
        fight: item.fight === 'ranged' ? 'ranged' : 'chase',
        look: {
            model: look.model === 'rock' ? 'procedural' : 'character',
            tint: tintOf(look.tint, TINTS[index % TINTS.length]),
            accessory: oneOf(ACCESSORIES, look.accessory, info.accessory),
            scale: round3(clamp(look.scale, 0.78, 1.12, info.scale)),
        },
        stats: {
            health: Math.round(clamp(stats.health, 8, 60, 18)),
            speed: round3(clamp(stats.speed, 0.8, 4, 1.5)),
            damage: Math.round(clamp(stats.damage, 3, 14, 5)),
        },
        inventory: [],
        questHooks: [],
        barks: sanitizeList(item.barks, 2, 60),
        affinity: Math.round(clamp(item.affinity, 0, 15, info.affinity)),
    }
    if (npc.barks.length === 0) npc.barks = [barkLine(archetype, name)]
    if (Number.isFinite(Number(item.x)) && Number.isFinite(Number(item.z))) {
        npc.x = round3(clamp(item.x, -(PLAY_RADIUS - 3), PLAY_RADIUS - 3, 0))
        npc.z = round3(clamp(item.z, -(PLAY_RADIUS - 3), PLAY_RADIUS - 3, 0))
    }
    npc._rels = Array.isArray(item.relationships) ? item.relationships : []
    return npc
}

function tintOf(value, fallback) {
    if (typeof value !== 'string') return fallback
    const text = value.trim().toLowerCase()
    if (/^#[0-9a-f]{6}$/.test(text)) return text
    return fallback
}

function sanitizeCast(value, landmarks) {
    if (!Array.isArray(value) || value.length === 0) return null
    const homes = []
    const sourceMarks = Array.isArray(landmarks) ? landmarks : []
    for (let i = 0; i < sourceMarks.length; i++) {
        const id = sourceMarks[i] != null && typeof sourceMarks[i].id === 'string' ? sourceMarks[i].id : ''
        if (id.length > 0 && homes.indexOf(id) < 0) homes.push(id)
    }
    const people = []
    const seen = {}
    for (let i = 0; i < value.length && people.length < 6; i++) {
        const npc = canonicalNpc(value[i], people.length, homes)
        if (npc == null || seen[npc.id] === true) continue
        seen[npc.id] = true
        people.push(npc)
    }
    if (people.length === 0) return null
    const ids = people.map(function (npc) { return npc.id })
    for (let i = 0; i < people.length; i++) {
        const raw = people[i]._rels
        const rels = []
        for (let r = 0; r < raw.length && rels.length < 4; r++) {
            const rel = raw[r]
            if (rel == null || typeof rel !== 'object') continue
            const npcId = typeof rel.npcId === 'string' ? rel.npcId : ''
            if (ids.indexOf(npcId) < 0 || npcId === people[i].id) continue
            const kind = oneOf(REL_KINDS, rel.kind, 'friend')
            let duplicate = false
            for (let k = 0; k < rels.length; k++) {
                if (rels[k].npcId === npcId && rels[k].kind === kind) duplicate = true
            }
            if (duplicate) continue
            rels.push({
                npcId: npcId,
                kind: kind,
                strength: Math.round(clamp(rel.strength, 1, 3, 1)),
            })
        }
        people[i].relationships = rels
        delete people[i]._rels
    }
    for (let i = 0; i < people.length; i++) {
        if (people[i].relationships.length > 0) continue
        const other = ids[(i + 1) % ids.length]
        if (other === people[i].id) continue
        people[i].relationships = [{ npcId: other, kind: 'friend', strength: 1 }]
    }
    return people
}

module.exports = {
    ARCHETYPES,
    TRAITS,
    TINTS,
    generateCast,
    practicePersonas,
    sanitizeCast,
    toEnemySpec,
}
