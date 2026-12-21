/**
 * Open World items. Rarity, stat budgets, legacy conversion, seeded gear,
 * trader purchases, and the SVG icon renderer. No network and no API key.
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const React = require('react')

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary']
const KINDS = ['food', 'gear', 'quest', 'trinket']
const SLOTS = ['head', 'body', 'weapon', 'offhand', 'accessory']
const SHAPES = [
    'sword', 'staff', 'bow', 'cap', 'helm', 'coat', 'mail', 'shield',
    'band', 'ring', 'berry', 'bread', 'fish', 'flask', 'letter', 'moss', 'shell', 'key',
]
const STATS = ['attack', 'defense', 'speed', 'hp']

const RARITY = {
    common: { budget: 3, attack: 3, defense: 3, speed: 1, hp: 8, weight: 50, priceMin: 3, priceMax: 6 },
    uncommon: { budget: 6, attack: 5, defense: 4, speed: 2, hp: 12, weight: 30, priceMin: 8, priceMax: 12 },
    rare: { budget: 10, attack: 8, defense: 6, speed: 3, hp: 18, weight: 15, priceMin: 15, priceMax: 20 },
    epic: { budget: 14, attack: 10, defense: 8, speed: 4, hp: 22, weight: 4, priceMin: 25, priceMax: 30 },
    legendary: { budget: 18, attack: 12, defense: 10, speed: 4, hp: 25, weight: 1, priceMin: 0, priceMax: 0 },
}

const RARITY_COLOR = {
    common: '#8a9388',
    uncommon: '#3d9a4a',
    rare: '#3a78e0',
    epic: '#8a4fd4',
    legendary: '#e2b340',
}

const SLOT_SHAPE = {
    head: 'cap',
    body: 'coat',
    weapon: 'sword',
    offhand: 'shield',
    accessory: 'band',
}

const FOOD_SHAPE = {
    berry: 'berry',
    bread: 'bread',
    broth: 'flask',
    water: 'flask',
    date: 'berry',
    reed: 'moss',
    fish: 'fish',
}

function clamp(value, min, max, fallback) {
    const number = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(number)) return fallback
    return Math.min(max, Math.max(min, number))
}

function clampInt(value, min, max, fallback) {
    return Math.round(clamp(value, min, max, fallback))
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

function oneOf(list, value, fallback) {
    return list.indexOf(value) >= 0 ? value : fallback
}

function hexColor(value, fallback) {
    const text = typeof value === 'string' ? value.trim() : ''
    if (/^#[0-9a-fA-F]{6}$/.test(text)) return text.toLowerCase()
    return fallback
}

function emptyMods() {
    return { attack: 0, defense: 0, speed: 0, hp: 0 }
}

function readMods(value) {
    const source = value && typeof value === 'object' ? value : {}
    return {
        attack: clampInt(source.attack, -2, 12, 0),
        defense: clampInt(source.defense, -2, 10, 0),
        speed: clampInt(source.speed, -2, 4, 0),
        hp: clampInt(source.hp, -2, 25, 0),
    }
}

function statCost(stat, value) {
    const n = Number(value) || 0
    if (n < 0) return n * 0.5
    if (stat === 'speed') return n * 2
    if (stat === 'hp') return n / 4
    return n
}

function budgetPoints(mods) {
    const source = mods && typeof mods === 'object' ? mods : {}
    let total = 0
    for (let i = 0; i < STATS.length; i++) {
        const stat = STATS[i]
        total += statCost(stat, source[stat])
    }
    return Math.round(total * 1000) / 1000
}

function rarityOf(value) {
    return oneOf(RARITIES, value, 'common')
}

function capsOf(rarity) {
    return RARITY[rarityOf(rarity)]
}

function fitsBudget(def) {
    if (def == null || def.kind !== 'gear') return true
    const rarity = rarityOf(def.rarity)
    const caps = capsOf(rarity)
    const mods = def.mods || emptyMods()
    if (budgetPoints(mods) - caps.budget > 1e-6) return false
    if ((Number(mods.attack) || 0) > caps.attack) return false
    if ((Number(mods.defense) || 0) > caps.defense) return false
    if ((Number(mods.speed) || 0) > caps.speed) return false
    if ((Number(mods.hp) || 0) > caps.hp) return false
    if ((Number(mods.attack) || 0) < -2) return false
    if ((Number(mods.defense) || 0) < -2) return false
    if ((Number(mods.speed) || 0) < -2) return false
    if ((Number(mods.hp) || 0) < -2) return false
    return true
}

function capMods(mods, rarity) {
    const caps = capsOf(rarity)
    const source = mods && typeof mods === 'object' ? mods : {}
    return {
        attack: clampInt(source.attack, -2, caps.attack, 0),
        defense: clampInt(source.defense, -2, caps.defense, 0),
        speed: clampInt(source.speed, -2, caps.speed, 0),
        hp: clampInt(source.hp, -2, caps.hp, 0),
    }
}

function largestPositive(mods) {
    let best = null
    let score = -Infinity
    for (let i = 0; i < STATS.length; i++) {
        const stat = STATS[i]
        const value = Number(mods[stat]) || 0
        if (value <= 0) continue
        const cost = statCost(stat, value)
        if (cost > score || (cost === score && value > (mods[best] || 0))) {
            best = stat
            score = cost
        }
    }
    return best
}

function trimOnce(mods) {
    const stat = largestPositive(mods)
    if (stat == null) return false
    mods[stat] = Math.max(0, (Number(mods[stat]) || 0) - 1)
    return true
}

function clampToBudget(def) {
    const source = def && typeof def === 'object' ? def : {}
    const next = Object.assign({}, source)
    if (next.kind !== 'gear') {
        delete next.mods
        delete next.slot
        return next
    }
    const rarity = rarityOf(next.rarity)
    next.rarity = rarity
    const caps = capsOf(rarity)
    const mods = capMods(next.mods, rarity)
    const positive = {
        attack: Math.max(0, mods.attack),
        defense: Math.max(0, mods.defense),
        speed: Math.max(0, mods.speed),
        hp: Math.max(0, mods.hp),
    }
    const refund = budgetPoints({
        attack: Math.min(0, mods.attack),
        defense: Math.min(0, mods.defense),
        speed: Math.min(0, mods.speed),
        hp: Math.min(0, mods.hp),
    })
    const room = caps.budget - refund
    const spent = budgetPoints(positive)
    if (spent > room && spent > 0) {
        const scale = room / spent
        positive.attack = Math.floor(positive.attack * scale)
        positive.defense = Math.floor(positive.defense * scale)
        positive.speed = Math.floor(positive.speed * scale)
        positive.hp = Math.floor(positive.hp * scale)
    }
    mods.attack = mods.attack < 0 ? mods.attack : positive.attack
    mods.defense = mods.defense < 0 ? mods.defense : positive.defense
    mods.speed = mods.speed < 0 ? mods.speed : positive.speed
    mods.hp = mods.hp < 0 ? mods.hp : positive.hp
    let guard = 0
    while (budgetPoints(mods) - caps.budget > 1e-6 && guard < 80) {
        guard += 1
        if (!trimOnce(mods)) break
    }
    next.mods = mods
    return next
}

function rarityFromPoints(points) {
    const n = Number(points) || 0
    if (n <= 3) return 'common'
    if (n <= 6) return 'uncommon'
    if (n <= 10) return 'rare'
    if (n <= 14) return 'epic'
    return 'legendary'
}

function priceFor(rarity, rand) {
    const caps = capsOf(rarity)
    if (caps.priceMax <= 0) return 0
    const roll = typeof rand === 'function' ? rand : function half() { return 0.5 }
    const span = caps.priceMax - caps.priceMin
    return caps.priceMin + Math.floor(roll() * (span + 1))
}

function defaultIcon(kind, slot, id, palette) {
    const colors = palette && typeof palette === 'object' ? palette : {}
    const color = hexColor(colors.high || colors.foliage || colors.rock, '#6ea2e0')
    const accent = hexColor(colors.low || colors.ground || colors.fog, '#d7dde6')
    let shape = 'berry'
    if (kind === 'gear') shape = SLOT_SHAPE[slot] || 'band'
    else if (kind === 'quest') shape = id === 'letter' ? 'letter' : 'key'
    else if (kind === 'trinket') shape = 'shell'
    else shape = FOOD_SHAPE[id] || 'berry'
    return { shape: shape, color: color, accent: accent }
}

function sanitizeIcon(raw, fallback) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const base = fallback || { shape: 'berry', color: '#6ea2e0', accent: '#d7dde6' }
    const icon = {
        shape: oneOf(SHAPES, source.shape, base.shape),
        color: hexColor(source.color, base.color),
    }
    const accent = hexColor(source.accent, '')
    if (accent.length > 0) icon.accent = accent
    else if (base.accent) icon.accent = base.accent
    return icon
}

function sanitizeTags(value) {
    const source = Array.isArray(value) ? value : []
    const tags = []
    for (let i = 0; i < source.length && tags.length < 4; i++) {
        const tag = slug(source[i])
        if (tag.length === 0 || tags.indexOf(tag) >= 0) continue
        tags.push(tag)
    }
    return tags
}

function sanitizeItemDef(raw, palette) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const id = slug(source.id)
    if (id.length === 0) return null
    const kind = oneOf(KINDS, source.kind, 'food')
    const rarity = rarityOf(source.rarity)
    const name = cleanText(source.name, 18, kind === 'gear' ? 'Gear' : 'Item')
    const desc = cleanText(source.desc, 90, name + '.')
    const icon = sanitizeIcon(source.icon, defaultIcon(kind, source.slot, id, palette))
    const def = {
        id: id,
        name: name,
        kind: kind,
        rarity: rarity,
        stack: kind === 'gear' ? 1 : clampInt(source.stack, 1, 20, kind === 'food' ? 4 : 1),
        value: clampInt(source.value, 0, 40, 0),
        icon: icon,
        desc: desc,
    }
    const tags = sanitizeTags(source.tags)
    if (tags.length > 0) def.tags = tags
    if (kind === 'gear') {
        if (SLOTS.indexOf(source.slot) < 0) return null
        def.slot = source.slot
        def.mods = readMods(source.mods || source)
        def.stack = 1
        return clampToBudget(def)
    }
    if (kind === 'food') def.heal = clampInt(source.heal != null ? source.heal : source.hp, 0, 30, 0)
    return def
}

function sanitizeItemDefs(list, palette) {
    const source = Array.isArray(list) ? list : []
    const out = []
    const seen = {}
    for (let i = 0; i < source.length && out.length < 24; i++) {
        const def = sanitizeItemDef(source[i], palette)
        if (def == null || seen[def.id] === true) continue
        seen[def.id] = true
        out.push(def)
    }
    return out
}

function foodDef(item, palette) {
    const id = slug(item && item.id)
    const heal = clampInt(item && item.hp, 0, 30, 0)
    const quest = heal === 0 && (id === 'letter' || id === 'keepsake' || (item && item.kind === 'quest'))
    return sanitizeItemDef({
        id: id,
        name: item && item.name,
        kind: quest ? 'quest' : 'food',
        rarity: 'common',
        stack: item && item.stack,
        heal: heal,
        value: quest ? 0 : Math.min(6, Math.max(1, Math.round(heal / 4) || 1)),
        icon: defaultIcon(quest ? 'quest' : 'food', null, id, palette),
        desc: quest ? 'A small quest token.' : 'A bite that restores health.',
        tags: quest ? ['quest'] : ['food'],
    }, palette)
}

function gearDef(item, palette) {
    const mods = {
        attack: clampInt(item && item.attack, -2, 12, 0),
        defense: clampInt(item && item.defense, -2, 10, 0),
        speed: clampInt(item && item.speed, -2, 4, 0),
        hp: clampInt(item && item.hp, -2, 25, 0),
    }
    const rarity = rarityFromPoints(Math.max(0, budgetPoints(mods)))
    const caps = capsOf(rarity)
    const price = caps.priceMax > 0 ? caps.priceMin : 0
    return sanitizeItemDef({
        id: item && item.id,
        name: item && item.name,
        kind: 'gear',
        rarity: rarity,
        slot: item && item.slot,
        mods: mods,
        stack: 1,
        value: price,
        icon: defaultIcon('gear', item && item.slot, item && item.id, palette),
        desc: 'A wearable piece with a modest bonus.',
        tags: ['gear'],
    }, palette)
}

function legacyToItemDefs(world) {
    const source = world && typeof world === 'object' ? world : {}
    const palette = source.palette
    const out = []
    const seen = {}
    const items = Array.isArray(source.items) ? source.items : []
    for (let i = 0; i < items.length; i++) {
        const def = foodDef(items[i], palette)
        if (def == null || seen[def.id] === true) continue
        seen[def.id] = true
        out.push(def)
    }
    const gear = Array.isArray(source.equipables) ? source.equipables : []
    for (let i = 0; i < gear.length; i++) {
        const def = gearDef(gear[i], palette)
        if (def == null || seen[def.id] === true) continue
        seen[def.id] = true
        out.push(def)
    }
    return out
}

function goodsFromDefs(defs) {
    const items = []
    const equipables = []
    const list = Array.isArray(defs) ? defs : []
    for (let i = 0; i < list.length; i++) {
        const def = list[i]
        if (def == null) continue
        if (def.kind === 'gear') {
            const mods = def.mods || emptyMods()
            equipables.push({
                id: def.id,
                name: def.name,
                slot: def.slot,
                attack: mods.attack,
                defense: mods.defense,
                speed: mods.speed,
                hp: mods.hp,
            })
        } else if (def.kind === 'food' || def.kind === 'quest' || def.kind === 'trinket') {
            items.push({
                id: def.id,
                name: def.name,
                stack: def.stack,
                hp: def.kind === 'food' ? (def.heal || 0) : 0,
            })
        }
    }
    return { items: items, equipables: equipables }
}

function pickRarity(rand, allowLegendary) {
    const roll = typeof rand === 'function' ? rand : function half() { return 0.5 }
    const weights = allowLegendary === true
        ? [50, 30, 15, 4, 1]
        : [50, 30, 15, 4]
    let total = 0
    for (let i = 0; i < weights.length; i++) total += weights[i]
    let ticket = roll() * total
    for (let i = 0; i < weights.length; i++) {
        ticket -= weights[i]
        if (ticket <= 0) return RARITIES[i]
    }
    return 'common'
}

const GEAR_NAMES = {
    weapon: ['Oak blade', 'Reed spear', 'Tin sword', 'Willow bow', 'Ash staff'],
    head: ['Wool cap', 'Leaf helm', 'Reed hat', 'Cloth hood', 'Bark helm'],
    body: ['Travel coat', 'Reed mail', 'Wool coat', 'Bark vest', 'Field mail'],
    offhand: ['Round shield', 'Bark guard', 'Reed buckler', 'Tin shield', 'Wood guard'],
    accessory: ['Runner band', 'Grass ring', 'Cloth band', 'Seed ring', 'Path band'],
}

function rollGear(rand, palette, rarity) {
    const roll = typeof rand === 'function' ? rand : function half() { return 0.5 }
    const rank = rarityOf(rarity)
    const caps = capsOf(rank)
    const slot = SLOTS[Math.floor(roll() * SLOTS.length)]
    const names = GEAR_NAMES[slot]
    const name = names[Math.floor(roll() * names.length)]
    const idBase = slug(name.replace(/\s+/g, '-')) || 'gear'
    const id = (idBase + '-' + Math.floor(roll() * 90 + 10)).slice(0, 16)
    const mods = emptyMods()
    let left = caps.budget
    const order = STATS.slice()
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(roll() * (i + 1))
        const swap = order[i]
        order[i] = order[j]
        order[j] = swap
    }
    for (let i = 0; i < order.length && left > 0; i++) {
        const stat = order[i]
        if (roll() < 0.18 && left >= 0.5) {
            mods[stat] = -1 - Math.floor(roll() * 2)
            left += 0.5 * Math.abs(mods[stat])
            continue
        }
        if (stat === 'hp') {
            const maxHp = Math.min(caps.hp, Math.floor(left * 4))
            const hp = maxHp <= 0 ? 0 : Math.floor(roll() * (maxHp + 1) / 4) * 4
            mods.hp = hp
            left -= hp / 4
        } else if (stat === 'speed') {
            const maxSpd = Math.min(caps.speed, Math.floor(left / 2))
            const spd = maxSpd <= 0 ? 0 : Math.floor(roll() * (maxSpd + 1))
            mods.speed = spd
            left -= spd * 2
        } else {
            const cap = caps[stat]
            const max = Math.min(cap, Math.floor(left))
            const value = max <= 0 ? 0 : Math.floor(roll() * (max + 1))
            mods[stat] = value
            left -= value
        }
    }
    if (mods.attack === 0 && mods.defense === 0 && mods.speed === 0 && mods.hp === 0) {
        mods.defense = Math.min(caps.defense, caps.budget)
    }
    const colors = palette && typeof palette === 'object' ? palette : {}
    const def = sanitizeItemDef({
        id: id,
        name: name,
        kind: 'gear',
        rarity: rank,
        slot: slot,
        mods: mods,
        stack: 1,
        value: priceFor(rank, roll),
        icon: {
            shape: SLOT_SHAPE[slot],
            color: hexColor(colors.high || colors.rock, '#6ea2e0'),
            accent: hexColor(colors.low || colors.fog, '#d7dde6'),
        },
        desc: 'A ' + rank + ' ' + slot + ' piece from the local trader.',
        tags: ['gear', rank],
    }, palette)
    return def
}

function traderStock(rand, palette, count) {
    const roll = typeof rand === 'function' ? rand : function half() { return 0.5 }
    const n = clampInt(count, 1, 6, 3)
    const stock = []
    const seen = {}
    let guard = 0
    while (stock.length < n && guard < 40) {
        guard += 1
        const rarity = pickRarity(roll, false)
        const piece = rollGear(roll, palette, rarity)
        if (piece == null || seen[piece.id] === true) continue
        seen[piece.id] = true
        stock.push({ id: piece.id, price: piece.value })
    }
    return stock
}

function findDef(defs, id) {
    const list = Array.isArray(defs) ? defs : []
    for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === id) return list[i]
    }
    return null
}

function buyFromTrader(wallet, bag, def, price) {
    const gems = Math.max(0, Math.round(Number(wallet && wallet.gems) || 0))
    const lifetime = Math.max(gems, Math.round(Number(wallet && wallet.lifetime) || 0))
    const cost = clampInt(price != null ? price : (def && def.value), 0, 40, 0)
    const currentBag = bag && Array.isArray(bag.stacks) ? bag : { stacks: [] }
    if (def == null || typeof def.id !== 'string') {
        return { ok: false, reason: 'missing', wallet: { gems: gems, lifetime: lifetime }, bag: currentBag }
    }
    if (gems < cost) {
        return { ok: false, reason: 'short', wallet: { gems: gems, lifetime: lifetime }, bag: currentBag }
    }
    return {
        ok: true,
        reason: '',
        cost: cost,
        wallet: { gems: gems - cost, lifetime: lifetime },
        bag: currentBag,
        def: def,
    }
}

function catalogKind(kind) {
    return kind === 'gear' ? 'equipable' : 'item'
}

function catalogEntry(def) {
    if (def == null) return null
    const mods = def.mods || emptyMods()
    const entry = {
        id: def.id,
        name: def.name,
        kind: catalogKind(def.kind),
        itemKind: def.kind,
        stack: def.stack,
        rarity: def.rarity,
        value: def.value,
        icon: def.icon,
        desc: def.desc,
        stats: {
            attack: def.kind === 'gear' ? mods.attack : 0,
            defense: def.kind === 'gear' ? mods.defense : 0,
            speed: def.kind === 'gear' ? mods.speed : 0,
            hp: def.kind === 'gear' ? mods.hp : (def.heal || 0),
        },
    }
    if (def.kind === 'gear') entry.slot = def.slot
    return entry
}

function ItemIcon(props) {
    const spec = props && props.spec ? props.spec : { shape: 'berry', color: '#6ea2e0' }
    const size = props && props.size ? props.size : 36
    const shape = oneOf(SHAPES, spec.shape, 'berry')
    const color = hexColor(spec.color, '#6ea2e0')
    const accent = hexColor(spec.accent, '#f4f7fb')
    const stroke = '#1d2430'
    const kids = []
    function add(el) { kids.push(el) }
    if (shape === 'sword') {
        add(React.createElement('rect', { key: 'b', x: 16, y: 4, width: 4, height: 20, rx: 1, fill: color, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('rect', { key: 'g', x: 11, y: 22, width: 14, height: 3, rx: 1, fill: accent, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('rect', { key: 'h', x: 16.5, y: 25, width: 3, height: 7, fill: '#8a5a32' }))
    } else if (shape === 'staff') {
        add(React.createElement('rect', { key: 's', x: 16.5, y: 6, width: 3, height: 26, rx: 1, fill: '#8a5a32' }))
        add(React.createElement('circle', { key: 'o', cx: 18, cy: 7, r: 4, fill: color, stroke: stroke, strokeWidth: 1 }))
    } else if (shape === 'bow') {
        add(React.createElement('path', { key: 'b', d: 'M12 4c10 6 10 22 0 28', fill: 'none', stroke: color, strokeWidth: 3 }))
        add(React.createElement('line', { key: 's', x1: 12, y1: 5, x2: 12, y2: 31, stroke: accent, strokeWidth: 1.5 }))
    } else if (shape === 'cap' || shape === 'helm') {
        add(React.createElement('path', { key: 'c', d: 'M6 22c2-12 22-12 24 0v3H6z', fill: color, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('rect', { key: 'r', x: 5, y: 23, width: 26, height: 4, rx: 1, fill: accent, stroke: stroke, strokeWidth: 1 }))
        if (shape === 'helm') add(React.createElement('rect', { key: 'v', x: 16, y: 12, width: 4, height: 10, fill: accent }))
    } else if (shape === 'coat' || shape === 'mail') {
        add(React.createElement('path', { key: 'c', d: 'M10 8h16l4 8-4 2v14H10V18L6 16z', fill: color, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('rect', { key: 'a', x: 16, y: 10, width: 4, height: 18, fill: accent }))
    } else if (shape === 'shield') {
        add(React.createElement('path', { key: 's', d: 'M18 4l12 4v10c0 8-6 13-12 16C12 31 6 26 6 18V8z', fill: color, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('path', { key: 'a', d: 'M18 9l6 2v6c0 4-3 7-6 9-3-2-6-5-6-9v-6z', fill: accent }))
    } else if (shape === 'band' || shape === 'ring') {
        add(React.createElement('ellipse', { key: 'o', cx: 18, cy: 18, rx: 11, ry: 8, fill: 'none', stroke: color, strokeWidth: 4 }))
        add(React.createElement('circle', { key: 'g', cx: 18, cy: 12, r: 3, fill: accent, stroke: stroke, strokeWidth: 1 }))
    } else if (shape === 'berry') {
        add(React.createElement('circle', { key: 'a', cx: 14, cy: 20, r: 7, fill: color, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('circle', { key: 'b', cx: 22, cy: 18, r: 6, fill: accent, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('path', { key: 'l', d: 'M18 10c2-4 6-5 8-4', fill: 'none', stroke: '#2f7a45', strokeWidth: 2 }))
    } else if (shape === 'bread') {
        add(React.createElement('ellipse', { key: 'b', cx: 18, cy: 20, rx: 12, ry: 8, fill: color, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('path', { key: 's', d: 'M10 18c4 2 12 2 16 0', fill: 'none', stroke: accent, strokeWidth: 1.5 }))
    } else if (shape === 'fish') {
        add(React.createElement('ellipse', { key: 'b', cx: 17, cy: 18, rx: 10, ry: 6, fill: color, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('path', { key: 't', d: 'M27 18l6-5v10z', fill: accent, stroke: stroke, strokeWidth: 1 }))
    } else if (shape === 'flask') {
        add(React.createElement('rect', { key: 'n', x: 15, y: 5, width: 6, height: 6, fill: accent, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('path', { key: 'b', d: 'M12 12h12l3 16H9z', fill: color, stroke: stroke, strokeWidth: 1 }))
    } else if (shape === 'letter') {
        add(React.createElement('rect', { key: 'p', x: 6, y: 10, width: 24, height: 16, rx: 2, fill: accent, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('path', { key: 'f', d: 'M6 10l12 9 12-9', fill: 'none', stroke: color, strokeWidth: 1.5 }))
    } else if (shape === 'moss') {
        add(React.createElement('ellipse', { key: 'm', cx: 18, cy: 22, rx: 12, ry: 7, fill: color, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('circle', { key: 'a', cx: 13, cy: 18, r: 4, fill: accent }))
    } else if (shape === 'shell') {
        add(React.createElement('path', { key: 's', d: 'M18 6c8 4 12 12 10 20H8C6 18 10 10 18 6z', fill: color, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('path', { key: 'a', d: 'M18 10v16M12 14c4 2 8 2 12 0', fill: 'none', stroke: accent, strokeWidth: 1.5 }))
    } else {
        add(React.createElement('circle', { key: 'h', cx: 14, cy: 14, r: 6, fill: 'none', stroke: color, strokeWidth: 3 }))
        add(React.createElement('rect', { key: 's', x: 18, y: 16, width: 12, height: 4, rx: 1, fill: accent, stroke: stroke, strokeWidth: 1 }))
        add(React.createElement('rect', { key: 't', x: 26, y: 20, width: 3, height: 5, fill: accent }))
    }
    return React.createElement('svg', {
        viewBox: '0 0 36 36',
        width: size,
        height: size,
        'aria-hidden': 'true',
        'data-item-icon': shape,
        style: { display: 'block', flex: '0 0 auto' },
    }, kids)
}

module.exports = {
    RARITIES,
    KINDS,
    SLOTS,
    SHAPES,
    RARITY,
    RARITY_COLOR,
    budgetPoints,
    clampToBudget,
    fitsBudget,
    rarityFromPoints,
    priceFor,
    pickRarity,
    legacyToItemDefs,
    goodsFromDefs,
    sanitizeItemDef,
    sanitizeItemDefs,
    rollGear,
    traderStock,
    findDef,
    buyFromTrader,
    catalogEntry,
    defaultIcon,
    ItemIcon,
}
