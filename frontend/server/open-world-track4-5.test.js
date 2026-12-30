'use strict'

/*
 * Track 4 (splash2) + Track 5 (splash3) QA, written test-first.
 * Spec: /workspace/open-world-v2/TRACK4-5-QA-SPEC.md (case IDs T4-*, T5-*).
 *
 * - "REAL" describes cover behavior already on main and must pass now.
 * - "PENDING" describes hold { todo: true } tests for features not built yet. Each names the
 *   proposed contract it waits for; remove { todo: true } when that contract lands.
 *
 * TypeScript modules (saves, worlds-store, remote-avatars) are bundled once in memory with the
 * repo's own esbuild, the same way open-world-architecture.test.js does it.
 */

const { test, describe } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const esbuild = require('esbuild')

const FRONTEND = path.join(__dirname, '..')

const wdl = require('../src/cards/open-world/wdl')
const layout = require('../src/cards/open-world/layout')
const quests = require('../src/cards/open-world/quests')
const { createWorldsDirectory } = require('./worlds-directory')

let bundled = null
function ts() {
    if (bundled != null) return bundled
    const entry = [
        "export * as saves from './src/cards/open-world/saves'",
        "export * as store from './src/cards/open-world/worlds-store'",
        "export * as avatars from './src/cards/open-world/remote-avatars'",
    ].join('\n')
    const result = esbuild.buildSync({
        stdin: { contents: entry, resolveDir: FRONTEND, loader: 'ts', sourcefile: 'open-world-track4-5-entry.ts' },
        bundle: true,
        write: false,
        platform: 'node',
        format: 'cjs',
        target: 'node20',
        logLevel: 'silent',
    })
    const filename = path.join(FRONTEND, 'open-world-track4-5-bundle.cjs')
    const mod = new module.constructor(filename)
    mod.filename = filename
    mod.paths = module.paths
    mod._compile(result.outputFiles[0].text, mod.filename)
    bundled = mod.exports
    return bundled
}

/** Minimal window + localStorage so worlds-store.ts can run in Node. */
function fakeWindow() {
    const mem = new Map()
    return {
        location: { origin: 'https://splashcall.example', pathname: '/', protocol: 'https:' },
        localStorage: {
            getItem: key => (mem.has(key) ? mem.get(key) : null),
            setItem: (key, value) => { mem.set(key, String(value)) },
            removeItem: key => { mem.delete(key) },
        },
    }
}

async function withWindow(fn) {
    const hadWindow = Object.prototype.hasOwnProperty.call(global, 'window')
    const prevWindow = global.window
    const hadFetch = global.fetch
    global.window = fakeWindow()
    try {
        return await fn(global.window)
    } finally {
        if (hadWindow) global.window = prevWindow
        else delete global.window
        global.fetch = hadFetch
    }
}

// ---------------------------------------------------------------------------
// REAL: behavior already on main
// ---------------------------------------------------------------------------

