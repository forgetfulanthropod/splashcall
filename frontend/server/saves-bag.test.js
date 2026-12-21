const assert = require('assert')
const test = require('node:test')
const { restoreKit } = require('../src/cards/open-world/save-progress')

test('mid-quest save restore keeps two berries and the worn cap', function () {
    const saved = {
        bag: { stacks: [{ id: 'berry', qty: 2 }] },
        loadout: { head: 'leaf-cap', body: null, weapon: 'meadow-blade', offhand: null, accessory: null },
        quests: {
            progress: [{
                id: 'berries-for-bram',
                state: 'active',
                tracked: true,
                counters: { berries: { have: 2, need: 3, done: false } },
            }],
        },
    }
    const kit = restoreKit(saved)
    assert.equal(kit.bag.stacks.length, 1)
    assert.equal(kit.bag.stacks[0].id, 'berry')
    assert.equal(kit.bag.stacks[0].qty, 2)
    assert.equal(kit.loadout.head, 'leaf-cap')
    assert.equal(kit.loadout.weapon, 'meadow-blade')
    const empty = restoreKit({})
    assert.equal(empty.bag.stacks.length, 0)
})
