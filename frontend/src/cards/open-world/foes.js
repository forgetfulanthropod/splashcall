/**
 * E-rated wild ruin foes. Villagers stay peaceful unless the player
 * strikes them first. Hits never flip a calm villager hostile.
 */

const { PLAY_RADIUS } = require('./constants')
const { fromLook, shrinePeak, lookoutBluff, gorgeCenter, southRidge } = require('./elevation')
const { biomeKey } = require('./villages')

const FOE_KINDS = ['moss-slime', 'ruin-construct', 'training-golem']
const FOE_NAMES = {
    'moss-slime': 'Moss slime',
    'ruin-construct': 'Ruin construct',
    'training-golem': 'Training golem',
}
const FOE_STATS = {
    'moss-slime': { hp: 12, atk: 3, aggro: 7.5, stagger: 8 },
    'ruin-construct': { hp: 18, atk: 4, aggro: 9, stagger: 10 },
    'training-golem': { hp: 26, atk: 5, aggro: 8, stagger: 14 },
}

function round3(value) {
    return Math.round(value * 1000) / 1000
}

function foeSpots() {
    const shrine = shrinePeak()
    const lookout = lookoutBluff()
    const ridge = southRidge()
    const gorge = gorgeCenter(0.48)
    return [
        fromLook(58, -22),
        { x: shrine.x - 14, z: shrine.z + 8 },
        { x: lookout.x + 12, z: lookout.z + 6 },
        { x: gorge.x - 8, z: gorge.z + 5 },
        { x: ridge.x + 10, z: ridge.z - 8 },
        fromLook(70, 18),
    ]
}

function placeWildFoes(biome) {
    const key = biomeKey(biome)
    const spots = foeSpots()
    const foes = []
    for (let i = 0; i < spots.length; i++) {
        const kind = FOE_KINDS[i % FOE_KINDS.length]
        const stats = FOE_STATS[kind]
        let x = spots[i].x
        let z = spots[i].z
        const origin = Math.hypot(x, z)
        if (origin < 20) {
            const push = 20.5 / Math.max(0.001, origin)
            x *= push
            z *= push
        }
        if (origin > PLAY_RADIUS - 8) {
            const pull = (PLAY_RADIUS - 10) / origin
            x *= pull
            z *= pull
        }
        foes.push({
            id: 'foe-' + kind + '-' + i,
            kind: kind,
            name: FOE_NAMES[kind],
            biome: key,
            x: round3(x),
            z: round3(z),
            y: 0,
            homeX: round3(x),
            homeZ: round3(z),
            hp: stats.hp,
            maxHp: stats.hp,
            atk: stats.atk,
            level: 1 + (i % 3),
            aggroRadius: stats.aggro,
            stagger: 0,
            maxStagger: stats.stagger,
            state: 'idle',
            defeated: false,
        })
    }
    return foes
}

function seatFoes(foes, heightAt) {
    const out = []
    for (let i = 0; i < foes.length; i++) {
        const foe = Object.assign({}, foes[i])
        if (typeof heightAt === 'function') foe.y = round3(heightAt(foe.x, foe.z))
        out.push(foe)
    }
    return out
}

function cloneFoes(foes) {
    return (Array.isArray(foes) ? foes : []).map(function (foe) { return Object.assign({}, foe) })
}

function gemReward(foe) {
    const level = foe != null && Number.isFinite(foe.level) ? foe.level : 1
    return Math.max(3, Math.min(8, 3 + level + (foe && foe.kind === 'training-golem' ? 2 : 0)))
}

function applyFoeHit(foe, damage, stagger, knockback, fromX, fromZ) {
    if (foe == null || foe.defeated === true) return { foe: foe, hit: null }
    const next = Object.assign({}, foe)
    const dmg = Math.max(0, Number(damage) || 0)
    const stag = Math.max(0, Number(stagger) || 0)
    next.hp = Math.max(0, next.hp - dmg)
    next.stagger = Math.min(next.maxStagger, next.stagger + stag)
    next.state = next.hp <= 0 ? 'tumble' : (next.stagger >= next.maxStagger ? 'stagger' : 'aggro')
    if (next.stagger >= next.maxStagger) next.stagger = 0
    const push = Math.max(0, Number(knockback) || 0)
    if (push > 0) {
        const dx = next.x - (Number(fromX) || 0)
        const dz = next.z - (Number(fromZ) || 0)
        const len = Math.hypot(dx, dz) || 1
        next.x = round3(next.x + (dx / len) * push)
        next.z = round3(next.z + (dz / len) * push)
    }
    const defeated = next.hp <= 0
    next.defeated = defeated
    if (defeated) next.state = 'defeated'
    return {
        foe: next,
        hit: {
            id: next.id,
            name: next.name,
            damage: dmg,
            x: next.x,
            y: next.y,
            z: next.z,
            defeated: defeated,
            stagger: next.stagger,
            gems: defeated ? gemReward(next) : 0,
        },
    }
}

