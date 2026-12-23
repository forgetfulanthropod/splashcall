const assert = require('assert')
const test = require('node:test')
const {
    buildGrassPixels,
    buildPlacements,
    buildWorldChatRequest,
    practiceWorldFor,
    practiceWorlds,
    sanitizeWorld,
    TEXTURE_SIZE,
} = require('../src/cards/open-world/spec')
const { createWorldFromIdea, createRateLimiter, capability, sanitizeLayer } = require('./world')
const { createTalkReply } = require('./talk')
const { generateWorld } = require('../src/cards/open-world/worldgen')
const { skeletonFromWorld } = require('../src/cards/open-world/merge')
const talkHandler = require('../api/world-talk')
const layerFixture = require('./fixtures/world-layer-v2.json')
const invalidLayer = require('./fixtures/world-layer-invalid.json')
const { createAssetStore, memoryDb } = require('../src/cards/open-world/asset-store')
const { collectBuildEnv, all_keys } = require('../esbuild')
const cardHandler = require('../api/imagine')
const worldHandler = require('../api/imagine-world')

function mockRes() {
    return {
        statusCode: 0,
        body: undefined,
        headers: {},
        setHeader(name, value) { this.headers[name.toLowerCase()] = value },
        status(code) { this.statusCode = code; return this },
        json(body) { this.body = body; return this },
        end() { return this },
    }
}

test('practice worlds are safe to render and stay the same after a second pass', function () {
    const worlds = practiceWorlds()
    assert.equal(worlds.length, 3)
    assert.deepEqual(worlds.map(world => world.name), ['Meadow', 'Dunes', 'Frost'])
    for (let i = 0; i < worlds.length; i++) {
        const again = sanitizeWorld(worlds[i])
        assert.deepEqual(again, worlds[i])
        assert.ok(again.enemies.length >= 1)
        assert.equal(again.player.model, 'character')
        const bodies = again.enemies.reduce((sum, enemy) => sum + enemy.count, 0)
        assert.ok(bodies <= 8)
        const spots = buildPlacements(again)
        assert.ok(spots.length > 8)
        for (let s = 0; s < spots.length; s++) {
            assert.ok(Math.hypot(spots[s].x, spots[s].z) < 135)
        }
        const pixels = buildGrassPixels(again.palette, 3)
        assert.equal(pixels.length, TEXTURE_SIZE * TEXTURE_SIZE * 4)
        assert.equal(pixels[3], 255)
        const againPixels = buildGrassPixels(again.palette, 3)
        assert.equal(Buffer.from(pixels).equals(Buffer.from(againPixels)), true)
    }
})

test('a wild model payload is clamped and an offline idea picks a built-in world', function () {
    const world = sanitizeWorld({
        name: '<b>Lava pit</b>',
        biome: 'nope',
        hills: 9,
        palette: { low: 'red', high: '#abc', rock: 'not-a-color', fog: '#11223344' },
        props: [
            { asset: '../secret.glb', count: 100, scale: 9 },
            { asset: 'Rock_Medium_1', count: 100, scale: 0.1 },
        ],
        player: { model: 'dragon', tint: 'blue', scale: 8, accessory: 'jetpack' },
        weapon: { type: 'rocket', damage: 500, range: 100, color: 'gold' },
        enemies: [
            { name: 'A', count: 40, health: 999, speed: 20, behavior: 'fly', model: 'character', tint: '#fff', scale: 9, damage: 80 },
            { name: 'B', count: 9, health: 1, speed: 0, behavior: 'ranged', model: 'character', tint: 'purple', scale: 1, damage: 1 },
        ],
    })
    assert.equal(world.name, 'Lava pit')
    assert.equal(world.biome, 'meadow')
    assert.equal(world.hills, 1)
    assert.equal(world.palette.low, '#e23d3d')
    assert.equal(world.palette.high, '#aabbcc')
    assert.equal(world.palette.fog, '#112233')
    assert.equal(world.props.some(prop => prop.asset.indexOf('secret') >= 0), false)
    assert.ok(world.props[0].count <= 24)
    assert.equal(world.player.model, 'character')
    assert.equal(world.player.accessory, 'none')
    assert.equal(world.player.tint, '#3a78e0')
    assert.ok(world.player.scale <= 1.4)
    assert.equal(world.weapon.type, 'sword')
    assert.ok(world.weapon.damage <= 24)
    assert.ok(world.weapon.range <= 3.4)
    const bodies = world.enemies.reduce((sum, enemy) => sum + enemy.count, 0)
    assert.ok(bodies <= 8)
    assert.ok(world.enemies.filter(enemy => enemy.model === 'character').length >= 1)
    assert.ok(world.enemies.filter(enemy => enemy.model === 'character').length <= 6)
    assert.equal(practiceWorldFor('a frozen lake').name, 'Frost')
    assert.equal(practiceWorldFor('sand dunes at noon').biome, 'desert')
    assert.equal(practiceWorldFor('a quiet beach').biome, 'beach')
    assert.equal(practiceWorldFor('ember ridge').biome, 'volcanic')
    assert.equal(practiceWorldFor('').name, 'Meadow')
})

