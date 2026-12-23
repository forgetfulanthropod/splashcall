/**
 * Open World quests. Pure rules: schema, objective checks, progress,
 * validation, and the offline templates. No rendering and no network.
 */

const { PLAY_RADIUS } = require('./constants')

const QUEST_TYPES = ['fetch', 'deliver', 'find', 'escort', 'gather-gems', 'talk-to', 'tutorial']
const QUEST_STATES = ['locked', 'available', 'active', 'ready', 'completed', 'failed', 'abandoned']
const TEMPLATES = [
    'gather_for_friend',
    'letter_run',
    'lost_thing',
    'walk_me_home',
    'shiny_count',
    'say_hello',
    'make_amends',
]
const REACH_METERS = 2.6
const ESCORT_NEAR = 4.2
const TITLE_MAX = 40
const SUMMARY_MAX = 160
const TEXT_MAX = 80
const REWARD_GEMS_MAX = 30
const REWARD_ITEMS_MAX = 2
const AFFINITY_MAX = 25
const GEM_BUDGET = 0.6

const VARIANTS = {
    gather_for_friend: [
        { title: 'A handful for a friend', summary: 'Gather a few bites and bring them to a friend.' },
        { title: 'Share the harvest', summary: 'Pick up food from the grass and share it kindly.' },
        { title: 'A small kindness', summary: 'Someone is hungry. Bring them a little food.' },
    ],
    letter_run: [
        { title: 'A short letter', summary: 'Carry a sealed note across the field.' },
        { title: 'Paper on the path', summary: 'Take this letter to the person named on it.' },
        { title: 'Word from the grove', summary: 'A friend asked you to deliver a quiet note.' },
    ],
    lost_thing: [
        { title: 'Lost and found', summary: 'Walk to the landmark and bring back what was lost.' },
        { title: 'By the old stone', summary: 'Something small is waiting at a nearby landmark.' },
        { title: 'A missing keepsake', summary: 'Find the keepsake and return it to its owner.' },
    ],
    walk_me_home: [
        { title: 'Walk me home', summary: 'Stay close and walk a friend back to their landmark.' },
        { title: 'The path together', summary: 'Keep pace until you both reach home.' },
        { title: 'Home before dusk', summary: 'Walk with them. The way is short if you stay near.' },
    ],
    shiny_count: [
        { title: 'Five bright stones', summary: 'Gather five gems that shine near a landmark.' },
        { title: 'A pocket of light', summary: 'Collect the bonus gems scattered by the landmark.' },
        { title: 'Count the sparkle', summary: 'Find five gems since you took this job.' },
    ],
    say_hello: [
        { title: 'Say hello around', summary: 'Greet two neighbors, then come back and say so.' },
        { title: 'A kind circuit', summary: 'Talk to two people, then return to the one who asked.' },
        { title: 'Pass a hello', summary: 'Carry a greeting from one friend to another.' },
    ],
    make_amends: [
        { title: 'Make amends', summary: 'Offer a liked gift, then talk, and let the grudge rest.' },
        { title: 'A softer word', summary: 'Bring something they like, then speak kindly.' },
        { title: 'Clear the air', summary: 'A gift and a hello can mend a wary mood.' },
    ],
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
    return value.toLowerCase().replace(/[^a-z0-9-]+/g, '').slice(0, 24)
}

function copy(value) {
    return JSON.parse(JSON.stringify(value))
}

function listOf(value) {
    return Array.isArray(value) ? value : []
}

function npcList(world) {
    if (world == null) return []
    if (Array.isArray(world.npcs) && world.npcs.length > 0) return world.npcs
    return listOf(world.enemies).map(function (enemy, index) {
        return {
            id: enemy.npcId || ('npc-' + index),
            name: enemy.name,
            home: '',
            likes: [],
            temperament: enemy.temperament,
            x: enemy.x,
            z: enemy.z,
        }
    })
}

function npcById(world, id) {
    const list = npcList(world)
    for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === id) return list[i]
    }
    return null
}

function landmarkById(world, id) {
    const list = listOf(world && world.landmarks)
    for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === id) return list[i]
    }
    return null
}

function itemIds(world) {
    const ids = {}
    const items = listOf(world && world.items)
    const gear = listOf(world && world.equipables)
    for (let i = 0; i < items.length; i++) if (items[i] && items[i].id) ids[items[i].id] = 'item'
    for (let i = 0; i < gear.length; i++) if (gear[i] && gear[i].id) ids[gear[i].id] = 'equipable'
    return ids
}

function foodIds(world) {
    return listOf(world && world.items).map(function (item) { return item.id }).filter(Boolean)
}

function countBag(bag, id) {
    const stacks = bag && Array.isArray(bag.stacks) ? bag.stacks : []
    let total = 0
    for (let i = 0; i < stacks.length; i++) {
        if (stacks[i] && stacks[i].id === id) total += Math.max(0, Math.round(Number(stacks[i].qty) || 0))
    }
    return total
}

function supplyOf(world, item) {
    let total = 0
    const pickups = listOf(world && world.pickups)
    for (let i = 0; i < pickups.length; i++) {
        if (pickups[i] && pickups[i].item === item) total += 1
    }
    const quests = listOf(world && world.quests)
    for (let q = 0; q < quests.length; q++) {
        const objectives = listOf(quests[q] && quests[q].objectives)
        for (let o = 0; o < objectives.length; o++) {
            const spawn = objectives[o] && objectives[o].spawn
            if (spawn && spawn.item === item) total += Math.max(1, Math.round(Number(spawn.n) || 1))
        }
    }
    return total
}

function gemValue(world) {
    const gems = listOf(world && world.gems)
    let total = 0
    for (let i = 0; i < gems.length; i++) total += Math.max(1, Math.round(Number(gems[i] && gems[i].value) || 1))
    return total
}

function likedItem(world, npc) {
    const foods = foodIds(world)
    const likes = npc && Array.isArray(npc.likes) ? npc.likes : []
    for (let i = 0; i < likes.length; i++) {
        const like = String(likes[i] || '')
        if (like === 'bread' && foods.indexOf('bread') >= 0) return 'bread'
        if ((like === 'flowers' || like === 'quiet') && foods.length > 0) return foods[0]
    }
    return foods[0] || (listOf(world && world.equipables)[0] && listOf(world.equipables)[0].id) || 'berry'
}

