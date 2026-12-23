/**
 * Zelda-style lock-on battle state machine. Pure and unit-testable.
 * Never targets peaceful villagers unless they are already hostile.
 */

const TELEGRAPH_SECONDS = 0.65
const PERFECT_WINDOW = 0.25
const FLURRY_SECONDS = 0.4
const HIT_STOP = 0.045
const GUARD_STUN = 0.7
const AEGIS_STUN = 0.6
const COMBO_WINDOW = 0.85
const COMBO_MULT = [1, 1.15, 1.5]
const DODGE_STAMINA = 16
const STRIKE_STAMINA = 8
const LOCK_RANGE = 9.5
const BASE_FOE_HP = 36
const VICTORY_GEMS = 5
const VICTORY_MS = 2500

function clamp(value, min, max, fallback) {
    const number = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(number)) return fallback
    return Math.min(max, Math.max(min, number))
}

function isHostileMood(mood) {
    return mood === 'aggro' || mood === 'provoked' || mood === 'hostile'
}

function isPeacefulTarget(target) {
    if (target == null) return true
    if (target.hostile === true) return false
    if (target.hostile === false) return true
    if (isHostileMood(target.mood)) return false
    if (target.mood === 'peaceful' || target.mood === 'neutral' || target.temperament === 'calm') return true
    return target.mood == null && target.hostile !== true
}

function emptyBattle() {
    return {
        mode: 'idle',
        targetId: null,
        targetName: '',
        enemyHp: 0,
        enemyMaxHp: BASE_FOE_HP,
        stagger: 0,
        combo: 0,
        comboWait: 0,
        telegraph: false,
        telegraphLeft: 0,
        telegraphAge: 0,
        flurryLeft: 0,
        guarding: false,
        playerHp: 100,
        playerMaxHp: 100,
        stamina: 100,
        pops: [],
        victory: null,
        hitStop: 0,
        shake: 0,
        flash: 0,
        foeWait: 1.4,
        lastAction: '',
    }
}

function cloneBattle(state) {
    const src = state == null ? emptyBattle() : state
    return {
        mode: src.mode || 'idle',
        targetId: src.targetId == null ? null : src.targetId,
        targetName: typeof src.targetName === 'string' ? src.targetName : '',
        enemyHp: Math.max(0, Number(src.enemyHp) || 0),
        enemyMaxHp: Math.max(1, Number(src.enemyMaxHp) || BASE_FOE_HP),
        stagger: Math.max(0, Number(src.stagger) || 0),
        combo: Math.max(0, Math.round(Number(src.combo) || 0)),
        comboWait: Math.max(0, Number(src.comboWait) || 0),
        telegraph: src.telegraph === true,
        telegraphLeft: Math.max(0, Number(src.telegraphLeft) || 0),
        telegraphAge: Math.max(0, Number(src.telegraphAge) || 0),
        flurryLeft: Math.max(0, Number(src.flurryLeft) || 0),
        guarding: src.guarding === true,
        playerHp: Math.max(0, Number(src.playerHp) || 0),
        playerMaxHp: Math.max(1, Number(src.playerMaxHp) || 100),
        stamina: clamp(src.stamina, 0, 100, 100),
        pops: Array.isArray(src.pops) ? src.pops.slice() : [],
        victory: src.victory == null ? null : Object.assign({}, src.victory),
        hitStop: Math.max(0, Number(src.hitStop) || 0),
        shake: Math.max(0, Number(src.shake) || 0),
        flash: Math.max(0, Number(src.flash) || 0),
        foeWait: Math.max(0, Number(src.foeWait) || 0),
        lastAction: typeof src.lastAction === 'string' ? src.lastAction : '',
    }
}

function pushPop(state, text, kind) {
    state.pops = state.pops.concat([{ id: String(Date.now()) + '-' + state.pops.length, text: String(text), kind: kind || 'hit', age: 0 }])
    if (state.pops.length > 8) state.pops = state.pops.slice(state.pops.length - 8)
}

function collectTargets(world) {
    const out = []
    if (world == null) return out
    const seen = {}
    if (typeof world.getWildFoes === 'function') {
        const wild = world.getWildFoes() || []
        for (let i = 0; i < wild.length; i++) {
            const foe = wild[i]
            if (foe == null || foe.id == null) continue
            if (isPeacefulTarget(foe)) continue
            seen[foe.id] = true
            out.push({
                id: String(foe.id),
                name: foe.name || 'Wild foe',
                x: Number(foe.x) || 0,
                z: Number(foe.z) || 0,
                health: foe.health,
                maxHealth: foe.maxHealth,
                mood: foe.mood || 'aggro',
                hostile: true,
            })
        }
    }
    if (typeof world.npcs === 'function') {
        const npcs = world.npcs() || []
        for (let i = 0; i < npcs.length; i++) {
            const npc = npcs[i]
            if (npc == null || npc.id == null || seen[npc.id]) continue
            if (!isHostileMood(npc.mood)) continue
            out.push({
                id: String(npc.id),
                name: npc.name || 'Foe',
                x: Number(npc.x) || 0,
                z: Number(npc.z) || 0,
                health: npc.health,
                maxHealth: npc.maxHealth,
                mood: npc.mood,
                hostile: true,
            })
        }
    }
    return out
}