describe('REAL T4-CARD: Worlds directory listing, lookup and saved-world round-trip', function () {
    test('T4-CARD-01 directory lists every created world once, resolves id and lower-case code, counts players, 404s unknown', function () {
        let now = 1_000_000
        const dir = createWorldsDirectory({ now: () => now })
        const harbor = dir.handle('POST', '/worlds', { id: 'w-harbor', name: 'Harbor Bay', biome: 'beach', seed: 42 }).body
        const glacier = dir.handle('POST', '/worlds', { id: 'w-glacier', name: 'Glacier Ridge', biome: 'frost', seed: 7 }).body
        const meadow = dir.handle('POST', '/worlds', { id: 'w-meadow', name: 'Meadow', biome: 'meadow', seed: 1 }).body

        const list = dir.handle('GET', '/worlds').body.worlds
        assert.deepEqual(list.map(w => w.id), ['w-harbor', 'w-glacier', 'w-meadow'])
        assert.equal(new Set(list.map(w => w.id)).size, 3)
        for (const world of list) {
            assert.equal(typeof world.name, 'string')
            assert.equal(typeof world.biome, 'string')
            assert.match(world.code, /^[A-Z]{4}-[0-9A-F]{4}$/)
            assert.equal(world.players, 0)
        }

        assert.equal(dir.handle('GET', '/worlds/w-glacier').body.name, 'Glacier Ridge')
        assert.equal(dir.handle('GET', '/worlds/' + harbor.code.toLowerCase()).body.id, 'w-harbor')

        dir.handle('POST', '/worlds/w-harbor/join', { peerId: 'p1', name: 'Ann' })
        dir.handle('POST', '/worlds/w-harbor/join', { peerId: 'p2', name: 'Bo' })
        assert.equal(dir.handle('GET', '/worlds/w-harbor').body.players, 2)
        dir.handle('POST', '/worlds/w-harbor/leave', { peerId: 'p2' })
        assert.equal(dir.handle('GET', '/worlds/w-harbor').body.players, 1)

        const missing = dir.handle('GET', '/worlds/NOPE-0000')
        assert.equal(missing.status, 404)
        assert.equal(glacier.biome, 'frost')
        assert.equal(meadow.biome, 'meadow')
    })

    test('T4-CARD-03 saved worlds round-trip through localStorage: newest first, lookup by id/code, share URL carries ?world=', async function () {
        await withWindow(async function () {
            const store = ts().store
            assert.deepEqual(store.listSavedWorlds(), [])
            const first = store.createLocalWorld({ name: 'Harbor', biome: 'beach', prompt: 'lantern pier', seed: 42 })
            const second = store.createLocalWorld({ name: 'Glacier', biome: 'frost', seed: 7 })
            const list = store.listSavedWorlds()
            assert.deepEqual(list.map(w => w.id), [second.id, first.id])
            assert.equal(store.findSavedWorld(first.id).name, 'Harbor')
            assert.equal(store.findSavedWorld(first.code.toLowerCase()).id, first.id)
            assert.equal(store.findSavedWorld('missing'), null)

            // Saving the same world again replaces it instead of duplicating it.
            store.saveWorldRecord(Object.assign({}, first, { name: 'Harbor Two' }))
            const again = store.listSavedWorlds().filter(w => w.id === first.id)
            assert.equal(again.length, 1)
            assert.equal(again[0].name, 'Harbor Two')

            const share = store.shareUrlFor(first)
            assert.ok(share.url.includes('?world='), share.url)
            assert.equal(share.code, first.code)
            assert.deepEqual(store.listSavedWorlds().map(w => w.wdl.wdlVersion), [1, 1])
        })
    })
})

describe('REAL T4-FRND: offline seams for joining a shared world', function () {
    test('T4-FRND-01 with no backend, fetchOnlineWorlds resolves offline instead of hanging, and a shared code rebuilds a solo world', async function () {
        await withWindow(async function () {
            const store = ts().store
            global.fetch = async function () { throw new Error('network down') }
            assert.equal(store.backendConfigured(), false)
            const started = Date.now()
            const online = await store.fetchOnlineWorlds()
            assert.deepEqual(online.worlds, [])
            assert.equal(online.offline, true)
            assert.ok(Date.now() - started < 5000, 'offline directory lookup must not hang')

            const owner = store.createLocalWorld({ name: 'Friend Harbor', biome: 'beach', prompt: 'pier', seed: 99 })
            const share = store.shareUrlFor(owner)
            // A friend on a fresh device has nothing saved, but the shared token still rebuilds the world.
            global.window.localStorage.removeItem('ow-worlds-v1')
            const rebuilt = store.resolveWorldRef(share.query)
            assert.ok(rebuilt != null, 'shared ?world= token resolves offline')
            assert.equal(rebuilt.name, 'Friend Harbor')
            assert.equal(rebuilt.biome, 'beach')
            assert.equal(rebuilt.seed, 99)

            const byCode = store.resolveWorldRef('FROS-002A')
            assert.ok(byCode != null, 'short code resolves offline')
            assert.equal(byCode.biome, 'frost')
            assert.equal(store.resolveWorldRef(''), null)
        })
    })
})

describe('REAL T4-RIB: current objective tracker layout stays on the left, clear of the switcher', function () {
    test('T4-RIB-02 trackerRect on Pixel 7 sits on the left half, and the touch minimum is 44 px', function () {
        assert.equal(layout.TOUCH_MIN, 44)
        const rect = layout.trackerRect(412, true, 915)
        assert.ok(rect.left >= 0)
        assert.ok(rect.right <= 412 / 2 + 40, 'tracker right edge ' + rect.right + ' stays left of the switcher column')
        assert.ok(rect.width >= layout.TOUCH_MIN)
        assert.ok(rect.top >= 0 && rect.top < 915)
        assert.equal(typeof quests.trackerRows, 'function')
    })
})