function hitNearbyFoes(foes, villagers, origin, radius, damage, knockback) {
    const hits = []
    const next = cloneFoes(foes)
    const reach = Math.max(0.4, Number(radius) || 0)
    const dmg = Math.max(0, Number(damage) || 0)
    const ox = origin && Number.isFinite(origin.x) ? origin.x : 0
    const oz = origin && Number.isFinite(origin.z) ? origin.z : 0
    for (let i = 0; i < next.length; i++) {
        if (next[i].defeated) continue
        if (Math.hypot(next[i].x - ox, next[i].z - oz) > reach) continue
        const result = applyFoeHit(next[i], dmg, 3, knockback, ox, oz)
        next[i] = result.foe
        if (result.hit != null) hits.push(result.hit)
    }
    const people = Array.isArray(villagers) ? villagers : []
    const peaceful = []
    for (let i = 0; i < people.length; i++) {
        const npc = people[i]
        if (npc == null) continue
        const hostile = npc.hostile === true || npc.mood === 'aggro' || npc.mood === 'provoked' || npc.disposition === 'hostile'
        if (!hostile) {
            peaceful.push(npc.id || npc.npcId || npc.name)
            continue
        }
        if (Math.hypot((npc.x || 0) - ox, (npc.z || 0) - oz) > reach) continue
        hits.push({
            id: npc.id || npc.npcId,
            name: npc.name,
            damage: dmg,
            x: npc.x,
            y: npc.y || 0,
            z: npc.z,
            defeated: false,
            stagger: 0,
            gems: 0,
        })
    }
    return { foes: next, hits: hits, peacefulUntouched: peaceful }
}

function interactFoe(foes, id, opts, origin) {
    const next = cloneFoes(foes)
    const options = opts && typeof opts === 'object' ? opts : {}
    for (let i = 0; i < next.length; i++) {
        if (next[i].id !== id) continue
        const result = applyFoeHit(
            next[i],
            options.damage == null ? 4 : options.damage,
            options.stagger == null ? 4 : options.stagger,
            options.knockback,
            origin && origin.x,
            origin && origin.z
        )
        next[i] = result.foe
        return { foes: next, hit: result.hit }
    }
    return { foes: next, hit: null }
}

function respawnFoe(foe, heightAt) {
    const next = Object.assign({}, foe)
    next.hp = next.maxHp
    next.stagger = 0
    next.defeated = false
    next.state = 'idle'
    next.x = next.homeX
    next.z = next.homeZ
    if (typeof heightAt === 'function') next.y = round3(heightAt(next.x, next.z))
    return next
}

function scanNearby(origin, radius, bags) {
    const ox = origin && Number.isFinite(origin.x) ? origin.x : 0
    const oz = origin && Number.isFinite(origin.z) ? origin.z : 0
    const reach = Math.max(1, Number(radius) || 0)
    const source = bags && typeof bags === 'object' ? bags : {}
    function pick(list, kind) {
        const out = []
        const rows = Array.isArray(list) ? list : []
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i]
            if (row == null) continue
            const d = Math.hypot((row.x || 0) - ox, (row.z || 0) - oz)
            if (d > reach) continue
            out.push({
                id: row.id,
                kind: kind,
                x: row.x,
                z: row.z,
                distance: round3(d),
            })
        }
        return out
    }
    return {
        chests: pick(source.chests, 'chest'),
        gems: pick(source.gems, 'gem'),
        shrines: pick(source.shrines, 'shrine'),
        foes: pick(source.foes, 'foe'),
        quests: pick(source.quests, 'quest'),
    }
}

module.exports = {
    FOE_KINDS,
    placeWildFoes,
    seatFoes,
    cloneFoes,
    gemReward,
    applyFoeHit,
    hitNearbyFoes,
    interactFoe,
    respawnFoe,
    scanNearby,
}
