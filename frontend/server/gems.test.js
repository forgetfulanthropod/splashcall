const assert = require('assert')
const test = require('node:test')
const { collectGem, emptyWallet, GEM_SPACING, NEAR_SPAWN, placeGems, PLAY_RADIUS } = require('../src/cards/open-world/gems')
const { fork, worldSeed } = require('../src/cards/open-world/rng')
const { ASSET_INFO, buildPlacements, practiceWorlds } = require('../src/cards/open-world/spec')
const { decorateWorld } = require('../src/cards/open-world/worldgen')

function collideRadius(spot) {
    const info = ASSET_INFO[spot.asset]
    if (info == null) return 0
    return info.collide * spot.scale
}

function assertField(gems, spots) {
    assert.ok(gems.length >= 12 && gems.length <= 18, 'count ' + gems.length)
    let near = 0
    const values = {}
    for (let i = 0; i < gems.length; i++) {
        const gem = gems[i]
        assert.equal(gem.id, 'g' + i)
        assert.ok(gem.value === 1 || gem.value === 3 || gem.value === 5)
        values[gem.value] = (values[gem.value] || 0) + 1
        const origin = Math.hypot(gem.x, gem.z)
        assert.ok(origin <= PLAY_RADIUS, 'outside ' + origin)
        assert.ok(origin >= 0.85)
        if (origin <= NEAR_SPAWN) near += 1
        for (let j = i + 1; j < gems.length; j++) {
            const dist = Math.hypot(gem.x - gems[j].x, gem.z - gems[j].z)
            assert.ok(dist >= GEM_SPACING, 'spacing ' + dist)
        }
        for (let s = 0; s < spots.length; s++) {
            const radius = collideRadius(spots[s])
            if (radius <= 0) continue
            const dist = Math.hypot(gem.x - spots[s].x, gem.z - spots[s].z)
            assert.ok(dist >= radius, spots[s].asset + ' ' + dist + ' < ' + radius)
        }
    }
    assert.ok(near >= 2, 'near spawn ' + near)
    return values
}

test('five hundred seeds stay in range, clear of props, and near the spawn', function () {
    const meadow = decorateWorld(practiceWorlds()[0], worldSeed('Meadow'))
    const spots = buildPlacements(meadow)
    const totals = { 1: 0, 3: 0, 5: 0 }
    for (let i = 0; i < 500; i++) {
        const gems = placeGems(meadow, fork(i + 1, 'gems'), spots)
        const values = assertField(gems, spots)
        totals[1] += values[1] || 0
        totals[3] += values[3] || 0
        totals[5] += values[5] || 0
    }
    const count = totals[1] + totals[3] + totals[5]
    assert.ok(totals[1] / count > 0.6 && totals[1] / count < 0.8)
    assert.ok(totals[3] / count > 0.15 && totals[3] / count < 0.35)
    assert.ok(totals[5] / count > 0.02 && totals[5] / count < 0.1)
    assertField(meadow.gems, spots)
})

test('collecting a gem pays its value into the wallet only', function () {
    const wallet = emptyWallet()
    assert.equal(collectGem(wallet, 1).wallet.gems, 1)
    assert.equal(collectGem(wallet, 1).wallet.lifetime, 1)
    const paid = collectGem(collectGem(wallet, 1).wallet, 5).wallet
    assert.equal(paid.gems, 6)
    assert.equal(paid.lifetime, 6)
    assert.equal(wallet.gems, 0)
})
