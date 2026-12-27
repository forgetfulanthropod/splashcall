/**
 * Aidyn Chronicles: The First Mage (N64) turn-based combat rules.
 * Pure and deterministic. No rendering, no network.
 */

const AIDYN_SPELLS = {
    fireball: { id: 'fireball', name: 'Fireball', school: 'elemental', staminaCost: 6, power: 14, kind: 'damage' },
    lightning: { id: 'lightning', name: 'Lightning', school: 'elemental', staminaCost: 7, power: 12, kind: 'damage', pierce: true },
    'air-shield': { id: 'air-shield', name: 'Air Shield', school: 'naming', staminaCost: 5, power: 0, kind: 'buff', turns: 3 },
    weakness: { id: 'weakness', name: 'Weakness', school: 'naming', staminaCost: 4, power: 0, kind: 'debuff', turns: 3 },
    haste: { id: 'haste', name: 'Haste', school: 'star', staminaCost: 5, power: 0, kind: 'buff', turns: 3 },
    'sense-aura': { id: 'sense-aura', name: 'Sense Aura', school: 'star', staminaCost: 3, power: 0, kind: 'sense' },
    heal: { id: 'heal', name: 'Heal', school: 'neutral', staminaCost: 4, power: 12, kind: 'heal' },
}

const AIDYN_ARMOR_PRESETS = {
    light: { id: 'light', defense: 1, weight: 0.5 },
    medium: { id: 'medium', defense: 3, weight: 1.6 },
    heavy: { id: 'heavy', defense: 5, weight: 3.0 },
}

const AIDYN_POTIONS = {
    'healing-potion': { id: 'healing-potion', name: 'Healing Potion', heal: 16, stamina: 0 },
    'stamina-tonic': { id: 'stamina-tonic', name: 'Stamina Tonic', heal: 0, stamina: 12 },
}

const MELEE_REACH = 2.8
const BOW_REACH = 18
const CLOSE_ENTER = 2.6
const CLOSE_RING = 2.4
const HIGH_GROUND_M = 0.75
const BACKSTAB_COS = 0.45
const STAT_BASE_COST = 4
const SKILL_BASE_COST = 3
const VICTORY_XP = 12
const VICTORY_GEMS = 5

function clamp(value, min, max, fallback) {
    const number = typeof value === 'number' ? value : Number(value)
    if (!Number.isFinite(number)) return fallback
    return Math.min(max, Math.max(min, number))
}

function rank(value, fallback) {
    return Math.max(0, Math.round(clamp(value, 0, 40, fallback)))
}

function armorPreset(armor) {
    if (armor && typeof armor === 'object' && AIDYN_ARMOR_PRESETS[armor.id]) return AIDYN_ARMOR_PRESETS[armor.id]
    if (typeof armor === 'string' && AIDYN_ARMOR_PRESETS[armor]) return AIDYN_ARMOR_PRESETS[armor]
    return AIDYN_ARMOR_PRESETS.light
}

function computeMaxHp(combatant) {
    const level = Math.max(1, rank(combatant && combatant.level, 1))
    const sta = rank(combatant && combatant.STA, 8)
    const end = Math.max(1, rank(combatant && combatant.END, 12))
    return {
        maxBonusHp: level,
        maxStamina: sta,
        maxEndurance: end,
        maxTotalHp: end + sta + level,
    }
}