function nearestHostile(world, range) {
    const reach = Number(range) > 0 ? Number(range) : LOCK_RANGE
    const pose = world != null && typeof world.pose === 'function' ? world.pose() : { x: 0, z: 0 }
    const px = pose == null ? 0 : Number(pose.x) || 0
    const pz = pose == null ? 0 : Number(pose.z) || 0
    const targets = collectTargets(world)
    let best = null
    let bestDist = reach
    for (let i = 0; i < targets.length; i++) {
        const dist = Math.hypot(targets[i].x - px, targets[i].z - pz)
        if (dist <= bestDist) {
            bestDist = dist
            best = targets[i]
        }
    }
    return best
}

function setFocus(world, targetId) {
    if (world != null && typeof world.setBattleFocus === 'function') world.setBattleFocus(targetId)
}

function lockOn(state, target, world) {
    const next = cloneBattle(state)
    if (target == null || isPeacefulTarget(target)) return next
    next.mode = 'locked'
    next.targetId = String(target.id)
    next.targetName = target.name || 'Foe'
    next.enemyMaxHp = Math.max(1, Math.round(Number(target.maxHealth) || Number(target.health) || BASE_FOE_HP))
    next.enemyHp = Math.max(1, Math.round(Number(target.health) || next.enemyMaxHp))
    next.stagger = 0
    next.combo = 0
    next.telegraph = false
    next.telegraphLeft = 0
    next.foeWait = 1.15
    next.victory = null
    setFocus(world, next.targetId)
    return next
}

function unlock(state, world) {
    const next = emptyBattle()
    next.playerHp = state == null ? 100 : state.playerHp
    next.playerMaxHp = state == null ? 100 : state.playerMaxHp
    next.stamina = state == null ? 100 : state.stamina
    setFocus(world, null)
    return next
}

function flee(state, world) {
    const next = unlock(state, world)
    next.lastAction = 'flee'
    return next
}

function comboMultiplier(comboIndex) {
    const index = Math.max(0, Math.min(2, Math.round(Number(comboIndex) || 0)))
    return COMBO_MULT[index]
}

function strike(state, attack, world) {
    const next = cloneBattle(state)
    if (next.mode !== 'locked' && next.mode !== 'flurry') return next
    if (next.stamina < 1) return next
    const step = next.comboWait > 0 ? Math.min(2, next.combo) : 0
    const mult = comboMultiplier(step) * (next.mode === 'flurry' ? 1.35 : 1)
    const damage = Math.max(1, Math.round((Number(attack) || 8) * mult))
    next.stamina = Math.max(0, next.stamina - STRIKE_STAMINA)
    next.enemyHp = Math.max(0, next.enemyHp - damage)
    next.combo = step + 1
    if (next.combo > 3) next.combo = 1
    next.comboWait = COMBO_WINDOW
    next.hitStop = HIT_STOP
    next.shake = 0.12
    next.flash = 0.08
    next.lastAction = 'strike'
    pushPop(next, step === 2 ? '-' + damage + '!' : '-' + damage, 'damage')
    pushPop(next, step === 2 ? 'BONK!' : 'DING!', 'call')
    if (world != null && next.targetId != null && typeof world.hit === 'function') world.hit(next.targetId)
    if (next.enemyHp <= 0) return beginVictory(next, world)
    return next
}

function guard(state) {
    const next = cloneBattle(state)
    if (next.mode !== 'locked' && next.mode !== 'flurry') return next
    next.guarding = true
    next.lastAction = 'guard'
    return next
}

function releaseGuard(state) {
    const next = cloneBattle(state)
    next.guarding = false
    return next
}

function dodge(state) {
    const next = cloneBattle(state)
    if (next.mode !== 'locked' && next.mode !== 'flurry') return next
    if (next.stamina < DODGE_STAMINA) return next
    next.stamina = Math.max(0, next.stamina - DODGE_STAMINA)
    next.lastAction = 'dodge'
    const perfect = next.telegraph && next.telegraphLeft <= PERFECT_WINDOW && next.telegraphLeft > 0
    if (perfect) {
        next.mode = 'flurry'
        next.flurryLeft = FLURRY_SECONDS
        next.telegraph = false
        next.telegraphLeft = 0
        next.flash = 0.18
        pushPop(next, 'FLURRY!', 'flurry')
    } else {
        pushPop(next, 'WHOOSH', 'dodge')
    }
    return next
}

function startTelegraph(state) {
    const next = cloneBattle(state)
    if (next.mode !== 'locked' && next.mode !== 'flurry') return next
    if (next.stagger > 0) return next
    next.telegraph = true
    next.telegraphLeft = TELEGRAPH_SECONDS
    next.telegraphAge = 0
    return next
}