function nearestKind(world, unknown, prefer) {
    const ids = itemIds(world)
    if (ids[unknown]) return unknown
    const foods = foodIds(world)
    if (prefer === 'food' && foods.length > 0) return foods[0]
    if (prefer === 'equipable') {
        const gear = listOf(world && world.equipables)
        if (gear.length > 0) return gear[0].id
    }
    if (foods.length > 0) return foods[0]
    const keys = Object.keys(ids)
    return keys.length > 0 ? keys[0] : 'berry'
}

function dist(ax, az, bx, bz) {
    return Math.hypot((Number(ax) || 0) - (Number(bx) || 0), (Number(az) || 0) - (Number(bz) || 0))
}

function talkedCount(snapshot, npcId) {
    const log = listOf(snapshot && snapshot.talkLog)
    let n = 0
    for (let i = 0; i < log.length; i++) {
        const row = log[i]
        if (row === npcId || (row && row.npcId === npcId)) n += 1
    }
    return n
}

function gaveCount(snapshot, npcId, itemId) {
    const log = listOf(snapshot && snapshot.giveLog)
    let n = 0
    for (let i = 0; i < log.length; i++) {
        const row = log[i]
        if (row == null) continue
        if (row.npcId === npcId && row.itemId === itemId) n += Math.max(0, Math.round(Number(row.n) || 0))
    }
    return n
}

function npcPos(snapshot, npcId) {
    const list = listOf(snapshot && snapshot.npcs)
    for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === npcId) return list[i]
    }
    return null
}

function checkObjective(cond, snapshot) {
    const condition = cond && typeof cond === 'object' ? cond : {}
    const snap = snapshot && typeof snapshot === 'object' ? snapshot : {}
    const kind = condition.kind
    if (kind === 'has') {
        const need = Math.max(1, Math.round(Number(condition.n) || 1))
        const have = countBag(snap.bag, condition.item)
        return { done: have >= need, have: have, need: need }
    }
    if (kind === 'gave') {
        const need = Math.max(1, Math.round(Number(condition.n) || 1))
        const have = gaveCount(snap, condition.npc, condition.item)
        return { done: have >= need, have: have, need: need }
    }
    if (kind === 'talked') {
        const have = talkedCount(snap, condition.npc) > 0 ? 1 : 0
        return { done: have >= 1, have: have, need: 1 }
    }
    if (kind === 'reach') {
        const mark = landmarkById({ landmarks: snap.landmarks }, condition.landmark)
        const player = snap.player || { x: 0, z: 0 }
        const radius = mark == null ? REACH_METERS : Math.max(REACH_METERS, Number(mark.r) || REACH_METERS)
        const have = mark != null && dist(player.x, player.z, mark.x, mark.z) <= radius ? 1 : 0
        return { done: have >= 1, have: have, need: 1 }
    }
    if (kind === 'gems') {
        const need = Math.max(1, Math.round(Number(condition.n) || 1))
        const since = snap.gemsSince && typeof snap.gemsSince === 'object' ? snap.gemsSince : {}
        const key = condition.questId || condition.id || ''
        const have = Math.max(0, Math.round(Number(since[key] != null ? since[key] : snap.gemsTaken) || 0))
        return { done: have >= need, have: Math.min(have, need), need: need }
    }
    if (kind === 'escort') {
        const mark = landmarkById({ landmarks: snap.landmarks }, condition.landmark)
        const player = snap.player || { x: 0, z: 0 }
        const npc = npcPos(snap, condition.npc)
        const radius = mark == null ? REACH_METERS : Math.max(REACH_METERS, Number(mark.r) || REACH_METERS)
        const playerThere = mark != null && dist(player.x, player.z, mark.x, mark.z) <= radius
        const npcThere = mark != null && npc != null && dist(npc.x, npc.z, mark.x, mark.z) <= radius + 1.2
        const together = npc != null && dist(player.x, player.z, npc.x, npc.z) <= ESCORT_NEAR
        const done = playerThere && npcThere && together
        return { done: done, have: done ? 1 : 0, need: 1 }
    }
    if (kind === 'equip') {
        const flags = snap.flags && typeof snap.flags === 'object' ? snap.flags : {}
        const loadout = snap.loadout && typeof snap.loadout === 'object' ? snap.loadout : {}
        const worn = flags.equipped === true
            || loadout.head || loadout.body || loadout.weapon || loadout.offhand || loadout.accessory
        return { done: Boolean(worn), have: worn ? 1 : 0, need: 1 }
    }
    if (kind === 'grudgeClear') {
        const rel = snap.relations && snap.relations[condition.npc]
        const clear = rel == null || rel.grudge !== true
        return { done: clear, have: clear ? 1 : 0, need: 1 }
    }
    return { done: false, have: 0, need: 1 }
}

function objectiveCond(objective, questId) {
    const cond = objective && objective.cond && typeof objective.cond === 'object'
        ? Object.assign({}, objective.cond)
        : {}
    if (cond.kind === 'gems' && questId) cond.questId = questId
    return cond
}

function emptyProgress(id, tracked) {
    return {
        id: id,
        state: 'available',
        counters: {},
        tracked: tracked === true,
        gemsAtAccept: 0,
        rewarded: false,
    }
}

function questById(world, id) {
    const list = listOf(world && world.quests)
    for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === id) return list[i]
    }
    return null
}

function progressById(progress, id) {
    const list = Array.isArray(progress) ? progress : []
    for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === id) return list[i]
    }
    return null
}

function prereqsMet(quest, progress) {
    const need = listOf(quest && quest.prerequisites)
    for (let i = 0; i < need.length; i++) {
        const row = progressById(progress, need[i])
        if (row == null || row.state !== 'completed') return false
    }
    return true
}

