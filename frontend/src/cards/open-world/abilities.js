/**
 * Four special abilities. Pure rules: cooldowns, stamina, Aegis Ward, Spirit Pulse.
 * World hooks are optional so this file works before and after later world PRs.
 */

const ABILITY_IDS = ['gale', 'spin', 'aegis', 'pulse']

const ABILITIES = {
    gale: {
        id: 'gale',
        name: 'Gale Lift',
        key: '1',
        cooldown: 8,
        stamina: 20,
        color: '#4fd1c5',
        colorTo: '#e6fffa',
        aria: 'Gale Lift',
    },
    spin: {
        id: 'spin',
        name: 'Spin Slash',
        key: '2',
        cooldown: 6,
        stamina: 25,
        color: '#f6ad55',
        colorTo: '#fff5d6',
        aria: 'Spin Slash',
    },
    aegis: {
        id: 'aegis',
        name: 'Aegis Ward',
        key: '3',
        cooldown: 12,
        stamina: 0,
        color: '#63b3ed',
        colorTo: '#bee3f8',
        aria: 'Aegis Ward',
    },
    pulse: {
        id: 'pulse',
        name: 'Spirit Pulse',
        key: '4',
        cooldown: 10,
        stamina: 0,
        color: '#d6bcfa',
        colorTo: '#f7e8ff',
        aria: 'Spirit Pulse',
    },
}

const AEGIS_SECONDS = 4
const PULSE_SECONDS = 4
const STAMINA_MAX = 100
const STAMINA_REGEN = 18
const GALE_STUN = 0.8
const SPIN_RADIUS = 3.6
const SPIN_KNOCKBACK = 5.5
const PULSE_RADIUS = 42

function clamp(value, min, max, fallback) {
    const number = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(number)) return fallback
    return Math.min(max, Math.max(min, number))
}

function emptyAbilityState() {
    return {
        stamina: STAMINA_MAX,
        cds: { gale: 0, spin: 0, aegis: 0, pulse: 0 },
        aegisLeft: 0,
        aegisHits: 0,
        pulseLeft: 0,
        pulseText: '',
        galeStun: 0,
        lastCast: '',
    }
}

function abilityDef(id) {
    return ABILITIES[id] || null
}

function remainingCd(state, id) {
    if (state == null || state.cds == null) return 0
    return Math.max(0, Number(state.cds[id]) || 0)
}

function isReady(state, id) {
    const def = abilityDef(id)
    if (def == null || state == null) return false
    if (remainingCd(state, id) > 0) return false
    return (Number(state.stamina) || 0) + 1e-6 >= def.stamina
}

function tickAbilities(state, dt) {
    const next = cloneState(state)
    const step = Math.max(0, Number(dt) || 0)
    for (let i = 0; i < ABILITY_IDS.length; i++) {
        const id = ABILITY_IDS[i]
        next.cds[id] = Math.max(0, remainingCd(next, id) - step)
    }
    if (next.aegisLeft > 0) {
        next.aegisLeft = Math.max(0, next.aegisLeft - step)
        if (next.aegisLeft <= 0) next.aegisHits = 0
    }
    if (next.pulseLeft > 0) {
        next.pulseLeft = Math.max(0, next.pulseLeft - step)
        if (next.pulseLeft <= 0) next.pulseText = ''
    }
    if (next.galeStun > 0) next.galeStun = Math.max(0, next.galeStun - step)
    if (next.stamina < STAMINA_MAX) {
        next.stamina = Math.min(STAMINA_MAX, next.stamina + STAMINA_REGEN * step)
    }
    return next
}

function spendStamina(state, amount) {
    const next = cloneState(state)
    next.stamina = clamp((Number(next.stamina) || 0) - Math.max(0, Number(amount) || 0), 0, STAMINA_MAX, 0)
    return next
}

function formatPulsePing(counts) {
    const src = counts == null ? {} : counts
    const chests = Math.max(0, Math.round(Number(src.chests) || 0))
    const gems = Math.max(0, Math.round(Number(src.gems) || 0))
    const foes = Math.max(0, Math.round(Number(src.foes) || 0))
    const landmarks = Math.max(0, Math.round(Number(src.landmarks != null ? src.landmarks : src.shrines) || 0))
    let line = chests + ' chests · ' + gems + ' gems · ' + foes + ' foes'
    if (landmarks > 0) line += ' · ' + landmarks + ' landmarks'
    return line
}

function isHostileMood(mood) {
    return mood === 'aggro' || mood === 'provoked' || mood === 'hostile'
}

