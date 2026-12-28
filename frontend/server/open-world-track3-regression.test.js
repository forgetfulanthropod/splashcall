'use strict'

const { test, describe } = require('node:test')
const assert = require('node:assert/strict')

const {
    CHAT_KEEP,
    DEFAULT_OFFER_MS,
    parseChatInput,
    encodeWorldQuery,
    decodeWorldQuery,
    readWorldParam,
    rankPeers,
    createWorldHost,
    worldCodeFor,
} = require('../src/cards/open-world/world-host')

const {
    WDL_VERSION,
    BIOMES,
    emptyWdl,
    validateWdl,
    normalizeWdl,
    parseWdl,
    serializeWdl,
    proceduralWdl,
    portalsOf,
} = require('../src/cards/open-world/wdl')

const {
    IMAGE_MAX,
    MODEL_MAX,
    validateWorldAsset,
    proceduralAssetDataUrl,
} = require('../src/cards/open-world/world-assets')

const { createWorldsDirectory } = require('./worlds-directory')
const { createWorldFromIdea } = require('./world')
const { createFromIdea, createAssetFromIdea } = require('./imagine')

describe('Track 3A: Worlds Hub, ?world= Share URL/Code & Online Directory', function () {
    test('worldCodeFor is deterministic and distinguishes worlds by biome/seed', function () {
        const a1 = worldCodeFor({ biome: 'beach', seed: 42, name: 'Harbor' })
        const a2 = worldCodeFor({ biome: 'beach', seed: 42, name: 'Harbor' })
        const b = worldCodeFor({ biome: 'frost', seed: 42, name: 'Harbor' })
        assert.equal(a1, a2)
        assert.match(a1, /^[A-Z]{4}-[0-9A-F]{4}$/)
        assert.match(b, /^[A-Z]{4}-[0-9A-F]{4}$/)
        assert.notEqual(a1, b)
    })

    test('?world= encode/decode and readWorldParam round-trip with multi-param URLs', function () {
        const world = {
            id: 'w-harbor-99',
            name: 'Misty Harbor & Pier',
            biome: 'beach',
            seed: 9001,
            prompt: 'lanterns along the wooden pier',
            code: 'BEAH-2329',
        }
        const token = encodeWorldQuery(world)
        assert.ok(token.length > 10)
        assert.equal(/[+/=]/.test(token), false, 'base64url token must be URL-safe')

        const search = '?owtest=1&world=' + encodeURIComponent(token) + '&ref=share'
        const extracted = readWorldParam(search)
        assert.equal(extracted, token)

        const decoded = decodeWorldQuery(extracted)
        assert.equal(decoded.id, 'w-harbor-99')
        assert.equal(decoded.name, 'Misty Harbor & Pier')
        assert.equal(decoded.biome, 'beach')
        assert.equal(decoded.seed, 9001)
        assert.equal(decoded.prompt, 'lanterns along the wooden pier')
        assert.equal(decoded.code, 'BEAH-2329')

        assert.equal(encodeWorldQuery({ id: 'w-short-id', preferId: true }), 'w-short-id')
    })

    test('decodeWorldQuery and readWorldParam handle empty, short-code, and corrupt inputs safely', function () {
        assert.equal(decodeWorldQuery(''), null)
        assert.equal(decodeWorldQuery('   '), null)
        assert.equal(readWorldParam('?foo=1&bar=2'), null)
        assert.equal(readWorldParam('?world=%E0%A4%A'), '%E0%A4%A')

        const shortCode = decodeWorldQuery('mead-1a2b')
        assert.equal(shortCode.code, 'MEAD-1A2B')

        const corrupt = decodeWorldQuery('!!!not-valid-base64%%%')
        assert.equal(typeof corrupt, 'object')
        assert.ok(corrupt != null)
        assert.equal(corrupt.id, '!!!not-valid-base64%%%')
    })

    test('Worlds Directory lists, resolves by id/code, prunes stale peers, and validates HTTP errors', function () {
        let now = 50_000
        const dir = createWorldsDirectory({ now: function () { return now } })

        assert.equal(dir.handle('DELETE', '/api/worlds', {}).status, 405)
        assert.equal(dir.handle('GET', '/api/worlds/does-not-exist').status, 404)

        const created = dir.handle('POST', '/api/worlds', {
            id: 'w-frost-1',
            code: 'FROS-0077',
            name: 'Glacier Outpost',
            biome: 'frost',
            seed: 77,
        })
        assert.equal(created.status, 200)
        assert.equal(created.body.code, 'FROS-0077')

        // Lookup by case-insensitive code as well as id
        const byCode = dir.handle('GET', '/api/worlds/fros-0077')
        assert.equal(byCode.status, 200)
        assert.equal(byCode.body.id, 'w-frost-1')

        // Missing peerId rejected with 400
        assert.equal(dir.handle('POST', '/api/worlds/w-frost-1/join', {}).status, 400)
        assert.equal(dir.handle('POST', '/api/worlds/w-frost-1/heartbeat', {}).status, 400)

        const j1 = dir.handle('POST', '/api/worlds/w-frost-1/join', { peerId: 'p-host', name: 'A', rttMs: 30 })
        const j2 = dir.handle('POST', '/api/worlds/w-frost-1/join', { peerId: 'p-guest', name: 'B', rttMs: 25 })
        assert.equal(j1.body.youAreHost, true)
        assert.equal(j2.body.youAreHost, false)

        const list = dir.handle('GET', '/api/worlds')
        assert.equal(list.status, 200)
        assert.equal(list.body.worlds.length, 1)
        assert.equal(list.body.worlds[0].players, 2)

        // Advance clock so host goes stale while guest heartbeats
        now += 15_000
        dir.handle('POST', '/api/worlds/w-frost-1/heartbeat', { peerId: 'p-guest', rttMs: 20 })
        now += 20_000 // host is now 35s stale (>30s), guest is 20s fresh
        const afterPrune = dir.handle('GET', '/api/worlds/w-frost-1')
        assert.equal(afterPrune.body.players, 1)
        assert.equal(afterPrune.body.hostStatus, 'offering')
        assert.equal(afterPrune.body.hostCandidate, 'p-guest')
    })
})

