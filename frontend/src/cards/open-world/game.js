/**
 * Open World rules. No rendering, no network, no API key.
 * The phone and the tests both use this file.
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { hashString, mulberry32 } = require('./rng')
const { PLAY_RADIUS } = require('./constants')
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { catalogEntry, legacyToItemDefs } = require('./items')

const SLOTS = ['head', 'body', 'weapon', 'offhand', 'accessory']
const TEMPERAMENTS = ['calm', 'wary', 'loyal', 'pack']
const MAX_BAG_STACKS = 16
const PROVOKE_SECONDS = 0.9
const LEASH_METERS = 12
const MELEE_REACH = 2.15
const CHASE_NEAR = 1.9
const CHASE_FAR = 14
// A player swing reaches about 2 m inside a 60° cone (30° each side of facing).
const STRIKE_REACH = 2
const STRIKE_COS = Math.cos(Math.PI / 6)
const WALK_SPEED = 3.55
const RUN_SPEED = 8.8
const GRAVITY = 18
const JUMP_SPEED = 8.6
const GLIDE_GRAVITY = 4.4
const GLIDE_FORWARD = 5.4

const NAMES = ['Lina', 'Bram', 'Nia', 'Pip', 'Sora', 'Wren', 'Otto', 'Mira', 'Cal', 'June', 'Ned', 'Ada']
const TITLES = ['Quiet Glen', 'Kind Road', 'Stillwater', 'Open Pasture', 'Little Ridge', 'Sun Hollow']
const TINTS = ['#6ea2e0', '#d08a4a', '#7dba6a', '#c47ad4', '#e6b15a', '#8a6bb5']
const GEAR_TABLE = [
    { id: 'oak-sword', name: 'Oak sword', slot: 'weapon', attack: 4, defense: 0, speed: 0, hp: 0 },
    { id: 'wool-cap', name: 'Wool cap', slot: 'head', attack: 0, defense: 2, speed: 0, hp: 0 },
    { id: 'runner-band', name: 'Runner band', slot: 'accessory', attack: 0, defense: 0, speed: 2, hp: 0 },
    { id: 'round-shield', name: 'Round shield', slot: 'offhand', attack: 0, defense: 3, speed: 0, hp: 0 },
    { id: 'travel-coat', name: 'Travel coat', slot: 'body', attack: 0, defense: 2, speed: 0, hp: 8 },
]
const BITE_TABLE = [
    { id: 'berry', name: 'Berry', stack: 8, hp: 12 },
    { id: 'bread', name: 'Bread', stack: 4, hp: 18 },
    { id: 'water', name: 'Water', stack: 6, hp: 8 },
]

function glideStep(vy, dt, holding, descending) {
    const falling = descending === true || vy < 0
    if (holding === true && falling) {
        return {
            vy: vy - GLIDE_GRAVITY * dt,
            gliding: true,
            gravity: GLIDE_GRAVITY,
        }
    }
    return {
        vy: vy - GRAVITY * dt,
        gliding: false,
        gravity: GRAVITY,
    }
}

function clamp(value, min, max, fallback) {
    const number = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(number)) return fallback
    return Math.min(max, Math.max(min, number))
}

function clampInt(value, min, max, fallback) {
    return Math.round(clamp(value, min, max, fallback))
}

function round3(value) {
    return Math.round(value * 1000) / 1000
}

function oneOf(list, value, fallback) {
    return list.indexOf(value) >= 0 ? value : fallback
}

function cleanText(value, max, fallback) {
    const raw = typeof value === 'string' ? value : ''
    const text = raw.replace(/<[^>]*>/g, '').replace(/[<>&]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
    return text.length > 0 ? text : fallback
}

function slug(value) {
    if (typeof value !== 'string') return ''
    return value.toLowerCase().replace(/[^a-z0-9-]+/g, '').slice(0, 16)
}

function homeMood(temperament) {
    return temperament === 'wary' || temperament === 'pack' ? 'neutral' : 'peaceful'
}

function leashSeconds(temperament) {
    if (temperament === 'wary') return 6
    if (temperament === 'loyal' || temperament === 'pack') return 7
    return 3.5
}

function allyRadius(temperament) {
    if (temperament === 'loyal') return 8
    if (temperament === 'pack') return 14
    return 0
}

function spawnNpc(input) {
    const source = input && typeof input === 'object' ? input : {}
    const temperament = oneOf(TEMPERAMENTS, source.temperament, 'calm')
    return {
        id: String(source.id == null ? 'npc' : source.id),
        group: typeof source.group === 'string' && source.group.length > 0 ? source.group : 'town',
        temperament,
        mood: homeMood(temperament),
        fight: source.fight === 'ranged' ? 'ranged' : 'chase',
        x: Number.isFinite(Number(source.x)) ? Number(source.x) : 0,
        z: Number.isFinite(Number(source.z)) ? Number(source.z) : 0,
        provoke: 0,
        leash: 0,
        down: false,
    }
}

function idleFlags(dist) {
    return {
        dist,
        wantsChase: false,
        wantsAttack: false,
        wantsRanged: false,
        wantsKite: false,
        wantsClose: false,
    }
}

function stepNpc(npc, dt, player) {
    const who = player && typeof player === 'object' ? player : { x: 0, z: 0 }
    const dist = Math.hypot(who.x - npc.x, who.z - npc.z)
    if (npc.down) {
        return Object.assign({ npc: Object.assign({}, npc) }, idleFlags(dist))
    }
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0
    let mood = npc.mood
    let provoke = npc.provoke
    let leash = npc.leash
    if (mood === 'provoked') {
        provoke = Math.max(0, provoke - step)
        if (provoke <= 0) {
            mood = 'aggro'
            provoke = 0
        }
    }
    const hostile = mood === 'aggro' || mood === 'provoked'
    if (hostile && dist > LEASH_METERS) {
        leash += step
        if (leash >= leashSeconds(npc.temperament)) {
            mood = homeMood(npc.temperament)
            provoke = 0
            leash = 0
        }
    } else if (hostile) {
        leash = 0
    }
    const aggro = mood === 'aggro'
    const ranged = npc.fight === 'ranged'
    return {
        npc: Object.assign({}, npc, { mood, provoke, leash }),
        dist,
        wantsChase: aggro && !ranged && dist > CHASE_NEAR && dist < CHASE_FAR,
        wantsAttack: aggro && !ranged && dist <= MELEE_REACH,
        wantsRanged: aggro && ranged && dist < 12 && dist > 3.4,
        wantsKite: aggro && ranged && dist < 4.4,
        wantsClose: aggro && ranged && dist > 8.2,
    }
}

function hitNpc(npcs, id, options) {
    const list = Array.isArray(npcs) ? npcs : []
    let victim = null
    for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === id) victim = list[i]
    }
    if (victim == null || victim.down) {
        return list.map(npc => Object.assign({}, npc))
    }
    const fast = options && options.fastIds && typeof options.fastIds === 'object' ? options.fastIds : null
    const radius = allyRadius(victim.temperament)
    return list.map(npc => {
        const copy = Object.assign({}, npc)
        if (copy.down) return copy
        const struck = copy.id === id
        let near = false
        if (!struck && radius > 0 && copy.group === victim.group) {
            near = Math.hypot(copy.x - victim.x, copy.z - victim.z) <= radius
        }
        if (!struck && !near) return copy
        if (copy.mood === 'aggro') {
            copy.leash = 0
            return copy
        }
        copy.mood = 'provoked'
        copy.provoke = fast != null && fast[copy.id] === true ? 0.4 : PROVOKE_SECONDS
        copy.leash = 0
        return copy
    })
}

function strikeReport(npcs, id, options) {
    const list = Array.isArray(npcs) ? npcs : []
    const before = {}
    for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id) before[list[i].id] = list[i].mood
    }
    const next = hitNpc(list, id, options)
    const allyIds = []
    for (let i = 0; i < next.length; i++) {
        const npc = next[i]
        if (npc == null || npc.id === id) continue
        const was = before[npc.id]
        const joined = was !== 'aggro' && was !== 'provoked' && (npc.mood === 'provoked' || npc.mood === 'aggro')
        if (joined) allyIds.push(npc.id)
    }
    return { npcs: next, victimId: id, allyIds: allyIds }
}

function calmAll(npcs) {
    const list = Array.isArray(npcs) ? npcs : []
    return list.map(npc => Object.assign({}, npc, {
        mood: homeMood(npc.temperament),
        provoke: 0,
        leash: 0,
    }))
}

/**
 * One swing hits the nearest living body inside the attack cone.
 * yaw 0 looks toward +Z. Bodies behind the player, or past reach, are ignored.
 */
