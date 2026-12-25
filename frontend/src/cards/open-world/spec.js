/**
 * Open World specs. Plain data: terrain, props, the player, one weapon, enemies.
 * The phone and the Vercel function both use this file. It does not call xAI
 * and it does not read an API key.
 */

// Shared with the phone bundle. This file stays plain CommonJS.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { decorateNpc, generateContent, sanitizeGoods } = require('./game')
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { goodsFromDefs, legacyToItemDefs, sanitizeItemDefs } = require('./items')
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { hashString, mulberry32 } = require('./rng')
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { sanitizeCast } = require('./npc')
const { PLAY_RADIUS } = require('./constants')

const TEXTURE_SIZE = 256
const MAX_PROP_GROUPS = 6
const MAX_PROP_INSTANCES = 148
const PLAY_EDGE = PLAY_RADIUS - 4
const MAX_ENEMY_KINDS = 4
// The model schema still asks for at most 4 kinds. An offline cast may have 6 people.
const OFFLINE_CAST = 6
const MAX_ENEMIES = 8
const MAX_NAME = 28

const PROP_ASSETS = [
    'CommonTree_1',
    'CommonTree_5',
    'Rock_Medium_1',
    'Rock_Medium_3',
    'Flower_4_Single',
    'Flower_3_Single',
    'Grass_Common_Short',
    'Clover_1',
]

const BIOMES = ['meadow', 'desert', 'snow', 'swamp', 'volcanic', 'beach']
const LANDMARK_KINDS = ['grove', 'pond', 'rock', 'ruin', 'well', 'camp', 'shrine', 'dock', 'bridge']
const ACCESSORIES = ['none', 'hat', 'cape', 'horns', 'halo', 'scarf', 'pack']
const WEAPONS = ['sword', 'staff', 'bow', 'blaster']
const BEHAVIORS = ['wander', 'chase', 'ranged']
const ENEMY_MODELS = ['character', 'procedural', 'rock']

const ASSET_INFO = {
    CommonTree_1: { minR: 10, maxR: 122, gap: 4.2, collide: 0.62, targetHeight: 6.4, castShadow: true },
    CommonTree_5: { minR: 9, maxR: 118, gap: 3.8, collide: 0.55, targetHeight: 5.6, castShadow: true },
    Rock_Medium_1: { minR: 6, maxR: 126, gap: 2.1, collide: 0.42, targetHeight: 0.85, castShadow: true },
    Rock_Medium_3: { minR: 6.5, maxR: 124, gap: 1.9, collide: 0.38, targetHeight: 0.7, castShadow: true },
    Flower_4_Single: { minR: 1.8, maxR: 54, gap: 0.85, collide: 0, targetHeight: 0.48, castShadow: false },
    Flower_3_Single: { minR: 2, maxR: 52, gap: 0.8, collide: 0, targetHeight: 0.42, castShadow: false },
    Grass_Common_Short: { minR: 1.4, maxR: 56, gap: 0.55, collide: 0, targetHeight: 0.55, castShadow: false },
    Clover_1: { minR: 1.4, maxR: 50, gap: 0.5, collide: 0, targetHeight: 0.28, castShadow: false },
}

const HEROES = [
    { re: /Tree/, x: 5.2, z: 1.6, yaw: 0.4 },
    { re: /Tree/, x: -6.4, z: 4.8, yaw: 1.2 },
    { re: /Rock/, x: 2.4, z: 3.6, yaw: 0.8 },
    { re: /Flower/, x: 1.5, z: 1.7, yaw: 0.2 },
    { re: /Grass|Clover|Flower/, x: 0.9, z: -1.5, yaw: 0.5 },
]

const NAMED_COLORS = {
    red: '#e23d3d',
    blue: '#3a78e0',
    green: '#2faf62',
    yellow: '#f2c14e',
    purple: '#8a4fd4',
    pink: '#f27cbf',
    orange: '#f08a2c',
    black: '#2b2b2b',
    white: '#f7f7f7',
    gold: '#e2b340',
    brown: '#8a5a32',
    teal: '#2aabb8',
}

const WORLD_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['name', 'biome', 'palette', 'sky', 'hills', 'props', 'player', 'weapon', 'enemies', 'items', 'equipables', 'pickups'],
    properties: {
        name: { type: 'string', maxLength: MAX_NAME },
        biome: { type: 'string', enum: BIOMES },
        palette: colorGroup(['low', 'high', 'rock', 'fog']),
        sky: colorGroup(['top', 'horizon', 'ground']),
        hills: { type: 'number', minimum: 0, maximum: 1 },
        props: {
            type: 'array',
            maxItems: MAX_PROP_GROUPS,
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['asset', 'count', 'scale'],
                properties: {
                    asset: { type: 'string', enum: PROP_ASSETS },
                    count: { type: 'integer', minimum: 0, maximum: 24 },
                    scale: { type: 'number', minimum: 0.45, maximum: 1.6 },
                },
            },
        },
        player: {
            type: 'object',
            additionalProperties: false,
            required: ['model', 'tint', 'scale', 'accessory'],
            properties: {
                model: { type: 'string', enum: ['character'] },
                tint: { type: 'string', maxLength: 16 },
                scale: { type: 'number', minimum: 0.75, maximum: 1.4 },
                accessory: { type: 'string', enum: ACCESSORIES },
            },
        },
        weapon: {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'damage', 'range', 'color'],
            properties: {
                type: { type: 'string', enum: WEAPONS },
                damage: { type: 'integer', minimum: 4, maximum: 24 },
                range: { type: 'number', minimum: 1.2, maximum: 14 },
                color: { type: 'string', maxLength: 16 },
            },
        },
        enemies: {
            type: 'array',
            maxItems: MAX_ENEMY_KINDS,
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['name', 'count', 'health', 'speed', 'behavior', 'model', 'tint', 'scale', 'damage', 'temperament', 'group', 'dialogue', 'loot'],
                properties: {
                    name: { type: 'string', maxLength: 18 },
                    count: { type: 'integer', minimum: 1, maximum: 4 },
                    health: { type: 'integer', minimum: 8, maximum: 60 },
                    speed: { type: 'number', minimum: 0.8, maximum: 4 },
                    behavior: { type: 'string', enum: BEHAVIORS },
                    model: { type: 'string', enum: ENEMY_MODELS },
                    tint: { type: 'string', maxLength: 16 },
                    scale: { type: 'number', minimum: 0.65, maximum: 1.7 },
                    damage: { type: 'integer', minimum: 3, maximum: 14 },
                    temperament: { type: 'string', enum: ['calm', 'wary', 'loyal', 'pack'] },
                    group: { type: 'string', maxLength: 16 },
                    dialogue: {
                        type: 'array',
                        maxItems: 2,
                        items: { type: 'string', maxLength: 80 },
                    },
                    loot: { type: 'string', maxLength: 16 },
                },
            },
        },
        items: {
            type: 'array',
            maxItems: 4,
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['id', 'name', 'stack', 'hp'],
                properties: {
                    id: { type: 'string', maxLength: 16 },
                    name: { type: 'string', maxLength: 18 },
                    stack: { type: 'integer', minimum: 1, maximum: 20 },
                    hp: { type: 'integer', minimum: 0, maximum: 30 },
                },
            },
        },
        equipables: {
            type: 'array',
            maxItems: 4,
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['id', 'name', 'slot', 'attack', 'defense', 'speed', 'hp'],
                properties: {
                    id: { type: 'string', maxLength: 16 },
                    name: { type: 'string', maxLength: 18 },
                    slot: { type: 'string', enum: ['head', 'body', 'weapon', 'offhand', 'accessory'] },
                    attack: { type: 'integer', minimum: 0, maximum: 12 },
                    defense: { type: 'integer', minimum: 0, maximum: 10 },
                    speed: { type: 'integer', minimum: 0, maximum: 4 },
                    hp: { type: 'integer', minimum: 0, maximum: 25 },
                },
            },
        },
        pickups: {
            type: 'array',
            maxItems: 6,
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['item', 'x', 'z'],
                properties: {
                    item: { type: 'string', maxLength: 16 },
                    x: { type: 'number', minimum: -128, maximum: 128 },
                    z: { type: 'number', minimum: -128, maximum: 128 },
                },
            },
        },
    },
}