function resolveTelegraph(state, aegisBlock) {
    const next = cloneBattle(state)
    next.telegraph = false
    next.telegraphLeft = 0
    if (aegisBlock === true) {
        next.stagger = AEGIS_STUN
        pushPop(next, 'BOING!', 'parry')
        return next
    }
    if (next.guarding) {
        next.stagger = GUARD_STUN
        pushPop(next, 'PARRY!', 'parry')
        next.guarding = false
        return next
    }
    if (next.mode === 'flurry') return next
    const hurt = 10
    next.playerHp = Math.max(0, next.playerHp - hurt)
    pushPop(next, 'BONK!', 'hurt')
    if (next.playerHp <= 0) {
        next.mode = 'defeat'
        next.targetId = next.targetId
    }
    return next
}

function beginVictory(state, world) {
    const next = cloneBattle(state)
    next.mode = 'victory'
    next.enemyHp = 0
    next.telegraph = false
    next.victory = {
        name: next.targetName || 'Foe',
        gems: VICTORY_GEMS,
        left: VICTORY_MS / 1000,
    }
    pushPop(next, 'NICE!', 'victory')
    setFocus(world, null)
    return next
}

function triggerVictory(state, name) {
    const next = cloneBattle(state)
    if (next.targetName === '' && typeof name === 'string') next.targetName = name
    if (next.targetName === '') next.targetName = 'Foe'
    return beginVictory(next, null)
}

function dismissVictory(state) {
    const next = unlock(state, null)
    next.lastAction = 'victory'
    return next
}

function tickBattle(state, dt, extras) {
    const next = cloneBattle(state)
    const step = Math.max(0, Number(dt) || 0)
    const frozen = next.hitStop > 0
    const sim = frozen ? 0 : step
    next.hitStop = Math.max(0, next.hitStop - step)
    next.shake = Math.max(0, next.shake - step)
    next.flash = Math.max(0, next.flash - step)
    next.stagger = Math.max(0, next.stagger - sim)
    next.comboWait = Math.max(0, next.comboWait - sim)
    if (next.comboWait <= 0) next.combo = 0
    if (next.flurryLeft > 0) {
        next.flurryLeft = Math.max(0, next.flurryLeft - sim)
        if (next.flurryLeft <= 0 && next.mode === 'flurry') next.mode = 'locked'
    }
    for (let i = 0; i < next.pops.length; i++) next.pops[i] = Object.assign({}, next.pops[i], { age: (next.pops[i].age || 0) + step })
    next.pops = next.pops.filter(function (pop) { return (pop.age || 0) < 0.9 })
    if (next.mode === 'victory' && next.victory != null) {
        next.victory.left = Math.max(0, (Number(next.victory.left) || 0) - step)
        if (next.victory.left <= 0) return dismissVictory(next)
        return next
    }
    if (next.mode !== 'locked' && next.mode !== 'flurry') {
        if (next.stamina < 100) next.stamina = Math.min(100, next.stamina + 18 * step)
        return next
    }
    if (next.stamina < 100) next.stamina = Math.min(100, next.stamina + 14 * sim)
    if (extras != null && extras.playerHp != null) next.playerHp = extras.playerHp
    if (extras != null && extras.playerMaxHp != null) next.playerMaxHp = extras.playerMaxHp
    if (next.telegraph) {
        next.telegraphLeft = Math.max(0, next.telegraphLeft - sim)
        next.telegraphAge += sim
        if (next.telegraphLeft <= 0) {
            const blocked = extras != null && extras.aegis === true
            return resolveTelegraph(next, blocked)
        }
        return next
    }
    next.foeWait = Math.max(0, next.foeWait - sim)
    if (next.foeWait <= 0 && next.stagger <= 0) {
        next.telegraph = true
        next.telegraphLeft = TELEGRAPH_SECONDS
        next.telegraphAge = 0
        next.foeWait = 1.55
    }
    if (next.playerHp <= 0) next.mode = 'defeat'
    return next
}

function maybeEngage(state, world, range) {
    if (state != null && state.mode !== 'idle' && state.mode !== 'defeat') return cloneBattle(state)
    const target = nearestHostile(world, range)
    if (target == null) return state == null ? emptyBattle() : cloneBattle(state)
    return lockOn(state, target, world)
}

function heartsRow(hp, maxHp) {
    const max = Math.max(1, Math.round(Number(maxHp) || 100))
    const now = clamp(hp, 0, max, max)
    const slots = 5
    const filled = Math.round((now / max) * slots)
    let row = ''
    for (let i = 0; i < slots; i++) row += i < filled ? '♥' : '♡'
    return row
}

module.exports = {
    TELEGRAPH_SECONDS,
    PERFECT_WINDOW,
    FLURRY_SECONDS,
    HIT_STOP,
    COMBO_MULT,
    DODGE_STAMINA,
    STRIKE_STAMINA,
    LOCK_RANGE,
    BASE_FOE_HP,
    VICTORY_GEMS,
    VICTORY_MS,
    emptyBattle,
    isPeacefulTarget,
    isHostileMood,
    collectTargets,
    nearestHostile,
    lockOn,
    unlock,
    flee,
    comboMultiplier,
    strike,
    guard,
    releaseGuard,
    dodge,
    startTelegraph,
    resolveTelegraph,
    beginVictory,
    triggerVictory,
    dismissVictory,
    tickBattle,
    maybeEngage,
    heartsRow,
}