function scanFromWorld(world, radius) {
    const reach = Number(radius) > 0 ? Number(radius) : PULSE_RADIUS
    const empty = { chests: 0, gems: 0, landmarks: 0, foes: 0 }
    if (world == null) return empty
    if (typeof world.scanPulse === 'function') {
        const scanned = world.scanPulse(reach)
        if (scanned != null && typeof scanned === 'object') {
            return {
                chests: Math.max(0, Math.round(Number(scanned.chests) || 0)),
                gems: Math.max(0, Math.round(Number(scanned.gems) || 0)),
                landmarks: Math.max(0, Math.round(Number(scanned.landmarks != null ? scanned.landmarks : scanned.shrines) || 0)),
                foes: Math.max(0, Math.round(Number(scanned.foes) || 0)),
            }
        }
        if (typeof scanned === 'number' && Number.isFinite(scanned)) {
            empty.foes = Math.max(0, Math.round(scanned))
        }
    }
    const pose = typeof world.pose === 'function' ? world.pose() : { x: 0, z: 0 }
    const px = pose == null ? 0 : Number(pose.x) || 0
    const pz = pose == null ? 0 : Number(pose.z) || 0
    if (typeof world.chests === 'function') {
        const chests = world.chests() || []
        for (let i = 0; i < chests.length; i++) {
            if (chests[i] == null || chests[i].opened) continue
            if (Math.hypot((Number(chests[i].x) || 0) - px, (Number(chests[i].z) || 0) - pz) <= reach) empty.chests += 1
        }
    }
    if (typeof world.gems === 'function') {
        const report = world.gems()
        const spawns = report == null || report.spawns == null ? [] : report.spawns
        for (let i = 0; i < spawns.length; i++) {
            if (spawns[i] == null || spawns[i].alive === false) continue
            if (Math.hypot((Number(spawns[i].x) || 0) - px, (Number(spawns[i].z) || 0) - pz) <= reach) empty.gems += 1
        }
    }
    if (typeof world.landmarks === 'function') {
        const marks = world.landmarks() || []
        for (let i = 0; i < marks.length; i++) {
            if (marks[i] == null) continue
            if (Math.hypot((Number(marks[i].x) || 0) - px, (Number(marks[i].z) || 0) - pz) <= reach) empty.landmarks += 1
        }
    }
    empty.foes = countWildFoes(world, px, pz, reach)
    return empty
}

function countWildFoes(world, px, pz, reach) {
    let foes = 0
    if (world != null && typeof world.getWildFoes === 'function') {
        const wild = world.getWildFoes() || []
        for (let i = 0; i < wild.length; i++) {
            const foe = wild[i]
            if (foe == null) continue
            if (foe.hostile === false) continue
            if (Math.hypot((Number(foe.x) || 0) - px, (Number(foe.z) || 0) - pz) <= reach) foes += 1
        }
        return foes
    }
    if (world == null || typeof world.npcs !== 'function') return 0
    const npcs = world.npcs() || []
    for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i]
        if (npc == null || !isHostileMood(npc.mood)) continue
        if (Math.hypot((Number(npc.x) || 0) - px, (Number(npc.z) || 0) - pz) <= reach) foes += 1
    }
    return foes
}

function applyGale(world, input) {
    if (world != null && typeof world.applyImpulse === 'function') {
        world.applyImpulse(0, 12.5, 0)
        return 'impulse'
    }
    if (input != null) input.jump = true
    return 'jump'
}

function applySpin(world, damage) {
    const spinDmg = Math.max(1, Math.round(Number(damage) || 8))
    if (world != null && typeof world.hitNearby === 'function') {
        world.hitNearby(SPIN_RADIUS, spinDmg, SPIN_KNOCKBACK)
        return { hits: 1, damage: spinDmg }
    }
    if (world == null || typeof world.npcs !== 'function' || typeof world.hit !== 'function') {
        return { hits: 0, damage: spinDmg }
    }
    const pose = typeof world.pose === 'function' ? world.pose() : { x: 0, z: 0 }
    const px = pose == null ? 0 : Number(pose.x) || 0
    const pz = pose == null ? 0 : Number(pose.z) || 0
    const npcs = world.npcs() || []
    let hits = 0
    for (let i = 0; i < npcs.length; i++) {
        const npc = npcs[i]
        if (npc == null || !isHostileMood(npc.mood)) continue
        if (Math.hypot((Number(npc.x) || 0) - px, (Number(npc.z) || 0) - pz) > SPIN_RADIUS) continue
        if (world.hit(npc.id)) hits += 1
    }
    return { hits: hits, damage: spinDmg }
}

