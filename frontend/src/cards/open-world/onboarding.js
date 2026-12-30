/**
 * First-60-seconds Open World onboarding. Pure state: three steps, skip,
 * and shown-once persistence. No rendering and no network.
 */

const STORAGE_KEY = 'ow-onboarding-v1'
const ONBOARDING_KEY = STORAGE_KEY
const MOVE_METERS = 0.7
const GATE_METERS = 3.4

const STEPS = [
    { id: 'move', n: 1, label: '1. Move', hint: 'Walk a few steps' },
    { id: 'talk', n: 2, label: '2. Talk to an NPC', hint: 'Walk up and talk' },
    { id: 'gate', n: 3, label: '3. Open the World Gate', hint: 'Find the stone gate' },
]

function storageOf(storage) {
    if (storage != null) return storage
    try {
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
    } catch (err) {
        return null
    }
    return null
}

function shouldShowOnboarding(flag) {
    if (flag == null || flag === '') return true
    const raw = String(flag)
    return raw !== 'done' && raw !== 'skipped'
}

function readFlag(storage) {
    const store = storageOf(storage)
    if (store == null) return null
    try {
        return store.getItem(STORAGE_KEY)
    } catch (err) {
        return null
    }
}

function writeFlag(storage, value) {
    const store = storageOf(storage)
    if (store == null) return
    try {
        store.setItem(STORAGE_KEY, value)
    } catch (err) {
        // Private mode still finishes the session.
    }
}

function isOnboarded(storage) {
    return shouldShowOnboarding(readFlag(storage)) !== true
}

function markOnboarded(storage, reason) {
    writeFlag(storage, reason === 'skipped' ? 'skipped' : 'done')
}

function stepById(id) {
    for (let i = 0; i < STEPS.length; i++) {
        if (STEPS[i].id === id) return STEPS[i]
    }
    return STEPS[0]
}

function startOnboarding(storage) {
    if (isOnboarded(storage)) {
        return { active: false, step: null, done: true, skipped: false }
    }
    return { active: true, step: 'move', done: false, skipped: false }
}

function currentStep(state) {
    if (state == null || state.active !== true) return null
    return stepById(state.step)
}

function finish(state, storage, skipped) {
    markOnboarded(storage, skipped ? 'skipped' : 'done')
    return { active: false, step: null, done: true, skipped: skipped === true }
}

function skipOnboarding(state, storage) {
    if (state != null && state.done === true) return state
    return finish(state, storage, true)
}

function nextOnboardingStep(state) {
    if (state == null || state.active !== true) return state
    if (state.step === 'move') return { active: true, step: 'talk', done: false, skipped: false }
    if (state.step === 'talk') return { active: true, step: 'gate', done: false, skipped: false }
    if (state.step === 'gate') return { active: false, step: null, done: true, skipped: false }
    return state
}

function advanceOnboarding(state, event, storage) {
    if (state == null || state.active !== true) return state || startOnboarding(storage)
    const kind = event && event.type ? event.type : ''
    if (kind === 'skip') return skipOnboarding(state, storage)
    if (kind === 'next' || kind === 'done') {
        const next = nextOnboardingStep(state)
        if (next.done) return finish(state, storage, false)
        return next
    }
    if (state.step === 'move' && kind === 'moved') {
        return { active: true, step: 'talk', done: false, skipped: false }
    }
    if (state.step === 'talk' && kind === 'talked') {
        return { active: true, step: 'gate', done: false, skipped: false }
    }
    if (state.step === 'gate' && kind === 'gate') {
        return finish(state, storage, false)
    }
    return state
}

function detectOnboardingEvent(state, snapshot) {
    if (state == null || state.active !== true || snapshot == null) return null
    const player = snapshot.player || { x: 0, z: 0 }
    const spawn = snapshot.spawn || { x: 0, z: 0 }
    if (state.step === 'move') {
        const dist = Math.hypot((Number(player.x) || 0) - (Number(spawn.x) || 0), (Number(player.z) || 0) - (Number(spawn.z) || 0))
        if (dist >= MOVE_METERS) return { type: 'moved' }
    }
    if (state.step === 'talk') {
        if (snapshot.talked === true || snapshot.dialogue === true) return { type: 'talked' }
        if (typeof snapshot.nearby === 'string' && snapshot.nearby.indexOf('Talk') === 0 && snapshot.interacted === true) {
            return { type: 'talked' }
        }
    }
    if (state.step === 'gate') {
        const gate = snapshot.gate || worldGateSpot()
        const dist = Math.hypot((Number(player.x) || 0) - gate.x, (Number(player.z) || 0) - gate.z)
        if (dist <= GATE_METERS) return { type: 'gate' }
        if (snapshot.openedGate === true) return { type: 'gate' }
    }
    return null
}

function worldGateSpot() {
    const lookX = -Math.sin(0.62)
    const lookZ = -Math.cos(0.62)
    return { x: lookX * 15.5, z: lookZ * 15.5 }
}

module.exports = {
    STORAGE_KEY,
    ONBOARDING_KEY,
    STEPS,
    shouldShowOnboarding,
    nextOnboardingStep,
    MOVE_METERS,
    GATE_METERS,
    isOnboarded,
    markOnboarded,
    startOnboarding,
    currentStep,
    skipOnboarding,
    advanceOnboarding,
    detectOnboardingEvent,
    worldGateSpot,
}
