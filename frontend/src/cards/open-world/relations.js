/**
 * How NPCs remember the player. Combat moods stay in game.js.
 * Affinity never starts a fight.
 */

const BASELINE = {
    keeper: 10,
    guard: 0,
    herbalist: 5,
    trader: 0,
    fisher: 5,
    smith: 0,
    bard: 15,
    elder: 5,
    child: 15,
    wanderer: 0,
}

function clampAff(value) {
    const number = Math.round(Number(value) || 0)
    if (number > 100) return 100
    if (number < -100) return -100
    return number
}

function dispositionOf(affinity) {
    const n = clampAff(affinity)
    if (n >= 40) return 'trusted'
    if (n >= 15) return 'friendly'
    if (n >= 0) return 'neutral'
    if (n > -40) return 'wary'
    return 'hostile'
}

function truncTowardZero(value) {
    return value < 0 ? Math.ceil(value) : Math.floor(value)
}

function baselineOf(npc) {
    if (npc != null && Number.isFinite(Number(npc.affinity))) return clampAff(npc.affinity)
    const archetype = npc != null ? npc.archetype : ''
    return BASELINE[archetype] != null ? BASELINE[archetype] : 0
}

function fresh(npc) {
    const baseline = baselineOf(npc)
    return {
        affinity: baseline,
        baseline: baseline,
        disposition: dispositionOf(baseline),
        grudge: false,
        notes: [],
        summary: '',
        lastHit: 0,
        recent: [],
        talks: false,
    }
}

function initRelations(npcs) {
    const list = Array.isArray(npcs) ? npcs : []
    const out = {}
    for (let i = 0; i < list.length; i++) {
        const npc = list[i]
        if (npc == null || typeof npc.id !== 'string' || npc.id.length === 0) continue
        out[npc.id] = fresh(npc)
    }
    return out
}

function restoreRelations(npcs, saved) {
    const base = initRelations(npcs)
    if (saved == null || typeof saved !== 'object') return base
    const ids = Object.keys(base)
    for (let i = 0; i < ids.length; i++) {
        const incoming = saved[ids[i]]
        if (incoming == null || typeof incoming !== 'object') continue
        const affinity = Number(incoming.affinity)
        if (!Number.isFinite(affinity)) continue
        const rel = base[ids[i]]
        rel.affinity = clampAff(affinity)
        rel.grudge = incoming.grudge === true
        rel.lastHit = Number.isFinite(Number(incoming.lastHit)) ? Number(incoming.lastHit) : rel.lastHit
        rel.summary = typeof incoming.summary === 'string' ? incoming.summary.slice(0, 240) : rel.summary
        rel.notes = Array.isArray(incoming.notes) ? incoming.notes.slice(0, 6).map(function (item) {
            return note(item && item.text, item && item.kind, item && item.weight)
        }) : rel.notes
        rel.recent = Array.isArray(incoming.recent) ? incoming.recent.map(function (item) {
            return {
                delta: Math.round(Number(item && item.delta) || 0),
                hop: item && item.hop === 1 ? 1 : 0,
                spread: item != null && item.spread === true,
            }
        }) : rel.recent
        if (incoming.talks === true) rel.talks = true
        touch(rel)
    }
    return base
}

function copyRel(rel) {
    return {
        affinity: rel.affinity,
        baseline: rel.baseline,
        disposition: rel.disposition,
        grudge: rel.grudge,
        notes: rel.notes.map(function (note) { return Object.assign({}, note) }),
        summary: rel.summary,
        lastHit: rel.lastHit,
        recent: rel.recent.map(function (item) { return Object.assign({}, item) }),
        talks: rel.talks === true,
    }
}

function copyState(state) {
    const out = {}
    const source = state && typeof state === 'object' ? state : {}
    const ids = Object.keys(source)
    for (let i = 0; i < ids.length; i++) out[ids[i]] = copyRel(source[ids[i]])
    return out
}

function note(text, kind, weight) {
    return {
        kind: kind,
        text: String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        weight: Math.max(1, Math.min(5, Math.round(weight) || 1)),
    }
}