test('the world chat request is structured JSON and carries no key', function () {
    const body = buildWorldChatRequest('a quiet beach')
    assert.equal(body.model, 'grok-4.7')
    assert.equal(body.reasoning_effort, 'low')
    assert.equal(body.response_format.type, 'json_schema')
    assert.equal(body.response_format.json_schema.strict, true)
    assert.equal(body.response_format.json_schema.schema.additionalProperties, false)
    assert.ok(body.max_tokens <= 2400)
    const encoded = JSON.stringify(body)
    assert.equal(encoded.includes('Bearer'), false)
    assert.equal(encoded.includes('XAI_API_KEY'), false)
    assert.equal(encoded.includes('sk-'), false)
})

test('an xAI rejection on a world keeps the status and hides the key', async function () {
    const secret = 'sk-world-secret-value'
    const result = await createWorldFromIdea('a quiet meadow', {
        apiKey: secret,
        limiter: createRateLimiter(),
        ip: '10.9.1.1',
        fetchImpl: async function () {
            return {
                ok: false,
                status: 403,
                text: async function () {
                    return JSON.stringify({ error: 'Your team has used all of its credits. ' + secret })
                },
            }
        },
    })
    assert.equal(result.status, 403)
    assert.equal(result.body.error.includes('Your team has used all of its credits'), true)
    assert.equal(JSON.stringify(result).includes(secret), false)
    assert.equal(/api[_-]?key/i.test(result.body.error), false)
})

test('imagine routes allow the site and the phone app, and refuse other origins', async function () {
    const previous = process.env.XAI_API_KEY
    process.env.XAI_API_KEY = ''
    try {
        const phone = mockRes()
        await cardHandler({
            method: 'OPTIONS',
            headers: { origin: 'capacitor://localhost' },
        }, phone)
        assert.equal(phone.statusCode, 204)
        assert.equal(phone.headers['access-control-allow-origin'], 'capacitor://localhost')

        const site = mockRes()
        await worldHandler({
            method: 'GET',
            headers: { origin: 'https://splashcall.vercel.app' },
        }, site)
        assert.equal(site.statusCode, 200)
        assert.equal(site.headers['access-control-allow-origin'], 'https://splashcall.vercel.app')

        const android = mockRes()
        await cardHandler({
            method: 'POST',
            headers: { origin: 'https://localhost', 'x-forwarded-for': '10.9.1.8' },
            body: { idea: 'a blue cup' },
        }, android)
        assert.equal(android.statusCode, 200)
        assert.equal(android.headers['access-control-allow-origin'], 'https://localhost')

        const stranger = mockRes()
        await cardHandler({
            method: 'POST',
            headers: { origin: 'https://evil.example', 'x-forwarded-for': '10.9.1.9' },
            body: { idea: 'a blue cup' },
        }, stranger)
        assert.equal(stranger.statusCode, 200)
        assert.equal(stranger.headers['access-control-allow-origin'], undefined)
        assert.notEqual(stranger.headers['access-control-allow-origin'], '*')
    } finally {
        if (previous == null) delete process.env.XAI_API_KEY
        else process.env.XAI_API_KEY = previous
    }
})