function nearestStrike(origin, yaw, reach, bodies) {
    const from = origin != null && typeof origin === 'object' ? origin : { x: 0, z: 0 }
    const fx = Math.sin(Number(yaw) || 0)
    const fz = Math.cos(Number(yaw) || 0)
    const limit = Number(reach) > 0 ? Number(reach) : 0
    const list = Array.isArray(bodies) ? bodies : []
    let best = null
    let bestDist = Infinity
    for (let i = 0; i < list.length; i++) {
        const body = list[i]
        if (body == null || body.alive === false) continue
        const dx = Number(body.x) - Number(from.x)
        const dz = Number(body.z) - Number(from.z)
        const dist = Math.hypot(dx, dz)
        if (dist > limit) continue
        const dot = dist < 0.05 ? 1 : (dx / dist) * fx + (dz / dist) * fz
        // Outside the forward 60° cone. The old 0.2 cutoff was about 156° across,
        // so a nearer neighbor beside the person you faced could take the hit.
        if (dot < STRIKE_COS) continue
        if (dist < bestDist) {
            best = String(body.id)
            bestDist = dist
        }
    }
    return best
}

function gearBonus(entry) {
    if (entry == null || entry.kind !== 'equipable' || entry.stats == null) return ''
    const parts = []
    if (entry.stats.attack > 0) parts.push('+' + entry.stats.attack + ' ATK')
    if (entry.stats.defense > 0) parts.push('+' + entry.stats.defense + ' DEF')
    if (entry.stats.speed > 0) parts.push('+' + entry.stats.speed + ' SPD')
    if (entry.stats.hp > 0) parts.push('+' + entry.stats.hp + ' HP')
    return parts.join(' · ')
}

