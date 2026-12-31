const assert = require('assert')
const test = require('node:test')
const {
    DEFAULT_LOOK,
    loadLook,
    lookFromPresence,
    sanitizeLook,
    saveLook,
    STORAGE_KEY,
} = require('../src/cards/open-world/avatar-look')
const { bubbleFitsViewport, clampBubbleRect, ellipsizeName, wrapSpeechText } = require('../src/cards/open-world/speech-clamp')
const { hashWdl, placeholderDataUrl, webglAvailable } = require('../src/cards/open-world/wdl-thumb')
const { practiceWorlds } = require('../src/cards/open-world/spec')
const { generateWorld } = require('../src/cards/open-world/worldgen')
const { createWorldHost } = require('../src/cards/open-world/world-host')
const { proceduralWdl } = require('../src/cards/open-world/wdl')

function memoryStorage() {
    const data = {}
    return {
        getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null },
        setItem(key, value) { data[key] = String(value) },
        removeItem(key) { delete data[key] },
    }
}

test('avatar look sanitizes, saves, and loads from localStorage', function () {
    const store = memoryStorage()
    global.localStorage = store
    const clean = sanitizeLook({ body: 'umber', hat: 'brim', tunic: 'sunset', face: 'wink', extra: 'nope' })
    assert.deepEqual(clean, { color: '#8d5524', accent: '#c46a4a', parts: { hat: 'brim', face: 'wink', tunic: 'sunset' } })
    assert.deepEqual(sanitizeLook({ body: 'laser', hat: 'crown' }), DEFAULT_LOOK)
    const saved = saveLook(clean)
    assert.equal(store.getItem(STORAGE_KEY).indexOf('#8d5524') >= 0, true)
    assert.deepEqual(loadLook(), saved)
    assert.equal(lookFromPresence({ id: 'p1', x: 0, z: 0, yaw: 0 }), null)
    assert.deepEqual(lookFromPresence({ look: clean }), clean)
})

test('speech bubbles wrap and stay inside a 412 px Pixel 7 viewport', function () {
    const lines = wrapSpeechText('Hello from the far left edge of this meadow path, friends!', 22)
    assert.ok(lines.length >= 2)
    assert.ok(lines.every(line => line.length <= 22))
    const left = clampBubbleRect({ x: 8, y: 120, width: 180, height: 56, viewW: 412, viewH: 915, margin: 10 })
    const right = clampBubbleRect({ x: 404, y: 120, width: 180, height: 56, viewW: 412, viewH: 915, margin: 10 })
    assert.equal(bubbleFitsViewport(left, 412, 10), true)
    assert.equal(bubbleFitsViewport(right, 412, 10), true)
    assert.ok(left.left >= 10)
    assert.ok(right.right <= 402)
})

test('meadow starter blade sits off the spawn pad and stays near spawn', function () {
    const meadow = practiceWorlds()[0]
    const blade = (meadow.pickups || []).filter(item => item.item === 'meadow-blade')[0]
    assert.ok(blade, 'meadow blade pickup')
    const dist = Math.hypot(blade.x, blade.z)
    assert.ok(dist >= 2.4, 'blade is off the 1.16 m spawn pad, dist=' + dist)
    assert.ok(dist <= 3.4, 'blade stays an easy first walk, dist=' + dist)
    const generated = generateWorld('a quiet meadow practice')
    const generatedBlade = (generated.pickups || []).filter(item => item.item === 'meadow-blade')[0]
    if (generatedBlade != null) {
        const genDist = Math.hypot(generatedBlade.x, generatedBlade.z)
        assert.ok(genDist >= 2.4, 'generated meadow blade stays off the pad, dist=' + genDist)
    }
})

test('presence keeps look optional and stores a chosen look', function () {
    const host = createWorldHost({ peerId: 'h1', name: 'Host' })
    host.join({ worldId: 'meadow' })
    host.addPeer({ peerId: 'g1', name: 'Scout' })
    host.updateTransform('g1', { x: 1, y: 0, z: 2, yaw: 0.2 })
    const bare = host.getState().peers.filter(peer => peer.peerId === 'g1')[0]
    assert.equal(bare.look == null, true)
    host.updateTransform('g1', { look: { body: 'honey', hat: 'cap', tunic: 'meadow', face: 'happy' } })
    const dressed = host.getSnapshot().players.filter(peer => peer.id === 'g1')[0]
    assert.equal(dressed.look.hat, 'cap')
    assert.equal(dressed.look.tunic, 'meadow')
})

test('removeRemotePlayer drops the peer so chat sync cannot resurrect Nova', function () {
    const host = createWorldHost({ peerId: 'h1', name: 'Host' })
    host.join({ worldId: 'meadow' })
    host.addPeer({ peerId: 'nova-1', name: '<b>Nova</b>', x: 2, z: 1, yaw: 0 })
    assert.equal(host.getState().peers.some(peer => peer.peerId === 'nova-1'), true)
    host.removePeer('nova-1')
    host.removePeer('nova-1')
    assert.equal(host.getState().peers.some(peer => peer.peerId === 'nova-1'), false)
    host.sendChat('hello', { peerId: 'h1', name: 'Host' })
    assert.equal(host.getSnapshot().players.some(peer => peer.id === 'nova-1'), false)
})

test('nameplates ellipsize long labels and keep literal angle brackets', function () {
    assert.equal(ellipsizeName('<b>Nova</b>', 14), '<b>Nova</b>')
    assert.equal(ellipsizeName('VeryLongTravelerName', 14), 'VeryLongTrave…')
    const plate = clampBubbleRect({ x: 400, y: 80, width: 120, height: 28, viewW: 412, viewH: 915, margin: 10 })
    assert.equal(bubbleFitsViewport(plate, 412, 10), true)
    assert.ok(plate.right <= 402)
})

test('WDL thumbnail hash is stable and placeholder works without WebGL', function () {
    const wdl = proceduralWdl({ name: 'Harbor', biome: 'beach', seed: 42 })
    assert.equal(hashWdl(wdl), hashWdl(wdl))
    assert.notEqual(hashWdl(wdl), hashWdl(proceduralWdl({ name: 'Frost', biome: 'frost', seed: 7 })))
    const placeholder = placeholderDataUrl(wdl)
    assert.equal(placeholder.indexOf('data:image/svg+xml'), 0)
    assert.equal(typeof webglAvailable(), 'boolean')
})