describe('Track 3B: Central WebRTC Host & Host Migration State Machine', function () {
    test('rankPeers orders by RTT, then joinOrder, then peerId, with non-finite RTT last', function () {
        const ranked = rankPeers([
            { peerId: 'p-nan', rttMs: NaN, joinOrder: 1 },
            { peerId: 'p-slow', rttMs: 120, joinOrder: 1 },
            { peerId: 'p-tie-b', rttMs: 40, joinOrder: 2 },
            { peerId: 'p-tie-a', rttMs: 40, joinOrder: 1 },
            { peerId: 'p-fast', rttMs: 18, joinOrder: 5 },
        ])
        assert.deepEqual(
            ranked.map(function (p) { return p.peerId }),
            ['p-fast', 'p-tie-a', 'p-tie-b', 'p-slow', 'p-nan']
        )
    })

    test('host departure offers fastest peer and NEVER promotes without explicit confirmation', function () {
        let now = 10_000
        const guest = createWorldHost({
            peerId: 'guest-fast',
            name: 'Fast',
            offerTimeoutMs: 10_000,
            now: function () { return now },
        })
        guest.join({ worldId: 'w-mig', hostPeerId: 'host-1' })
        guest.addPeer({ peerId: 'host-1', name: 'Host', rttMs: 10 })
        guest.heartbeat('guest-fast', 22)
        guest.addPeer({ peerId: 'guest-slow', name: 'Slow', rttMs: 95 })

        const state = guest.hostLeft('host-1')
        assert.equal(state.role, 'electing')
        assert.equal(state.hostPeerId, '')
        assert.equal(state.pendingConfirmation, true)
        assert.equal(state.offer.peerId, 'guest-fast')
        assert.equal(state.offer.status, 'pending-confirmation')
        assert.equal(DEFAULT_OFFER_MS, 15_000)
        assert.equal(state.offer.expiresAt, 20_000)

        // Advancing time before expiry must NOT auto-promote or expire the offer
        now = 19_999
        const beforeExpiry = guest.tick(now)
        assert.equal(beforeExpiry.role, 'electing')
        assert.equal(beforeExpiry.pendingConfirmation, true)
        assert.equal(beforeExpiry.offer.peerId, 'guest-fast')
    })

    test('acceptHostOffer ignores offers for other peers and preserves full snapshot on promotion', function () {
        const now = 5000
        const observer = createWorldHost({ peerId: 'guest-slow', name: 'Slow', now: function () { return now } })
        observer.join({
            worldId: 'w-keep',
            hostPeerId: 'host-1',
            snapshot: {
                worldMeta: { id: 'w-keep', name: 'Amber Dunes', biome: 'dunes', seed: 321 },
                openedChests: ['chest-north', 'chest-oasis'],
                collectedGems: ['gem-1', 'gem-2', 'gem-3'],
                players: [
                    { peerId: 'host-1', name: 'Host', rttMs: 15, x: 1, z: 2 },
                    { peerId: 'guest-fast', name: 'Fast', rttMs: 25, x: 5, z: -3 },
                    { peerId: 'guest-slow', name: 'Slow', rttMs: 90, x: -4, z: 7 },
                ],
                chat: [{ id: 'c1', peerId: 'host-1', name: 'Host', kind: 'chat', text: 'welcome', at: 4000 }],
                hostPeerId: 'host-1',
                revision: 4,
            },
        })

        // Host leaves: offer goes to guest-fast, NOT observer (guest-slow)
        observer.hostLeft('host-1')
        assert.equal(observer.getState().pendingConfirmation, false)
        const ignored = observer.acceptHostOffer()
        assert.equal(ignored.role, 'electing')
        assert.equal(ignored.hostPeerId, '')

        // Once guest-fast declines, offer moves to guest-slow (observer) who accepts
        observer.declineHostOffer()
        assert.equal(observer.getState().pendingConfirmation, true)
        const promoted = observer.acceptHostOffer()
        assert.equal(promoted.role, 'host')
        assert.equal(promoted.hostPeerId, 'guest-slow')
        assert.equal(promoted.offer, null)
        assert.deepEqual(promoted.snapshot.openedChests, ['chest-north', 'chest-oasis'])
        assert.deepEqual(promoted.snapshot.collectedGems, ['gem-1', 'gem-2', 'gem-3'])
        assert.equal(promoted.snapshot.worldMeta.name, 'Amber Dunes')
        assert.equal(promoted.snapshot.worldMeta.seed, 321)
        assert.equal(promoted.snapshot.chat.length, 1)
        assert.equal(promoted.snapshot.chat[0].text, 'welcome')
    })

    test('decline and timeout advance through candidates and all-decline falls back cleanly without losing state', function () {
        let now = 1000
        const node = createWorldHost({
            peerId: 'p-c',
            name: 'C',
            offerTimeoutMs: 5000,
            now: function () { return now },
        })
        node.join({
            worldId: 'w-chain',
            hostPeerId: 'p-host',
            snapshot: {
                worldMeta: { name: 'Ember Ridge', biome: 'ember', seed: 55 },
                openedChests: ['chest-lava'],
                collectedGems: ['gem-ruby'],
                players: [
                    { peerId: 'p-host', name: 'H', rttMs: 10 },
                    { peerId: 'p-a', name: 'A', rttMs: 20 },
                    { peerId: 'p-b', name: 'B', rttMs: 40 },
                    { peerId: 'p-c', name: 'C', rttMs: 60 },
                ],
                chat: [],
                hostPeerId: 'p-host',
                revision: 2,
            },
        })

        // 1. Host leaves -> p-a offered
        assert.equal(node.hostLeft('p-host').offer.peerId, 'p-a')
        // 2. p-a declines -> p-b offered
        assert.equal(node.declineHostOffer().offer.peerId, 'p-b')
        // 3. p-b times out -> p-c offered
        now += 5000
        const afterTimeout = node.tick(now)
        assert.equal(afterTimeout.offer.peerId, 'p-c')
        assert.equal(afterTimeout.pendingConfirmation, true)
        // 4. Last candidate p-c declines -> graceful solo recovery, state retained
        const allDeclined = node.declineHostOffer()
        assert.equal(allDeclined.offer, null)
        assert.equal(allDeclined.role, 'solo')
        assert.deepEqual(allDeclined.snapshot.openedChests, ['chest-lava'])
        assert.deepEqual(allDeclined.snapshot.collectedGems, ['gem-ruby'])
    })

    test('directory host migration coordinates leave, decline fallback, and confirmed claim-host', function () {
        const dir = createWorldsDirectory({ now: function () { return 1000 } })
        dir.handle('POST', '/api/worlds', { id: 'w-dir-mig', name: 'Meadow', biome: 'meadow' })
        dir.handle('POST', '/api/worlds/w-dir-mig/join', { peerId: 'p-host', name: 'Host', rttMs: 12 })
        dir.handle('POST', '/api/worlds/w-dir-mig/join', { peerId: 'p-fast', name: 'Fast', rttMs: 20 })
        dir.handle('POST', '/api/worlds/w-dir-mig/join', { peerId: 'p-next', name: 'Next', rttMs: 55 })

        dir.handle('POST', '/api/worlds/w-dir-mig/leave', { peerId: 'p-host' })
        const cand1 = dir.handle('GET', '/api/worlds/w-dir-mig/host-candidate')
        assert.equal(cand1.body.candidate.peerId, 'p-fast')

        // Fastest peer declines -> next fastest offered
        const dec = dir.handle('POST', '/api/worlds/w-dir-mig/claim-host', { peerId: 'p-fast', accepted: false })
        assert.equal(dec.body.hostStatus, 'offering')
        assert.equal(dec.body.hostCandidate, 'p-next')

        // Next fastest accepts -> live host promoted
        const acc = dir.handle('POST', '/api/worlds/w-dir-mig/claim-host', { peerId: 'p-next', accepted: true })
        assert.equal(acc.body.hostStatus, 'live')
        assert.equal(acc.body.hostPeerId, 'p-next')
    })
})