function createCombatant(input) {
    const src = input == null ? {} : input
    const level = Math.max(1, rank(src.level, 1))
    const stats = {
        INT: rank(src.INT, 8),
        WIL: rank(src.WIL, 8),
        DEX: rank(src.DEX, 8),
        END: Math.max(1, rank(src.END, 12)),
        STR: rank(src.STR, 8),
        STA: Math.max(1, rank(src.STA, 10)),
    }
    const caps = computeMaxHp({ level: level, STA: stats.STA, END: stats.END })
    const armor = armorPreset(src.armor)
    return {
        id: typeof src.id === 'string' && src.id.length > 0 ? src.id : 'hero',
        name: typeof src.name === 'string' && src.name.length > 0 ? src.name : 'Traveler',
        side: src.side === 'foe' ? 'foe' : 'player',
        INT: stats.INT,
        WIL: stats.WIL,
        DEX: stats.DEX,
        END: stats.END,
        STR: stats.STR,
        STA: stats.STA,
        level: level,
        xp: Math.max(0, Math.round(Number(src.xp) || 0)),
        skills: {
            sword: rank(src.skills && src.skills.sword, 1),
            bow: rank(src.skills && src.skills.bow, 0),
            shield: rank(src.skills && src.skills.shield, 0),
            stealth: rank(src.skills && src.skills.stealth, 0),
            healer: rank(src.skills && src.skills.healer, 0),
            wizard: rank(src.skills && src.skills.wizard, 0),
        },
        bonusHp: src.bonusHp == null ? caps.maxBonusHp : clamp(src.bonusHp, 0, caps.maxBonusHp, caps.maxBonusHp),
        stamina: src.stamina == null ? caps.maxStamina : clamp(src.stamina, 0, caps.maxStamina, caps.maxStamina),
        endurance: src.endurance == null ? caps.maxEndurance : clamp(src.endurance, 0, caps.maxEndurance, caps.maxEndurance),
        x: Number(src.x) || 0,
        z: Number(src.z) || 0,
        y: Number(src.y) || 0,
        facing: Number(src.facing) || 0,
        armor: armor.id,
        defense: armor.defense + rank(src.skills && src.skills.shield, 0),
        guarding: false,
        hasteTurns: 0,
        shieldTurns: 0,
        weaknessTurns: 0,
        defeated: false,
        weapon: src.weapon === 'bow' ? 'bow' : 'sword',
    }
}

function cloneCombatant(unit) {
    const next = createCombatant(unit)
    next.bonusHp = unit.bonusHp
    next.stamina = unit.stamina
    next.endurance = unit.endurance
    next.guarding = unit.guarding === true
    next.hasteTurns = Math.max(0, Math.round(Number(unit.hasteTurns) || 0))
    next.shieldTurns = Math.max(0, Math.round(Number(unit.shieldTurns) || 0))
    next.weaknessTurns = Math.max(0, Math.round(Number(unit.weaknessTurns) || 0))
    next.defeated = unit.defeated === true || unit.endurance <= 0
    next.defense = unit.defense
    next.weapon = unit.weapon === 'bow' ? 'bow' : 'sword'
    next.xp = Math.max(0, Math.round(Number(unit.xp) || 0))
    return next
}

function totalHp(unit) {
    return Math.max(0, (unit.bonusHp || 0) + (unit.stamina || 0) + (unit.endurance || 0))
}

function applyDamage(unit, amount) {
    const next = cloneCombatant(unit)
    let left = Math.max(0, Math.round(Number(amount) || 0))
    const order = []
    const fromBonus = Math.min(next.bonusHp, left)
    if (fromBonus > 0) {
        next.bonusHp -= fromBonus
        left -= fromBonus
        order.push('bonusHp')
    }
    const fromSta = Math.min(next.stamina, left)
    if (fromSta > 0) {
        next.stamina -= fromSta
        left -= fromSta
        order.push('stamina')
    }
    const fromEnd = Math.min(next.endurance, left)
    if (fromEnd > 0) {
        next.endurance -= fromEnd
        left -= fromEnd
        order.push('endurance')
    }
    if (next.endurance <= 0) {
        next.endurance = 0
        next.defeated = true
    }
    return { unit: next, dealt: Math.max(0, Math.round(Number(amount) || 0)) - left, order: order, defeated: next.defeated }
}

