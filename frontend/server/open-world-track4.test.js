'use strict'

const { test, describe } = require('node:test')
const assert = require('node:assert/strict')

const {
    STORAGE_KEY,
    STEPS,
    shouldShowOnboarding,
    nextOnboardingStep,
    isOnboarded,
    startOnboarding,
    currentStep,
    skipOnboarding,
    advanceOnboarding,
    detectOnboardingEvent,
    worldGateSpot,
} = require('../src/cards/open-world/onboarding')

const { selectGoalRibbon, nearestGem } = require('../src/cards/open-world/goal-ribbon')

const {
    seededWorlds,
    mergeCards,
    sortFeatured,
    sortPopular,
    sortNew,
    cardsForTab,
    toggleLike,
    isLiked,
    loadDirectory,
} = require('../src/cards/open-world/world-cards')

const {
    COMING_SOON,
    listFriends,
    addFriend,
    isFriend,
    joinFriend,
} = require('../src/cards/open-world/friends-store')

const { createWorldHost, parseChatInput } = require('../src/cards/open-world/world-host')

function memoryStorage(seed) {
    const data = Object.assign({}, seed || {})
    return {
        getItem: key => (Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null),
        setItem: (key, value) => { data[key] = String(value) },
        removeItem: key => { delete data[key] },
    }
}

describe('Track 4: onboarding state machine', function () {
    test('starts at Move and advances only when the player does the step', function () {
        const store = memoryStorage()
        let state = startOnboarding(store)
        assert.equal(state.active, true)
        assert.equal(state.step, 'move')
        assert.equal(currentStep(state).label, '1. Move')
        assert.equal(STEPS.length, 3)

        state = advanceOnboarding(state, { type: 'talked' }, store)
        assert.equal(state.step, 'move')

        const moved = detectOnboardingEvent(state, { player: { x: 3, z: 0 }, spawn: { x: 0, z: 0 } })
        assert.equal(moved.type, 'moved')
        state = advanceOnboarding(state, moved, store)
        assert.equal(state.step, 'talk')
        assert.equal(currentStep(state).label, '2. Talk to an NPC')

        state = advanceOnboarding(state, { type: 'talked' }, store)
        assert.equal(state.step, 'gate')
        assert.equal(currentStep(state).label, '3. Open the World Gate')

        const gate = worldGateSpot()
        const opened = detectOnboardingEvent(state, { player: gate, gate: gate })
        assert.equal(opened.type, 'gate')
        state = advanceOnboarding(state, opened, store)
        assert.equal(state.done, true)
        assert.equal(state.active, false)
        assert.equal(isOnboarded(store), true)
        assert.equal(store.getItem(STORAGE_KEY), 'done')
        assert.equal(STORAGE_KEY, 'ow-onboarding-v1')
    })

    test('Skip finishes immediately and shown-once never restarts', function () {
        const store = memoryStorage()
        let state = startOnboarding(store)
        state = skipOnboarding(state, store)
        assert.equal(state.done, true)
        assert.equal(state.skipped, true)
        assert.equal(store.getItem(STORAGE_KEY), 'skipped')
        const again = startOnboarding(store)
        assert.equal(again.active, false)
        assert.equal(again.done, true)
        assert.equal(isOnboarded(store), true)
    })
})