describe('Track 3C: Per-world Chat, /e Emotes & Social Player List', function () {
    test('chat is isolated per world instance and syncs history to new joiners via snapshot', function () {
        let now = 2000
        const hostA = createWorldHost({ peerId: 'host-a', name: 'Alice', now: function () { return now++ } })
        const hostB = createWorldHost({ peerId: 'host-b', name: 'Bob', now: function () { return now++ } })
        hostA.join({ worldId: 'world-a', worldMeta: { name: 'Alpha', biome: 'meadow' } })
        hostB.join({ worldId: 'world-b', worldMeta: { name: 'Beta', biome: 'beach' } })

        hostA.sendChat('Meet at the fountain')
        hostA.sendChat('/e wave')
        hostB.sendChat('Different world message')

        assert.equal(hostA.getState().chat.length, 2)
        assert.equal(hostB.getState().chat.length, 1)
        assert.equal(hostA.getState().chat.some(function (m) { return m.text.indexOf('Different') >= 0 }), false)

        // New joiner to world-a receives hostA's full chat history
        const joiner = createWorldHost({ peerId: 'guest-a', name: 'Cara', now: function () { return now++ } })
        joiner.join({ worldId: 'world-a', hostPeerId: 'host-a', snapshot: hostA.getSnapshot() })
        assert.equal(joiner.getState().chat.length, 2)
        assert.equal(joiner.getState().chat[0].text, 'Meet at the fountain')
        assert.equal(joiner.getState().chat[1].kind, 'emote')
        assert.equal(joiner.getState().chat[1].emote, 'wave')
    })

    test('chat history caps at CHAT_KEEP and parseChatInput sanitizes/validates text & /e emotes', function () {
        assert.equal(parseChatInput('').ok, false)
        assert.equal(parseChatInput('    ').ok, false)
        assert.equal(parseChatInput('/e backflip').ok, false)
        assert.equal(parseChatInput('/kick everyone').ok, false)

        const e1 = parseChatInput('/e WAVE')
        assert.equal(e1.ok, true)
        assert.equal(e1.kind, 'emote')
        assert.equal(e1.emote, 'wave')
        assert.equal(e1.text, 'Wave')

        const e2 = parseChatInput('/emote cheer')
        assert.equal(e2.ok, true)
        assert.equal(e2.emote, 'cheer')

        const longMsg = parseChatInput('  hello   world  ' + 'x'.repeat(120))
        assert.equal(longMsg.ok, true)
        assert.equal(longMsg.kind, 'chat')
        assert.equal(longMsg.text.length, 80)
        assert.equal(longMsg.text.startsWith('hello world '), true)

        let now = 100
        const host = createWorldHost({ peerId: 'h1', name: 'Host', now: function () { return now++ } })
        host.join({ worldId: 'w-cap' })
        for (let i = 0; i < CHAT_KEEP + 10; i++) {
            host.sendChat('msg-' + i)
        }
        const history = host.getState().chat
        assert.equal(history.length, CHAT_KEEP)
        assert.equal(history[0].text, 'msg-10')
        assert.equal(history[history.length - 1].text, 'msg-' + (CHAT_KEEP + 9))
    })

    test('speech-bubble payloads and live player/host list update cleanly on chat, emote, transform, and leave', function () {
        const host = createWorldHost({ peerId: 'h1', name: 'Host', now: function () { return 9000 } })
        host.join({ worldId: 'w-social' })
        host.addPeer({ peerId: 'g1', name: 'Scout', rttMs: 35 })
        host.updateTransform('g1', { x: 12, y: 1, z: -6, yaw: 1.5, moving: true })
        host.sendChat('/e dance', { peerId: 'g1', name: 'Scout' })

        const snap = host.getSnapshot()
        const hRow = snap.players.find(function (p) { return p.id === 'h1' })
        const gRow = snap.players.find(function (p) { return p.id === 'g1' })
        assert.equal(hRow.isHost, true)
        assert.equal(gRow.isHost, false)
        assert.equal(gRow.rttMs, 35)
        assert.equal(gRow.x, 12)
        assert.equal(gRow.moving, true)
        assert.equal(gRow.emote, 'dance')
        assert.equal(gRow.chat, 'Dance')
        assert.equal(gRow.emoteAt, 9000)

        host.removePeer('g1')
        assert.equal(host.getSnapshot().players.some(function (p) { return p.id === 'g1' }), false)
    })
})