function applyHealing(unit, amount) {
    const next = cloneCombatant(unit)
    const caps = computeMaxHp(next)
    let left = Math.max(0, Math.round(Number(amount) || 0))
    const order = []
    const endRoom = caps.maxEndurance - next.endurance
    const toEnd = Math.min(Math.max(0, endRoom), left)
    if (toEnd > 0) {
        next.endurance += toEnd
        left -= toEnd
        order.push('endurance')
    }
    const staRoom = caps.maxStamina - next.stamina
    const toSta = Math.min(Math.max(0, staRoom), left)
    if (toSta > 0) {
        next.stamina += toSta
        left -= toSta
        order.push('stamina')
    }
    const bonusRoom = caps.maxBonusHp - next.bonusHp
    const toBonus = Math.min(Math.max(0, bonusRoom), left)
    if (toBonus > 0) {
        next.bonusHp += toBonus
        left -= toBonus
        order.push('bonusHp')
    }
    if (next.endurance > 0) next.defeated = false
    return { unit: next, healed: Math.max(0, Math.round(Number(amount) || 0)) - left, order: order }
}

function spendStamina(unit, cost) {
    const next = cloneCombatant(unit)
    const need = Math.max(0, Math.round(Number(cost) || 0))
    if (next.stamina <= 0 || next.stamina < need) {
        return { unit: next, ok: false, reason: 'stamina' }
    }
    next.stamina -= need
    return { unit: next, ok: true, spent: need }
}

function effectiveDex(unit) {
    const haste = unit && unit.hasteTurns > 0 ? 4 : 0
    return rank(unit && unit.DEX, 0) + haste
}

function computeMoveRadius(unit, closeCombat) {
    if (closeCombat === true) return CLOSE_RING
    const armor = armorPreset(unit && unit.armor)
    const dex = effectiveDex(unit)
    return clamp(3.5 + dex * 0.35 - armor.weight * 0.45, 2.2, 12)
}

function computeTurnOrder(units) {
    const list = Array.isArray(units) ? units.filter(function (unit) { return unit && unit.defeated !== true && unit.endurance > 0 }) : []
    return list.slice().sort(function (a, b) {
        const delta = effectiveDex(b) - effectiveDex(a)
        if (delta !== 0) return delta
        return String(a.id).localeCompare(String(b.id))
    }).map(function (unit) { return unit.id })
}

function facingCos(attacker, target) {
    const dx = (Number(target.x) || 0) - (Number(attacker.x) || 0)
    const dz = (Number(target.z) || 0) - (Number(attacker.z) || 0)
    const attackDir = Math.atan2(dx, dz)
    let delta = attackDir - (Number(target.facing) || 0)
    while (delta > Math.PI) delta -= Math.PI * 2
    while (delta < -Math.PI) delta += Math.PI * 2
    return Math.cos(delta)
}

function computeBackstabBonus(attacker, target) {
    const cosine = facingCos(attacker, target)
    const backstab = cosine > BACKSTAB_COS
    const stealth = rank(attacker && attacker.skills && attacker.skills.stealth, 0)
    return {
        backstab: backstab,
        ignoreShield: backstab,
        accuracy: backstab ? 0.12 + stealth * 0.03 : 0,
        damageMult: backstab ? 1.25 + stealth * 0.08 : 1,
        cosine: cosine,
    }
}

function computeHighGroundBonus(attacker, target) {
    const rise = (Number(attacker && attacker.y) || 0) - (Number(target && target.y) || 0)
    const high = rise >= HIGH_GROUND_M
    return {
        highGround: high,
        accuracy: high ? 0.12 : 0,
        damageMult: high ? 1.15 : 1,
        rise: rise,
    }
}

function computeRangedCover(hasCover, ranged) {
    const covered = ranged === true && hasCover === true
    return {
        cover: covered,
        hitMult: covered ? 0.75 : 1,
        damageMult: covered ? 0.8 : 1,
    }
}

function distance(a, b) {
    return Math.hypot((Number(a.x) || 0) - (Number(b.x) || 0), (Number(a.z) || 0) - (Number(b.z) || 0))
}

function hitChance(attacker, target, mods) {
    let chance = 0.62 + (effectiveDex(attacker) - rank(target.DEX, 0)) * 0.02 + (mods.accuracy || 0)
    chance *= mods.hitMult == null ? 1 : mods.hitMult
    if (target.guarding && !mods.ignoreShield) chance -= 0.12
    return clamp(chance, 0.15, 0.95, 0.62)
}