function evaluateQuest(quest, row, snapshot) {
    const objectives = listOf(quest && quest.objectives)
    const counters = {}
    let ready = objectives.length > 0
    let seenOpen = false
    for (let i = 0; i < objectives.length; i++) {
        const objective = objectives[i]
        const check = checkObjective(objectiveCond(objective, quest.id), snapshot)
        const blocked = quest.ordered === true && seenOpen
        const prev = row && row.counters ? row.counters[objective.id || ('o' + i)] : null
        let done = !blocked && check.done
        if (!done && prev && prev.done && objective.cond && objective.cond.kind !== 'has') done = true
        if (!done && prev && prev.done && objective.cond && objective.cond.kind === 'has') {
            const laterGave = objectives.slice(i + 1).some(function (next) {
                if (!(next.cond && next.cond.kind === 'gave' && next.cond.item === objective.cond.item)) return false
                return checkObjective(objectiveCond(next, quest.id), snapshot).done
            })
            if (laterGave) done = true
        }
        counters[objective.id || ('o' + i)] = { done: done, have: check.have, need: check.need }
        if (!done && objective.optional !== true) {
            ready = false
            seenOpen = true
        } else if (!done) {
            seenOpen = true
        }
    }
    if (!ready) {
        let onlyGive = objectives.length > 0
        for (let i = 0; i < objectives.length; i++) {
            const objective = objectives[i]
            const counter = counters[objective.id || ('o' + i)]
            if (counter && counter.done) continue
            if (!(objective.cond && objective.cond.kind === 'gave')) onlyGive = false
        }
        if (onlyGive) ready = true
    }
    return { counters: counters, ready: ready }
}

function neededItems(quest) {
    const need = {}
    const objectives = listOf(quest && quest.objectives)
    for (let i = 0; i < objectives.length; i++) {
        const cond = objectives[i] && objectives[i].cond
        if (cond && (cond.kind === 'has' || cond.kind === 'gave') && cond.item) {
            need[cond.item] = Math.max(need[cond.item] || 0, Math.round(Number(cond.n) || 1))
        }
    }
    return need
}

function bagHolds(snapshot, need) {
    const ids = Object.keys(need)
    for (let i = 0; i < ids.length; i++) {
        if (countBag(snapshot && snapshot.bag, ids[i]) < need[ids[i]]) return false
    }
    return true
}

function applyRewards(worldState, quest, row) {
    const next = worldState
    if (row.rewarded === true) return next
    const rewards = quest && quest.rewards && typeof quest.rewards === 'object' ? quest.rewards : {}
    const gems = clampInt(rewards.gems, 0, REWARD_GEMS_MAX, 0)
    if (next.wallet == null) next.wallet = { gems: 0, lifetime: 0 }
    next.wallet = {
        gems: Math.max(0, Math.round(Number(next.wallet.gems) || 0) + gems),
        lifetime: Math.max(0, Math.round(Number(next.wallet.lifetime) || 0) + gems),
    }
    const items = listOf(rewards.items).slice(0, REWARD_ITEMS_MAX)
    if (next.bag == null) next.bag = { stacks: [] }
    for (let i = 0; i < items.length; i++) {
        const item = items[i]
        if (item == null || !item.id) continue
        const qty = Math.max(1, Math.round(Number(item.n) || 1))
        let placed = false
        for (let s = 0; s < next.bag.stacks.length; s++) {
            if (next.bag.stacks[s].id === item.id) {
                next.bag.stacks[s].qty += qty
                placed = true
                break
            }
        }
        if (!placed) next.bag.stacks.push({ id: item.id, qty: qty })
    }
    const affinity = listOf(rewards.affinity)
    if (next.relations == null) next.relations = {}
    for (let i = 0; i < affinity.length; i++) {
        const rowAff = affinity[i]
        if (rowAff == null || !rowAff.npc) continue
        const delta = clampInt(rowAff.delta, -AFFINITY_MAX, AFFINITY_MAX, 0)
        const rel = next.relations[rowAff.npc] || { affinity: 0, grudge: false, disposition: 'neutral' }
        rel.affinity = clampInt((Number(rel.affinity) || 0) + delta, -100, 100, 0)
        if (rewards.clearGrudge === true || quest.template === 'make_amends') rel.grudge = false
        next.relations[rowAff.npc] = rel
    }
    if ((rewards.clearGrudge === true || quest.template === 'make_amends') && quest.objectives) {
        for (let i = 0; i < quest.objectives.length; i++) {
            const cond = quest.objectives[i] && quest.objectives[i].cond
            if (cond && cond.npc && next.relations[cond.npc]) next.relations[cond.npc].grudge = false
        }
    }
    row.rewarded = true
    return next
}

function snapshotOf(world) {
    const source = world && typeof world === 'object' ? world : {}
    return {
        bag: source.bag || { stacks: [] },
        wallet: source.wallet || { gems: 0, lifetime: 0 },
        talkLog: listOf(source.talkLog),
        giveLog: listOf(source.giveLog),
        player: source.player || { x: 0, z: 0, yaw: 0 },
        landmarks: listOf(source.landmarks || (source.spec && source.spec.landmarks)),
        npcs: listOf(source.npcs),
        relations: source.relations || {},
        flags: source.flags || {},
        loadout: source.loadout || {},
        gemsSince: source.gemsSince || {},
        gemsTaken: source.gemsTaken || 0,
        now: Number(source.now) || 0,
    }
}

