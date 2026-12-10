const assert = require('assert')
const test = require('node:test')
const { fnv1a32, fork, hashString, normalizeIdea, worldSeed } = require('../src/cards/open-world/rng')

test('five known ideas keep their seeds, and punctuation does not change one', function () {
    assert.equal(hashString('meadow'), fnv1a32('meadow'))
    assert.deepEqual([
        ['', 2166136261],
        ['meadow', 1144874880],
        ['quiet glen', 3012069421],
        ['ash dunes', 1449324312],
        ['a misty fishing village', 1765547070],
    ], [
        ['', worldSeed('')],
        ['meadow', worldSeed('meadow')],
        ['quiet glen', worldSeed('quiet glen')],
        ['ash dunes', worldSeed('ash dunes')],
        ['a misty fishing village', worldSeed('a misty fishing village')],
    ])
    assert.equal(normalizeIdea('A Misty Village!'), 'a misty village')
    assert.equal(normalizeIdea('  A   Misty   Village! '), 'a misty village')
    assert.equal(worldSeed('A Misty Village!'), worldSeed('a misty village'))
    assert.equal(worldSeed('a misty village'), 944704008)
})

test('a forked stream stays on its own label', function () {
    const gems = fork(worldSeed('meadow'), 'gems')
    const again = fork(worldSeed('meadow'), 'gems')
    const marks = fork(worldSeed('meadow'), 'landmarks')
    const first = [gems(), gems(), gems()]
    const second = [again(), again(), again()]
    const third = [marks(), marks(), marks()]
    assert.deepEqual(first, second)
    assert.notDeepEqual(first, third)
})