function resolveAttack(attacker, target, options) {
    const opts = options == null ? {} : options
    const ranged = opts.ranged === true || attacker.weapon === 'bow' && opts.melee !== true
    const reach = ranged ? BOW_REACH : MELEE_REACH
    const dist = distance(attacker, target)
    const backstab = computeBackstabBonus(attacker, target)
    const high = computeHighGroundBonus(attacker, target)
    const cover = computeRangedCover(opts.hasCover === true, ranged)
    const badges = []
    if (backstab.backstab) badges.push('Backstab')
    if (high.highGround) badges.push('High Ground')
    if (cover.cover) badges.push('Cover')
    if (target.guarding && !backstab.ignoreShield) badges.push('Guarded')
    if (dist > reach) {
        return { hit: false, damage: 0, reason: 'range', badges: badges, target: cloneCombatant(target), attacker: cloneCombatant(attacker) }
    }
    const chance = hitChance(attacker, target, {
        accuracy: backstab.accuracy + high.accuracy,
        hitMult: cover.hitMult,
        ignoreShield: backstab.ignoreShield,
    })
    const roll = opts.roll == null ? 0.2 : Number(opts.roll)
    if (roll > chance) {
        return { hit: false, damage: 0, reason: 'miss', chance: chance, badges: badges, target: cloneCombatant(target), attacker: cloneCombatant(attacker) }
    }
    const skill = ranged ? rank(attacker.skills && attacker.skills.bow, 0) : rank(attacker.skills && attacker.skills.sword, 1)
    let raw = Math.max(1, Math.round(rank(attacker.STR, 8) * 0.7 + skill * 1.4 + attacker.level))
    if (attacker.weaknessTurns > 0) raw = Math.max(1, Math.round(raw * 0.75))
    raw = Math.round(raw * backstab.damageMult * high.damageMult * cover.damageMult)
    let defense = rank(target.defense, 0) + (target.shieldTurns > 0 ? 3 : 0)
    if (target.guarding && !backstab.ignoreShield) defense += 2 + rank(target.skills && target.skills.shield, 0)
    if (backstab.ignoreShield) defense = Math.max(0, defense - rank(target.skills && target.skills.shield, 0) - (target.guarding ? 2 : 0))
    const damage = Math.max(1, raw - Math.floor(defense / 2))
    const hurt = applyDamage(target, damage)
    const bonus = effectiveDex(attacker) >= rank(target.DEX, 0) + 4 || attacker.hasteTurns > 0
    return {
        hit: true,
        damage: hurt.dealt,
        chance: chance,
        badges: badges,
        order: hurt.order,
        bonusAttack: bonus,
        target: hurt.unit,
        attacker: cloneCombatant(attacker),
        pop: hurt.unit.defeated ? 'KNOCKED OUT!' : 'BONK!',
    }
}