describe('Track 3D: World Description Language (WDL v1)', function () {
    test('validateWdl accepts valid WDL and rejects missing/invalid schema fields', function () {
        assert.equal(validateWdl(null).ok, false)
        assert.equal(validateWdl([]).ok, false)
        assert.equal(validateWdl({ wdlVersion: 2 }).ok, false)

        const bad = {
            wdlVersion: 1,
            meta: { name: '   ', spawn: { x: 'bad', z: NaN } },
            atmosphere: { timeOfDay: 'midnight-99' },
            terrain: { biome: 'meadow' },
            entities: [{ id: '', kind: 'spaceship', x: 'no', z: 0 }],
            assets: [{ id: '', kind: 'video', mimeType: 'text/html' }],
        }
        const check = validateWdl(bad)
        assert.equal(check.ok, false)
        assert.ok(check.errors.some(function (e) { return e.includes('meta.name') }))
        assert.ok(check.errors.some(function (e) { return e.includes('meta.spawn.x') }))
        assert.ok(check.errors.some(function (e) { return /timeOfDay/.test(e) }))
        assert.ok(check.errors.some(function (e) { return e.includes('entities[0].kind') }))
        assert.ok(check.errors.some(function (e) { return e.includes('assets[0].mimeType') }))

        for (let i = 0; i < BIOMES.length; i++) {
            const w = proceduralWdl({ name: 'Zone ' + i, biome: BIOMES[i] })
            assert.equal(w.wdlVersion, WDL_VERSION)
            assert.equal(validateWdl(w).ok, true, 'proceduralWdl should be valid for ' + BIOMES[i])
        }
    })

    test('serializeWdl and parseWdl round-trip full WDL v1 including paths, entities, and assets', function () {
        const wdl = emptyWdl({ name: 'Sunlit Cove', biome: 'beach', seed: 1234 })
        wdl.atmosphere.timeOfDay = 'golden'
        wdl.terrain.paths = [{ from: [0, 0], to: [10, -8], style: 'stone' }]
        wdl.entities = [
            { id: 'spawn-pad-1', kind: 'spawn-pad', name: 'Dock Spawn', x: 0, z: 4, yaw: 0.5 },
            { id: 'gate-frost', kind: 'portal', name: 'Frost Gate', x: 8, z: -4, targetWorld: 'FROS-0099', trigger: { on: 'enter', action: 'portal', value: 'FROS-0099' } },
            { id: 'sign-banner', kind: 'sign', name: 'Harbor Map', x: -2, z: 1, assetId: 'asset-map-1' },
        ]
        wdl.assets = [
            { id: 'asset-map-1', name: 'Map', kind: 'texture', mimeType: 'image/png', attachTo: 'sign', source: 'upload', sizeBytes: 1024 },
        ]

        const json = serializeWdl(wdl)
        const parsed = parseWdl(json)
        assert.equal(parsed.ok, true)
        assert.deepEqual(parsed.errors, [])
        assert.equal(parsed.wdl.meta.name, 'Sunlit Cove')
        assert.equal(parsed.wdl.atmosphere.timeOfDay, 'golden')
        assert.equal(parsed.wdl.terrain.paths.length, 1)
        assert.equal(parsed.wdl.entities.length, 3)
        assert.equal(parsed.wdl.entities[2].assetId, 'asset-map-1')
        assert.equal(parsed.wdl.assets[0].id, 'asset-map-1')
    })

    test('parseWdl and normalizeWdl guard against malformed JSON, oversized arrays, prototype pollution, and XSS', function () {
        assert.equal(parseWdl('').ok, false)
        assert.equal(parseWdl('{broken json').ok, false)

        // Prototype pollution payload must NOT mutate Object.prototype
        const evilJson = '{"wdlVersion":1,"__proto__":{"polluted":true},"constructor":{"prototype":{"pwned":true}},"meta":{"name":"<script>alert(1)</script>","spawn":{"x":9999,"z":-9999}},"terrain":{"biome":"meadow"},"entities":[],"assets":[]}'
        const parsed = parseWdl(evilJson)
        assert.equal(({}).polluted, undefined)
        assert.equal(({}).pwned, undefined)
        assert.equal(parsed.wdl.meta.spawn.x, 140)
        assert.equal(parsed.wdl.meta.spawn.z, -140)

        // Oversized arrays capped cleanly
        const manyEntities = []
        for (let i = 0; i < 100; i++) manyEntities.push({ id: 'e-' + i, kind: 'tree', x: i, z: i, scale: 99 })
        const manyAssets = []
        for (let i = 0; i < 40; i++) manyAssets.push({ id: 'a-' + i, name: 'A', kind: 'texture', mimeType: 'image/png', source: 'upload' })
        const norm = normalizeWdl({
            wdlVersion: 1,
            meta: { name: 'Big', tags: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], spawn: { x: 0, z: 0 } },
            terrain: { biome: 'meadow' },
            entities: manyEntities,
            assets: manyAssets,
        })
        assert.equal(norm.entities.length, 64)
        assert.equal(norm.entities[0].scale, 8)
        assert.equal(norm.assets.length, 24)
        assert.equal(norm.meta.tags.length, 8)
    })

    test('portalsOf extracts only portal and spawn-pad entities with triggers and targets', function () {
        const wdl = emptyWdl({ name: 'Hub', biome: 'meadow' })
        wdl.entities = [
            { id: 'sp-1', kind: 'spawn-pad', name: 'Arrival', x: 1, z: 2 },
            { id: 'p-1', kind: 'portal', name: 'To Beach', x: 10, z: -5, targetWorld: 'BEAH-1111' },
            { id: 't-1', kind: 'tree', name: 'Oak', x: 3, z: 3 },
            { id: 'n-1', kind: 'npc', name: 'Guide', x: -1, z: 0 },
        ]
        const list = portalsOf(wdl)
        assert.equal(list.length, 2)
        assert.equal(list[0].kind, 'spawn-pad')
        assert.equal(list[0].id, 'sp-1')
        assert.equal(list[1].kind, 'portal')
        assert.equal(list[1].targetWorld, 'BEAH-1111')
        assert.equal(list[1].trigger.action, 'portal')
        assert.equal(list[1].trigger.value, 'BEAH-1111')
    })
})