test('mock worlds do not call xAI and a noisy caller is limited', async function () {
    let called = false
    const result = await createWorldFromIdea('a red desert', {
        apiKey: '',
        fetchImpl: function () { called = true },
        limiter: createRateLimiter(),
        ip: '10.9.0.1',
    })
    assert.equal(called, false)
    assert.equal(result.status, 200)
    assert.equal(result.body.mock, true)
    assert.equal(result.body.world.biome, 'desert')
    assert.equal(JSON.stringify(result).includes('sk-'), false)

    const limiter = createRateLimiter()
    for (let i = 0; i < 8; i++) {
        const ok = await createWorldFromIdea('a meadow', { apiKey: '', limiter, ip: '10.9.0.2' })
        assert.equal(ok.status, 200)
    }
    const blocked = await createWorldFromIdea('a meadow', { apiKey: '', limiter, ip: '10.9.0.2' })
    assert.equal(blocked.status, 429)
    const empty = await createWorldFromIdea('   ', { apiKey: '', limiter: createRateLimiter(), ip: '10.9.0.3' })
    assert.equal(empty.status, 400)
})

test('a model world is sanitized and the key is not echoed', async function () {
    const secret = 'sk-test-secret-value'
    const payload = practiceWorldFor('snow')
    payload.player.tint = 'teal'
    const result = await createWorldFromIdea('snow', {
        apiKey: secret,
        limiter: createRateLimiter(),
        ip: '10.9.0.4',
        fetchImpl: async function () {
            return {
                ok: true,
                text: async function () {
                    return JSON.stringify({
                        choices: [{ message: { content: JSON.stringify(payload) } }],
                    })
                },
            }
        },
    })
    assert.equal(result.status, 200)
    assert.equal(result.body.mock, false)
    assert.equal(result.body.world.player.tint, '#2aabb8')
    assert.equal(JSON.stringify(result).includes(secret), false)

    const failed = await createWorldFromIdea('snow', {
        apiKey: secret,
        limiter: createRateLimiter(),
        ip: '10.9.0.5',
        fetchImpl: async function () { throw new Error('connect ' + secret + ' refused') },
    })
    assert.equal(failed.status, 502)
    assert.equal(JSON.stringify(failed).includes(secret), false)
})

test('world images stay on, and a 403 from the image call still returns the world', async function () {
    const secret = 'sk-art-fallback'
    const payload = practiceWorldFor('meadow')
    let images = 0
    const result = await createWorldFromIdea('a meadow', {
        apiKey: secret,
        limiter: createRateLimiter(),
        ip: '10.9.1.1',
        fetchImpl: async function (url) {
            if (String(url).indexOf('/images/') >= 0) {
                images += 1
                return { ok: false, status: 403, text: async function () { return '{"error":"credits"}' } }
            }
            return {
                ok: true,
                text: async function () {
                    return JSON.stringify({ choices: [{ message: { content: JSON.stringify(payload) } }] })
                },
            }
        },
    })
    assert.equal(result.status, 200)
    assert.equal(result.body.world.name, 'Meadow')
    assert.equal(result.body.art, null)
    assert.ok(images > 0)
    assert.equal(JSON.stringify(result).includes(secret), false)

    let skipped = 0
    const quiet = await createWorldFromIdea('a meadow', {
        apiKey: secret,
        limiter: createRateLimiter(),
        ip: '10.9.1.2',
        env: { OW_ART_ENABLED: '0' },
        fetchImpl: async function (url) {
            if (String(url).indexOf('/images/') >= 0) skipped += 1
            return {
                ok: true,
                text: async function () {
                    return JSON.stringify({ choices: [{ message: { content: JSON.stringify(payload) } }] })
                },
            }
        },
    })
    assert.equal(quiet.status, 200)
    assert.equal(quiet.body.art, null)
    assert.equal(skipped, 0)
})