function resolveSpell(caster, target, spellId, options) {
    const spell = AIDYN_SPELLS[spellId]
    const opts = options == null ? {} : options
    if (spell == null) return { ok: false, reason: 'unknown', caster: cloneCombatant(caster), target: cloneCombatant(target) }
    const paid = spendStamina(caster, spell.staminaCost)
    if (!paid.ok) return { ok: false, reason: 'stamina', spell: spell, caster: paid.unit, target: cloneCombatant(target) }
    const nextCaster = paid.unit
    let nextTarget = cloneCombatant(target)
    const result = { ok: true, spell: spell, caster: nextCaster, target: nextTarget, badges: [spell.school], log: spell.name }
    if (spell.kind === 'damage') {
        const resist = rank(nextTarget.WIL, 0)
        const power = spell.power + rank(nextCaster.INT, 0) + rank(nextCaster.skills && nextCaster.skills.wizard, 0)
        const damage = Math.max(1, power - Math.floor(resist / 2) - (spell.pierce ? 0 : Math.floor(rank(nextTarget.defense, 0) / 3)))
        const hurt = applyDamage(nextTarget, damage)
        result.target = hurt.unit
        result.damage = hurt.dealt
        result.order = hurt.order
        result.pop = hurt.unit.defeated ? 'KNOCKED OUT!' : 'DING!'
    } else if (spell.id === 'heal') {
        const healed = applyHealing(nextCaster, spell.power + rank(nextCaster.skills && nextCaster.skills.healer, 0) * 2 + Math.floor(rank(nextCaster.INT, 0) / 2))
        result.caster = healed.unit
        result.healed = healed.healed
        result.order = healed.order
        result.pop = 'HEAL!'
    } else if (spell.id === 'air-shield') {
        nextCaster.shieldTurns = spell.turns
        nextCaster.defense += 3
        result.caster = nextCaster
    } else if (spell.id === 'weakness') {
        nextTarget.weaknessTurns = spell.turns
        result.target = nextTarget
    } else if (spell.id === 'haste') {
        nextCaster.hasteTurns = spell.turns
        result.caster = nextCaster
        result.bonusAttack = true
    } else if (spell.id === 'sense-aura') {
        result.sense = {
            name: nextTarget.name,
            INT: nextTarget.INT,
            WIL: nextTarget.WIL,
            DEX: nextTarget.DEX,
            STR: nextTarget.STR,
            endurance: nextTarget.endurance,
            stamina: nextTarget.stamina,
            bonusHp: nextTarget.bonusHp,
            weakness: nextTarget.WIL < nextCaster.INT ? 'spells' : 'melee',
        }
    }
    if (opts.now != null) result.now = opts.now
    return result
}

function resolvePotion(unit, potionId) {
    const potion = AIDYN_POTIONS[potionId]
    if (potion == null) return { ok: false, reason: 'unknown', unit: cloneCombatant(unit) }
    let next = cloneCombatant(unit)
    let order = []
    if (potion.heal > 0) {
        const healed = applyHealing(next, potion.heal)
        next = healed.unit
        order = healed.order
    }
    if (potion.stamina > 0) {
        const caps = computeMaxHp(next)
        next.stamina = Math.min(caps.maxStamina, next.stamina + potion.stamina)
        if (order.indexOf('stamina') < 0) order.push('stamina')
    }
    return { ok: true, unit: next, potion: potion, order: order, pop: 'TONIC!' }
}

function trainCost(base, currentRank) {
    return Math.max(1, Math.round(Number(base) || 1)) * (Math.max(0, Math.round(Number(currentRank) || 0)) + 1)
}

function spendXpOnStat(unit, key) {
    const next = cloneCombatant(unit)
    const stats = { INT: 1, WIL: 1, DEX: 1, END: 1, STR: 1, STA: 1 }
    const skills = { sword: 1, bow: 1, shield: 1, stealth: 1, healer: 1, wizard: 1 }
    if (stats[key]) {
        const cost = trainCost(STAT_BASE_COST, next[key])
        if (next.xp < cost) return { ok: false, reason: 'xp', cost: cost, unit: next }
        next.xp -= cost
        next[key] += 1
        const caps = computeMaxHp(next)
        if (key === 'STA') next.stamina = Math.min(caps.maxStamina, next.stamina + 1)
        if (key === 'END') next.endurance = Math.min(caps.maxEndurance, next.endurance + 1)
        return { ok: true, cost: cost, unit: next, rank: next[key] }
    }
    if (skills[key]) {
        const cost = trainCost(SKILL_BASE_COST, next.skills[key])
        if (next.xp < cost) return { ok: false, reason: 'xp', cost: cost, unit: next }
        next.xp -= cost
        next.skills[key] += 1
        return { ok: true, cost: cost, unit: next, rank: next.skills[key] }
    }
    return { ok: false, reason: 'unknown', unit: next }
}

function isPeacefulTarget(target) {
    if (target == null) return true
    if (target.hostile === true || target.struck === true) return false
    if (target.mood === 'aggro' || target.mood === 'provoked' || target.mood === 'hostile') return false
    return true
}