function remember(rel, item) {
    rel.notes.push(item)
    rel.notes.sort(function (a, b) { return b.weight - a.weight })
    if (rel.notes.length > 6) rel.notes.length = 6
    rel.summary = rel.notes.map(function (entry) { return entry.text }).join(' ').slice(0, 240)
}

function touch(rel) {
    rel.affinity = clampAff(rel.affinity)
    rel.disposition = dispositionOf(rel.affinity)
}

function friendsOf(npcs, id, kinds) {
    const list = Array.isArray(npcs) ? npcs : []
    let who = null
    for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === id) who = list[i]
    }
    const found = []
    if (who == null || !Array.isArray(who.relationships)) return found
    for (let i = 0; i < who.relationships.length; i++) {
        const rel = who.relationships[i]
        if (rel == null || kinds.indexOf(rel.kind) < 0) continue
        found.push({ id: rel.npcId, kind: rel.kind, strength: Math.max(1, Math.min(3, Math.round(rel.strength) || 1)) })
    }
    return found
}

function applyHit(state, npcs, event) {
    const id = event.npcId
    const rel = state[id]
    if (rel == null) return
    rel.affinity = clampAff(rel.affinity - 40)
    rel.grudge = true
    rel.lastHit = Number.isFinite(Number(event.now)) ? Number(event.now) : rel.lastHit
    remember(rel, note('The player struck ' + id + '.', 'hit', 4))
    rel.recent.push({ delta: -40, hop: 0, spread: false })
    touch(rel)
    const allies = {}
    const allyIds = Array.isArray(event.allyIds) ? event.allyIds : []
    for (let i = 0; i < allyIds.length; i++) allies[allyIds[i]] = true
    const pals = friendsOf(npcs, id, ['friend', 'family'])
    for (let i = 0; i < pals.length; i++) {
        const pal = state[pals[i].id]
        if (pal == null || allies[pals[i].id] === true) continue
        pal.affinity = clampAff(pal.affinity - 15)
        pal.grudge = true
        pal.lastHit = rel.lastHit
        remember(pal, note('Heard the player struck a friend.', 'hit', 3))
        pal.recent.push({ delta: -15, hop: 0, spread: false })
        touch(pal)
    }
}

function applyDown(state, npcs, event) {
    const id = event.npcId
    const rel = state[id]
    if (rel == null) return
    rel.affinity = clampAff(rel.affinity - 60)
    rel.grudge = true
    remember(rel, note('The player knocked ' + id + ' down.', 'kill', 5))
    rel.recent.push({ delta: -60, hop: 0, spread: false })
    touch(rel)
    const pals = friendsOf(npcs, id, ['friend', 'family'])
    for (let i = 0; i < pals.length; i++) {
        const pal = state[pals[i].id]
        if (pal == null) continue
        const drop = pals[i].kind === 'friend' ? 30 : 10
        pal.affinity = clampAff(pal.affinity - drop)
        remember(pal, note('Heard a friend was knocked down.', 'kill', 4))
        pal.recent.push({ delta: -drop, hop: 0, spread: false })
        touch(pal)
    }
}

function applyHelp(state, id, delta, text) {
    const rel = state[id]
    if (rel == null) return
    const amount = Math.max(-100, Math.min(100, Math.round(delta) || 0))
    rel.affinity = clampAff(rel.affinity + amount)
    remember(rel, note(text, 'help', 2))
    rel.recent.push({ delta: amount, hop: 0, spread: false })
    touch(rel)
}

function applyApologize(state, npcs, event) {
    const id = event.npcId
    const rel = state[id]
    if (rel == null || rel.grudge !== true) return state
    const since = (Number(event.now) || 0) - (Number(rel.lastHit) || 0)
    if (since < 120) return state
    rel.grudge = false
    rel.affinity = clampAff(rel.affinity + 10)
    remember(rel, note('The player apologized.', 'help', 3))
    rel.recent.push({ delta: 10, hop: 0, spread: false })
    touch(rel)
    const pals = friendsOf(npcs, id, ['friend', 'family'])
    for (let i = 0; i < pals.length; i++) {
        const pal = state[pals[i].id]
        if (pal == null) continue
        pal.affinity = clampAff(pal.affinity + 3)
        touch(pal)
    }
    return state
}