function questReducer(progress, event, world) {
    const rows = copy(Array.isArray(progress) ? progress : [])
    const ev = event && typeof event === 'object' ? event : { type: '' }
    const state = world && typeof world === 'object' ? world : {}
    if (state.talkLog == null) state.talkLog = []
    if (state.giveLog == null) state.giveLog = []
    if (state.gemsSince == null) state.gemsSince = {}
    if (state.bag == null) state.bag = { stacks: [] }
    if (state.wallet == null) state.wallet = { gems: 0, lifetime: 0 }
    if (state.relations == null) state.relations = {}
    const quests = listOf(state.quests || (state.spec && state.spec.quests))
    const effects = []

    if (ev.type === 'talk' && ev.npcId) state.talkLog.push({ npcId: ev.npcId, at: state.now || 0 })
    if (ev.type === 'give' && ev.npcId && ev.itemId) {
        const n = Math.max(1, Math.round(Number(ev.n) || 1))
        state.giveLog.push({ npcId: ev.npcId, itemId: ev.itemId, n: n })
        let left = n
        for (let i = 0; i < state.bag.stacks.length && left > 0; i++) {
            if (state.bag.stacks[i].id !== ev.itemId) continue
            const take = Math.min(left, state.bag.stacks[i].qty)
            state.bag.stacks[i].qty -= take
            left -= take
        }
        state.bag.stacks = state.bag.stacks.filter(function (stack) { return stack.qty > 0 })
    }
    if (ev.type === 'pickup' && ev.itemId) {
        const n = Math.max(1, Math.round(Number(ev.n) || 1))
        let placed = false
        for (let i = 0; i < state.bag.stacks.length; i++) {
            if (state.bag.stacks[i].id === ev.itemId) {
                state.bag.stacks[i].qty += n
                placed = true
                break
            }
        }
        if (!placed) state.bag.stacks.push({ id: ev.itemId, qty: n })
    }
    if (ev.type === 'gem') {
        const value = Math.max(1, Math.round(Number(ev.value) || 1))
        state.wallet.gems = Math.max(0, Math.round(Number(state.wallet.gems) || 0) + value)
        state.wallet.lifetime = Math.max(state.wallet.gems, Math.round(Number(state.wallet.lifetime) || 0) + value)
        state.gemsTaken = Math.max(0, Math.round(Number(state.gemsTaken) || 0) + 1)
        for (let i = 0; i < rows.length; i++) {
            if (rows[i].state === 'active' || rows[i].state === 'ready') {
                state.gemsSince[rows[i].id] = Math.max(0, Math.round(Number(state.gemsSince[rows[i].id]) || 0) + 1)
            }
        }
    }
    if (ev.type === 'equip') {
        if (state.flags == null) state.flags = {}
        state.flags.equipped = true
        if (ev.slot && state.loadout) state.loadout[ev.slot] = ev.itemId || 'worn'
    }

    if (ev.type === 'accept' && ev.id) {
        const quest = questById({ quests: quests }, ev.id)
        let row = progressById(rows, ev.id)
        if (quest != null && row != null && (row.state === 'available' || row.state === 'abandoned' || row.state === 'failed')) {
            if (prereqsMet(quest, rows)) {
                row.state = 'active'
                row.acceptedAt = Number(state.now) || 0
                row.tracked = true
                row.gemsAtAccept = state.gemsTaken || 0
                state.gemsSince[row.id] = 0
                for (let i = 0; i < rows.length; i++) {
                    if (rows[i].id !== row.id) rows[i].tracked = false
                }
                const objectives = listOf(quest.objectives)
                for (let o = 0; o < objectives.length; o++) {
                    const spawn = objectives[o] && objectives[o].spawn
                    if (spawn && spawn.item) {
                        effects.push({
                            type: 'spawnPickup',
                            item: spawn.item,
                            n: Math.max(1, Math.round(Number(spawn.n) || 1)),
                            x: spawn.x,
                            z: spawn.z,
                            hand: spawn.hand === true,
                        })
                    }
                    const gems = objectives[o] && objectives[o].spawnGems
                    if (Array.isArray(gems)) {
                        for (let g = 0; g < gems.length; g++) effects.push({ type: 'spawnGem', gem: gems[g] })
                    }
                }
                if (quest.type === 'escort') effects.push({ type: 'escort', npcId: quest.giver })
            }
        }
    }

    if (ev.type === 'abandon' && ev.id) {
        const row = progressById(rows, ev.id)
        if (row != null && (row.state === 'active' || row.state === 'ready')) {
            row.state = 'abandoned'
            row.tracked = false
            effects.push({ type: 'escort', npcId: null })
        }
    }

    if (ev.type === 'turnIn' && ev.id) {
        const quest = questById({ quests: quests }, ev.id)
        const row = progressById(rows, ev.id)
        if (quest != null && row != null && (row.state === 'ready' || row.state === 'active')) {
            const snap = snapshotOf(state)
            const evaluated = evaluateQuest(quest, row, snap)
            row.counters = evaluated.counters
            if (evaluated.ready) {
                const need = neededItems(quest)
                const ids = Object.keys(need)
                for (let i = 0; i < ids.length; i++) {
                    const gave = quest.objectives.some(function (objective) {
                        return objective.cond && objective.cond.kind === 'gave' && objective.cond.item === ids[i]
                    })
                    if (!gave) continue
                    let left = need[ids[i]]
                    for (let s = 0; s < state.bag.stacks.length && left > 0; s++) {
                        if (state.bag.stacks[s].id !== ids[i]) continue
                        const take = Math.min(left, state.bag.stacks[s].qty)
                        state.bag.stacks[s].qty -= take
                        left -= take
                    }
                    state.bag.stacks = state.bag.stacks.filter(function (stack) { return stack.qty > 0 })
                }
                row.state = 'completed'
                row.tracked = false
                applyRewards(state, quest, row)
                effects.push({ type: 'escort', npcId: null })
                effects.push({ type: 'completed', id: quest.id, title: quest.title })
            }
        }
    }

    const snap = snapshotOf(state)
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        const quest = questById({ quests: quests }, row.id)
        if (quest == null) continue
        if (row.state === 'locked' || row.state === 'available') {
            row.state = prereqsMet(quest, rows) ? 'available' : 'locked'
            continue
        }
        if (row.state !== 'active' && row.state !== 'ready') continue
        if (quest.timeLimit && row.acceptedAt != null && (Number(state.now) || 0) - row.acceptedAt > quest.timeLimit) {
            row.state = 'failed'
            row.tracked = false
            continue
        }
        if (typeof quest.failIf === 'function' && quest.failIf(snap) === true) {
            row.state = 'failed'
            row.tracked = false
            continue
        }
        if (ev.type === 'hit' || ev.type === 'down') {
            const victim = ev.npcId
            if (victim && (victim === quest.giver || victim === quest.turnIn)) {
                row.state = 'failed'
                row.tracked = false
                continue
            }
        }
        const evaluated = evaluateQuest(quest, row, snap)
        row.counters = evaluated.counters
        if (evaluated.ready) row.state = 'ready'
        else if (row.state === 'ready') row.state = 'active'
        if (row.state === 'ready' || row.state === 'active') {
            const need = neededItems(quest)
            if (Object.keys(need).length > 0 && !bagHolds(snap, need)) {
                const gaveDone = quest.objectives.some(function (objective) {
                    return objective.cond && objective.cond.kind === 'gave' && row.counters[objective.id] && row.counters[objective.id].done === true
                })
                if (row.state === 'ready' && !gaveDone) row.state = 'active'
            }
        }
    }

    let tracked = false
    for (let i = 0; i < rows.length; i++) {
        if (rows[i].tracked && (rows[i].state === 'active' || rows[i].state === 'ready' || rows[i].state === 'available')) tracked = true
    }
    if (!tracked) {
        for (let i = 0; i < rows.length; i++) {
            if (rows[i].state === 'active' || rows[i].state === 'ready' || rows[i].state === 'available') {
                rows[i].tracked = true
                break
            }
        }
    }

    return { progress: rows, world: state, effects: effects }
}