describe('REAL T5-THUMB: WDL is deterministic, the basis for deterministic thumbnails', function () {
    const input = { name: 'Harbor Bay', biome: 'beach', prompt: 'lanterns along the pier', seed: 42 }

    test('T5-THUMB-01 same input builds identical WDL, and serialize/parse round-trips byte-for-byte', function () {
        const a = wdl.serializeWdl(wdl.proceduralWdl(input))
        const b = wdl.serializeWdl(wdl.proceduralWdl(Object.assign({}, input)))
        assert.equal(a, b)
        const parsed = wdl.parseWdl(a)
        assert.equal(parsed.ok, true)
        assert.equal(wdl.serializeWdl(parsed.wdl), a)
        assert.equal(wdl.serializeWdl(wdl.normalizeWdl(JSON.parse(a))), a)
        const kinds = parsed.wdl.entities.map(e => e.kind)
        assert.ok(kinds.includes('spawn-pad'))
        assert.ok(kinds.includes('portal'))
    })

    test('T5-THUMB-02 different seeds or biomes build different WDL', function () {
        const base = wdl.serializeWdl(wdl.proceduralWdl(input))
        const otherSeed = wdl.serializeWdl(wdl.proceduralWdl(Object.assign({}, input, { seed: 43 })))
        const otherBiome = wdl.serializeWdl(wdl.proceduralWdl(Object.assign({}, input, { biome: 'frost' })))
        assert.notEqual(base, otherSeed)
        assert.notEqual(base, otherBiome)
    })
})