const WORLD_PROMPT = [
    'You design one small stylized outdoor world for a phone game called SplashCall.',
    'name is under 24 characters and fits the idea.',
    'biome is meadow, desert, snow, swamp, volcanic, or beach.',
    'palette and sky colors are hex, like #4e9a3c. low and high are the ground. rock is the rim. fog matches the distance.',
    'hills is 0 for nearly flat and 1 for rolling. Stay under 0.7 unless the idea is mountainous.',
    'props use only these assets: ' + PROP_ASSETS.join(', ') + '.',
    'Use 4 to 6 prop groups. Include ground cover (grass, clover, or flowers) and a couple of larger shapes.',
    'count is how many copies. scale is near 1.',
    'player.model is always character. tint is the body color. scale is near 1.',
    'accessory is none, hat, cape, horns, halo, scarf, or pack. Pick one that fits.',
    'weapon.type is sword, staff, bow, or blaster. The mesh is built in code. Do not name a file.',
    'Sword and staff damage is 8 to 16 and range is about 2. Bow and blaster damage is 6 to 12 and range is 8 to 12.',
    'enemies are the people in the world. They start peaceful and never attack first.',
    'Use 3 or 4 people. count is 1. health is 12 to 40. speed is 1 to 3. damage is 4 to 10.',
    'behavior is how they fight back after the player hits them: chase or ranged. wander is allowed and still will not attack first.',
    'temperament is calm, wary, loyal, or pack. group is one short word such as grove.',
    'dialogue is one short friendly line. loot is an item or equipable id, or an empty string.',
    'model is procedural, rock, or character. Prefer character so people read as humanoids.',
    'tint and scale near 1.',
    'items are food. 1 or 2. id is a short slug. stack is 4 to 12. hp is the heal, 6 to 18.',
    'equipables are 2 pieces. slot is head, body, weapon, offhand, or accessory.',
    'attack, defense, speed, and hp are small integers. Most stats are 0. One stat is the point of the piece.',
    'pickups are 2 or 3. item is an id you listed. x and z are between -8 and 8, and not both near 0.',
    'Put one pickup near the player: x between -2 and 0, z between -2 and 0.',
    'The game scatters trees and people when you leave a spot out. You choose counts, colors, names, and gear.',
    'No code, no URLs, no secrets.',
].join(' ')