function startProgress(quests) {
    const list = listOf(quests)
    const rows = []
    for (let i = 0; i < list.length; i++) {
        const quest = list[i]
        const row = emptyProgress(quest.id, i === 0)
        row.state = listOf(quest.prerequisites).length > 0 ? 'locked' : 'available'
        rows.push(row)
    }
    return rows
}

function validateQuest(q, world) {
    const errors = []
    const source = q && typeof q === 'object' ? copy(q) : {}
    const repaired = source
    repaired.id = slug(repaired.id) || 'quest'
    repaired.title = cleanText(repaired.title, TITLE_MAX, 'A quiet job')
    repaired.summary = cleanText(repaired.summary, SUMMARY_MAX, 'A small kindness in the field.')
    repaired.type = QUEST_TYPES.indexOf(repaired.type) >= 0 ? repaired.type : 'fetch'
    repaired.source = repaired.source === 'ai' ? 'ai' : 'template'
    repaired.ordered = repaired.ordered === true
    repaired.prerequisites = listOf(repaired.prerequisites).map(slug).filter(Boolean)
    repaired.objectives = listOf(repaired.objectives)
    const npcs = npcList(world)
    const npcIds = {}
    for (let i = 0; i < npcs.length; i++) npcIds[npcs[i].id] = npcs[i]
    const marks = listOf(world && world.landmarks)
    const markIds = {}
    for (let i = 0; i < marks.length; i++) markIds[marks[i].id] = marks[i]
    const ids = itemIds(world)

    if (!npcIds[repaired.giver]) errors.push('unknown giver')
    if (!npcIds[repaired.turnIn]) errors.push('unknown turnIn')

    const kept = []
    for (let i = 0; i < repaired.objectives.length; i++) {
        const objective = repaired.objectives[i] && typeof repaired.objectives[i] === 'object'
            ? repaired.objectives[i]
            : {}
        objective.id = slug(objective.id) || ('o' + i)
        objective.text = cleanText(objective.text, TEXT_MAX, 'Keep going.')
        const cond = objective.cond && typeof objective.cond === 'object' ? objective.cond : {}
        objective.cond = cond
        let drop = false
        if (cond.kind === 'has' || cond.kind === 'gave') {
            if (!ids[cond.item]) {
                cond.item = nearestKind(world, cond.item, 'food')
            }
            const supply = Math.max(supplyOf(world, cond.item), Math.round(Number(cond.n) || 1))
            const want = Math.max(1, Math.round(Number(cond.n) || 1))
            if (want > supplyOf(world, cond.item) && !(objective.spawn && objective.spawn.item === cond.item)) {
                if (objective.optional === true) drop = true
                else cond.n = Math.max(1, Math.min(want, Math.max(1, supplyOf(world, cond.item))))
            } else {
                cond.n = want
            }
            if (cond.kind === 'gave' && !npcIds[cond.npc]) {
                if (objective.optional === true) drop = true
                else errors.push('unknown npc')
            }
        } else if (cond.kind === 'talked' || cond.kind === 'escort' || cond.kind === 'grudgeClear') {
            if (!npcIds[cond.npc]) {
                if (objective.optional === true) drop = true
                else errors.push('unknown npc')
            }
            if (cond.kind === 'escort') {
                if (cond.npc === repaired.giver && repaired.giver !== cond.npc) errors.push('escort giver')
                if (cond.npc === repaired.giver) {
                    // escorting the giver is allowed for walk_me_home
                }
                if (!markIds[cond.landmark]) {
                    if (objective.optional === true) drop = true
                    else errors.push('unknown landmark')
                }
            }
        } else if (cond.kind === 'reach') {
            const mark = markIds[cond.landmark]
            if (mark == null) {
                if (objective.optional === true) drop = true
                else errors.push('unknown landmark')
            } else if (Math.hypot(Number(mark.x) || 0, Number(mark.z) || 0) > PLAY_RADIUS) {
                errors.push('landmark outside play radius')
            }
        } else if (cond.kind === 'gems') {
            const want = Math.max(1, Math.round(Number(cond.n) || 1))
            const spawned = Array.isArray(objective.spawnGems) ? objective.spawnGems.length : 0
            const budget = Math.floor(gemValue(world) * GEM_BUDGET)
            if (want > budget && spawned < want) {
                if (objective.optional === true) drop = true
                else cond.n = Math.max(1, Math.min(want, Math.max(budget, spawned, 1)))
            } else {
                cond.n = want
            }
        } else if (cond.kind === 'equip') {
            // always possible
        } else if (objective.optional === true) {
            drop = true
        } else {
            errors.push('unknown objective')
        }
        if (cond.npc && !npcIds[cond.npc] && cond.kind !== 'gave') errors.push('unknown npc')
        if (!drop) kept.push(objective)
    }
    repaired.objectives = kept
    if (repaired.objectives.length === 0) errors.push('no objectives')

    if (repaired.type === 'escort') {
        const escortNpc = repaired.objectives[0] && repaired.objectives[0].cond && repaired.objectives[0].cond.npc
        if (escortNpc && escortNpc === repaired.giver) {
            // walk_me_home escorts the giver; that is intended
        }
        const who = npcIds[escortNpc]
        if (who && (who.disposition === 'hostile' || (world.relations && world.relations[escortNpc] && world.relations[escortNpc].disposition === 'hostile'))) {
            errors.push('escort hostile')
        }
        if (escortNpc && escortNpc !== repaired.giver && escortNpc === repaired.giver) errors.push('escort is giver')
    }

    const rewards = repaired.rewards && typeof repaired.rewards === 'object' ? repaired.rewards : {}
    rewards.gems = clampInt(rewards.gems, 0, REWARD_GEMS_MAX, 0)
    rewards.items = listOf(rewards.items).slice(0, REWARD_ITEMS_MAX).map(function (item) {
        const id = ids[item && item.id] ? item.id : nearestKind(world, item && item.id, 'food')
        return { id: id, n: Math.max(1, Math.round(Number(item && item.n) || 1)) }
    })
    rewards.affinity = listOf(rewards.affinity).map(function (row) {
        return {
            npc: npcIds[row && row.npc] ? row.npc : repaired.giver,
            delta: clampInt(row && row.delta, -AFFINITY_MAX, AFFINITY_MAX, 0),
        }
    })
    repaired.rewards = rewards
    if (typeof repaired.timeLimit === 'number') repaired.timeLimit = Math.max(30, Math.round(repaired.timeLimit))

    const unique = []
    for (let i = 0; i < errors.length; i++) {
        if (unique.indexOf(errors[i]) < 0) unique.push(errors[i])
    }
    const hard = unique.filter(function (error) {
        return error.indexOf('unknown') === 0 || error === 'no objectives' || error === 'escort hostile' || error === 'landmark outside play radius'
    })
    return { ok: hard.length === 0, errors: unique, repaired: repaired }
}