function weaponEquipped(loadout) {
    return loadout != null && loadout.weapon != null
}

function emptyBag() {
    return { stacks: [] }
}

function copyBag(bag) {
    const stacks = []
    const source = bag && Array.isArray(bag.stacks) ? bag.stacks : []
    for (let i = 0; i < source.length; i++) {
        stacks.push({ id: source[i].id, qty: source[i].qty })
    }
    return { stacks }
}

function countItem(bag, id) {
    const source = bag && Array.isArray(bag.stacks) ? bag.stacks : []
    let total = 0
    for (let i = 0; i < source.length; i++) {
        if (source[i].id === id) total += source[i].qty
    }
    return total
}

function addItem(bag, entry, qty) {
    const next = copyBag(bag)
    const id = entry && typeof entry.id === 'string' ? entry.id : ''
    const max = clampInt(entry && entry.stack, 1, 20, 1)
    const asked = clampInt(qty, 0, 99, 0)
    let left = asked
    if (id.length === 0 || left === 0) return { bag: next, added: 0, leftover: left }
    for (let i = 0; i < next.stacks.length && left > 0; i++) {
        const pile = next.stacks[i]
        if (pile.id !== id || pile.qty >= max) continue
        const put = Math.min(max - pile.qty, left)
        pile.qty += put
        left -= put
    }
    while (left > 0 && next.stacks.length < MAX_BAG_STACKS) {
        const put = Math.min(max, left)
        next.stacks.push({ id, qty: put })
        left -= put
    }
    return { bag: next, added: asked - left, leftover: left }
}

function removeItem(bag, id, qty) {
    const next = { stacks: [] }
    const asked = clampInt(qty, 0, 99, 0)
    let left = asked
    const source = bag && Array.isArray(bag.stacks) ? bag.stacks : []
    for (let i = 0; i < source.length; i++) {
        const pile = source[i]
        if (pile.id !== id || left <= 0) {
            next.stacks.push({ id: pile.id, qty: pile.qty })
            continue
        }
        const take = Math.min(pile.qty, left)
        left -= take
        if (pile.qty - take > 0) next.stacks.push({ id: pile.id, qty: pile.qty - take })
    }
    return { bag: next, removed: asked - left }
}