describe('Track 4: goal-ribbon priority selector', function () {
    test('onboarding beats quest, gem, and gate', function () {
        const goal = selectGoalRibbon({
            onboarding: { active: true, step: 'talk', done: false, skipped: false },
            quest: { id: 'berries', title: 'Berries', line: '→ 2/3 · ↑ 8 m' },
            gems: [{ id: 'g0', x: 2, z: 2, alive: true }],
            player: { x: 0, z: 0 },
        })
        assert.equal(goal.kind, 'onboarding')
        assert.equal(goal.text, '2. Talk to an NPC')
    })

    test('tracked quest beats gem and gate when onboarding is idle', function () {
        const goal = selectGoalRibbon({
            onboarding: { active: false, step: null, done: true, skipped: false },
            quest: { id: 'berries', title: 'Berries', progress: '2/3', hint: '↑ 8 m' },
            gems: [{ id: 'g0', x: 2, z: 2, alive: true }],
            player: { x: 0, z: 0 },
        })
        assert.equal(goal.kind, 'quest')
        assert.match(goal.text, /2\/3/)
    })

    test('nearest uncollected gem beats the World Gate', function () {
        const near = nearestGem([
            { id: 'far', x: 20, z: 0, alive: true },
            { id: 'near', x: 3, z: 0, alive: true },
            { id: 'gone', x: 1, z: 0, alive: false },
        ], { x: 0, z: 0 })
        assert.equal(near.gem.id, 'near')
        const goal = selectGoalRibbon({
            gems: [
                { id: 'far', x: 20, z: 0, alive: true },
                { id: 'near', x: 3, z: 0, alive: true },
            ],
            player: { x: 0, z: 0 },
        })
        assert.equal(goal.kind, 'gem')
        assert.match(goal.text, /gem/)
    })

    test('falls back to the World Gate and hides when asked', function () {
        const goal = selectGoalRibbon({ player: { x: 0, z: 0 }, gems: [] })
        assert.equal(goal.kind, 'gate')
        assert.match(goal.text, /World Gate/)
        const hidden = selectGoalRibbon({ hidden: true, quest: { id: 'x', title: 'X' } })
        assert.equal(hidden.visible, false)
        assert.equal(hidden.kind, 'hidden')
    })
})

describe('Track 4: world card sorting, likes, and offline directory', function () {
    test('Featured uses the curated flag, Popular sorts by visits/likes, New sorts by date', function () {
        const cards = mergeCards([], [], memoryStorage())
        assert.ok(cards.length >= 5)
        const featured = sortFeatured(cards)
        assert.ok(featured.every(card => card.featured))
        assert.equal(featured[0].id, 'seed-meadow')

        const popular = sortPopular(cards)
        assert.ok(popular[0].visits + popular[0].likes * 4 >= popular[1].visits + popular[1].likes * 4)

        const newest = sortNew(cards)
        assert.ok(newest[0].createdAt >= newest[newest.length - 1].createdAt)
        assert.equal(cardsForTab('new', cards)[0].id, newest[0].id)
        assert.equal(seededWorlds()[0].creator, 'SplashCall')
    })

    test('likes persist locally and bump the card like count', function () {
        const store = memoryStorage()
        assert.equal(isLiked('seed-harbor', store), false)
        toggleLike('seed-harbor', store)
        assert.equal(isLiked('seed-harbor', store), true)
        const liked = mergeCards([], [], store).filter(card => card.id === 'seed-harbor')[0]
        const base = seededWorlds().filter(card => card.id === 'seed-harbor')[0]
        assert.equal(liked.likes, base.likes + 1)
        toggleLike('seed-harbor', store)
        assert.equal(isLiked('seed-harbor', store), false)
    })

    test('offline directory never fetches and still lists seeded plus saved worlds', async function () {
        let fetches = 0
        const saved = [{ id: 'w-mine', name: 'My Pier', biome: 'beach', savedAt: 1800000000000, code: 'BEAH-AAAA' }]
        const result = await loadDirectory({
            saved: saved,
            storage: memoryStorage(),
            backendUrl: '',
            sameOrigin: false,
            fetchImpl: async () => {
                fetches += 1
                throw new Error('should not fetch')
            },
        })
        assert.equal(fetches, 0)
        assert.equal(result.offline, true)
        assert.equal(result.fetched, false)
        assert.ok(result.cards.some(card => card.id === 'seed-meadow'))
        const mine = result.cards.filter(card => card.id === 'w-mine')[0]
        assert.equal(mine.owned, true)
        assert.equal(mine.creator, 'You')
    })

    test('same-origin /api/worlds is used when it returns JSON', async function () {
        const seen = []
        const result = await loadDirectory({
            saved: [],
            storage: memoryStorage(),
            backendUrl: '',
            fetchImpl: async url => {
                seen.push(url)
                return {
                    ok: true,
                    headers: { get: () => 'application/json' },
                    json: async () => ({ worlds: [{ id: 'w-harbor', name: 'Harbor', biome: 'beach', players: 2, creator: 'Mira' }] }),
                }
            },
        })
        assert.deepEqual(seen, ['/api/worlds'])
        assert.equal(result.offline, false)
        assert.ok(result.cards.some(card => card.id === 'w-harbor'))
    })
})