function createBattleState(player, foes) {
    const hero = createCombatant(Object.assign({ side: 'player', id: 'player', name: 'Traveler' }, player || {}))
    const enemies = (Array.isArray(foes) ? foes : []).map(function (foe, index) {
        return createCombatant(Object.assign({
            side: 'foe',
            id: foe && foe.id ? foe.id : 'foe-' + index,
            name: foe && foe.name ? foe.name : 'Wild foe',
            END: 10,
            STA: 6,
            STR: 7,
            DEX: 7,
        }, foe || {}))
    })
    const units = [hero].concat(enemies)
    const order = computeTurnOrder(units)
    const activeId = order[0] || hero.id
    const foe = enemies[0] || null
    const close = foe != null && distance(hero, foe) <= CLOSE_ENTER
    return {
        mode: activeId === hero.id ? 'player-turn' : 'enemy-turn',
        player: hero,
        foes: enemies,
        order: order,
        activeId: activeId,
        targetId: foe == null ? null : foe.id,
        ringCenter: { x: hero.x, z: hero.z },
        ringRadius: computeMoveRadius(hero, close),
        closeCombat: close,
        targetMode: 'melee',
        log: ['Turn-based combat'],
        pops: [],
        badges: [],
        sense: null,
        victory: null,
        fled: false,
        acted: false,
    }
}

function findFoe(state, id) {
    for (let i = 0; i < state.foes.length; i++) {
        if (state.foes[i].id === id) return state.foes[i]
    }
    return state.foes[0] || null
}

function livingFoes(state) {
    return state.foes.filter(function (foe) { return foe.defeated !== true && foe.endurance > 0 })
}

function refreshRing(state) {
    const foe = findFoe(state, state.targetId)
    const close = foe != null && distance(state.player, foe) <= CLOSE_ENTER
    state.closeCombat = close
    if (state.ringCenter == null) state.ringCenter = { x: state.player.x, z: state.player.z }
    const mover = state.activeId === state.player.id ? state.player : (findFoe(state, state.activeId) || state.player)
    state.ringRadius = computeMoveRadius(mover, close)
    state.order = computeTurnOrder([state.player].concat(state.foes))
    if (state.targetMode !== 'ranged' && state.targetMode !== 'magic') state.targetMode = 'melee'
    return state
}

function beginTurnRing(state) {
    const actor = state.activeId === state.player.id ? state.player : (findFoe(state, state.activeId) || state.player)
    state.ringCenter = { x: actor.x, z: actor.z }
    return refreshRing(state)
}

function pushPop(state, text) {
    state.pops = (state.pops || []).concat([{ id: String((state.pops || []).length) + '-' + text, text: text }]).slice(-6)
}

function checkEnd(state) {
    if (state.player.endurance <= 0 || state.player.defeated) {
        state.mode = 'defeat'
        state.player.defeated = true
        pushPop(state, 'KNOCKED OUT!')
        return state
    }
    if (livingFoes(state).length === 0) {
        state.mode = 'victory'
        state.player.xp += VICTORY_XP
        state.victory = { name: state.foes[0] ? state.foes[0].name : 'Foe', gems: VICTORY_GEMS, xp: VICTORY_XP }
        state.pops = []
        return state
    }
    return state
}

function advanceTurn(state) {
    const order = computeTurnOrder([state.player].concat(state.foes))
    state.order = order
    if (order.length === 0) return checkEnd(state)
    const at = Math.max(0, order.indexOf(state.activeId))
    const nextId = order[(at + 1) % order.length]
    state.activeId = nextId
    state.acted = false
    if (nextId === state.player.id) {
        state.player.guarding = false
        state.mode = 'player-turn'
        tickStatuses(state.player)
        beginTurnRing(state)
    } else {
        const foe = findFoe(state, nextId)
        if (foe) {
            foe.guarding = false
            tickStatuses(foe)
        }
        state.mode = 'enemy-turn'
        beginTurnRing(state)
    }
    return state
}