function emptyLoadout() {
    return { head: null, body: null, weapon: null, offhand: null, accessory: null }
}

function copyLoadout(loadout) {
    return Object.assign(emptyLoadout(), loadout || {})
}

function equip(bag, loadout, catalog, id) {
    const nextLoad = copyLoadout(loadout)
    const entry = catalog && catalog[id]
    if (entry == null || entry.kind !== 'equipable' || SLOTS.indexOf(entry.slot) < 0 || countItem(bag, id) < 1) {
        return { bag: copyBag(bag), loadout: nextLoad, ok: false }
    }
    let nextBag = removeItem(bag, id, 1).bag
    const prev = nextLoad[entry.slot]
    if (typeof prev === 'string' && prev.length > 0 && catalog[prev]) {
        const put = addItem(nextBag, catalog[prev], 1)
        if (put.added < 1) return { bag: copyBag(bag), loadout: nextLoad, ok: false }
        nextBag = put.bag
    }
    nextLoad[entry.slot] = id
    return { bag: nextBag, loadout: nextLoad, ok: true }
}

function unequip(bag, loadout, catalog, slot) {
    const nextLoad = copyLoadout(loadout)
    const id = nextLoad[slot]
    if (typeof id !== 'string' || id.length === 0 || catalog == null || catalog[id] == null) {
        return { bag: copyBag(bag), loadout: nextLoad, ok: false }
    }
    const put = addItem(bag, catalog[id], 1)
    if (put.added < 1) return { bag: copyBag(bag), loadout: nextLoad, ok: false }
    nextLoad[slot] = null
    return { bag: put.bag, loadout: nextLoad, ok: true }
}

function statTotals(base, loadout, catalog) {
    const totals = {
        attack: Number(base && base.attack) || 0,
        defense: Number(base && base.defense) || 0,
        speed: Number(base && base.speed) || 0,
        hp: Number(base && base.hp) || 0,
    }
    const worn = loadout || {}
    for (let i = 0; i < SLOTS.length; i++) {
        const id = worn[SLOTS[i]]
        const entry = id && catalog ? catalog[id] : null
        if (entry == null || entry.stats == null) continue
        totals.attack += Number(entry.stats.attack) || 0
        totals.defense += Number(entry.stats.defense) || 0
        totals.speed += Number(entry.stats.speed) || 0
        totals.hp += Number(entry.stats.hp) || 0
    }
    const baseAttack = Number(base && base.attack) || 0
    return {
        attack: clampInt(totals.attack, 0, baseAttack + 30, 0),
        defense: clampInt(totals.defense, 0, 24, 0),
        speed: clampInt(totals.speed, 0, 8, 0),
        hp: clampInt(totals.hp, 1, 160, 100),
    }
}

function consumeItem(bag, catalog, id) {
    const entry = catalog && catalog[id]
    if (entry == null || entry.kind !== 'item' || countItem(bag, id) < 1) {
        return { bag: copyBag(bag), heal: 0, ok: false }
    }
    const removed = removeItem(bag, id, 1)
    const heal = entry.stats == null ? 0 : clampInt(entry.stats.hp, 0, 30, 0)
    return { bag: removed.bag, heal, ok: true }
}

function strikeDamage(attack, defense) {
    const dealt = (Number(attack) || 0) - Math.max(0, Number(defense) || 0)
    return Math.max(1, Math.round(dealt))
}

function baseStats(weaponDamage) {
    return { attack: clampInt(weaponDamage, 0, 40, 12), defense: 0, speed: 0, hp: 100 }
}