function triggerFx(world, id) {
    if (world != null && typeof world.triggerAbilityFx === 'function') world.triggerAbilityFx(id)
}

function castAbility(state, id, world, extras) {
    const def = abilityDef(id)
    const next = cloneState(state)
    if (def == null) return { state: next, ok: false, reason: 'unknown' }
    if (!isReady(next, id)) return { state: next, ok: false, reason: remainingCd(next, id) > 0 ? 'cooldown' : 'stamina' }
    next.stamina = clamp(next.stamina - def.stamina, 0, STAMINA_MAX, 0)
    next.cds[id] = def.cooldown
    next.lastCast = id
    const input = extras == null ? null : extras.input
    const attack = extras == null ? 8 : extras.attack
    const result = { state: next, ok: true, id: id, pops: [] }
    if (id === 'gale') {
        result.motion = applyGale(world, input)
        next.galeStun = GALE_STUN
        triggerFx(world, 'gale')
        result.pops.push('LIFT!')
    } else if (id === 'spin') {
        const spun = applySpin(world, attack)
        triggerFx(world, 'spin')
        result.hits = spun.hits
        result.damage = spun.damage
        result.pops.push('SPIN!')
        if (spun.hits > 0) result.pops.push('-' + spun.damage)
    } else if (id === 'aegis') {
        next.aegisLeft = AEGIS_SECONDS
        next.aegisHits = 1
        triggerFx(world, 'aegis')
        result.pops.push('WARD!')
    } else if (id === 'pulse') {
        const counts = scanFromWorld(world, PULSE_RADIUS)
        next.pulseLeft = PULSE_SECONDS
        next.pulseText = formatPulsePing(counts)
        triggerFx(world, 'pulse')
        result.scan = counts
        result.ping = next.pulseText
        result.pops.push(next.pulseText)
    }
    result.state = next
    return result
}

function aegisActive(state) {
    return state != null && (Number(state.aegisLeft) || 0) > 0 && (Number(state.aegisHits) || 0) > 0
}

function absorbAegisHit(state) {
    const next = cloneState(state)
    if (!aegisActive(next)) return { state: next, blocked: false }
    next.aegisHits = 0
    next.aegisLeft = 0
    return { state: next, blocked: true, pop: 'BOING!' }
}

function snapshotAbilities(state) {
    const src = state == null ? emptyAbilityState() : state
    const out = {}
    for (let i = 0; i < ABILITY_IDS.length; i++) {
        const id = ABILITY_IDS[i]
        const def = ABILITIES[id]
        out[id] = {
            id: id,
            name: def.name,
            cooldown: def.cooldown,
            remaining: remainingCd(src, id),
            ready: isReady(src, id),
            stamina: def.stamina,
            color: def.color,
            colorTo: def.colorTo,
        }
    }
    return {
        stamina: src.stamina,
        aegis: aegisActive(src),
        aegisLeft: src.aegisLeft,
        pulse: src.pulseText,
        pulseLeft: src.pulseLeft,
        abilities: out,
    }
}

function cloneState(state) {
    const src = state == null ? emptyAbilityState() : state
    return {
        stamina: clamp(src.stamina, 0, STAMINA_MAX, STAMINA_MAX),
        cds: {
            gale: remainingCd(src, 'gale'),
            spin: remainingCd(src, 'spin'),
            aegis: remainingCd(src, 'aegis'),
            pulse: remainingCd(src, 'pulse'),
        },
        aegisLeft: Math.max(0, Number(src.aegisLeft) || 0),
        aegisHits: Math.max(0, Math.round(Number(src.aegisHits) || 0)),
        pulseLeft: Math.max(0, Number(src.pulseLeft) || 0),
        pulseText: typeof src.pulseText === 'string' ? src.pulseText : '',
        galeStun: Math.max(0, Number(src.galeStun) || 0),
        lastCast: typeof src.lastCast === 'string' ? src.lastCast : '',
    }
}

module.exports = {
    ABILITY_IDS,
    ABILITIES,
    AEGIS_SECONDS,
    PULSE_SECONDS,
    STAMINA_MAX,
    STAMINA_REGEN,
    GALE_STUN,
    SPIN_RADIUS,
    SPIN_KNOCKBACK,
    PULSE_RADIUS,
    emptyAbilityState,
    abilityDef,
    remainingCd,
    isReady,
    tickAbilities,
    spendStamina,
    formatPulsePing,
    isHostileMood,
    scanFromWorld,
    castAbility,
    aegisActive,
    absorbAegisHit,
    snapshotAbilities,
}