function pick(rand, list) {
    const roll = typeof rand === 'function' ? rand : function half() { return 0.5 }
    if (!Array.isArray(list) || list.length === 0) return null
    return list[Math.floor(roll() * list.length) % list.length]
}

function variantOf(template, rand) {
    const list = VARIANTS[template] || VARIANTS.gather_for_friend
    return pick(rand, list) || list[0]
}

function foodItem(world) {
    const foods = foodIds(world)
    return foods[0] || 'berry'
}

function otherNpc(world, notId, rand) {
    const list = npcList(world).filter(function (npc) { return npc.id !== notId })
    return pick(rand, list) || npcList(world)[0]
}

function homeMark(world, npc) {
    if (npc && npc.home && landmarkById(world, npc.home)) return landmarkById(world, npc.home)
    const marks = listOf(world && world.landmarks)
    return marks[0] || { id: 'lm-grove', x: 8, z: 0, r: 4 }
}

function nearMark(mark, n, spread) {
    const spots = []
    const radius = spread || 2.2
    for (let i = 0; i < n; i++) {
        const ang = (i / Math.max(1, n)) * Math.PI * 2
        spots.push({
            x: Math.round(((Number(mark.x) || 0) + Math.cos(ang) * radius) * 1000) / 1000,
            z: Math.round(((Number(mark.z) || 0) + Math.sin(ang) * radius) * 1000) / 1000,
            value: 1,
        })
    }
    return spots
}

function ensureQuestGoods(world) {
    const next = world
    if (!Array.isArray(next.items)) next.items = []
    const have = {}
    for (let i = 0; i < next.items.length; i++) have[next.items[i].id] = true
    if (have.letter !== true) next.items.push({ id: 'letter', name: 'Letter', stack: 1, hp: 0 })
    if (have.keepsake !== true) next.items.push({ id: 'keepsake', name: 'Keepsake', stack: 1, hp: 0 })
    if (next.items.length === 0) next.items.push({ id: 'berry', name: 'Berry', stack: 8, hp: 12 })
    if (!Array.isArray(next.pickups)) next.pickups = []
    const food = foodItem(next)
    let foodCount = 0
    for (let i = 0; i < next.pickups.length; i++) if (next.pickups[i].item === food) foodCount += 1
    const spots = [{ x: 3.5, z: -2.2 }, { x: 4.1, z: -1.6 }, { x: 2.8, z: -2.8 }, { x: 4.6, z: -2.4 }]
    let s = 0
    while (foodCount < 3 && next.pickups.length < 8 && s < spots.length) {
        next.pickups.push({ item: food, x: spots[s].x, z: spots[s].z })
        foodCount += 1
        s += 1
    }
    return next
}

function makeQuest(fields) {
    return {
        id: fields.id,
        title: fields.title,
        type: fields.type,
        giver: fields.giver,
        turnIn: fields.turnIn,
        summary: fields.summary,
        objectives: fields.objectives,
        ordered: fields.ordered === true,
        prerequisites: fields.prerequisites || [],
        rewards: fields.rewards,
        failIf: fields.failIf,
        timeLimit: fields.timeLimit,
        source: 'template',
        template: fields.template,
    }
}

function meadowQuests(world) {
    return [
        makeQuest({
            id: 'hello-meadow',
            title: 'Hello, Meadow',
            type: 'tutorial',
            giver: 'npc-lina',
            turnIn: 'npc-lina',
            summary: 'Say hello to Lina, take one gem, and wear any piece of gear.',
            ordered: true,
            template: 'hello_meadow',
            objectives: [
                { id: 'talk-lina', text: 'Talk to Lina', cond: { kind: 'talked', npc: 'npc-lina' } },
                { id: 'take-gem', text: 'Take 1 gem', cond: { kind: 'gems', n: 1 } },
                { id: 'equip-any', text: 'Equip anything', cond: { kind: 'equip' } },
            ],
            rewards: { gems: 2, items: [], affinity: [{ npc: 'npc-lina', delta: 5 }] },
        }),
        makeQuest({
            id: 'berries-for-bram',
            title: 'Berries for Bram',
            type: 'fetch',
            giver: 'npc-lina',
            turnIn: 'npc-bram',
            summary: 'Gather three berries and bring them to Bram.',
            ordered: true,
            template: 'gather_for_friend',
            objectives: [
                { id: 'has-berries', text: 'Gather 3 berries', cond: { kind: 'has', item: 'berry', n: 3 } },
                { id: 'gave-berries', text: 'Bring them to Bram', cond: { kind: 'gave', npc: 'npc-bram', item: 'berry', n: 3 } },
            ],
            rewards: { gems: 5, items: [], affinity: [{ npc: 'npc-bram', delta: 8 }, { npc: 'npc-lina', delta: 5 }] },
        }),
    ]
}

