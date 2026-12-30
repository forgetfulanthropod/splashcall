/**
 * One-line Open World goal ribbon. Picks the single next thing to do.
 * Priority: onboarding step, tracked quest, nearest gem, World Gate.
 */

const { currentStep, worldGateSpot } = require('./onboarding')

function meters(ax, az, bx, bz) {
    return Math.hypot((Number(ax) || 0) - (Number(bx) || 0), (Number(az) || 0) - (Number(bz) || 0))
}

function nearestGem(gems, player) {
    const list = Array.isArray(gems) ? gems : []
    const px = player && Number.isFinite(player.x) ? player.x : 0
    const pz = player && Number.isFinite(player.z) ? player.z : 0
    let best = null
    let bestDist = Infinity
    for (let i = 0; i < list.length; i++) {
        const gem = list[i]
        if (gem == null || gem.alive === false) continue
        const dist = meters(px, pz, gem.x, gem.z)
        if (dist < bestDist) {
            bestDist = dist
            best = gem
        }
    }
    if (best == null) return null
    return { gem: best, dist: bestDist }
}

function questLine(quest) {
    if (quest == null) return ''
    if (typeof quest.line === 'string' && quest.line.length > 0) return quest.line
    const progress = typeof quest.progress === 'string' ? quest.progress : ''
    const hint = typeof quest.hint === 'string' ? quest.hint : ''
    const title = typeof quest.title === 'string' ? quest.title : 'Quest'
    const head = progress.length > 0 ? progress : title
    return '→ ' + head + (hint.length > 0 ? ' · ' + hint : '')
}

function goalRibbonFor(quest, progress) {
    if (quest == null) return { text: '', have: 0, need: 0, done: false }
    const objectives = Array.isArray(quest.objectives) ? quest.objectives : []
    const first = objectives[0] || null
    const counters = progress && progress.counters ? progress.counters : {}
    let current = first
    for (let i = 0; i < objectives.length; i++) {
        const objective = objectives[i]
        const counter = objective && counters[objective.id]
        if (counter && counter.done) continue
        current = objective
        break
    }
    const counter = current && counters[current.id] ? counters[current.id] : null
    const need = counter ? Number(counter.need) || 1 : (current && current.cond && current.cond.n) || 1
    const have = counter ? Number(counter.have) || 0 : 0
    const done = progress != null && (progress.state === 'completed' || (counter && counter.done === true && have >= need && objectives.every(function (objective) {
        const row = counters[objective.id]
        return row && row.done
    })))
    const text = current && current.text ? String(current.text) : String(quest.title || quest.summary || 'Quest')
    return { text: text, have: have, need: need, done: done === true }
}

function selectGoalRibbon(input) {
    const src = input || {}
    if (src.hidden === true) {
        return { kind: 'hidden', text: '', visible: false }
    }
    const onboard = src.onboarding
    if (onboard != null && onboard.active === true) {
        const step = currentStep(onboard)
        const text = step == null ? '1. Move' : step.label
        return { kind: 'onboarding', text: text, visible: true, step: step && step.id }
    }
    if (src.quest != null && (src.quest.id || src.quest.line || src.quest.title)) {
        return { kind: 'quest', text: questLine(src.quest), visible: true, questId: src.quest.id || '' }
    }
    const player = src.player || { x: 0, z: 0 }
    const near = nearestGem(src.gems, player)
    if (near != null) {
        const dist = Math.round(near.dist)
        return {
            kind: 'gem',
            text: 'Collect a gem · ' + dist + ' m',
            visible: true,
            gemId: near.gem.id,
        }
    }
    const gate = src.gate || worldGateSpot()
    const dist = Math.round(meters(player.x, player.z, gate.x, gate.z))
    return { kind: 'gate', text: 'Open the World Gate · ' + dist + ' m', visible: true }
}

module.exports = {
    nearestGem,
    selectGoalRibbon,
    goalRibbonFor,
    worldGateSpot,
}