function catalogFrom(world) {
    const catalog = {}
    const defs = world && Array.isArray(world.itemDefs) && world.itemDefs.length > 0
        ? world.itemDefs
        : legacyToItemDefs(world)
    for (let i = 0; i < defs.length; i++) {
        const entry = catalogEntry(defs[i])
        if (entry == null || catalog[entry.id]) continue
        catalog[entry.id] = entry
    }
    const items = world && Array.isArray(world.items) ? world.items : []
    for (let i = 0; i < items.length; i++) {
        const item = items[i]
        if (catalog[item.id]) continue
        catalog[item.id] = {
            id: item.id,
            name: item.name,
            kind: 'item',
            stack: item.stack,
            stats: { attack: 0, defense: 0, speed: 0, hp: item.hp },
        }
    }
    const pieces = world && Array.isArray(world.equipables) ? world.equipables : []
    for (let i = 0; i < pieces.length; i++) {
        const item = pieces[i]
        if (catalog[item.id]) continue
        catalog[item.id] = {
            id: item.id,
            name: item.name,
            kind: 'equipable',
            slot: item.slot,
            stack: 1,
            stats: { attack: item.attack, defense: item.defense, speed: item.speed, hp: item.hp },
        }
    }
    return catalog
}

function offlineNotice(status, serverMessage) {
    const message = typeof serverMessage === 'string' ? serverMessage.trim() : ''
    const code = Number(status)
    if (code === 403) return 'The creator needs xAI credits. Playing offline instead.'
    if (code === 0 || code === 404) return 'Practice world. The creator is offline.'
    if (code >= 500 && code <= 599) return 'The world creator hit an error. Playing an offline world.'
    return 'Practice world. The creator sent a world I could not use.'
}

function sanitizeDialogue(value) {
    const source = Array.isArray(value) ? value : []
    const lines = []
    for (let i = 0; i < source.length && lines.length < 2; i++) {
        const line = cleanText(source[i], 80, '')
        if (line.length > 0) lines.push(line)
    }
    if (lines.length === 0) lines.push('The day is quiet.')
    return lines
}

function decorateNpc(enemy, item, ids) {
    const source = item && typeof item === 'object' ? item : {}
    const temperament = oneOf(TEMPERAMENTS, source.temperament, 'calm')
    let loot = slug(source.loot)
    if (ids == null || ids[loot] !== true) loot = ''
    const out = {
        name: enemy.name,
        count: enemy.count,
        health: enemy.health,
        speed: enemy.speed,
        behavior: enemy.behavior,
        model: enemy.model,
        tint: enemy.tint,
        scale: enemy.scale,
        damage: enemy.damage,
        temperament,
        group: slug(source.group) || slug(enemy.name) || 'town',
        dialogue: sanitizeDialogue(source.dialogue),
        loot,
    }
    if (Number.isFinite(Number(source.x)) && Number.isFinite(Number(source.z))) {
        out.x = round3(clamp(Number(source.x), -(PLAY_RADIUS - 3), PLAY_RADIUS - 3, 0))
        out.z = round3(clamp(Number(source.z), -(PLAY_RADIUS - 3), PLAY_RADIUS - 3, 0))
    }
    return out
}

function sanitizeGoods(raw) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const items = []
    const equipables = []
    const ids = {}
    const itemList = Array.isArray(source.items) ? source.items : []
    for (let i = 0; i < itemList.length && items.length < 16; i++) {
        const item = itemList[i]
        if (item == null || typeof item !== 'object') continue
        const id = slug(item.id)
        if (id.length === 0 || ids[id] === true) continue
        ids[id] = true
        items.push({
            id,
            name: cleanText(item.name, 18, 'Bite'),
            stack: clampInt(item.stack, 1, 20, 4),
            hp: clampInt(item.hp, 0, 30, 0),
        })
    }
    const gearList = Array.isArray(source.equipables) ? source.equipables : []
    for (let i = 0; i < gearList.length && equipables.length < 12; i++) {
        const item = gearList[i]
        if (item == null || typeof item !== 'object') continue
        const id = slug(item.id)
        if (id.length === 0 || ids[id] === true) continue
        if (SLOTS.indexOf(item.slot) < 0) continue
        ids[id] = true
        equipables.push({
            id,
            name: cleanText(item.name, 18, 'Gear'),
            slot: item.slot,
            attack: clampInt(item.attack, -2, 12, 0),
            defense: clampInt(item.defense, -2, 10, 0),
            speed: clampInt(item.speed, -2, 4, 0),
            hp: clampInt(item.hp, -2, 25, 0),
        })
    }
    const pickups = []
    const spots = Array.isArray(source.pickups) ? source.pickups : []
    for (let i = 0; i < spots.length && pickups.length < 8; i++) {
        const spot = spots[i]
        if (spot == null || typeof spot !== 'object') continue
        const item = slug(spot.item)
        if (ids[item] !== true) continue
        pickups.push({
            item,
            x: round3(clamp(Number(spot.x), -(PLAY_RADIUS - 3), PLAY_RADIUS - 3, 0)),
            z: round3(clamp(Number(spot.z), -(PLAY_RADIUS - 3), PLAY_RADIUS - 3, 0)),
        })
    }
    return { items, equipables, pickups, ids }
}