describe('Track 3E: Asset Upload Validation & XAI_API_KEY 403 Fallback', function () {
    test('validateWorldAsset accepts PNG/JPEG/WebP <= 2MB and GLB/GLTF <= 5MB, rejecting invalid/oversized files', function () {
        assert.equal(validateWorldAsset({ name: 'a.png', type: 'image/png', size: IMAGE_MAX }).ok, true)
        assert.equal(validateWorldAsset({ name: 'b.jpg', type: 'image/jpeg', size: 1024 }).ok, true)
        assert.equal(validateWorldAsset({ name: 'c.webp', type: 'image/webp', size: 2048 }).ok, true)
        assert.equal(validateWorldAsset({ name: 'm.glb', type: 'model/gltf-binary', size: MODEL_MAX }).ok, true)
        assert.equal(validateWorldAsset({ name: 'm.gltf', type: 'model/gltf+json', size: 4096 }).ok, true)

        // Size boundaries
        assert.equal(validateWorldAsset({ name: 'empty.png', type: 'image/png', size: 0 }).ok, false)
        assert.equal(validateWorldAsset({ name: 'neg.png', type: 'image/png', size: -5 }).ok, false)
        assert.equal(validateWorldAsset({ name: 'big.png', type: 'image/png', size: IMAGE_MAX + 1 }).ok, false)
        assert.equal(validateWorldAsset({ name: 'big.glb', type: 'model/gltf-binary', size: MODEL_MAX + 1 }).ok, false)

        // Disallowed MIME / extensions / mismatch
        assert.equal(validateWorldAsset({ name: 'evil.svg', type: 'image/svg+xml', size: 100 }).ok, false)
        assert.equal(validateWorldAsset({ name: 'evil.html', type: 'text/html', size: 100 }).ok, false)
        assert.equal(validateWorldAsset({ name: 'evil.js', type: 'application/javascript', size: 100 }).ok, false)
        assert.equal(validateWorldAsset({ name: 'fake.exe', type: 'image/png', size: 100 }).ok, false)

        // Procedural SVG data URL strips HTML-special chars
        const dataUrl = proceduralAssetDataUrl('<img onerror=1>&')
        assert.equal(dataUrl.startsWith('data:image/svg+xml;utf8,'), true)
        assert.equal(decodeURIComponent(dataUrl).includes('<img'), false)
    })

    test('WDL asset references bind entities to uploaded assets across serialization', function () {
        const check = validateWorldAsset({ name: 'banner.webp', type: 'image/webp', size: 8192 })
        assert.equal(check.ok, true)

        const wdl = emptyWdl({ name: 'Banner Keep', biome: 'ember' })
        wdl.assets.push({
            id: 'asset-banner',
            name: 'banner.webp',
            kind: check.kind,
            mimeType: check.mimeType,
            attachTo: 'sign',
            source: 'upload',
            sizeBytes: check.sizeBytes,
        })
        wdl.entities.push({ id: 'sign-keep', kind: 'sign', name: 'Crest', x: 2, z: -2, assetId: 'asset-banner' })

        const roundTrip = parseWdl(serializeWdl(wdl))
        assert.equal(roundTrip.ok, true)
        const boundEntity = roundTrip.wdl.entities.find(function (e) { return e.id === 'sign-keep' })
        const boundAsset = roundTrip.wdl.assets.find(function (a) { return a.id === boundEntity.assetId })
        assert.ok(boundAsset != null)
        assert.equal(boundAsset.mimeType, 'image/webp')
        assert.equal(boundAsset.sizeBytes, 8192)
    })

    test('/api/imagine-world (WDL) and /api/imagine (asset + creation) handle XAI_API_KEY 403 gracefully without leaking key', async function () {
        const secretKey = 'xai-SUPER-SECRET-TEST-KEY-999'
        const fake403Fetch = async function () {
            return {
                ok: false,
                status: 403,
                text: async function () {
                    return JSON.stringify({ error: 'Insufficient credits for key ' + secretKey })
                },
            }
        }

        // 1. /api/imagine-world WDL format falls back to local procedural WDL with 200
        const wdlRes = await createWorldFromIdea('lantern harbor', {
            apiKey: secretKey,
            fetchImpl: fake403Fetch,
            payload: { format: 'wdl' },
        })
        assert.equal(wdlRes.status, 200)
        assert.equal(wdlRes.body.mock, true)
        assert.equal(wdlRes.body.format, 'wdl')
        assert.equal(validateWdl(wdlRes.body.wdl).ok, true)
        assert.equal(JSON.stringify(wdlRes).includes(secretKey), false)

        // 2. /api/imagine asset format falls back to local procedural asset with 200
        const assetRes = await createAssetFromIdea('golden lantern', {
            apiKey: secretKey,
            fetchImpl: fake403Fetch,
        })
        assert.equal(assetRes.status, 200)
        assert.equal(assetRes.body.mock, true)
        assert.equal(assetRes.body.asset.dataUrl.startsWith('data:image/svg+xml'), true)
        assert.equal(JSON.stringify(assetRes).includes(secretKey), false)

        // 3. /api/imagine routed through createFromIdea with format: 'asset' also falls back
        const routedAssetRes = await createFromIdea('stone arch', {
            apiKey: secretKey,
            fetchImpl: fake403Fetch,
            payload: { format: 'asset' },
        })
        assert.equal(routedAssetRes.status, 200)
        assert.equal(routedAssetRes.body.mock, true)
        assert.equal(JSON.stringify(routedAssetRes).includes(secretKey), false)

        // 4. Standard /api/imagine returns clean 403 credit message and scrubs the key
        const stdRes = await createFromIdea('red bouncy ball', {
            apiKey: secretKey,
            fetchImpl: fake403Fetch,
        })
        assert.equal(stdRes.status, 403)
        assert.match(stdRes.body.error, /credits/i)
        assert.equal(JSON.stringify(stdRes).includes(secretKey), false)
    })
})