function tickStatuses(unit) {
    if (unit.hasteTurns > 0) unit.hasteTurns -= 1
    if (unit.shieldTurns > 0) unit.shieldTurns -= 1
    if (unit.weaknessTurns > 0) unit.weaknessTurns -= 1
}

function replaceFoe(state, foe) {
    state.foes = state.foes.map(function (item) { return item.id === foe.id ? foe : item })
}

function stepTurn(state, action) {
    const next = cloneBattle(state)
    if (next.mode !== 'player-turn' && next.mode !== 'enemy-turn') return next
    const act = action == null ? { type: 'guard' } : action
    if (act.type === 'ai' && next.mode !== 'enemy-turn') return next
    if (next.mode === 'player-turn' && act.type === 'ai') return next
    if (next.mode === 'enemy-turn' && act.type !== 'ai') {
        return runEnemyTurn(next)
    }
    if (act.type === 'flee') {
        const foe = findFoe(next, next.targetId)
        const chance = effectiveDex(next.player) / Math.max(1, effectiveDex(next.player) + effectiveDex(foe || next.player))
        const roll = act.roll == null ? 0.2 : Number(act.roll)
        if (roll <= Math.max(0.45, chance)) {
            next.mode = 'fled'
            next.fled = true
            next.log.push('Fled the fight.')
            return next
        }
        next.log.push('Flee failed.')
        pushPop(next, 'WAIT!')
        return advanceTurn(next)
    }
    if (act.type === 'guard') {
        next.player.guarding = true
        next.log.push('Guard.')
        pushPop(next, 'GUARD!')
        return advanceTurn(checkEnd(next))
    }
    if (act.type === 'move') {
        const radius = next.ringRadius
        const dx = Number(act.x) - next.ringCenter.x
        const dz = Number(act.z) - next.ringCenter.z
        const dist = Math.hypot(dx, dz)
        const scale = dist > radius && dist > 0 ? radius / dist : 1
        next.player.x = next.ringCenter.x + dx * scale
        next.player.z = next.ringCenter.z + dz * scale
        next.log.push('Moved.')
        return refreshRing(next)
    }
    if (act.type === 'attack') {
        const foe = findFoe(next, act.targetId || next.targetId)
        if (foe == null) return next
        const swung = resolveAttack(next.player, foe, { ranged: act.ranged === true, hasCover: act.hasCover === true, roll: act.roll })
        next.player = swung.attacker
        replaceFoe(next, swung.target)
        next.badges = swung.badges || []
        next.log.push(swung.hit ? ('Hit for ' + swung.damage) : 'Miss')
        if (swung.pop) pushPop(next, swung.pop)
        if (swung.hit && swung.damage) pushPop(next, '-' + swung.damage)
        checkEnd(next)
        if (next.mode === 'victory' || next.mode === 'defeat') return next
        if (swung.bonusAttack && next.acted !== true) {
            next.acted = true
            next.log.push('Bonus attack ready.')
            return refreshRing(next)
        }
        return advanceTurn(next)
    }
    if (act.type === 'spell') {
        const foe = findFoe(next, act.targetId || next.targetId) || next.player
        const cast = resolveSpell(next.player, foe, act.spell, {})
        if (!cast.ok) {
            next.log.push('Need stamina.')
            return next
        }
        next.player = cast.caster
        if (cast.target && cast.target.id !== next.player.id) replaceFoe(next, cast.target)
        next.badges = cast.badges || []
        next.sense = cast.sense || next.sense
        next.log.push(cast.log || 'Spell')
        if (cast.pop) pushPop(next, cast.pop)
        checkEnd(next)
        if (next.mode === 'victory' || next.mode === 'defeat') return next
        return advanceTurn(next)
    }
    if (act.type === 'item') {
        const used = resolvePotion(next.player, act.item)
        if (!used.ok) return next
        next.player = used.unit
        next.log.push(used.potion.name)
        pushPop(next, used.pop)
        return advanceTurn(next)
    }
    if (act.type === 'ai') return runEnemyTurn(next)
    return next
}