function colorGroup(keys) {
    const properties = {}
    for (let i = 0; i < keys.length; i++) properties[keys[i]] = { type: 'string', maxLength: 16 }
    return {
        type: 'object',
        additionalProperties: false,
        required: keys.slice(),
        properties,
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

function cleanName(value, fallback) {
    const raw = typeof value === 'string' ? value : ''
    const text = raw.replace(/<[^>]*>/g, '').replace(/[<>&]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
    return text.length > 0 ? text : fallback
}

function cssColor(value, fallback) {
    if (value === 'keep') return 'keep'
    if (typeof value !== 'string') return fallback
    const text = value.trim().toLowerCase()
    if (/^#[0-9a-f]{3}$/.test(text)) {
        return '#' + text.charAt(1) + text.charAt(1) + text.charAt(2) + text.charAt(2) + text.charAt(3) + text.charAt(3)
    }
    if (/^#[0-9a-f]{6}$/.test(text)) return text
    if (/^#[0-9a-f]{8}$/.test(text)) return text.slice(0, 7)
    if (Object.prototype.hasOwnProperty.call(NAMED_COLORS, text)) return NAMED_COLORS[text]
    return fallback
}

function oneOf(list, value, fallback) {
    return list.indexOf(value) >= 0 ? value : fallback
}

function paletteOf(raw, fallback) {
    const source = raw && typeof raw === 'object' ? raw : {}
    return {
        low: cssColor(source.low, fallback.low),
        high: cssColor(source.high, fallback.high),
        rock: cssColor(source.rock, fallback.rock),
        fog: cssColor(source.fog, fallback.fog),
    }
}

function skyOf(raw, fallback) {
    const source = raw && typeof raw === 'object' ? raw : {}
    return {
        top: cssColor(source.top, fallback.top),
        horizon: cssColor(source.horizon, fallback.horizon),
        ground: cssColor(source.ground, fallback.ground),
    }
}

function defaultProps(biome) {
    if (biome === 'desert' || biome === 'volcanic' || biome === 'beach') {
        return [
            prop('Rock_Medium_1', 8, 1),
            prop('Rock_Medium_3', 6, 0.9),
            prop('CommonTree_5', 4, 0.85),
            prop('Grass_Common_Short', 10, 0.8),
        ]
    }
    if (biome === 'snow') {
        return [
            prop('CommonTree_1', 7, 1),
            prop('CommonTree_5', 5, 0.9),
            prop('Rock_Medium_1', 6, 0.9),
            prop('Clover_1', 8, 0.7),
        ]
    }
    return [
        prop('CommonTree_1', 8, 1),
        prop('CommonTree_5', 6, 0.95),
        prop('Rock_Medium_1', 6, 0.9),
        prop('Flower_4_Single', 10, 1),
        prop('Grass_Common_Short', 16, 1),
    ]
}

function prop(asset, count, scale) {
    return { asset, count, scale }
}

function sanitizeProps(value, biome) {
    const source = Array.isArray(value) ? value : []
    const props = []
    let instances = 0
    for (let i = 0; i < source.length && props.length < MAX_PROP_GROUPS; i++) {
        const item = source[i]
        if (item == null || typeof item !== 'object') continue
        if (PROP_ASSETS.indexOf(item.asset) < 0) continue
        let count = clampInt(item.count, 0, 24, 4)
        const room = MAX_PROP_INSTANCES - instances
        if (room <= 0) break
        if (count > room) count = room
        if (count === 0) continue
        instances += count
        props.push({
            asset: item.asset,
            count,
            scale: round3(clamp(item.scale, 0.45, 1.6, 1)),
        })
    }
    return props.length > 0 ? props : defaultProps(biome)
}

function sanitizeEnemies(value, ids) {
    const source = Array.isArray(value) ? value : []
    const enemies = []
    let bodies = 0
    let characters = 0
    for (let i = 0; i < source.length && enemies.length < OFFLINE_CAST; i++) {
        const item = source[i]
        if (item == null || typeof item !== 'object') continue
        let model = oneOf(ENEMY_MODELS, item.model, 'procedural')
        if (model === 'character') {
            if (characters >= 6) model = 'procedural'
            else characters += 1
        }
        let count = clampInt(item.count, 1, 4, 2)
        if (model === 'character') count = Math.min(count, 6)
        const room = MAX_ENEMIES - bodies
        if (room <= 0) break
        if (count > room) count = room
        bodies += count
        const behavior = oneOf(BEHAVIORS, item.behavior, 'chase')
        const enemy = decorateNpc({
            name: cleanName(item.name, model === 'rock' ? 'Golem' : 'Critter'),
            count,
            health: clampInt(item.health, 8, 60, 20),
            speed: round3(clamp(item.speed, 0.8, 4, 1.8)),
            behavior,
            model,
            tint: cssColor(item.tint, '#c4523a'),
            scale: round3(clamp(item.scale, 0.65, 1.7, 1)),
            damage: clampInt(item.damage, 3, 14, 6),
        }, item, ids)
        const npcId = sanitizeSlug(item.npcId, 24, '')
        if (npcId.length > 0) enemy.npcId = npcId
        enemies.push(enemy)
    }
    if (enemies.length === 0) {
        enemies.push(decorateNpc({
            name: 'Critter',
            count: 3,
            health: 18,
            speed: 1.7,
            behavior: 'chase',
            model: 'procedural',
            tint: '#c4523a',
            scale: 1,
            damage: 6,
        }, {}, ids))
    }
    return enemies
}

function sanitizeWeapon(value) {
    const source = value && typeof value === 'object' ? value : {}
    const type = oneOf(WEAPONS, source.type, 'sword')
    const ranged = type === 'bow' || type === 'blaster'
    return {
        type,
        damage: clampInt(source.damage, 4, 24, ranged ? 8 : 12),
        range: round3(ranged ? clamp(source.range, 6, 14, 10) : clamp(source.range, 1.2, 3.4, 2.1)),
        color: cssColor(source.color, ranged ? '#f2c14e' : '#d7dde6'),
    }
}

function sanitizePlayer(value) {
    const source = value && typeof value === 'object' ? value : {}
    return {
        model: 'character',
        tint: cssColor(source.tint, 'keep'),
        scale: round3(clamp(source.scale, 0.75, 1.4, 1)),
        accessory: oneOf(ACCESSORIES, source.accessory, 'none'),
    }
}

function sanitizeSlug(value, max, fallback) {
    const raw = typeof value === 'string' ? value.toLowerCase() : ''
    const text = raw.replace(/[^a-z0-9-]/g, '').slice(0, max)
    return text.length > 0 ? text : fallback
}

function sanitizeGemValue(value) {
    const number = Math.round(Number(value))
    if (!Number.isFinite(number) || number < 3) return 1
    if (number < 5) return 3
    return 5
}

function sanitizeGems(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const gems = []
    const seen = {}
    for (let i = 0; i < value.length && gems.length < 22; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object') continue
        const id = sanitizeSlug(item.id, 12, 'g' + gems.length)
        if (seen[id] === true) continue
        seen[id] = true
        gems.push({
            id,
            x: round3(clamp(item.x, -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(item.z, -PLAY_EDGE, PLAY_EDGE, 0)),
            value: sanitizeGemValue(item.value),
        })
    }
    return gems.length > 0 ? gems : null
}

function sanitizeLandmarks(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const marks = []
    const seen = {}
    for (let i = 0; i < value.length && marks.length < 6; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object') continue
        const kind = oneOf(LANDMARK_KINDS, item.kind, 'grove')
        const id = sanitizeSlug(item.id, 16, 'lm-' + kind)
        if (seen[id] === true) continue
        seen[id] = true
        const name = cleanName(item.name, kind).slice(0, 20)
        const mark = {
            id,
            name: name.length > 0 ? name : kind,
            kind,
            x: round3(clamp(item.x, -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(item.z, -PLAY_EDGE, PLAY_EDGE, 0)),
            r: round3(clamp(item.r, 1.5, 9.5, 2)),
        }
        if (item.hero === true) mark.hero = true
        marks.push(mark)
    }
    return marks.length > 0 ? marks : null
}

function mergeItemDefs(source, goods, palette) {
    const listed = sanitizeItemDefs(source && source.itemDefs, palette)
    const seen = {}
    for (let i = 0; i < listed.length; i++) seen[listed[i].id] = true
    const legacy = legacyToItemDefs({
        items: goods.items,
        equipables: goods.equipables,
        palette: palette,
    })
    for (let i = 0; i < legacy.length && listed.length < 24; i++) {
        if (seen[legacy[i].id] === true) continue
        seen[legacy[i].id] = true
        listed.push(legacy[i])
    }
    return listed
}

function sanitizeTraderStock(raw, defs) {
    const source = Array.isArray(raw) ? raw : []
    const known = {}
    const list = Array.isArray(defs) ? defs : []
    for (let i = 0; i < list.length; i++) known[list[i].id] = list[i]
    const stock = []
    const seen = {}
    for (let i = 0; i < source.length && stock.length < 6; i++) {
        const row = source[i]
        if (row == null || typeof row !== 'object') continue
        const id = String(row.id == null ? '' : row.id).toLowerCase().replace(/[^a-z0-9-]+/g, '').slice(0, 16)
        if (id.length === 0 || seen[id] === true || known[id] == null) continue
        seen[id] = true
        const fallback = known[id].value
        stock.push({
            id: id,
            price: clampInt(row.price, 0, 40, fallback),
        })
    }
    return stock
}

function sanitizeWorld(raw) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const biome = oneOf(BIOMES, source.biome, 'meadow')
    const fallback = practiceTemplate(biome)
    const palette = paletteOf(source.palette, fallback.palette)
    const goods = sanitizeGoods(source)
    const itemDefs = mergeItemDefs(source, goods, palette)
    const synced = goodsFromDefs(itemDefs)
    const ids = {}
    for (let i = 0; i < itemDefs.length; i++) ids[itemDefs[i].id] = true
    const pickups = []
    const spots = Array.isArray(source.pickups) ? source.pickups : goods.pickups
    for (let i = 0; i < spots.length && pickups.length < 8; i++) {
        const spot = spots[i]
        if (spot == null || typeof spot !== 'object') continue
        const item = String(spot.item == null ? '' : spot.item).toLowerCase().replace(/[^a-z0-9-]+/g, '').slice(0, 16)
        if (ids[item] !== true) continue
        pickups.push({
            item: item,
            x: round3(clamp(Number(spot.x), -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(Number(spot.z), -PLAY_EDGE, PLAY_EDGE, 0)),
        })
    }
    const cast = Array.isArray(source.enemies) ? source.enemies : source.npcs
    const world = {
        name: cleanName(source.name, fallback.name),
        biome,
        palette: palette,
        sky: skyOf(source.sky, fallback.sky),
        hills: round3(clamp(source.hills, 0, 1, fallback.hills)),
        props: sanitizeProps(source.props, biome),
        player: sanitizePlayer(source.player),
        weapon: sanitizeWeapon(source.weapon),
        enemies: sanitizeEnemies(cast, ids),
        items: synced.items.length > 0 ? synced.items : goods.items,
        equipables: synced.equipables.length > 0 ? synced.equipables : goods.equipables,
        pickups: pickups.length > 0 ? pickups : goods.pickups,
        itemDefs: itemDefs,
    }
    const stock = sanitizeTraderStock(source.traderStock, itemDefs)
    if (stock.length > 0) world.traderStock = stock
    const landmarks = sanitizeLandmarks(source.landmarks)
    const gems = sanitizeGems(source.gems)
    const npcs = sanitizeCast(source.npcs, landmarks)
    if (landmarks != null) world.landmarks = landmarks
    if (gems != null) world.gems = gems
    if (npcs != null) world.npcs = npcs
    if (typeof source.seed === 'number' && Number.isFinite(source.seed)) world.seed = source.seed >>> 0
    const dressing = sanitizeDressing(source.dressing)
    if (dressing != null) world.dressing = dressing
    if (Array.isArray(source.quests) && source.quests.length > 0) world.quests = source.quests
    const chests = sanitizeChests(source.chests)
    if (chests != null) world.chests = chests
    const paths = sanitizePaths(source.paths)
    if (paths != null) world.paths = paths
    const buildings = sanitizeBuildings(source.buildings)
    if (buildings != null) world.buildings = buildings
    const forestZones = sanitizeForestZones(source.forestZones)
    if (forestZones != null) world.forestZones = forestZones
    const cliffZones = sanitizeCliffZones(source.cliffZones)
    if (cliffZones != null) world.cliffZones = cliffZones
    const bridgeSpans = sanitizeBridgeSpans(source.bridgeSpans)
    if (bridgeSpans != null) world.bridgeSpans = bridgeSpans
    const updrafts = sanitizeUpdrafts(source.updrafts)
    if (updrafts != null) world.updrafts = updrafts
    const wildFoes = sanitizeWildFoes(source.wildFoes)
    if (wildFoes != null) world.wildFoes = wildFoes
    const ramps = sanitizeRamps(source.ramps)
    if (ramps != null) world.ramps = ramps
    const launches = sanitizeLaunches(source.launches)
    if (launches != null) world.launches = launches
    return world
}

const BUILDING_KINDS = ['hall', 'inn', 'smithy', 'cottage', 'windmill', 'stall', 'tower', 'shrine', 'well', 'dock']
const FOREST_KINDS = ['copse', 'pine-grove', 'oasis', 'orchard', 'wildwood']
const CLIFF_KINDS = ['plateau', 'mesa', 'escarpment', 'gorge']
const BRIDGE_KINDS = ['timber', 'stone', 'rope']
const FOE_KINDS = ['moss-slime', 'ruin-construct', 'training-golem']

function sanitizeBuildings(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const out = []
    const seen = {}
    for (let i = 0; i < value.length && out.length < 16; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object') continue
        const kind = oneOf(BUILDING_KINDS, item.kind, 'cottage')
        const id = sanitizeSlug(item.id, 24, 'bld-' + i)
        if (seen[id] === true) continue
        seen[id] = true
        out.push({
            id: id,
            kind: kind,
            biome: typeof item.biome === 'string' ? item.biome.slice(0, 16) : 'meadow',
            x: round3(clamp(item.x, -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(item.z, -PLAY_EDGE, PLAY_EDGE, 0)),
            y: round3(clamp(item.y, -8, 48, 0)),
            yaw: round3(clamp(item.yaw, -6.3, 6.3, 0)),
            width: round3(clamp(item.width, 1.4, 12, 4)),
            depth: round3(clamp(item.depth, 1.4, 12, 4)),
            height: round3(clamp(item.height, 1.2, 14, 4)),
            hubId: sanitizeSlug(item.hubId, 24, 'hub-village'),
        })
    }
    return out.length > 0 ? out : null
}

function sanitizeForestZones(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const out = []
    for (let i = 0; i < value.length && out.length < 8; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object') continue
        out.push({
            id: sanitizeSlug(item.id, 24, 'forest-' + i),
            kind: oneOf(FOREST_KINDS, item.kind, 'copse'),
            biome: typeof item.biome === 'string' ? item.biome.slice(0, 16) : 'meadow',
            x: round3(clamp(item.x, -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(item.z, -PLAY_EDGE, PLAY_EDGE, 0)),
            radius: round3(clamp(item.radius, 4, 28, 12)),
            density: round3(clamp(item.density, 0.1, 1, 0.7)),
        })
    }
    return out.length > 0 ? out : null
}

function sanitizeCliffZones(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const out = []
    for (let i = 0; i < value.length && out.length < 8; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object') continue
        out.push({
            id: sanitizeSlug(item.id, 24, 'cliff-' + i),
            kind: oneOf(CLIFF_KINDS, item.kind, 'plateau'),
            x: round3(clamp(item.x, -PLAY_RADIUS, PLAY_RADIUS, 0)),
            z: round3(clamp(item.z, -PLAY_RADIUS, PLAY_RADIUS, 0)),
            radiusX: round3(clamp(item.radiusX, 2, 80, 10)),
            radiusZ: round3(clamp(item.radiusZ, 2, 80, 10)),
            baseY: round3(clamp(item.baseY, -8, 40, 0)),
            topY: round3(clamp(item.topY, -4, 48, 12)),
            yaw: round3(clamp(item.yaw, -6.3, 6.3, 0)),
        })
    }
    return out.length > 0 ? out : null
}

function sanitizeBridgeSpans(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const out = []
    for (let i = 0; i < value.length && out.length < 6; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object') continue
        out.push({
            id: sanitizeSlug(item.id, 24, 'bridge-' + i),
            kind: oneOf(BRIDGE_KINDS, item.kind, 'timber'),
            x: round3(clamp(item.x, -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(item.z, -PLAY_EDGE, PLAY_EDGE, 0)),
            y: round3(clamp(item.y, -4, 40, 1)),
            yaw: round3(clamp(item.yaw, -6.3, 6.3, 0)),
            length: round3(clamp(item.length, 4, 28, 12)),
            width: round3(clamp(item.width, 1.4, 8, 3)),
            startX: round3(clamp(item.startX, -PLAY_EDGE, PLAY_EDGE, 0)),
            startZ: round3(clamp(item.startZ, -PLAY_EDGE, PLAY_EDGE, 0)),
            endX: round3(clamp(item.endX, -PLAY_EDGE, PLAY_EDGE, 0)),
            endZ: round3(clamp(item.endZ, -PLAY_EDGE, PLAY_EDGE, 0)),
        })
    }
    return out.length > 0 ? out : null
}

function sanitizeUpdrafts(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const out = []
    for (let i = 0; i < value.length && out.length < 8; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object') continue
        out.push({
            id: sanitizeSlug(item.id, 24, 'up-' + i),
            x: round3(clamp(item.x, -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(item.z, -PLAY_EDGE, PLAY_EDGE, 0)),
            baseY: round3(clamp(item.baseY, -8, 40, 0)),
            radius: round3(clamp(item.radius, 1.5, 10, 4)),
            topY: round3(clamp(item.topY, 4, 60, 24)),
            strength: round3(clamp(item.strength, 2, 20, 10)),
        })
    }
    return out.length > 0 ? out : null
}

function sanitizeWildFoes(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const out = []
    const seen = {}
    for (let i = 0; i < value.length && out.length < 8; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object') continue
        const id = sanitizeSlug(item.id, 28, 'foe-' + i)
        if (seen[id] === true) continue
        seen[id] = true
        const hp = clampInt(item.hp, 1, 80, 12)
        out.push({
            id: id,
            kind: oneOf(FOE_KINDS, item.kind, 'moss-slime'),
            name: cleanName(item.name, 'Ruin foe').slice(0, 20),
            biome: typeof item.biome === 'string' ? item.biome.slice(0, 16) : 'meadow',
            x: round3(clamp(item.x, -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(item.z, -PLAY_EDGE, PLAY_EDGE, 0)),
            y: round3(clamp(item.y, -8, 48, 0)),
            homeX: round3(clamp(item.homeX, -PLAY_EDGE, PLAY_EDGE, 0)),
            homeZ: round3(clamp(item.homeZ, -PLAY_EDGE, PLAY_EDGE, 0)),
            hp: hp,
            maxHp: clampInt(item.maxHp, hp, 80, hp),
            atk: clampInt(item.atk, 1, 12, 3),
            level: clampInt(item.level, 1, 8, 1),
            aggroRadius: round3(clamp(item.aggroRadius, 3, 16, 8)),
            stagger: round3(clamp(item.stagger, 0, 20, 0)),
            maxStagger: round3(clamp(item.maxStagger, 4, 24, 8)),
            state: typeof item.state === 'string' ? item.state.slice(0, 16) : 'idle',
            defeated: item.defeated === true,
        })
    }
    return out.length > 0 ? out : null
}

function sanitizeRamps(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const out = []
    for (let i = 0; i < value.length && out.length < 8; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object' || !Array.isArray(item.points)) continue
        const points = []
        for (let p = 0; p < item.points.length && points.length < 48; p++) {
            const pt = item.points[p]
            if (pt == null || typeof pt !== 'object') continue
            points.push({
                x: round3(clamp(pt.x, -PLAY_RADIUS, PLAY_RADIUS, 0)),
                z: round3(clamp(pt.z, -PLAY_RADIUS, PLAY_RADIUS, 0)),
            })
        }
        if (points.length < 2) continue
        out.push({
            id: sanitizeSlug(item.id, 24, 'ramp-' + i),
            kind: typeof item.kind === 'string' ? item.kind.slice(0, 16) : 'switchback',
            points: points,
            width: round3(clamp(item.width, 2, 10, 5)),
            y0: round3(clamp(item.y0, -4, 40, 8)),
            y1: round3(clamp(item.y1, -4, 40, 20)),
        })
    }
    return out.length > 0 ? out : null
}

function sanitizeLaunches(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const out = []
    for (let i = 0; i < value.length && out.length < 4; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object') continue
        out.push({
            id: sanitizeSlug(item.id, 24, 'launch-' + i),
            x: round3(clamp(item.x, -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(item.z, -PLAY_EDGE, PLAY_EDGE, 0)),
            yaw: round3(clamp(item.yaw, -6.3, 6.3, 0)),
        })
    }
    return out.length > 0 ? out : null
}

function sanitizeChests(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const chests = []
    const seen = {}
    for (let i = 0; i < value.length && chests.length < 6; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object') continue
        const id = sanitizeSlug(item.id, 12, 'c' + chests.length)
        if (seen[id] === true) continue
        seen[id] = true
        chests.push({
            id: id,
            x: round3(clamp(item.x, -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(item.z, -PLAY_EDGE, PLAY_EDGE, 0)),
            kind: item.kind === 'relic' ? 'relic' : 'chest',
            gems: clampInt(item.gems, 1, 12, 5),
        })
    }
    return chests.length > 0 ? chests : null
}

function sanitizePaths(value) {
    if (!Array.isArray(value) || value.length === 0) return null
    const paths = []
    for (let i = 0; i < value.length && paths.length < 8; i++) {
        const item = value[i]
        if (item == null || typeof item !== 'object' || !Array.isArray(item.points)) continue
        const points = []
        for (let p = 0; p < item.points.length && points.length < 48; p++) {
            const pt = item.points[p]
            if (pt == null || typeof pt !== 'object') continue
            points.push({
                x: round3(clamp(pt.x, -PLAY_RADIUS, PLAY_RADIUS, 0)),
                z: round3(clamp(pt.z, -PLAY_RADIUS, PLAY_RADIUS, 0)),
            })
        }
        if (points.length < 2) continue
        const id = sanitizeSlug(item.id, 24, 'path-' + paths.length)
        paths.push({ id: id, points: points })
    }
    return paths.length > 0 ? paths : null
}

const DRESS_KITS = ['meadow', 'village', 'bazaar']
const DRESS_KINDS = ['hut', 'dock', 'stall', 'tuft']

function sanitizeDressing(raw) {
    if (raw == null || typeof raw !== 'object') return null
    const kits = []
    const sourceKits = Array.isArray(raw.kits) ? raw.kits : []
    for (let i = 0; i < sourceKits.length && kits.length < 3; i++) {
        if (DRESS_KITS.indexOf(sourceKits[i]) < 0) continue
        if (kits.indexOf(sourceKits[i]) >= 0) continue
        kits.push(sourceKits[i])
    }
    if (kits.length === 0) return null
    const fog = sanitizeDressFog(raw.fog)
    const palette = sanitizeDressPalette(raw.palette)
    const sky = sanitizeDressSky(raw.sky)
    if (fog == null || palette == null || sky == null) return null
    return {
        kits: kits,
        fog: fog,
        palette: palette,
        sky: sky,
        props: sanitizeDressProps(raw.props),
    }
}

function sanitizeDressFog(raw) {
    if (raw == null || typeof raw !== 'object') return null
    const color = cssColor(raw.color, '')
    if (color.length === 0) return null
    const near = round3(clamp(raw.near, 1, 80, 36))
    const far = round3(clamp(raw.far, near + 4, 160, 92))
    return {
        color: color,
        near: near,
        far: far,
        density: round3(clamp(raw.density, 0.2, 12, 1)),
    }
}

function sanitizeDressPalette(raw) {
    if (raw == null || typeof raw !== 'object') return null
    const ground = cssColor(raw.ground, '')
    const foliage = cssColor(raw.foliage, '')
    const sky = cssColor(raw.sky, '')
    const rock = cssColor(raw.rock, '')
    const fog = cssColor(raw.fog, '')
    if (ground.length === 0 || foliage.length === 0 || sky.length === 0 || rock.length === 0 || fog.length === 0) return null
    return { ground: ground, foliage: foliage, sky: sky, rock: rock, fog: fog }
}

function sanitizeDressSky(raw) {
    if (raw == null || typeof raw !== 'object') return null
    const top = cssColor(raw.top, '')
    const horizon = cssColor(raw.horizon, '')
    const ground = cssColor(raw.ground, '')
    if (top.length === 0 || horizon.length === 0 || ground.length === 0) return null
    return { top: top, horizon: horizon, ground: ground }
}

function sanitizeDressProps(raw) {
    const source = Array.isArray(raw) ? raw : []
    const props = []
    const seen = {}
    for (let i = 0; i < source.length && props.length < 16; i++) {
        const item = source[i]
        if (item == null || typeof item !== 'object') continue
        if (DRESS_KINDS.indexOf(item.kind) < 0) continue
        const id = String(item.id == null ? '' : item.id).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 16)
        if (id.length === 0 || seen[id] === true) continue
        const color = cssColor(item.color, '')
        const accent = cssColor(item.accent, '')
        if (color.length === 0 || accent.length === 0) continue
        seen[id] = true
        props.push({
            id: id,
            kind: item.kind,
            x: round3(clamp(item.x, -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(item.z, -PLAY_EDGE, PLAY_EDGE, 0)),
            yaw: round3(clamp(item.yaw, -6.3, 6.3, 0)),
            scale: round3(clamp(item.scale, 0.6, 1.8, 1)),
            collide: round3(clamp(item.collide, 0.2, 3, 0.8)),
            color: color,
            accent: accent,
        })
    }
    return props
}

function seededWorld(idea) {
    // Loaded lazily so this file and worldgen.js can share sanitizeWorld.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('./worldgen').generateWorld(idea)
}

function acceptGenerated(raw, seed) {
    if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
        return { world: seededWorld(seed), fallback: true, reason: 'invalid-json' }
    }
    const useful = raw.name != null || raw.biome != null || raw.enemies != null
        || raw.items != null || raw.equipables != null || raw.npcs != null
    if (!useful) return { world: seededWorld(seed), fallback: true, reason: 'empty' }
    return { world: sanitizeWorld(raw), fallback: false, reason: '' }
}

function round3(value) {
    return Math.round(value * 1000) / 1000
}

function buildWorldChatRequest(idea) {
    return {
        model: 'grok-4.7',
        reasoning_effort: 'low',
        temperature: 0.7,
        max_tokens: 2200,
        messages: [
            { role: 'system', content: WORLD_PROMPT },
            { role: 'user', content: 'World:\n' + idea },
        ],
        response_format: {
            type: 'json_schema',
            json_schema: {
                name: 'splash_world',
                strict: true,
                schema: WORLD_SCHEMA,
            },
        },
    }
}

const LAYER_ACCESSORIES = ['none', 'hat', 'cape', 'horns', 'halo', 'scarf', 'pack']

const WORLD_LAYER_SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['schemaVersion', 'npcs', 'quests', 'palette'],
    properties: {
        schemaVersion: { type: 'integer', enum: [2] },
        name: { type: 'string', maxLength: MAX_NAME },
        palette: colorGroup(['low', 'high', 'rock', 'fog']),
        npcs: {
            type: 'array',
            maxItems: 8,
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['id', 'name', 'role', 'tint', 'accessory', 'lines', 'barks'],
                properties: {
                    id: { type: 'string', maxLength: 24 },
                    name: { type: 'string', maxLength: 18 },
                    role: { type: 'string', maxLength: 28 },
                    tint: { type: 'string', maxLength: 16 },
                    accessory: { type: 'string', enum: LAYER_ACCESSORIES },
                    lines: {
                        type: 'array',
                        maxItems: 3,
                        items: { type: 'string', maxLength: 80 },
                    },
                    barks: {
                        type: 'array',
                        maxItems: 2,
                        items: { type: 'string', maxLength: 80 },
                    },
                },
            },
        },
        landmarks: {
            type: 'array',
            maxItems: 6,
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['id', 'name'],
                properties: {
                    id: { type: 'string', maxLength: 16 },
                    name: { type: 'string', maxLength: 20 },
                },
            },
        },
        items: {
            type: 'array',
            maxItems: 16,
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['id', 'name'],
                properties: {
                    id: { type: 'string', maxLength: 16 },
                    name: { type: 'string', maxLength: 18 },
                },
            },
        },
        quests: {
            type: 'array',
            maxItems: 3,
            items: {
                type: 'object',
                additionalProperties: false,
                required: ['id', 'title', 'summary', 'type', 'giver', 'turnIn', 'objectives'],
                properties: {
                    id: { type: 'string', maxLength: 24 },
                    title: { type: 'string', maxLength: 40 },
                    summary: { type: 'string', maxLength: 160 },
                    type: { type: 'string', maxLength: 16 },
                    giver: { type: 'string', maxLength: 24 },
                    turnIn: { type: 'string', maxLength: 24 },
                    template: { type: 'string', maxLength: 24 },
                    objectives: {
                        type: 'array',
                        maxItems: 4,
                        items: {
                            type: 'object',
                            additionalProperties: false,
                            required: ['id', 'text', 'kind'],
                            properties: {
                                id: { type: 'string', maxLength: 16 },
                                text: { type: 'string', maxLength: 80 },
                                kind: { type: 'string', maxLength: 16 },
                                item: { type: 'string', maxLength: 16 },
                                n: { type: 'integer', minimum: 1, maximum: 8 },
                                npc: { type: 'string', maxLength: 24 },
                                landmark: { type: 'string', maxLength: 16 },
                            },
                        },
                    },
                },
            },
        },
    },
}

const WORLD_LAYER_PROMPT = [
    'You add names, talk, and small jobs on top of a world that is already built.',
    'schemaVersion is 2.',
    'Use only the npc ids, landmark ids, and item ids listed in the skeleton.',
    'Do not invent new people, places, or items. Do not move anyone.',
    'Each npc keeps the same id. Give a short friendly name, a role, a hex tint, and an accessory.',
    'accessory is none, hat, cape, horns, halo, scarf, or pack.',
    'lines are one to three short spoken sentences. barks are one or two short greetings.',
    'palette colors are hex, like #4e9a3c.',
    'landmarks and items may rename the listed ids. Keep names short.',
    'quests are 1 or 2 small peaceful jobs. giver and turnIn are npc ids from the skeleton.',
    'objective.kind is has, gave, talked, reach, gems, or equip.',
    'item, npc, and landmark on an objective must be ids from the skeleton.',
    'Keep every line kind. No fighting, no fear, no romance, no secrets.',
    'No code, no URLs.',
].join(' ')

function skeletonOf(raw) {
    const source = raw && typeof raw === 'object' ? raw : {}
    const biome = oneOf(BIOMES, source.biome, 'meadow')
    function ids(list, max, cap) {
        const sourceList = Array.isArray(list) ? list : []
        const out = []
        const seen = {}
        for (let i = 0; i < sourceList.length && out.length < cap; i++) {
            const id = sanitizeSlug(sourceList[i], max, '')
            if (id.length === 0 || seen[id] === true) continue
            seen[id] = true
            out.push(id)
        }
        return out
    }
    const archetypes = []
    const rawArch = Array.isArray(source.archetypes) ? source.archetypes : []
    for (let i = 0; i < rawArch.length && archetypes.length < 8; i++) {
        const value = typeof rawArch[i] === 'string' ? rawArch[i] : ''
        if (value.length === 0) continue
        archetypes.push(value.slice(0, 16))
    }
    return {
        biome: biome,
        landmarkIds: ids(source.landmarkIds, 16, 6),
        npcIds: ids(source.npcIds, 24, 8),
        archetypes: archetypes,
        itemIds: ids(source.itemIds, 16, 24),
    }
}

function buildWorldLayerRequest(idea, skeleton) {
    const bones = skeletonOf(skeleton)
    return {
        model: 'grok-4.7',
        reasoning_effort: 'low',
        temperature: 0.7,
        max_tokens: 4000,
        messages: [
            { role: 'system', content: WORLD_LAYER_PROMPT },
            {
                role: 'user',
                content: 'Idea:\n' + String(idea || '') + '\nSkeleton:\n' + JSON.stringify(bones),
            },
        ],
        response_format: {
            type: 'json_schema',
            json_schema: {
                name: 'splash_world_layer',
                strict: true,
                schema: WORLD_LAYER_SCHEMA,
            },
        },
    }
}

function practiceTemplate(biome) {
    if (biome === 'desert') return dunes()
    if (biome === 'beach') return beach()
    if (biome === 'volcanic') return ember()
    if (biome === 'snow') return frost()
    if (biome === 'swamp') return swamp()
    return meadow()
}

function meadow() {
    return {
        name: 'Meadow',
        biome: 'meadow',
        palette: { low: '#4e9a3c', high: '#8bc85a', rock: '#c6ae74', fog: '#d7eefc' },
        sky: { top: '#6eb6f5', horizon: '#e7f6ff', ground: '#d5e7b0' },
        hills: 0.35,
        props: [
            prop('CommonTree_1', 8, 1),
            prop('CommonTree_5', 6, 0.95),
            prop('Rock_Medium_1', 6, 0.9),
            prop('Flower_4_Single', 10, 1),
            prop('Grass_Common_Short', 16, 1),
        ],
        player: { model: 'character', tint: 'keep', scale: 1, accessory: 'none' },
        weapon: { type: 'sword', damage: 12, range: 2.1, color: '#d7dde6' },
        enemies: [
            {
                name: 'Lina',
                count: 1,
                health: 22,
                speed: 1.5,
                behavior: 'chase',
                model: 'character',
                tint: '#6ea2e0',
                scale: 1,
                damage: 5,
                temperament: 'calm',
                group: 'lina',
                dialogue: ['The meadow is quiet. Nobody here swings first.'],
                loot: '',
                x: -1.15,
                z: -1.6,
            },
            {
                name: 'Bram',
                count: 1,
                health: 18,
                speed: 1.6,
                behavior: 'chase',
                model: 'procedural',
                tint: '#d08a4a',
                scale: 1,
                damage: 6,
                temperament: 'loyal',
                group: 'grove',
                dialogue: ['We keep to the grove unless someone starts a fight.'],
                loot: 'leaf-cap',
            },
            {
                name: 'Nia',
                count: 1,
                health: 18,
                speed: 1.4,
                behavior: 'chase',
                model: 'procedural',
                tint: '#7dba6a',
                scale: 1,
                damage: 5,
                temperament: 'loyal',
                group: 'grove',
                dialogue: ['I stand with Bram.'],
                loot: '',
            },
            {
                name: 'Pip',
                count: 1,
                health: 14,
                speed: 1.4,
                behavior: 'chase',
                model: 'procedural',
                tint: '#c47ad4',
                scale: 0.9,
                damage: 4,
                temperament: 'wary',
                group: 'pip',
                dialogue: ['I watch the path. I do not strike first.'],
                loot: '',
            },
            {
                name: 'Tess',
                count: 1,
                health: 16,
                speed: 1.3,
                behavior: 'chase',
                model: 'procedural',
                tint: '#e6b15a',
                scale: 1,
                damage: 4,
                temperament: 'calm',
                group: 'tess',
                dialogue: ['I trade fair near the well.'],
                loot: '',
                x: 5.4,
                z: -3.2,
            },
        ],
        items: [
            { id: 'berry', name: 'Berry', stack: 8, hp: 12 },
        ],
        equipables: [
            { id: 'meadow-blade', name: 'Meadow blade', slot: 'weapon', attack: 4, defense: 0, speed: 0, hp: 0 },
            { id: 'leaf-cap', name: 'Leaf cap', slot: 'head', attack: 0, defense: 3, speed: 0, hp: 0 },
            { id: 'runner-band', name: 'Runner band', slot: 'accessory', attack: 0, defense: 0, speed: 2, hp: 0 },
        ],
        pickups: [
            { item: 'meadow-blade', x: -0.67, z: -0.94 },
            { item: 'leaf-cap', x: 3.2, z: 2.4 },
            { item: 'berry', x: 3.5, z: -2.2 },
            { item: 'berry', x: 4.1, z: -1.6 },
            { item: 'berry', x: 2.8, z: -2.8 },
            { item: 'runner-band', x: 7.1, z: 0.9 },
        ],
    }
}

function dunes() {
    return {
        name: 'Dunes',
        biome: 'desert',
        palette: { low: '#c4a15a', high: '#e6c98a', rock: '#a87848', fog: '#f3ddb0' },
        sky: { top: '#6aa7e8', horizon: '#ffe6b0', ground: '#e7c98a' },
        hills: 0.55,
        props: [
            prop('Rock_Medium_1', 9, 1.05),
            prop('Rock_Medium_3', 7, 0.9),
            prop('CommonTree_5', 4, 0.8),
            prop('Grass_Common_Short', 8, 0.7),
        ],
        player: { model: 'character', tint: '#e6b15a', scale: 1, accessory: 'hat' },
        weapon: { type: 'staff', damage: 14, range: 2.4, color: '#8a5a32' },
        enemies: [
            {
                name: 'Scarab',
                count: 3,
                health: 16,
                speed: 2.1,
                behavior: 'chase',
                model: 'procedural',
                tint: '#c47a2a',
                scale: 0.9,
                damage: 7,
                temperament: 'calm',
                group: 'scarab',
                dialogue: ['The dunes stay quiet until you strike.'],
                loot: '',
            },
            {
                name: 'Spitter',
                count: 2,
                health: 14,
                speed: 1.3,
                behavior: 'ranged',
                model: 'procedural',
                tint: '#6a8f3a',
                scale: 1,
                damage: 5,
                temperament: 'wary',
                group: 'spitter',
                dialogue: ['I only spit if you swing first.'],
                loot: '',
            },
        ],
        items: [
            { id: 'date', name: 'Date', stack: 6, hp: 8 },
        ],
        equipables: [
            { id: 'sun-hat', name: 'Sun hat', slot: 'head', attack: 0, defense: 2, speed: 0, hp: 0 },
        ],
        pickups: [
            { item: 'sun-hat', x: -0.8, z: -1.1 },
            { item: 'date', x: 2.4, z: 3 },
        ],
    }
}

function frost() {
    return {
        name: 'Frost',
        biome: 'snow',
        palette: { low: '#d5e4ef', high: '#f4fbff', rock: '#9eb0c2', fog: '#e7f2fb' },
        sky: { top: '#8eb7e6', horizon: '#f7fbff', ground: '#d5e2ee' },
        hills: 0.42,
        props: [
            prop('CommonTree_1', 7, 1.05),
            prop('CommonTree_5', 5, 0.9),
            prop('Rock_Medium_1', 6, 0.85),
            prop('Clover_1', 8, 0.65),
        ],
        player: { model: 'character', tint: '#dfeaf5', scale: 1, accessory: 'cape' },
        weapon: { type: 'bow', damage: 9, range: 11, color: '#f2f6fb' },
        enemies: [
            {
                name: 'Wolf',
                count: 2,
                health: 28,
                speed: 2.6,
                behavior: 'chase',
                model: 'character',
                tint: '#6f8eae',
                scale: 1.05,
                damage: 8,
                temperament: 'pack',
                group: 'wolf',
                dialogue: ['The snow is quiet. Do not swing.'],
                loot: '',
            },
        ],
        items: [
            { id: 'broth', name: 'Broth', stack: 4, hp: 14 },
        ],
        equipables: [
            { id: 'fur-hood', name: 'Fur hood', slot: 'head', attack: 0, defense: 3, speed: 0, hp: 0 },
        ],
        pickups: [
            { item: 'fur-hood', x: -0.7, z: -1 },
            { item: 'broth', x: 2.2, z: 2.6 },
        ],
    }
}

function beach() {
    return {
        name: 'Beach',
        biome: 'beach',
        palette: { low: '#d8c48a', high: '#efe0b0', rock: '#8aa0a4', fog: '#d4eef2' },
        sky: { top: '#6eb8e8', horizon: '#e8f6f4', ground: '#d8c48a' },
        hills: 0.18,
        props: [
            prop('Rock_Medium_1', 7, 0.95),
            prop('Rock_Medium_3', 6, 0.85),
            prop('CommonTree_5', 5, 0.9),
            prop('Grass_Common_Short', 10, 0.75),
        ],
        player: { model: 'character', tint: '#e6c98a', scale: 1, accessory: 'hat' },
        weapon: { type: 'staff', damage: 11, range: 2.3, color: '#c4a15a' },
        enemies: [
            {
                name: 'Coral',
                count: 1,
                health: 20,
                speed: 1.5,
                behavior: 'chase',
                model: 'character',
                tint: '#3aa8b8',
                scale: 1,
                damage: 5,
                temperament: 'calm',
                group: 'shore',
                dialogue: ['The tide is kind. Nobody here swings first.'],
                loot: '',
                x: -1.15,
                z: -1.6,
            },
            {
                name: 'Tide',
                count: 1,
                health: 18,
                speed: 1.6,
                behavior: 'chase',
                model: 'character',
                tint: '#e08a4a',
                scale: 1,
                damage: 6,
                temperament: 'loyal',
                group: 'cove',
                dialogue: ['We keep to the cove unless someone starts a fight.'],
                loot: '',
            },
            {
                name: 'Pearl',
                count: 1,
                health: 16,
                speed: 1.4,
                behavior: 'chase',
                model: 'character',
                tint: '#d46ad4',
                scale: 0.95,
                damage: 4,
                temperament: 'wary',
                group: 'pearl',
                dialogue: ['I watch the shells. I do not strike first.'],
                loot: '',
            },
            {
                name: 'Kai',
                count: 1,
                health: 16,
                speed: 1.3,
                behavior: 'chase',
                model: 'character',
                tint: '#6ea2e0',
                scale: 1,
                damage: 4,
                temperament: 'calm',
                group: 'kai',
                dialogue: ['I trade fair beside the dock.'],
                loot: '',
                x: 5.4,
                z: -3.2,
            },
        ],
        items: [
            { id: 'coconut', name: 'Coconut', stack: 6, hp: 10 },
        ],
        equipables: [
            { id: 'shell-cap', name: 'Shell cap', slot: 'head', attack: 0, defense: 2, speed: 0, hp: 0 },
            { id: 'tide-blade', name: 'Tide blade', slot: 'weapon', attack: 3, defense: 0, speed: 0, hp: 0 },
        ],
        pickups: [
            { item: 'tide-blade', x: -0.7, z: -1 },
            { item: 'shell-cap', x: 3.1, z: 2.2 },
            { item: 'coconut', x: 2.6, z: -2.1 },
        ],
    }
}

function ember() {
    return {
        name: 'Ember',
        biome: 'volcanic',
        palette: { low: '#5a3a32', high: '#8a4a32', rock: '#3a2a28', fog: '#c46a48' },
        sky: { top: '#6a3a48', horizon: '#e08a58', ground: '#5a3a32' },
        hills: 0.48,
        props: [
            prop('Rock_Medium_1', 10, 1.1),
            prop('Rock_Medium_3', 8, 0.95),
            prop('CommonTree_5', 3, 0.75),
            prop('Grass_Common_Short', 6, 0.65),
        ],
        player: { model: 'character', tint: '#c46a48', scale: 1, accessory: 'cape' },
        weapon: { type: 'sword', damage: 13, range: 2.2, color: '#e08a58' },
        enemies: [
            {
                name: 'Ember',
                count: 1,
                health: 22,
                speed: 1.5,
                behavior: 'chase',
                model: 'character',
                tint: '#e06a3a',
                scale: 1,
                damage: 6,
                temperament: 'calm',
                group: 'hearth',
                dialogue: ['The ash is quiet. Nobody here swings first.'],
                loot: '',
                x: -1.15,
                z: -1.6,
            },
            {
                name: 'Flint',
                count: 1,
                health: 20,
                speed: 1.6,
                behavior: 'chase',
                model: 'character',
                tint: '#6a8eae',
                scale: 1.05,
                damage: 7,
                temperament: 'loyal',
                group: 'ridge',
                dialogue: ['We keep to the ridge unless someone starts a fight.'],
                loot: '',
            },
            {
                name: 'Soot',
                count: 1,
                health: 16,
                speed: 1.4,
                behavior: 'chase',
                model: 'character',
                tint: '#8a6bb5',
                scale: 0.95,
                damage: 5,
                temperament: 'wary',
                group: 'soot',
                dialogue: ['I watch the vents. I do not strike first.'],
                loot: '',
            },
            {
                name: 'Hearth',
                count: 1,
                health: 18,
                speed: 1.3,
                behavior: 'chase',
                model: 'character',
                tint: '#e6b15a',
                scale: 1,
                damage: 4,
                temperament: 'calm',
                group: 'hearth',
                dialogue: ['I trade fair beside the warm stones.'],
                loot: '',
                x: 5.4,
                z: -3.2,
            },
        ],
        items: [
            { id: 'roast', name: 'Roast', stack: 4, hp: 14 },
        ],
        equipables: [
            { id: 'cinder-hood', name: 'Cinder hood', slot: 'head', attack: 0, defense: 3, speed: 0, hp: 0 },
            { id: 'ember-blade', name: 'Ember blade', slot: 'weapon', attack: 4, defense: 0, speed: 0, hp: 0 },
        ],
        pickups: [
            { item: 'ember-blade', x: -0.7, z: -1 },
            { item: 'cinder-hood', x: 3.1, z: 2.2 },
            { item: 'roast', x: 2.6, z: -2.1 },
        ],
    }
}

function swamp() {
    return {
        name: 'Swamp',
        biome: 'swamp',
        palette: { low: '#3e6a38', high: '#6e8f45', rock: '#6d6248', fog: '#c9d5b0' },
        sky: { top: '#8aa37a', horizon: '#e4efc8', ground: '#9aaa78' },
        hills: 0.22,
        props: [
            prop('CommonTree_5', 8, 1.1),
            prop('Rock_Medium_3', 5, 0.8),
            prop('Clover_1', 12, 1),
            prop('Grass_Common_Short', 12, 1.1),
        ],
        player: { model: 'character', tint: '#6a8f4a', scale: 1, accessory: 'none' },
        weapon: { type: 'blaster', damage: 8, range: 9, color: '#d2f26a' },
        enemies: [
            {
                name: 'Lurker',
                count: 3,
                health: 22,
                speed: 1.4,
                behavior: 'chase',
                model: 'procedural',
                tint: '#3f6b32',
                scale: 1.15,
                damage: 7,
                temperament: 'wary',
                group: 'lurker',
                dialogue: ['The marsh is still. I will not bite first.'],
                loot: '',
            },
        ],
        items: [
            { id: 'reed', name: 'Reed chew', stack: 6, hp: 8 },
        ],
        equipables: [
            { id: 'mud-cloak', name: 'Mud cloak', slot: 'body', attack: 0, defense: 2, speed: 0, hp: 4 },
        ],
        pickups: [
            { item: 'mud-cloak', x: -0.9, z: -1.2 },
        ],
    }
}

function practiceWorlds() {
    return [sanitizeWorld(clone(meadow())), sanitizeWorld(clone(dunes())), sanitizeWorld(clone(frost()))]
}

function practiceWorldFor(idea) {
    const text = String(idea || '').toLowerCase()
    if (/snow|ice|frost|winter|frozen|tundra/.test(text)) return sanitizeWorld(clone(frost()))
    // Beach and Ember use explicit keywords. Unmatched ideas still hash onto
    // the original three worlds so existing seeds and landmarks stay put.
    if (/ember|volcanic|volcano|lava/.test(text)) return sanitizeWorld(clone(ember()))
    if (/beach|shore|seaside|sandbar/.test(text)) return sanitizeWorld(clone(beach()))
    if (/desert|dune|sand|cactus|arid|island|ash/.test(text)) return sanitizeWorld(clone(dunes()))
    if (/swamp|bog|marsh|murk/.test(text)) return sanitizeWorld(clone(swamp()))
    if (/meadow|forest|grass|wood|garden|practice/.test(text) || text.trim().length === 0) return sanitizeWorld(clone(meadow()))
    const worlds = [meadow(), dunes(), frost()]
    return sanitizeWorld(clone(worlds[hashString(text) % worlds.length]))
}

function clone(value) {
    return JSON.parse(JSON.stringify(value))
}

function placementSeed(spec) {
    const parts = [spec.name, spec.biome, String(spec.hills)]
    for (let i = 0; i < spec.props.length; i++) {
        const propItem = spec.props[i]
        parts.push(propItem.asset + ':' + propItem.count + ':' + propItem.scale)
    }
    return hashString(parts.join('|'))
}

function tooClose(circles, x, z, gap) {
    for (let i = 0; i < circles.length; i++) {
        const circle = circles[i]
        const dx = x - circle.x
        const dz = z - circle.z
        const reach = gap + circle.r * 0.35
        if (dx * dx + dz * dz < reach * reach) return true
    }
    return false
}

function waterRadius(mark) {
    const r = mark != null && typeof mark.r === 'number' && Number.isFinite(mark.r) ? mark.r : 2.2
    return Math.max(1.5, r)
}

function nearLandmark(x, z, landmarks) {
    if (!Array.isArray(landmarks)) return false
    for (let i = 0; i < landmarks.length; i++) {
        const mark = landmarks[i]
        const dx = x - mark.x
        const dz = z - mark.z
        const water = mark.kind === 'pond' || mark.kind === 'dock'
        const reach = water ? waterRadius(mark) + 1.15 : 2
        if (dx * dx + dz * dz < reach * reach) return true
    }
    return false
}

function occupyLandmark(mark) {
    const water = mark.kind === 'pond' || mark.kind === 'dock'
    if (!water) return { x: mark.x, z: mark.z, r: 2 / 0.35 }
    // tooClose reach is gap + r * 0.35, so this keeps props outside the pond rim.
    return { x: mark.x, z: mark.z, r: (waterRadius(mark) + 1.15) / 0.35 }
}

function distToSegment(px, pz, ax, az, bx, bz) {
    const dx = bx - ax
    const dz = bz - az
    const len2 = dx * dx + dz * dz
    let t = len2 < 1e-8 ? 0 : ((px - ax) * dx + (pz - az) * dz) / len2
    if (t < 0) t = 0
    else if (t > 1) t = 1
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t))
}

function nearPath(x, z, paths, pad) {
    if (!Array.isArray(paths)) return false
    const need = pad == null ? 3.1 : pad
    for (let i = 0; i < paths.length; i++) {
        const points = paths[i] && Array.isArray(paths[i].points) ? paths[i].points : []
        for (let p = 1; p < points.length; p++) {
            if (distToSegment(x, z, points[p - 1].x, points[p - 1].z, points[p].x, points[p].z) < need) return true
        }
    }
    return false
}

function inSightCone(x, z) {
    const along = x * (-Math.sin(0.62)) + z * (-Math.cos(0.62))
    const lat = x * Math.cos(0.62) + z * (-Math.sin(0.62))
    if (along < 12 || along > 28) return along > 1.5 && along < 34 && Math.abs(lat) < 5.4
    const half = Math.tan(16 * Math.PI / 180) * Math.max(along, 12)
    return Math.abs(lat) < Math.max(4.2, half + 1.2)
}

function groveCenters(world, rand) {
    const centers = []
    const marks = Array.isArray(world.landmarks) ? world.landmarks : []
    for (let i = 0; i < marks.length; i++) {
        if (marks[i].kind !== 'grove' && marks[i].kind !== 'shrine') continue
        centers.push({ x: marks[i].x, z: marks[i].z })
    }
    let guard = 0
    while (centers.length < 7 && guard < 40) {
        guard += 1
        const ang = rand() * Math.PI * 2
        const radius = 22 + rand() * 88
        const x = Math.cos(ang) * radius
        const z = Math.sin(ang) * radius
        if (inSightCone(x, z)) continue
        centers.push({ x: x, z: z })
    }
    return centers
}

function buildPlacements(spec) {
    const world = sanitizeWorld(spec)
    const rand = mulberry32(placementSeed(world) || 1)
    const occupied = [{ x: 0, z: 0, r: 8.5 }]
    const landmarks = Array.isArray(world.landmarks) ? world.landmarks : []
    const paths = Array.isArray(world.paths) ? world.paths : (Array.isArray(spec.paths) ? spec.paths : [])
    for (let i = 0; i < landmarks.length; i++) {
        // tooClose reach is gap + r * 0.35, so this circle keeps every prop at least 2 m out.
        occupied.push(occupyLandmark(landmarks[i]))
    }
    const out = []
    const groups = world.props.map(function (item) {
        return { asset: item.asset, scale: item.scale, left: item.count }
    })
    const groves = groveCenters(world, rand)
    for (let h = 0; h < HEROES.length; h++) {
        const hero = HEROES[h]
        let group = null
        for (let g = 0; g < groups.length; g++) {
            if (groups[g].left > 0 && hero.re.test(groups[g].asset)) {
                group = groups[g]
                break
            }
        }
        if (group == null) continue
        if (nearLandmark(hero.x, hero.z, landmarks)) continue
        if (inSightCone(hero.x, hero.z) && /Tree|Rock/.test(group.asset)) continue
        group.left -= 1
        out.push({ asset: group.asset, x: round3(hero.x), z: round3(hero.z), yaw: round3(hero.yaw), scale: group.scale })
        occupied.push({ x: hero.x, z: hero.z, r: ASSET_INFO[group.asset].gap })
    }
    for (let g = 0; g < groups.length; g++) {
        const group = groups[g]
        const info = ASSET_INFO[group.asset]
        const woody = /Tree|Rock/.test(group.asset)
        let guard = 0
        while (group.left > 0 && guard < group.left * 70) {
            guard += 1
            let x
            let z
            if (woody && groves.length > 0 && rand() < 0.72) {
                const grove = groves[Math.floor(rand() * groves.length)]
                const ang = rand() * Math.PI * 2
                const radius = 2.4 + rand() * 7.5
                x = grove.x + Math.cos(ang) * radius
                z = grove.z + Math.sin(ang) * radius
            } else {
                const ang = rand() * Math.PI * 2
                const radius = info.minR + Math.sqrt(rand()) * (info.maxR - info.minR)
                x = Math.cos(ang) * radius
                z = Math.sin(ang) * radius
            }
            if (Math.hypot(x, z) > PLAY_RADIUS - 3) continue
            if (woody && Math.hypot(x, z) < 12) continue
            if (tooClose(occupied, x, z, info.gap)) continue
            if (nearLandmark(x, z, landmarks) && /Tree/.test(group.asset)) continue
            if (nearPath(x, z, paths, woody ? 3.4 : 2.2)) continue
            if (inSightCone(x, z) && woody) continue
            const scale = round3(group.scale * (1 + (rand() - 0.5) * 0.28))
            group.left -= 1
            out.push({
                asset: group.asset,
                x: round3(x),
                z: round3(z),
                yaw: round3(rand() * Math.PI * 2),
                scale: Math.min(1.8, Math.max(0.35, scale)),
            })
            occupied.push({ x, z, r: info.gap })
        }
    }
    return out
}

function sanitizePlacements(raw, spec) {
    if (!Array.isArray(raw)) return buildPlacements(spec)
    const out = []
    for (let i = 0; i < raw.length && out.length < MAX_PROP_INSTANCES; i++) {
        const item = raw[i]
        if (item == null || typeof item !== 'object') continue
        if (PROP_ASSETS.indexOf(item.asset) < 0) continue
        out.push({
            asset: item.asset,
            x: round3(clamp(item.x, -PLAY_EDGE, PLAY_EDGE, 0)),
            z: round3(clamp(item.z, -PLAY_EDGE, PLAY_EDGE, 0)),
            yaw: round3(clamp(item.yaw, -7, 7, 0)),
            scale: round3(clamp(item.scale, 0.35, 1.8, 1)),
        })
    }
    return out.length > 0 ? out : buildPlacements(spec)
}

function parseHex(color) {
    const text = cssColor(color, '#888888')
    const hex = text === 'keep' ? '#888888' : text
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
    ]
}

function mixByte(a, b, t) {
    return Math.max(0, Math.min(255, Math.round(a + (b - a) * t)))
}

function buildGrassPixels(palette, seed) {
    const size = TEXTURE_SIZE
    const pixels = new Uint8Array(size * size * 4)
    const low = parseHex(palette && palette.low)
    const high = parseHex(palette && palette.high)
    const rand = mulberry32((seed || 1) >>> 0)
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const n = rand()
            const i = (y * size + x) * 4
            pixels[i] = mixByte(low[0], high[0], n)
            pixels[i + 1] = mixByte(low[1], high[1], n)
            pixels[i + 2] = mixByte(low[2], high[2], n)
            pixels[i + 3] = 255
        }
    }
    for (let blade = 0; blade < 700; blade++) {
        const x = (rand() * size) | 0
        const y = (rand() * size) | 0
        const dark = rand() > 0.45
        const color = dark
            ? [mixByte(low[0], 0, 0.25), mixByte(low[1], 0, 0.25), mixByte(low[2], 0, 0.25)]
            : [mixByte(high[0], 255, 0.25), mixByte(high[1], 255, 0.25), mixByte(high[2], 255, 0.25)]
        const len = 3 + ((rand() * 6) | 0)
        const drift = rand() > 0.5 ? 1 : -1
        for (let k = 0; k < len; k++) {
            const xx = (x + drift * (k > 2 ? 1 : 0) + size) % size
            const yy = (y - k + size) % size
            const i = (yy * size + xx) * 4
            pixels[i] = color[0]
            pixels[i + 1] = color[1]
            pixels[i + 2] = color[2]
        }
    }
    return pixels
}

function textureSeed(spec) {
    const world = sanitizeWorld(spec)
    return hashString(JSON.stringify(world.palette) + '|' + world.biome) || 1
}

module.exports = {
    TEXTURE_SIZE,
    MAX_ENEMIES,
    PROP_ASSETS,
    ASSET_INFO,
    WORLD_SCHEMA,
    WORLD_PROMPT,
    WORLD_LAYER_SCHEMA,
    WORLD_LAYER_PROMPT,
    hashString,
    sanitizeWorld,
    buildWorldChatRequest,
    buildWorldLayerRequest,
    skeletonOf,
    practiceWorlds,
    practiceWorldFor,
    seededWorld,
    acceptGenerated,
    buildPlacements,
    sanitizePlacements,
    buildGrassPixels,
    textureSeed,
    PLAY_RADIUS,
}
