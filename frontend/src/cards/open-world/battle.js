/**
 * Turn-based battle facade. Aidyn rules live in aidyn-combat.js.
 * Peaceful villagers are never targeted unless the player struck first.
 */

const aidyn = require('./aidyn-combat')

const LOCK_RANGE = 9.5
const VICTORY_GEMS = aidyn.VICTORY_GEMS
const VICTORY_MS = 2500

function emptyBattle() {
    return {
        mode: 'idle',
        targetId: null,
        targetName: '',
        enemyHp: 0,
        enemyMaxHp: 1,
        stagger: 0,
        combo: 0,
        telegraph: false,
        playerHp: 100,
        playerMaxHp: 100,
        stamina: 100,
        pops: [],
        victory: null,
        aidyn: null,
        turnOrder: [],
    }
}

function isPeacefulTarget(target) {
    return aidyn.isPeacefulTarget(target)
}

function isHostileMood(mood) {
    return mood === 'aggro' || mood === 'provoked' || mood === 'hostile'
}

function wildFoeReady(world, id) {
    if (world == null || typeof world.getWildFoes !== 'function') return true
    const wild = world.getWildFoes() || []
    for (let i = 0; i < wild.length; i++) {
        if (wild[i] == null || wild[i].id !== id) continue
        if (wild[i].defeated === true) return false
        return wild[i].state === 'aggro' || wild[i].state === 'stagger' || wild[i].struck === true
    }
    return true
}