test('assets are stored once by hash and deleting a save keeps them', async function () {
    const store = createAssetStore(memoryDb())
    const first = await store.putAsset('{"name":"Meadow"}', 'spec')
    const second = await store.putAsset('{"name":"Meadow"}', 'spec')
    assert.equal(first, second)
    const texture = new Uint8Array([1, 2, 3, 4])
    const textureHash = await store.putAsset(texture, 'texture')
    assert.notEqual(textureHash, first)
    const bytes = await store.totalBytes()
    assert.equal(bytes, Buffer.byteLength('{"name":"Meadow"}') + 4)
    await store.writeSave({
        id: 's1',
        name: 'Meadow',
        savedAt: 10,
        specHash: first,
        textureHash,
        placementHash: first,
        player: { x: 1, y: 0, z: 2, yaw: 0.2, health: 80 },
    })
    await store.writeSave({
        id: 's2',
        name: 'Meadow again',
        savedAt: 20,
        specHash: first,
        textureHash,
        placementHash: first,
        player: { x: 0, y: 0, z: 0, yaw: 0, health: 100 },
    })
    const saves = await store.listSaves()
    assert.equal(saves[0].id, 's2')
    assert.equal(saves[0].specHash, first)
    await store.deleteSave('s2')
    assert.equal((await store.listSaves()).length, 1)
    assert.equal(await store.totalBytes(), bytes)
    const kept = await store.getAsset(textureHash)
    assert.equal(kept.size, 4)
    assert.equal(kept.data[0], 1)
})

test('esbuild reads REACT_APP_* from the environment and lists the imagine URL', function () {
    assert.equal(all_keys.includes('REACT_APP_IMAGINE_URL'), true)
    const merged = collectBuildEnv(
        { REACT_APP_IMAGINE_URL: 'from-file', REACT_APP_BACKEND_URL: 'from-file', ESBUILD_NODE_ENV: 'production' },
        { REACT_APP_IMAGINE_URL: 'from-shell', REACT_APP_OTHER: 'also-shell' },
        all_keys
    )
    assert.equal(merged.REACT_APP_IMAGINE_URL, 'from-shell')
    assert.equal(merged.REACT_APP_BACKEND_URL, 'from-file')
    assert.equal(merged.REACT_APP_OTHER, 'also-shell')
    assert.equal(merged.ESBUILD_NODE_ENV, 'production')
})

test('vercel card and world routes share the limits and hide the key', async function () {
    const previous = process.env.XAI_API_KEY
    process.env.XAI_API_KEY = ''
    try {
        const health = mockRes()
        await cardHandler({ method: 'GET', headers: {} }, health)
        assert.equal(health.statusCode, 200)
        assert.equal(health.body.mock, true)
        assert.equal(health.body.model, 'grok-4.7')
        assert.equal(JSON.stringify(health.body).toLowerCase().includes('key'), false)

        const created = mockRes()
        await cardHandler({
            method: 'POST',
            headers: { 'content-length': '28', 'x-forwarded-for': '10.8.0.1' },
            body: { idea: 'a red balloon' },
        }, created)
        assert.equal(created.statusCode, 200)
        assert.equal(created.body.creation.kind, 'object')

        const world = mockRes()
        await worldHandler({
            method: 'POST',
            headers: { 'x-forwarded-for': '10.8.0.2' },
            body: { idea: 'ice caves' },
        }, world)
        assert.equal(world.statusCode, 200)
        assert.equal(world.body.world.biome, 'snow')
        assert.equal(world.body.mock, true)

        const huge = mockRes()
        await worldHandler({
            method: 'POST',
            headers: { 'content-length': String(9 * 1024), 'x-forwarded-for': '10.8.0.3' },
            body: { idea: 'a meadow' },
        }, huge)
        assert.equal(huge.statusCode, 413)

        const bad = mockRes()
        await cardHandler({
            method: 'POST',
            headers: { 'x-forwarded-for': '10.8.0.4' },
            body: '{',
        }, bad)
        assert.equal(bad.statusCode, 400)
    } finally {
        if (previous == null) delete process.env.XAI_API_KEY
        else process.env.XAI_API_KEY = previous
    }
})

