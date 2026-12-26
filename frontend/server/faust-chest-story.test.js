const assert = require('assert')
const test = require('node:test')
const {
    FAUST_CHEST_STORIES,
    getChestStory,
    startChestStory,
    advanceChestStory,
    skipChestStory,
    lootLine,
    storyIsEveryoneRated,
} = require('../src/cards/open-world/faust-chest-story')

test('Faust chest stories are curated, deterministic, and Everyone-rated', function () {
    assert.ok(FAUST_CHEST_STORIES.length >= 5)
    const ids = {}
    for (let i = 0; i < FAUST_CHEST_STORIES.length; i++) {
        const story = FAUST_CHEST_STORIES[i]
        assert.ok(story.id && story.title && story.epigraph)
        assert.ok(story.beats.length >= 2 && story.beats.length <= 3)
        assert.equal(storyIsEveryoneRated(story), true, story.id)
        ids[story.id] = true
    }
    assert.ok(ids['study-midnight'])
    assert.ok(ids['earth-spirit'])
    assert.ok(ids['wager-moment'])
    assert.ok(ids['garden-lantern'])
    assert.ok(ids['brass-astrolabe'])

    const first = getChestStory('c0', 'meadow', 17)
    const again = getChestStory('c0', 'meadow', 17)
    assert.deepEqual(first, again)
    const other = getChestStory('c1', 'meadow', 17)
    assert.equal(typeof other.id, 'string')
    const snow = getChestStory('c0', 'frost', 17)
    assert.equal(typeof snow.title, 'string')
})

test('chest story walks scene, choice, and loot beats', function () {
    const loot = { gems: 5, item: 'healing-potion', itemName: 'Healing potion' }
    let state = startChestStory('c2', 'meadow', 9, loot)
    assert.equal(state.beatIndex, 0)
    assert.equal(state.kind, 'scene')
    assert.ok(state.text.indexOf(getChestStory('c2', 'meadow', 9).epigraph) >= 0)
    assert.equal(state.done, false)

    state = advanceChestStory(state)
    assert.equal(state.kind, 'choice')
    assert.equal(state.choices.length, 2)
    assert.ok(state.choices[0].label.length > 0)
    assert.ok(state.choices[1].label.length > 0)

    const seized = advanceChestStory(state, 0)
    assert.equal(seized.kind, 'loot')
    assert.equal(seized.choiceId, 'seize')
    assert.equal(seized.lootLine, lootLine(loot))
    assert.ok(seized.text.indexOf('5 Gems') >= 0)
    assert.ok(seized.text.indexOf('Healing potion') >= 0)
    assert.equal(seized.loot.gems, 5)
    assert.equal(seized.loot.item, 'healing-potion')

    const studied = advanceChestStory(state, 1)
    assert.equal(studied.choiceId, 'study')
    assert.notEqual(studied.text, seized.text)

    const closed = advanceChestStory(seized)
    assert.equal(closed.done, true)

    const skipped = skipChestStory(startChestStory('c2', 'meadow', 9, loot))
    assert.equal(skipped.kind, 'loot')
    assert.ok(skipped.lootLine.indexOf('Healing potion') >= 0)
})

test('loot line names the exact gems and item', function () {
    assert.equal(lootLine({ gems: 1, item: 'stamina-tonic', itemName: 'Stamina tonic' }), '1 Gem · Stamina tonic')
    assert.equal(lootLine({ gems: 4, item: 'healing-potion', itemName: 'Healing potion' }), '4 Gems · Healing potion')
})