function templateQuest(template, world, rand, index) {
    const people = npcList(world)
    const giver = people[index % Math.max(1, people.length)] || { id: 'npc-friend', name: 'Friend', home: '' }
    const friend = otherNpc(world, giver.id, rand) || giver
    const third = otherNpc(world, friend.id, rand) || giver
    const food = foodItem(world)
    const mark = homeMark(world, giver)
    const variant = variantOf(template, rand)
    const id = template.replace(/_/g, '-') + '-' + (index + 1)
    if (template === 'gather_for_friend') {
        const n = Math.max(1, Math.min(3, Math.max(1, supplyHint(world, food))))
        return makeQuest({
            id: id,
            title: variant.title,
            type: 'fetch',
            giver: giver.id,
            turnIn: friend.id,
            summary: variant.summary,
            ordered: true,
            template: template,
            objectives: [
                { id: 'has-food', text: 'Gather ' + n + ' food', cond: { kind: 'has', item: food, n: n } },
                { id: 'gave-food', text: 'Give them to ' + (friend.name || 'a friend'), cond: { kind: 'gave', npc: friend.id, item: food, n: n } },
            ],
            rewards: { gems: 5, items: [], affinity: [{ npc: friend.id, delta: 8 }] },
        })
    }
    if (template === 'letter_run') {
        return makeQuest({
            id: id,
            title: variant.title,
            type: 'deliver',
            giver: giver.id,
            turnIn: friend.id,
            summary: variant.summary,
            ordered: true,
            template: template,
            objectives: [
                {
                    id: 'has-letter',
                    text: 'Take the letter',
                    cond: { kind: 'has', item: 'letter', n: 1 },
                    spawn: { item: 'letter', n: 1, hand: true },
                },
                { id: 'gave-letter', text: 'Give the letter to ' + (friend.name || 'them'), cond: { kind: 'gave', npc: friend.id, item: 'letter', n: 1 } },
            ],
            rewards: { gems: 4, items: [], affinity: [{ npc: friend.id, delta: 6 }] },
        })
    }
    if (template === 'lost_thing') {
        return makeQuest({
            id: id,
            title: variant.title,
            type: 'find',
            giver: giver.id,
            turnIn: giver.id,
            summary: variant.summary,
            ordered: true,
            template: template,
            objectives: [
                { id: 'reach-mark', text: 'Reach ' + (mark.name || 'the landmark'), cond: { kind: 'reach', landmark: mark.id } },
                {
                    id: 'has-keepsake',
                    text: 'Find the keepsake',
                    cond: { kind: 'has', item: 'keepsake', n: 1 },
                    spawn: { item: 'keepsake', n: 1, x: mark.x, z: mark.z },
                },
                { id: 'gave-keepsake', text: 'Return it to ' + (giver.name || 'them'), cond: { kind: 'gave', npc: giver.id, item: 'keepsake', n: 1 } },
            ],
            rewards: { gems: 6, items: [], affinity: [{ npc: giver.id, delta: 8 }] },
        })
    }
    if (template === 'walk_me_home') {
        const home = homeMark(world, giver)
        return makeQuest({
            id: id,
            title: variant.title,
            type: 'escort',
            giver: giver.id,
            turnIn: giver.id,
            summary: variant.summary,
            ordered: true,
            template: template,
            timeLimit: 180,
            objectives: [
                { id: 'escort-home', text: 'Walk ' + (giver.name || 'them') + ' home', cond: { kind: 'escort', npc: giver.id, landmark: home.id } },
            ],
            rewards: { gems: 6, items: [], affinity: [{ npc: giver.id, delta: 10 }] },
        })
    }
    if (template === 'shiny_count') {
        const gems = nearMark(mark, 5, 2.4)
        return makeQuest({
            id: id,
            title: variant.title,
            type: 'gather-gems',
            giver: giver.id,
            turnIn: giver.id,
            summary: variant.summary,
            ordered: false,
            template: template,
            objectives: [
                { id: 'gems-five', text: 'Collect 5 gems', cond: { kind: 'gems', n: 5 }, spawnGems: gems },
            ],
            rewards: { gems: 8, items: [], affinity: [{ npc: giver.id, delta: 6 }] },
        })
    }
    if (template === 'say_hello') {
        return makeQuest({
            id: id,
            title: variant.title,
            type: 'talk-to',
            giver: giver.id,
            turnIn: giver.id,
            summary: variant.summary,
            ordered: true,
            template: template,
            objectives: [
                { id: 'talk-a', text: 'Talk to ' + (friend.name || 'a neighbor'), cond: { kind: 'talked', npc: friend.id } },
                { id: 'talk-b', text: 'Talk to ' + (third.name || 'another neighbor'), cond: { kind: 'talked', npc: third.id } },
                { id: 'talk-giver', text: 'Return to ' + (giver.name || 'the giver'), cond: { kind: 'talked', npc: giver.id } },
            ],
            rewards: { gems: 4, items: [], affinity: [{ npc: giver.id, delta: 5 }] },
        })
    }
    const victim = people.filter(function (npc) {
        return npc.temperament === 'wary' || npc.temperament === 'pack'
    })[0] || friend
    const gift = likedItem(world, victim)
    return makeQuest({
        id: id,
        title: variant.title,
        type: 'talk-to',
        giver: giver.id,
        turnIn: victim.id,
        summary: variant.summary,
        ordered: true,
        template: 'make_amends',
        objectives: [
            { id: 'gave-gift', text: 'Give a liked gift', cond: { kind: 'gave', npc: victim.id, item: gift, n: 1 } },
            { id: 'talk-victim', text: 'Talk with ' + (victim.name || 'them'), cond: { kind: 'talked', npc: victim.id } },
        ],
        rewards: { gems: 5, items: [], affinity: [{ npc: victim.id, delta: 12 }], clearGrudge: true },
    })
}

function supplyHint(world, item) {
    let n = 0
    const pickups = listOf(world && world.pickups)
    for (let i = 0; i < pickups.length; i++) if (pickups[i].item === item) n += 1
    return n
}