function v2Payload(idea) {
    const world = generateWorld(idea)
    return {
        idea: idea,
        schemaVersion: 2,
        seed: world.seed,
        skeleton: skeletonFromWorld(world),
        art: true,
    }
}

test('GET capability turns AI and art on when a key is present', async function () {
    const previous = process.env.XAI_API_KEY
    const previousArt = process.env.OW_ART_ENABLED
    const previousAi = process.env.OW_AI_ENABLED
    process.env.XAI_API_KEY = 'sk-capability-test'
    delete process.env.OW_ART_ENABLED
    delete process.env.OW_AI_ENABLED
    try {
        const flags = capability(process.env.XAI_API_KEY, process.env)
        assert.equal(flags.ai, true)
        assert.equal(flags.art, true)
        assert.deepEqual(flags.schemaVersions, [1, 2])
        const health = mockRes()
        await worldHandler({ method: 'GET', headers: {} }, health)
        assert.equal(health.statusCode, 200)
        assert.equal(health.body.ai, true)
        assert.equal(health.body.art, true)
        assert.equal(JSON.stringify(health.body).includes('sk-capability-test'), false)
        process.env.OW_ART_ENABLED = '0'
        const quiet = capability(process.env.XAI_API_KEY, process.env)
        assert.equal(quiet.art, false)
        process.env.XAI_API_KEY = ''
        const mock = mockRes()
        await worldHandler({ method: 'GET', headers: {} }, mock)
        assert.equal(mock.body.ai, false)
        assert.equal(mock.body.art, false)
        assert.equal(mock.body.mock, true)
    } finally {
        if (previous == null) delete process.env.XAI_API_KEY
        else process.env.XAI_API_KEY = previous
        if (previousArt == null) delete process.env.OW_ART_ENABLED
        else process.env.OW_ART_ENABLED = previousArt
        if (previousAi == null) delete process.env.OW_AI_ENABLED
        else process.env.OW_AI_ENABLED = previousAi
    }
})

test('a v2 403 passes through and hides the key', async function () {
    const secret = 'sk-layer-secret-value'
    const result = await createWorldFromIdea('a lantern meadow', {
        apiKey: secret,
        limiter: createRateLimiter(),
        ip: '10.9.2.1',
        payload: v2Payload('a lantern meadow'),
        fetchImpl: async function () {
            return {
                ok: false,
                status: 403,
                text: async function () {
                    return JSON.stringify({ error: 'Your team has used all of its credits. ' + secret })
                },
            }
        },
    })
    assert.equal(result.status, 403)
    assert.equal(result.body.error.includes('Your team has used all of its credits'), true)
    assert.equal(JSON.stringify(result).includes(secret), false)
})

test('malformed v2 JSON is a 502 and an old idea-only body still builds a v1 world', async function () {
    const secret = 'sk-layer-json'
    const broken = await createWorldFromIdea('a lantern meadow', {
        apiKey: secret,
        limiter: createRateLimiter(),
        ip: '10.9.2.2',
        payload: v2Payload('a lantern meadow'),
        fetchImpl: async function () {
            return {
                ok: true,
                text: async function () {
                    return JSON.stringify({ choices: [{ message: { content: 'not-json' } }] })
                },
            }
        },
    })
    assert.equal(broken.status, 502)

    const previous = process.env.XAI_API_KEY
    process.env.XAI_API_KEY = ''
    try {
        const world = mockRes()
        await worldHandler({
            method: 'POST',
            headers: { 'x-forwarded-for': '10.9.2.3' },
            body: { idea: 'ice caves' },
        }, world)
        assert.equal(world.statusCode, 200)
        assert.equal(world.body.world.biome, 'snow')
        assert.equal(world.body.schemaVersion, undefined)
    } finally {
        if (previous == null) delete process.env.XAI_API_KEY
        else process.env.XAI_API_KEY = previous
    }
})

