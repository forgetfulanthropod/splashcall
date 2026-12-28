const assert = require('assert')
const test = require('node:test')
const {
    createWorldHost,
    encodeWorldQuery,
    decodeWorldQuery,
    parseChatInput,
    worldCodeFor,
} = require('../src/cards/open-world/world-host')
const { parseWdl, serializeWdl, normalizeWdl, validateWdl, proceduralWdl } = require('../src/cards/open-world/wdl')
const { validateWorldAsset } = require('../src/cards/open-world/world-assets')
const { createWorldFromIdea } = require('./world')
const { createWorldsDirectory } = require('./worlds-directory')

test('first player becomes central host and later players join as guests', function () {
    const host = createWorldHost({ peerId: 'peer-a', name: 'Ada' })
    const first = host.join({ worldId: 'meadow' })
    assert.equal(first.role, 'host')
    assert.equal(first.hostPeerId, 'peer-a')

    const guest = createWorldHost({ peerId: 'peer-b', name: 'Bea' })
    const joined = guest.join({ worldId: 'meadow', hostPeerId: 'peer-a' })
    assert.equal(joined.role, 'guest')
    assert.equal(joined.hostPeerId, 'peer-a')
    guest.addPeer({ peerId: 'peer-a', name: 'Ada', rttMs: 20 })
    assert.equal(guest.getState().peers.length >= 2, true)
})

test('world snapshot sync preserves state on guests', function () {
    const host = createWorldHost({ peerId: 'peer-a', name: 'Ada' })
    host.join({ worldId: 'meadow', worldMeta: { name: 'Harbor', biome: 'beach' } })
    host.applySnapshot({ openedChests: ['c1'], collectedGems: ['g1'], worldMeta: { name: 'Harbor', biome: 'beach' } })
    const snap = host.getSnapshot()

    const guest = createWorldHost({ peerId: 'peer-b', name: 'Bea' })
    guest.join({ worldId: 'meadow', hostPeerId: 'peer-a' })
    guest.applySnapshot(snap)
    const kept = guest.getSnapshot()
    assert.deepEqual(kept.openedChests, ['c1'])
    assert.deepEqual(kept.collectedGems, ['g1'])
    assert.equal(kept.worldMeta.name, 'Harbor')
})

test('host departure offers the lowest-RTT peer and waits for confirmation', function () {
    const lobby = createWorldHost({ peerId: 'peer-b', name: 'Bea', offerTimeoutMs: 15000 })
    lobby.join({ worldId: 'meadow', hostPeerId: 'peer-a' })
    lobby.addPeer({ peerId: 'peer-a', name: 'Ada', rttMs: 12 })
    lobby.addPeer({ peerId: 'peer-c', name: 'Cy', rttMs: 80 })
    lobby.heartbeat('peer-b', 18)
    lobby.heartbeat('peer-c', 80)
    const after = lobby.hostLeft('peer-a')
    assert.equal(after.role, 'electing')
    assert.equal(after.offer.status, 'pending-confirmation')
    assert.equal(after.offer.peerId, 'peer-b')
    assert.equal(after.pendingConfirmation, true)
    assert.notEqual(after.role, 'host')
})

test('acceptHostOffer promotes the peer and keeps the snapshot', function () {
    const lobby = createWorldHost({ peerId: 'peer-b', name: 'Bea' })
    lobby.join({ worldId: 'meadow', hostPeerId: 'peer-a' })
    lobby.applySnapshot({ openedChests: ['chest-9'], collectedGems: ['gem-2'], chat: [] })
    lobby.addPeer({ peerId: 'peer-a', name: 'Ada', rttMs: 10 })
    lobby.heartbeat('peer-b', 15)
    lobby.hostLeft('peer-a')
    const promoted = lobby.acceptHostOffer()
    assert.equal(promoted.role, 'host')
    assert.equal(promoted.hostPeerId, 'peer-b')
    assert.deepEqual(promoted.snapshot.openedChests, ['chest-9'])
    assert.deepEqual(promoted.snapshot.collectedGems, ['gem-2'])
})

