const assert = require('assert')
const test = require('node:test')
const { phoneRender, dressCount } = require('../src/cards/open-world/phone-render')

test('a phone caps pixel ratio at 1, drops shadows, and coarsens the ground', function () {
    const phone = phoneRender({ mobile: true, devicePixelRatio: 2.625, cores: 8, memory: 8, groundSegments: 136 })
    assert.equal(phone.pixelRatio, 1)
    assert.equal(phone.shadows, false)
    assert.equal(phone.groundSegments, 64)
    assert.equal(phone.wind, false)
    assert.ok(phone.detail < 1)
})

test('desktop keeps a 1.5 cap and the full ground mesh', function () {
    const desk = phoneRender({ mobile: false, devicePixelRatio: 2, cores: 8, memory: 16, groundSegments: 136 })
    assert.equal(desk.pixelRatio, 1.5)
    assert.equal(desk.shadows, true)
    assert.equal(desk.groundSegments, 136)
    assert.equal(desk.wind, true)
    assert.equal(dressCount(220, desk.detail), 220)
})

test('low-core desktop caps at 1.25 and phone grass is cut to 40 percent', function () {
    const low = phoneRender({ mobile: false, devicePixelRatio: 2, cores: 4, groundSegments: 136 })
    assert.equal(low.pixelRatio, 1.25)
    assert.equal(dressCount(220, 0.4), 88)
    assert.equal(dressCount(12, 0.4), 8)
})