test('layer validation repairs fields and discards a layer under half the cast', async function () {
    const idea = 'a lantern meadow'
    const world = generateWorld(idea)
    const skeleton = skeletonFromWorld(world)
    const good = sanitizeLayer(layerFixture, idea, skeleton)
    assert.equal(good.ok, true)
    assert.equal(good.layer.npcs.filter(npc => npc.id === 'npc-lina')[0].name, 'Liora')
    const bad = sanitizeLayer(invalidLayer, idea, skeleton)
    assert.equal(bad.ok, false)
    assert.equal(bad.reason, 'layer-invalid')

    const secret = 'sk-layer-repair'
    const result = await createWorldFromIdea(idea, {
        apiKey: secret,
        limiter: createRateLimiter(),
        ip: '10.9.2.4',
        payload: v2Payload(idea),
        env: { OW_ART_ENABLED: '0' },
        fetchImpl: async function () {
            return {
                ok: true,
                text: async function () {
                    return JSON.stringify({ choices: [{ message: { content: JSON.stringify(layerFixture) } }] })
                },
            }
        },
    })
    assert.equal(result.status, 200)
    assert.equal(result.body.schemaVersion, 2)
    assert.equal(result.body.world.npcs[0].name, 'Liora')
    assert.equal(result.body.art, null)
    assert.equal(JSON.stringify(result).includes(secret), false)
})

test('talk route limits callers and drops unsafe lines', async function () {
    const limiter = createRateLimiter()
    for (let i = 0; i < 8; i++) {
        const ok = await createTalkReply({ npcId: 'npc-lina', name: 'Lina' }, { apiKey: '', limiter, ip: '10.9.3.1' })
        assert.equal(ok.status, 200)
        assert.ok(ok.body.lines.length >= 1)
        assert.ok(ok.body.lines.length <= 3)
    }
    const blocked = await createTalkReply({ npcId: 'npc-lina', name: 'Lina' }, { apiKey: '', limiter, ip: '10.9.3.1' })
    assert.equal(blocked.status, 429)

    const secret = 'sk-talk-secret'
    const spoken = await createTalkReply({ npcId: 'npc-lina', name: 'Lina', idea: 'a meadow' }, {
        apiKey: secret,
        limiter: createRateLimiter(),
        ip: '10.9.3.2',
        fetchImpl: async function () {
            return {
                ok: true,
                text: async function () {
                    return JSON.stringify({
                        choices: [{ message: { content: JSON.stringify({ lines: ['The path is kind.', 'I will murder the grove.', 'Stay a while.'] }) } }],
                    })
                },
            }
        },
    })
    assert.equal(spoken.status, 200)
    assert.equal(spoken.body.lines.indexOf('I will murder the grove.') < 0, true)
    assert.equal(JSON.stringify(spoken).includes(secret), false)

    const previous = process.env.XAI_API_KEY
    process.env.XAI_API_KEY = ''
    try {
        const reply = mockRes()
        await talkHandler({
            method: 'POST',
            headers: { 'x-forwarded-for': '10.9.3.3' },
            body: { npcId: 'npc-lina', name: 'Lina' },
        }, reply)
        assert.equal(reply.statusCode, 200)
        assert.ok(reply.body.lines.length >= 1)
    } finally {
        if (previous == null) delete process.env.XAI_API_KEY
        else process.env.XAI_API_KEY = previous
    }
})