describe('REAL T5-AVA: avatar color seam and save progress stability', function () {
    test('T5-AVA-01 jewelToneFor is deterministic per id and an explicit color wins', function () {
        const avatars = ts().avatars
        const a = avatars.jewelToneFor('visitor-qa-1')
        assert.match(a, /^#[0-9a-f]{6}$/)
        assert.equal(avatars.jewelToneFor('visitor-qa-1'), a)
        assert.equal(avatars.jewelToneFor('visitor-qa-1', '#123456'), '#123456')
        assert.equal(avatars.jewelToneFor('visitor-qa-1', 0x123456), '#123456')
        const tones = new Set()
        for (let i = 0; i < 24; i++) tones.add(avatars.jewelToneFor('visitor-' + i))
        assert.ok(tones.size >= 3, 'ids spread across several default tones')
    })

    test('T5-AVA-02 normalizeProgress is stable and keeps bag, loadout and chests', function () {
        const saves = ts().saves
        const progress = {
            wallet: { gems: 5, lifetime: 9 },
            collectedGems: ['g1'],
            openedChests: ['chest-a'],
            bag: { stacks: [{ id: 'berry', qty: 2 }] },
            loadout: { head: 'leaf-cap', body: null, weapon: 'meadow-blade', offhand: null, accessory: null },
        }
        const once = saves.normalizeProgress(progress)
        const twice = saves.normalizeProgress(JSON.parse(JSON.stringify(once)))
        assert.deepEqual(twice, once)
        assert.equal(once.wallet.gems, 5)
        assert.equal(once.bag.stacks[0].id, 'berry')
        assert.equal(once.bag.stacks[0].qty, 2)
        assert.equal(once.loadout.head, 'leaf-cap')
        assert.deepEqual(once.openedChests, ['chest-a'])
        const empty = saves.normalizeProgress(null)
        assert.equal(empty.wallet.gems, 0)
        assert.deepEqual(empty.collectedGems, [])
    })
})

// ---------------------------------------------------------------------------
// PENDING: Track 4 (splash2) and Track 5 (splash3), not built yet
// ---------------------------------------------------------------------------

describe('PENDING Track 4 (splash2): onboarding, goal ribbon, world cards, friends', function () {
    test('T4-ONB-06 onboarding state shows once, hides after finish/skip, survives a corrupt flag', { todo: 'proposed onboarding.js: shouldShowOnboarding(flag), nextOnboardingStep(state), ONBOARDING_KEY' }, function () {
        const onboarding = require('../src/cards/open-world/onboarding')
        assert.equal(onboarding.shouldShowOnboarding(null), true)
        assert.equal(onboarding.shouldShowOnboarding('done'), false)
        assert.equal(onboarding.shouldShowOnboarding('skipped'), false)
        assert.equal(onboarding.shouldShowOnboarding('{corrupt'), true)
    })

    test('T4-RIB-04 goalRibbonFor returns the current objective text and progress, and updates when it changes', { todo: 'proposed goal-ribbon.js: goalRibbonFor(quest, progress) -> { text, have, need, done }' }, function () {
        const ribbon = require('../src/cards/open-world/goal-ribbon')
        const quest = quests.meadowQuests({})[0]
        const out = ribbon.goalRibbonFor(quest, null)
        assert.equal(typeof out.text, 'string')
        assert.ok(out.text.length > 0)
    })

    test('T4-CARD-06 sortWorldCards sorts Popular by likes+visits, New by createdAt, Featured filters, stable ties', { todo: 'proposed world-cards.js: sortWorldCards(list, "featured"|"popular"|"new")' }, function () {
        const cards = require('../src/cards/open-world/world-cards')
        const list = [
            { id: 'a', name: 'A', likes: 1, visits: 1, featured: false, createdAt: 30 },
            { id: 'b', name: 'B', likes: 5, visits: 2, featured: true, createdAt: 10 },
            { id: 'c', name: 'C', likes: 0, visits: 0, featured: false, createdAt: 20 },
        ]
        assert.deepEqual(cards.sortWorldCards(list, 'popular').map(w => w.id), ['b', 'a', 'c'])
        assert.deepEqual(cards.sortWorldCards(list, 'new').map(w => w.id), ['a', 'c', 'b'])
        assert.deepEqual(cards.sortWorldCards(list, 'featured').map(w => w.id), ['b'])
        assert.deepEqual(list.map(w => w.id), ['a', 'b', 'c'], 'input not mutated')
    })

    test('T4-CARD-07 directory exposes visits, likes, featured and createdAt, and a join counts one visit', { todo: 'proposed worlds-directory.js fields: visits, likes, featured, createdAt' }, function () {
        const dir = createWorldsDirectory()
        dir.handle('POST', '/worlds', { id: 'w-harbor', name: 'Harbor', biome: 'beach', seed: 42 })
        dir.handle('POST', '/worlds/w-harbor/join', { peerId: 'p1' })
        const world = dir.handle('GET', '/worlds/w-harbor').body
        assert.equal(world.visits, 1)
        assert.equal(typeof world.likes, 'number')
        assert.equal(typeof world.featured, 'boolean')
        assert.equal(typeof world.createdAt, 'number')
    })

    test('T4-FRND-05 joinFriendPlan joins reachable friends and falls back to solo/offline with a clear message', { todo: 'proposed friends.js: joinFriendPlan({ friend, reachable, signaling }) -> { mode, message?, soloWorld? }' }, function () {
        const friends = require('../src/cards/open-world/friends')
        const friend = { id: 'f1', name: 'Nova', worldCode: 'BEAH-002A', online: true }
        assert.equal(friends.joinFriendPlan({ friend, reachable: true, signaling: true }).mode, 'join')
        const offline = friends.joinFriendPlan({ friend: Object.assign({}, friend, { online: false }), reachable: true, signaling: true })
        assert.equal(offline.mode, 'offline')
        assert.match(offline.message, /Nova/)
        assert.equal(offline.soloWorld, 'BEAH-002A')
        const noSignal = friends.joinFriendPlan({ friend, reachable: false, signaling: false })
        assert.equal(noSignal.mode, 'offline')
    })
})

describe('PENDING Track 5 (splash3): avatar look and WDL thumbnails', function () {
    test('T5-AVA-08 normalizeAvatarLook fills defaults, rejects unknown values, never throws, round-trips JSON', { todo: 'proposed avatar-look.js: normalizeAvatarLook(raw) -> { color, accent, parts }' }, function () {
        const look = require('../src/cards/open-world/avatar-look')
        const base = look.normalizeAvatarLook(undefined)
        assert.equal(typeof base.color, 'string')
        assert.deepEqual(look.normalizeAvatarLook(JSON.parse(JSON.stringify(base))), base)
        assert.doesNotThrow(() => look.normalizeAvatarLook({ color: 'javascript:alert(1)', parts: 7 }))
    })

    test('T5-THUMB-03 wdlThumbnail is deterministic per WDL and differs across seed/biome', { todo: 'proposed wdl-thumbnail.js: wdlThumbnail(wdl, { width, height }) -> data URL or pixel hash' }, function () {
        const thumb = require('../src/cards/open-world/wdl-thumbnail')
        const a = wdl.proceduralWdl({ name: 'Harbor', biome: 'beach', seed: 42 })
        const b = wdl.proceduralWdl({ name: 'Harbor', biome: 'beach', seed: 43 })
        const ta = thumb.wdlThumbnail(a, { width: 160, height: 90 })
        assert.equal(thumb.wdlThumbnail(wdl.proceduralWdl({ name: 'Harbor', biome: 'beach', seed: 42 }), { width: 160, height: 90 }), ta)
        assert.notEqual(thumb.wdlThumbnail(b, { width: 160, height: 90 }), ta)
    })

    test('T5-THUMB-04 malformed WDL still yields a default thumbnail and never throws', { todo: 'proposed wdl-thumbnail.js: wdlThumbnail tolerates malformed input' }, function () {
        const thumb = require('../src/cards/open-world/wdl-thumbnail')
        let out
        assert.doesNotThrow(() => { out = thumb.wdlThumbnail('{not json', { width: 160, height: 90 }) })
        assert.ok(typeof out === 'string' && out.length > 0)
    })
})