function collectTargets(world) {
    const out = []
    if (world == null) return out
    const seen = {}
    if (typeof world.getCombatActors === 'function') {
        const actors = world.getCombatActors() || []
        for (let i = 0; i < actors.length; i++) {
            const actor = actors[i]
            if (actor == null || actor.id == null || actor.team === 'player' || isPeacefulTarget(actor)) continue
            if (actor.team === 'foe' && wildFoeReady(world, actor.id) !== true) continue
            seen[actor.id] = true
            out.push(actor)
        }
    }
    if (typeof world.getWildFoes === 'function') {
        const wild = world.getWildFoes() || []
        for (let i = 0; i < wild.length; i++) {
            const foe = wild[i]
            if (foe == null || foe.id == null || seen[foe.id] || foe.defeated === true) continue
            if (foe.state !== 'aggro' && foe.state !== 'stagger' && foe.struck !== true) continue
            seen[foe.id] = true
            out.push(foe)
        }
    }
    if (typeof world.npcs === 'function') {
        const npcs = world.npcs() || []
        for (let i = 0; i < npcs.length; i++) {
            const npc = npcs[i]
            if (npc == null || npc.id == null || seen[npc.id]) continue
            if (!isHostileMood(npc.mood)) continue
            out.push(npc)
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
        const dist = Math.hypot((Number(targets[i].x) || 0) - px, (Number(targets[i].z) || 0) - pz)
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

function setCombatMode(world, on, detail) {
    if (world != null && typeof world.setCombatMode === 'function') world.setCombatMode(on === true, detail || null)
}

function displayTurnName(aidynState, id) {
    if (id === 'player' || (aidynState.player != null && id === aidynState.player.id)) return 'You'
    const foes = aidynState.foes || []
    for (let i = 0; i < foes.length; i++) {
        if (foes[i].id === id) return titleName(foes[i].name || 'Foe')
    }
    return titleName(String(id || 'Foe').replace(/^foe-/, '').replace(/-\d+$/, '').replace(/-/g, ' '))
}

function titleName(name) {
    return String(name || 'Foe').replace(/\b([a-z])/g, function (ch) { return ch.toUpperCase() })
}

function snapshot(aidynState) {
    if (aidynState == null) return emptyBattle()
    const foes = aidynState.foes || []
    let foe = foes[0] || null
    for (let i = 0; i < foes.length; i++) {
        if (foes[i].id === aidynState.targetId) foe = foes[i]
    }
    const caps = aidyn.computeMaxHp(aidynState.player)
    return {
        mode: aidynState.mode,
        targetId: aidynState.targetId,
        targetName: foe == null ? '' : foe.name,
        enemyHp: foe == null ? 0 : aidyn.totalHp(foe),
        enemyMaxHp: foe == null ? 1 : aidyn.computeMaxHp(foe).maxTotalHp,
        stagger: 0,
        combo: 0,
        telegraph: false,
        playerHp: aidyn.totalHp(aidynState.player),
        playerMaxHp: caps.maxTotalHp,
        stamina: aidynState.player.stamina,
        pops: aidynState.mode === 'victory' ? [] : (aidynState.pops || []),
        victory: aidynState.victory,
        aidyn: aidynState,
        turnOrder: (aidynState.order || []).map(function (id) { return displayTurnName(aidynState, id) }),
    }
}

function lockOn(state, target, world) {
    if (target == null || isPeacefulTarget(target)) return state == null ? emptyBattle() : state
    const pose = world != null && typeof world.pose === 'function' ? world.pose() : { x: 0, z: 0, yaw: 0 }
    const player = {
        id: 'player',
        name: 'Traveler',
        x: pose && pose.x,
        z: pose && pose.z,
        facing: pose && pose.yaw,
        level: 1,
        END: 12,
        STA: 10,
        STR: 8,
        DEX: 9,
        INT: 8,
        WIL: 8,
    }
    const foe = {
        id: String(target.id),
        name: target.name || 'Foe',
        x: target.x,
        z: target.z,
        y: target.y,
        facing: target.facing,
        END: Math.max(6, Math.round(Number(target.health != null ? target.health : target.hp) || 10)),
        STA: 6,
        DEX: 7,
        hostile: true,
    }
    const started = aidyn.beginTurnRing(aidyn.createBattleState(player, [foe]))
    setFocus(world, started.targetId)
    setCombatMode(world, true, combatDetail(started))
    return snapshot(started)
}

function unlock(state, world) {
    setFocus(world, null)
    setCombatMode(world, false, null)
    return emptyBattle()
}

function flee(state, world) {
    if (state == null || state.aidyn == null) return unlock(state, world)
    const next = aidyn.stepTurn(state.aidyn, { type: 'flee', roll: 0.1 })
    if (next.mode === 'fled') return unlock(state, world)
    return snapshot(next)
}

function selectTarget(state, targetId, mode) {
    if (state == null || state.aidyn == null) return state
    const next = Object.assign({}, state.aidyn, {
        targetId: targetId || state.aidyn.targetId,
        targetMode: mode === 'ranged' || mode === 'magic' ? mode : (mode === 'melee' ? 'melee' : state.aidyn.targetMode),
        foes: state.aidyn.foes.slice(),
        player: state.aidyn.player,
    })
    return snapshot(next)
}

function cycleTarget(state) {
    if (state == null || state.aidyn == null) return state
    const living = state.aidyn.foes.filter(function (foe) { return foe.defeated !== true && foe.endurance > 0 })
    if (living.length === 0) return state
    let index = 0
    for (let i = 0; i < living.length; i++) {
        if (living[i].id === state.aidyn.targetId) index = i
    }
    const nextId = living[(index + 1) % living.length].id
    return selectTarget(state, nextId, state.aidyn.targetMode)
}

function combatDetail(aidynState) {
    return {
        ringCenter: aidynState.ringCenter,
        ringRadius: aidynState.ringRadius,
        closeCombat: aidynState.closeCombat,
        targetId: aidynState.targetId,
        mode: aidynState.mode,
        targetMode: aidynState.targetMode,
        player: { x: aidynState.player.x, y: aidynState.player.y, z: aidynState.player.z, facing: aidynState.player.facing },
        foes: (aidynState.foes || []).map(function (foe) {
            return { id: foe.id, name: foe.name, x: foe.x, y: foe.y, z: foe.z, facing: foe.facing, defeated: foe.defeated === true }
        }),
    }
}

function settleWorldFight(world, aidynState) {
    if (world == null || aidynState == null) return
    if (typeof world.syncCombatFoes === 'function') world.syncCombatFoes(aidynState.foes || [])
    if (aidynState.mode === 'victory' && typeof world.settleCombatVictory === 'function') {
        const ids = (aidynState.foes || []).map(function (foe) { return foe.id })
        world.settleCombatVictory(ids)
    }
}

function act(state, action, world) {
    if (state == null || state.aidyn == null) return state == null ? emptyBattle() : state
    if (state.mode === 'victory' || state.mode === 'defeat' || state.aidyn.mode === 'victory' || state.aidyn.mode === 'defeat') {
        return state
    }
    if (state.aidyn.mode === 'player-turn' && action && action.type === 'ai') return state
    let next = state.aidyn
    if (action && action.type === 'attack' && next.targetMode === 'ranged') action = Object.assign({}, action, { ranged: true })
    if (action && action.targetId == null && next.targetId) action = Object.assign({}, action, { targetId: next.targetId })
    if (action && action.hasCover == null && world != null && typeof world.hasCoverBetween === 'function' && next.targetId) {
        action = Object.assign({}, action, { hasCover: world.hasCoverBetween(next.player.id, next.targetId) === true })
    }
    const spellId = action && action.type === 'spell' ? action.spell : null
    next = aidyn.stepTurn(next, action)
    if (next.mode === 'enemy-turn') next = aidyn.stepTurn(next, { type: 'ai' })
    if (spellId && world != null && typeof world.triggerAidynSpellFx === 'function') {
        world.triggerAidynSpellFx(spellId, next.targetId)
    }
    if (next.mode === 'fled') return unlock(state, world)
    settleWorldFight(world, next)
    if (next.mode === 'victory' || next.mode === 'defeat') {
        setFocus(world, next.targetId)
        setCombatMode(world, true, combatDetail(next))
    } else {
        setCombatMode(world, true, combatDetail(next))
    }
    return snapshot(next)
}

function strike(state, attack, world) {
    return act(state, { type: 'attack', roll: 0.1 }, world)
}

function guard(state) {
    return act(state, { type: 'guard' }, null)
}

function dodge(state) {
    return act(state, { type: 'guard' }, null)
}

function maybeEngage(state, world, range) {
    if (state != null && state.mode !== 'idle' && state.mode !== 'defeat' && state.mode !== 'fled') return state
    const target = nearestHostile(world, range)
    if (target == null) return state == null ? emptyBattle() : state
    return lockOn(state, target, world)
}

function triggerVictory(state, name) {
    const base = state && state.aidyn ? state.aidyn : aidyn.createBattleState({}, [{ id: 'foe', name: name || 'Foe', hostile: true }])
    base.mode = 'victory'
    base.victory = { name: name || (base.foes[0] && base.foes[0].name) || 'Foe', gems: VICTORY_GEMS, xp: aidyn.VICTORY_XP }
    base.player.xp += aidyn.VICTORY_XP
    base.pops = []
    if (Array.isArray(base.foes)) {
        base.foes = base.foes.map(function (foe) {
            const next = Object.assign({}, foe)
            next.defeated = true
            next.endurance = 0
            return next
        })
    }
    return snapshot(base)
}

function dismissVictory(state, world) {
    if (world != null) {
        setFocus(world, null)
        setCombatMode(world, false, null)
    }
    return emptyBattle()
}

function tickBattle(state) {
    return state == null ? emptyBattle() : state
}

function heartsRow(hp, maxHp) {
    const max = Math.max(1, Math.round(Number(maxHp) || 100))
    const now = Math.max(0, Math.min(max, Number(hp) || 0))
    const slots = 5
    const filled = Math.round((now / max) * slots)
    let row = ''
    for (let i = 0; i < slots; i++) row += i < filled ? '♥' : '♡'
    return row
}

function train(state, key) {
    if (state == null || state.aidyn == null) return state
    const trained = aidyn.spendXpOnStat(state.aidyn.player, key)
    if (!trained.ok) return state
    const next = Object.assign({}, state.aidyn, { player: trained.unit })
    return snapshot(next)
}

module.exports = {
    LOCK_RANGE,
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
    strike,
    guard,
    dodge,
    act,
    maybeEngage,
    triggerVictory,
    dismissVictory,
    tickBattle,
    heartsRow,
    train,
    snapshot,
    selectTarget,
    cycleTarget,
}