function decay(state, seconds) {
    const minutes = Math.max(0, Number(seconds) || 0) / 60
    if (minutes <= 0) return
    const step = 2 * minutes
    const ids = Object.keys(state)
    for (let i = 0; i < ids.length; i++) {
        const rel = state[ids[i]]
        if (rel.affinity < rel.baseline) {
            let next = rel.affinity + step
            if (rel.grudge) {
                if (rel.affinity >= -20) next = rel.affinity
                else next = Math.min(next, -20)
            }
            rel.affinity = clampAff(Math.min(rel.baseline, next))
        } else if (rel.affinity > rel.baseline) {
            rel.affinity = clampAff(Math.max(rel.baseline, rel.affinity - step))
        }
        touch(rel)
    }
}

function gossip(state, npcs) {
    const ids = Object.keys(state)
    for (let i = 0; i < ids.length; i++) {
        const id = ids[i]
        const rel = state[id]
        const pending = []
        for (let n = 0; n < rel.recent.length; n++) {
            if (rel.recent[n].spread !== true && rel.recent[n].hop === 0) pending.push(rel.recent[n])
        }
        if (pending.length === 0) continue
        const pals = friendsOf(npcs, id, ['friend', 'family', 'rival'])
        for (let p = 0; p < pals.length; p++) {
            const pal = state[pals[p].id]
            if (pal == null) continue
            for (let e = 0; e < pending.length; e++) {
                const delta = pending[e].delta
                const share = pals[p].kind === 'rival'
                    ? truncTowardZero(-delta / 6)
                    : truncTowardZero(delta / 3)
                if (share === 0) continue
                pal.affinity = clampAff(pal.affinity + share)
                remember(pal, note(share > 0 ? 'Heard the player helped a friend.' : 'Heard the player hurt a friend.', 'gossip', 2))
                pal.recent.push({ delta: share, hop: 1, spread: true })
                touch(pal)
            }
        }
        for (let e = 0; e < pending.length; e++) pending[e].spread = true
    }
}

function applyEvent(state, npcs, event) {
    const next = copyState(state)
    const kind = event && event.type
    if (kind === 'talk') {
        const rel = next[event.npcId]
        if (rel != null && rel.talks !== true) {
            rel.talks = true
            rel.affinity = clampAff(rel.affinity + 1)
            remember(rel, note('The player stopped to talk.', 'talk', 1))
            touch(rel)
        }
    } else if (kind === 'gift') {
        const rel = next[event.npcId]
        if (rel != null) {
            const reaction = event.reaction === 'liked' ? 15 : event.reaction === 'disliked' ? -5 : 5
            rel.affinity = clampAff(rel.affinity + reaction)
            if (event.reaction === 'liked' && rel.grudge === true) {
                rel.grudge = false
                rel.affinity = clampAff(rel.affinity + 10)
            }
            remember(rel, note('The player offered a gift.', 'gift', 2))
            rel.recent.push({ delta: reaction, hop: 0, spread: false })
            touch(rel)
        }
    } else if (kind === 'hit') {
        applyHit(next, npcs, event)
    } else if (kind === 'down') {
        applyDown(next, npcs, event)
    } else if (kind === 'help') {
        applyHelp(next, event.npcId, event.delta, event.text || 'The player helped.')
    } else if (kind === 'apologize') {
        applyApologize(next, npcs, event)
    } else if (kind === 'tick') {
        const seconds = Math.max(0, Number(event.seconds) || 0)
        decay(next, seconds)
        const ticks = Math.floor(seconds / 90)
        for (let i = 0; i < ticks; i++) gossip(next, npcs)
    }
    return next
}

function compact(rel) {
    const copy = copyRel(rel)
    copy.notes.sort(function (a, b) { return b.weight - a.weight })
    if (copy.notes.length > 6) copy.notes.length = 6
    copy.summary = copy.notes.map(function (entry) { return entry.text }).join(' ').slice(0, 240)
    return copy
}

module.exports = {
    initRelations,
    restoreRelations,
    applyEvent,
    gossip,
    decay,
    compact,
    dispositionOf,
}