function runEnemyTurn(state) {
    const next = cloneBattle(state)
    if (next.mode !== 'enemy-turn') return next
    const foe = findFoe(next, next.activeId)
    if (foe == null || foe.defeated) return advanceTurn(next)
    const dist = distance(foe, next.player)
    const radius = computeMoveRadius(foe, dist <= CLOSE_ENTER)
    if (dist > MELEE_REACH) {
        const dx = next.player.x - foe.x
        const dz = next.player.z - foe.z
        const step = Math.min(radius, Math.max(0, dist - 2.2))
        const len = Math.max(0.001, dist)
        foe.x += dx / len * step
        foe.z += dz / len * step
        replaceFoe(next, foe)
        next.log.push(foe.name + ' advances.')
    }
    if (distance(foe, next.player) <= MELEE_REACH) {
        const swung = resolveAttack(foe, next.player, { melee: true, roll: 0.18 })
        replaceFoe(next, swung.attacker)
        next.player = swung.target
        next.badges = swung.badges || []
        next.log.push(swung.hit ? (foe.name + ' hits for ' + swung.damage) : (foe.name + ' misses'))
        if (swung.pop) pushPop(next, swung.hit ? 'BONK!' : 'MISS')
    } else {
        foe.guarding = true
        replaceFoe(next, foe)
        next.log.push(foe.name + ' guards.')
    }
    checkEnd(next)
    if (next.mode === 'victory' || next.mode === 'defeat') return next
    return advanceTurn(next)
}

function cloneBattle(state) {
    const src = state == null ? createBattleState({}, []) : state
    return {
        mode: src.mode,
        player: cloneCombatant(src.player),
        foes: (src.foes || []).map(cloneCombatant),
        order: Array.isArray(src.order) ? src.order.slice() : [],
        activeId: src.activeId,
        targetId: src.targetId,
        ringCenter: { x: src.ringCenter ? src.ringCenter.x : 0, z: src.ringCenter ? src.ringCenter.z : 0 },
        ringRadius: Number(src.ringRadius) || CLOSE_RING,
        closeCombat: src.closeCombat === true,
        targetMode: src.targetMode === 'ranged' || src.targetMode === 'magic' ? src.targetMode : 'melee',
        log: Array.isArray(src.log) ? src.log.slice() : [],
        pops: Array.isArray(src.pops) ? src.pops.slice() : [],
        badges: Array.isArray(src.badges) ? src.badges.slice() : [],
        sense: src.sense == null ? null : Object.assign({}, src.sense),
        victory: src.victory == null ? null : Object.assign({}, src.victory),
        fled: src.fled === true,
        acted: src.acted === true,
    }
}

function chestReward(chestId) {
    const text = String(chestId || 'chest')
    let hash = 0
    for (let i = 0; i < text.length; i++) hash = (hash * 33 + text.charCodeAt(i)) >>> 0
    const gems = 3 + (hash % 5)
    const item = hash % 2 === 0 ? 'healing-potion' : 'stamina-tonic'
    return { gems: gems, item: item, itemName: AIDYN_POTIONS[item].name }
}

module.exports = {
    AIDYN_SPELLS,
    AIDYN_ARMOR_PRESETS,
    AIDYN_POTIONS,
    MELEE_REACH,
    BOW_REACH,
    CLOSE_ENTER,
    CLOSE_RING,
    VICTORY_XP,
    VICTORY_GEMS,
    computeMaxHp,
    createCombatant,
    applyDamage,
    applyHealing,
    spendStamina,
    computeMoveRadius,
    computeTurnOrder,
    computeBackstabBonus,
    computeHighGroundBonus,
    computeRangedCover,
    resolveAttack,
    resolveSpell,
    resolvePotion,
    spendXpOnStat,
    trainCost,
    createBattleState,
    stepTurn,
    beginTurnRing,
    isPeacefulTarget,
    chestReward,
    totalHp,
    effectiveDex,
}