describe('Track 4: friends store and Join Friend offline fallback', function () {
    test('Add friend persists locally and ignores the local player', function () {
        const store = memoryStorage()
        addFriend({ id: 'local', name: 'You' }, store)
        assert.equal(listFriends(store).length, 0)
        addFriend({ id: 'peer-z', name: 'Zed', worldId: 'seed-harbor', worldName: 'Harbor' }, store)
        assert.equal(isFriend('peer-z', store), true)
        assert.equal(listFriends(store)[0].name, 'Zed')
        addFriend({ id: 'peer-z', name: 'Zed' }, store)
        assert.equal(listFriends(store).length, 1)
    })

    test('Join Friend without a backend returns the coming-soon note and local fallback', function () {
        const result = joinFriend({ id: 'peer-z', worldId: 'seed-harbor' }, { backend: false })
        assert.equal(result.ok, true)
        assert.equal(result.online, false)
        assert.equal(result.joined, false)
        assert.equal(result.note, COMING_SOON)
        assert.equal(result.note, 'Online worlds coming soon')
        assert.equal(result.fallback, 'local')
        assert.equal(result.worldId, 'seed-harbor')
    })
})

describe('Audit: host migration, emotes', function () {
    test('accept promotes the offered peer and decline hands off or falls back to solo', function () {
        const host = createWorldHost({ peerId: 'p-local', name: 'You', offerTimeoutMs: 15000 })
        host.join({ worldId: 'w1', hostPeerId: 'peer-host' })
        host.addPeer({ peerId: 'peer-host', name: 'Host', rttMs: 12 })
        host.addPeer({ peerId: 'peer-slow', name: 'Slow', rttMs: 90 })
        host.heartbeat('p-local', 8)
        host.heartbeat('peer-slow', 90)
        const offered = host.hostLeft('peer-host')
        assert.equal(offered.role, 'electing')
        assert.equal(offered.pendingConfirmation, true)
        const accepted = host.acceptHostOffer()
        assert.equal(accepted.role, 'host')
        assert.equal(accepted.pendingConfirmation, false)
        assert.equal(accepted.hostPeerId, 'p-local')

        const again = createWorldHost({ peerId: 'p-local', name: 'You' })
        again.join({ worldId: 'w1', hostPeerId: 'peer-host' })
        again.addPeer({ peerId: 'peer-host', name: 'Host', rttMs: 12 })
        again.addPeer({ peerId: 'peer-slow', name: 'Slow', rttMs: 90 })
        again.heartbeat('p-local', 8)
        again.hostLeft('peer-host')
        const declined = again.declineHostOffer()
        assert.equal(declined.pendingConfirmation, false)
        assert.equal(declined.offer.peerId, 'peer-slow')

        const solo = createWorldHost({ peerId: 'p-local', name: 'You' })
        solo.join({ worldId: 'w1', hostPeerId: 'peer-host' })
        solo.addPeer({ peerId: 'peer-host', name: 'Host', rttMs: 12 })
        solo.heartbeat('p-local', 8)
        solo.hostLeft('peer-host')
        const alone = solo.declineHostOffer()
        assert.equal(alone.role, 'solo')
        assert.equal(alone.pendingConfirmation, false)
        assert.equal(alone.offer, null)
    })

    test('offer timeout declines and leaves a stable non-pending state', function () {
        let now = 1000
        const host = createWorldHost({ peerId: 'p-local', name: 'You', offerTimeoutMs: 15000, now: () => now })
        host.join({ worldId: 'w1', hostPeerId: 'peer-host' })
        host.addPeer({ peerId: 'peer-host', name: 'Host', rttMs: 12 })
        host.heartbeat('p-local', 8)
        host.hostLeft('peer-host')
        assert.equal(host.getState().pendingConfirmation, true)
        now = 1000 + 15000
        const timed = host.tick(now)
        assert.equal(timed.pendingConfirmation, false)
        assert.equal(timed.role, 'solo')
    })

    test('/e cheer parses to a friendly emote and never keeps the raw command', function () {
        const parsed = parseChatInput('/e cheer')
        assert.equal(parsed.ok, true)
        assert.equal(parsed.kind, 'emote')
        assert.equal(parsed.emote, 'cheer')
        assert.equal(parsed.text, 'Cheer')
        assert.equal(String(parsed.text).indexOf('/e'), -1)
    })
})