function takeAt(rand, list) {
    const index = Math.floor(rand() * list.length)
    return list.splice(index, 1)[0]
}

function generateContent(seedText) {
    const rand = mulberry32(hashString(String(seedText || 'meadow')) || 1)
    const title = TITLES[Math.floor(rand() * TITLES.length)]
    const names = NAMES.slice()
    const gear = GEAR_TABLE.map(piece => Object.assign({}, piece))
    const bite = Object.assign({}, BITE_TABLE[Math.floor(rand() * BITE_TABLE.length)])
    const wornA = takeAt(rand, gear)
    const wornB = takeAt(rand, gear)
    const first = takeAt(rand, names)
    const second = takeAt(rand, names)
    const third = takeAt(rand, names)
    const fourth = takeAt(rand, names)
    const tintAt = Math.floor(rand() * TINTS.length)
    return {
        name: title,
        enemies: [
            {
                name: first,
                count: 1,
                health: 20,
                speed: 1.5,
                behavior: 'chase',
                model: 'character',
                tint: TINTS[tintAt % TINTS.length],
                scale: 1,
                damage: 5,
                temperament: 'calm',
                group: 'home',
                dialogue: ['Nobody here swings first.'],
                loot: '',
                x: -1.15,
                z: -1.6,
            },
            {
                name: second,
                count: 1,
                health: 18,
                speed: 1.6,
                behavior: 'chase',
                model: 'procedural',
                tint: TINTS[(tintAt + 1) % TINTS.length],
                scale: 1,
                damage: 6,
                temperament: 'loyal',
                group: 'grove',
                dialogue: ['I stand with my friends, and only if you swing.'],
                loot: wornB.id,
            },
            {
                name: third,
                count: 1,
                health: 18,
                speed: 1.4,
                behavior: 'chase',
                model: 'procedural',
                tint: TINTS[(tintAt + 2) % TINTS.length],
                scale: 0.95,
                damage: 5,
                temperament: 'loyal',
                group: 'grove',
                dialogue: ['The path is open if you are kind.'],
                loot: '',
            },
            {
                name: fourth,
                count: 1,
                health: 14,
                speed: 1.5,
                behavior: 'ranged',
                model: 'procedural',
                tint: TINTS[(tintAt + 3) % TINTS.length],
                scale: 0.9,
                damage: 4,
                temperament: 'wary',
                group: 'path',
                dialogue: ['I watch the path. I do not strike first.'],
                loot: '',
            },
        ],
        items: [bite],
        equipables: [wornA, wornB],
        pickups: [
            { item: wornA.id, x: -0.67, z: -0.94 },
            { item: bite.id, x: 2.4, z: -1.8 },
            { item: wornB.id, x: 3.1, z: 2.2 },
        ],
    }
}

module.exports = {
    SLOTS,
    TEMPERAMENTS,
    homeMood,
    spawnNpc,
    stepNpc,
    hitNpc,
    strikeReport,
    calmAll,
    STRIKE_REACH,
    STRIKE_COS,
    nearestStrike,
    gearBonus,
    weaponEquipped,
    emptyBag,
    addItem,
    removeItem,
    countItem,
    emptyLoadout,
    equip,
    unequip,
    statTotals,
    consumeItem,
    strikeDamage,
    baseStats,
    catalogFrom,
    offlineNotice,
    decorateNpc,
    sanitizeGoods,
    generateContent,
    WALK_SPEED,
    RUN_SPEED,
    GRAVITY,
    JUMP_SPEED,
    GLIDE_GRAVITY,
    GLIDE_FORWARD,
    glideStep,
}