test('decline and timeout advance to the next-fastest peer', function () {
    let now = 1000
    const lobby = createWorldHost({ peerId: 'peer-b', name: 'Bea', offerTimeoutMs: 50, now: function () { return now } })
    lobby.join({ worldId: 'meadow', hostPeerId: 'peer-a' })
    lobby.addPeer({ peerId: 'peer-a', name: 'Ada', rttMs: 8 })
    lobby.addPeer({ peerId: 'peer-c', name: 'Cy', rttMs: 40 })
    lobby.heartbeat('peer-b', 20)
    lobby.heartbeat('peer-c', 40)
    lobby.hostLeft('peer-a')
    assert.equal(lobby.getState().offer.peerId, 'peer-b')
    const declined = lobby.declineHostOffer()
    assert.equal(declined.offer.peerId, 'peer-c')
    assert.equal(declined.pendingConfirmation, false)

    const again = createWorldHost({ peerId: 'peer-b', name: 'Bea', offerTimeoutMs: 50, now: function () { return now } })
    again.join({ worldId: 'meadow', hostPeerId: 'peer-a' })
    again.addPeer({ peerId: 'peer-a', name: 'Ada', rttMs: 8 })
    again.addPeer({ peerId: 'peer-c', name: 'Cy', rttMs: 40 })
    again.heartbeat('peer-b', 20)
    again.hostLeft('peer-a')
    now = 2000
    const timed = again.tick(now)
    assert.equal(timed.offer.peerId, 'peer-c')
})

test('?world= encoding and short world codes round-trip offline', function () {
    const encoded = encodeWorldQuery({ id: 'w-harbor', name: 'Harbor', biome: 'beach', seed: 42, prompt: 'pier', code: 'BEAH-002A' })
    const decoded = decodeWorldQuery(encoded)
    assert.equal(decoded.name, 'Harbor')
    assert.equal(decoded.biome, 'beach')
    assert.equal(decoded.seed, 42)
    assert.equal(decoded.prompt, 'pier')
    const code = worldCodeFor({ biome: 'frost', seed: 0x4f2a, name: 'Frost' })
    assert.match(code, /^FROS-[0-9A-F]{4}$/)
    const fromCode = decodeWorldQuery(code)
    assert.equal(fromCode.code, code)
})

test('per-world chat keeps history and parses /e emotes', function () {
    const lobby = createWorldHost({ peerId: 'peer-a', name: 'Ada' })
    lobby.join({ worldId: 'meadow' })
    const wave = parseChatInput('/e wave')
    assert.equal(wave.ok, true)
    assert.equal(wave.kind, 'emote')
    assert.equal(wave.emote, 'wave')
    lobby.sendChat('/e wave')
    lobby.sendChat('Follow me')
    for (let i = 0; i < 32; i++) lobby.sendChat('msg ' + i)
    const snap = lobby.getSnapshot()
    assert.equal(snap.chat.length, 30)
    assert.equal(snap.chat[snap.chat.length - 1].text, 'msg 31')
    const guest = createWorldHost({ peerId: 'peer-b', name: 'Bea' })
    guest.join({ worldId: 'meadow', hostPeerId: 'peer-a' })
    guest.applySnapshot(snap)
    assert.equal(guest.getSnapshot().chat.length, 30)
})

test('WDL v1 validates, normalizes, and round-trips', function () {
    const raw = proceduralWdl({ name: 'Harbor', biome: 'beach', prompt: 'pier', seed: 7 })
    const check = validateWdl(raw)
    assert.equal(check.ok, true)
    const text = serializeWdl(raw)
    const parsed = parseWdl(text)
    assert.equal(parsed.ok, true)
    assert.equal(parsed.wdl.wdlVersion, 1)
    assert.equal(parsed.wdl.terrain.biome, 'beach')
    const again = normalizeWdl(parsed.wdl)
    assert.equal(again.meta.name, 'Harbor')
    const bad = validateWdl({ wdlVersion: 2 })
    assert.equal(bad.ok, false)
})

test('validateWdl accepts every valid biome and rejects unknown or invalid terrain.biome values', function () {
    const biomes = ['meadow', 'beach', 'dunes', 'frost', 'ember']
    for (const biome of biomes) {
        const raw = proceduralWdl({ name: biome, biome: biome, seed: 3 })
        raw.terrain.biome = biome
        const check = validateWdl(raw)
        assert.equal(check.ok, true, biome)
        assert.equal(normalizeWdl(raw).terrain.biome, biome)
    }

    const omitted = proceduralWdl({ name: 'Harbor', biome: 'beach', seed: 4 })
    delete omitted.terrain.biome
    assert.equal(validateWdl(omitted).ok, true)
    assert.equal(normalizeWdl(omitted).terrain.biome, 'meadow')

    const unknown = proceduralWdl({ name: 'Harbor', biome: 'beach', seed: 5 })
    unknown.terrain.biome = 'volcano-invalid'
    const unknownCheck = validateWdl(unknown)
    assert.equal(unknownCheck.ok, false)
    assert.equal(unknownCheck.errors.some(function (error) { return error.indexOf('terrain.biome') >= 0 }), true)
    assert.notEqual(normalizeWdl(unknown).terrain.biome, 'meadow')
    assert.equal(normalizeWdl(unknown).terrain.biome, 'volcano-invalid')

    const numeric = proceduralWdl({ name: 'Harbor', biome: 'beach', seed: 6 })
    numeric.terrain.biome = 123
    const numericCheck = validateWdl(numeric)
    assert.equal(numericCheck.ok, false)
    assert.equal(numericCheck.errors.some(function (error) { return error.indexOf('terrain.biome') >= 0 }), true)
    assert.notEqual(normalizeWdl(numeric).terrain.biome, 'meadow')
    assert.equal(normalizeWdl(numeric).terrain.biome, 123)
})