function offlineQuests(world, rand) {
    const roll = typeof rand === 'function' ? rand : function half() { return 0.37 }
    const ready = ensureQuestGoods(world && typeof world === 'object' ? world : {})
    const meadow = ready.name === 'Meadow' && npcById(ready, 'npc-lina') && npcById(ready, 'npc-bram')
    const quests = meadow ? meadowQuests(ready) : []
    const used = {}
    for (let i = 0; i < quests.length; i++) used[quests[i].template] = true
    const order = TEMPLATES.slice()
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(roll() * (i + 1))
        const swap = order[i]
        order[i] = order[j]
        order[j] = swap
    }
    const want = meadow ? 4 : 3 + Math.floor(roll() * 3)
    let index = 0
    while (quests.length < want && index < order.length * 2) {
        const template = order[index % order.length]
        index += 1
        if (meadow && (template === 'gather_for_friend' || template === 'hello_meadow')) continue
        const drafted = templateQuest(template, ready, roll, quests.length)
        const checked = validateQuest(drafted, ready)
        if (checked.ok) quests.push(checked.repaired)
    }
    while (quests.length < 3) {
        const drafted = templateQuest('say_hello', ready, roll, quests.length + 3)
        drafted.id = 'say-hello-fill-' + quests.length
        const checked = validateQuest(drafted, ready)
        if (checked.ok) quests.push(checked.repaired)
        else break
    }
    if (quests.length > 5) quests.length = 5
    return quests
}

function attachQuests(world, rand) {
    const next = ensureQuestGoods(world && typeof world === 'object' ? world : {})
    const existing = listOf(next.quests)
    const kept = []
    for (let i = 0; i < existing.length; i++) {
        const checked = validateQuest(existing[i], next)
        if (checked.ok) kept.push(checked.repaired)
    }
    if (kept.length >= 3 && kept.length <= 5) {
        next.quests = kept
        return next
    }
    next.quests = offlineQuests(next, rand)
    return next
}

function hintFor(quest, row, snapshot) {
    if (quest == null || row == null) return ''
    const snap = snapshotOf(snapshot)
    const player = snap.player || { x: 0, z: 0, yaw: 0 }
    const objectives = listOf(quest.objectives)
    let target = null
    for (let i = 0; i < objectives.length; i++) {
        const objective = objectives[i]
        const counter = row.counters && row.counters[objective.id]
        if (counter && counter.done) continue
        const cond = objective.cond || {}
        if (cond.kind === 'reach' || cond.kind === 'escort') {
            const mark = landmarkById({ landmarks: snap.landmarks }, cond.landmark)
            if (mark) target = mark
        } else if (cond.npc || cond.kind === 'talked' || cond.kind === 'gave') {
            const npc = npcPos(snap, cond.npc || quest.turnIn)
            if (npc) target = npc
        } else if (cond.kind === 'has') {
            target = npcPos(snap, quest.turnIn) || player
        } else if (cond.kind === 'gems') {
            target = snap.landmarks[0] || player
        }
        break
    }
    if (target == null) target = npcPos(snap, quest.turnIn)
    if (target == null) return ''
    const dx = (Number(target.x) || 0) - (Number(player.x) || 0)
    const dz = (Number(target.z) || 0) - (Number(player.z) || 0)
    const meters = Math.round(Math.hypot(dx, dz))
    const yaw = Number(player.yaw) || 0
    const bearing = Math.atan2(dx, dz) - yaw
    const turn = Math.atan2(Math.sin(bearing), Math.cos(bearing))
    const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']
    const index = Math.round(((turn + Math.PI) / (Math.PI * 2)) * 8) % 8
    const arrow = arrows[(index + 4) % 8]
    return arrow + ' ' + meters + ' m'
}

function trackerRows(quest, row) {
    const objectives = listOf(quest && quest.objectives)
    const out = []
    for (let i = 0; i < objectives.length && out.length < 2; i++) {
        const objective = objectives[i]
        const counter = row && row.counters ? row.counters[objective.id] : null
        if (counter && counter.done) continue
        const have = counter ? counter.have : 0
        const need = counter ? counter.need : (objective.cond && objective.cond.n) || 1
        out.push({
            id: objective.id,
            text: objective.text,
            progress: need > 1 ? have + '/' + need : (counter && counter.done ? '1/1' : '0/1'),
            have: have,
            need: need,
        })
    }
    if (out.length === 0 && objectives.length > 0) {
        const last = objectives[objectives.length - 1]
        out.push({ id: last.id, text: last.text, progress: 'done', have: 1, need: 1 })
    }
    return out
}

function offersFor(npcId, quests, progress) {
    const out = { offer: null, turnIn: null, give: null }
    const list = listOf(quests)
    for (let i = 0; i < list.length; i++) {
        const quest = list[i]
        const row = progressById(progress, quest.id)
        if (row == null) continue
        if (quest.giver === npcId && (row.state === 'available' || row.state === 'abandoned')) {
            if (out.offer == null) out.offer = quest
        }
        if (quest.turnIn === npcId && row.state === 'ready') {
            if (out.turnIn == null) out.turnIn = quest
            const need = neededItems(quest)
            const ids = Object.keys(need)
            if (ids.length > 0 && out.give == null) out.give = { quest: quest, item: ids[0], n: need[ids[0]] }
        }
        if (row.state === 'active' || row.state === 'ready') {
            const objectives = listOf(quest.objectives)
            for (let o = 0; o < objectives.length; o++) {
                const cond = objectives[o] && objectives[o].cond
                if (cond && cond.kind === 'gave' && cond.npc === npcId && out.give == null) {
                    out.give = { quest: quest, item: cond.item, n: cond.n }
                }
            }
        }
    }
    return out
}

module.exports = {
    QUEST_TYPES,
    QUEST_STATES,
    TEMPLATES,
    PLAY_RADIUS,
    checkObjective,
    questReducer,
    validateQuest,
    offlineQuests,
    attachQuests,
    startProgress,
    hintFor,
    trackerRows,
    offersFor,
    snapshotOf,
    evaluateQuest,
    ensureQuestGoods,
    meadowQuests,
}
