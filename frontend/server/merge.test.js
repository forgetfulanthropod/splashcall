const assert = require('assert')
const test = require('node:test')
const { generateWorld } = require('../src/cards/open-world/worldgen')
const { mergeLayer } = require('../src/cards/open-world/merge')
const fixture = require('./fixtures/world-layer-v2.json')

function positions(world) {
    const npcs = (world.npcs || []).map(npc => npc.id + ':' + npc.x + ':' + npc.z).join('|')
    const marks = (world.landmarks || []).map(mark => mark.id + ':' + mark.x + ':' + mark.z).join('|')
    const gems = (world.gems || []).map(gem => gem.id + ':' + gem.x + ':' + gem.z).join('|')
    return { npcs, marks, gems }
}

test('mergeLayer never moves entities and never touches active quest objectives or held items', function () {
    const offline = generateWorld('a lantern meadow')
    const before = positions(offline)
    const activeId = offline.quests[0].id
    const activeObjectives = JSON.stringify(offline.quests[0].objectives)
    const held = { bag: { stacks: [{ id: 'berry', qty: 2 }] }, loadout: { head: 'leaf-cap', body: null, weapon: null, offhand: null, accessory: null } }
    const layer = Object.assign({}, fixture, {
        quests: fixture.quests.concat([{
            id: activeId,
            title: 'A renamed job',
            summary: 'The summary can change.',
            type: offline.quests[0].type,
            giver: offline.quests[0].giver,
            turnIn: offline.quests[0].turnIn,
            objectives: [{ id: 'changed', text: 'Do something else', kind: 'talked', npc: offline.quests[0].giver }],
        }]),
        items: [{ id: 'berry', name: 'Lantern berry' }],
    })
    const merged = mergeLayer(offline, layer, {
        bag: held.bag,
        loadout: held.loadout,
        progress: [{ id: activeId, state: 'active', counters: {}, tracked: true }],
    })
    const after = positions(merged)
    assert.equal(after.npcs, before.npcs)
    assert.equal(after.marks, before.marks)
    assert.equal(after.gems, before.gems)
    const kept = merged.quests.filter(quest => quest.id === activeId)[0]
    assert.equal(JSON.stringify(kept.objectives), activeObjectives)
    assert.equal(kept.title, 'A renamed job')
    const berry = (merged.itemDefs || []).filter(item => item.id === 'berry')[0]
    assert.ok(berry)
    assert.equal(berry.id, 'berry')
    const cap = (merged.itemDefs || []).filter(item => item.id === 'leaf-cap')[0]
    assert.ok(cap)
    assert.equal(merged.npcs.filter(npc => npc.id === 'npc-lina')[0].name, 'Liora')
    assert.equal(merged.quests.some(quest => quest.id === 'ai-lantern-hello'), true)
})