test('claimHost promotes only when an active offer targets that peer', function () {
    const idle = createWorldHost({ peerId: 'peer-a', name: 'Ada' })
    idle.join({ worldId: 'meadow' })
    const idleBefore = idle.getState()
    const idleClaim = idle.claimHost('peer-b', true)
    assert.equal(idleClaim.hostPeerId, idleBefore.hostPeerId)
    assert.equal(idleClaim.role, idleBefore.role)
    assert.equal(idleClaim.offer, null)

    const lobby = createWorldHost({ peerId: 'peer-b', name: 'Bea' })
    lobby.join({ worldId: 'meadow', hostPeerId: 'peer-a' })
    lobby.addPeer({ peerId: 'peer-a', name: 'Ada', rttMs: 10 })
    lobby.addPeer({ peerId: 'peer-c', name: 'Cy', rttMs: 80 })
    lobby.heartbeat('peer-b', 15)
    lobby.heartbeat('peer-c', 80)
    lobby.hostLeft('peer-a')
    assert.equal(lobby.getState().offer.peerId, 'peer-b')

    const wrongPeer = lobby.claimHost('peer-c', true)
    assert.equal(wrongPeer.hostPeerId, '')
    assert.equal(wrongPeer.role, 'electing')
    assert.equal(wrongPeer.offer.peerId, 'peer-b')

    const promoted = lobby.claimHost('peer-b', true)
    assert.equal(promoted.role, 'host')
    assert.equal(promoted.hostPeerId, 'peer-b')
    assert.equal(promoted.offer, null)
})

test('asset upload checks type and size', function () {
    assert.equal(validateWorldAsset({ name: 'banner.png', type: 'image/png', size: 1200 }).ok, true)
    assert.equal(validateWorldAsset({ name: 'hero.glb', type: 'model/gltf-binary', size: 1200 }).ok, true)
    assert.equal(validateWorldAsset({ name: 'notes.txt', type: 'text/plain', size: 12 }).ok, false)
    assert.equal(validateWorldAsset({ name: 'huge.png', type: 'image/png', size: 3 * 1024 * 1024 }).ok, false)
    assert.equal(validateWorldAsset({ name: 'huge.glb', type: 'model/gltf-binary', size: 6 * 1024 * 1024 }).ok, false)
})

test('imagine-world WDL format falls back offline without leaking a key', async function () {
    const result = await createWorldFromIdea('misty pier', {
        apiKey: '',
        payload: { idea: 'misty pier', format: 'wdl', wdl: true },
    })
    assert.equal(result.status, 200)
    assert.equal(result.body.wdl.wdlVersion, 1)
    assert.equal(result.body.mock, true)
    const dumped = JSON.stringify(result.body)
    assert.equal(dumped.indexOf('XAI_API_KEY'), -1)
    assert.equal(/sk-/.test(dumped), false)
})

test('worlds directory matches the call-signal REST contract', function () {
    const dir = createWorldsDirectory()
    const created = dir.handle('POST', '/worlds', { name: 'Harbor', biome: 'beach', seed: 9 })
    assert.equal(created.status, 200)
    const id = created.body.id
    const listed = dir.handle('GET', '/worlds')
    assert.equal(listed.body.worlds.length, 1)
    const joined = dir.handle('POST', '/worlds/' + id + '/join', { peerId: 'p1', name: 'Ada' })
    assert.equal(joined.body.role, 'host')
    const guest = dir.handle('POST', '/worlds/' + id + '/join', { peerId: 'p2', name: 'Bea' })
    assert.equal(guest.body.role, 'guest')
    dir.handle('POST', '/worlds/' + id + '/heartbeat', { peerId: 'p2', rttMs: 22, name: 'Bea' })
    dir.handle('POST', '/worlds/' + id + '/leave', { peerId: 'p1' })
    const candidate = dir.handle('GET', '/worlds/' + id + '/host-candidate')
    assert.equal(candidate.body.candidate.peerId, 'p2')
    const claimed = dir.handle('POST', '/worlds/' + id + '/claim-host', { peerId: 'p2', accepted: true })
    assert.equal(claimed.body.hostPeerId, 'p2')
})
