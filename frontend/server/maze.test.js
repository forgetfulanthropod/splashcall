const assert = require('assert')
const test = require('node:test')
const {
    E,
    W,
    bindMazePointer,
    cellCenter,
    dragTo,
    gridPassable,
    mazeMetrics,
    startCellReceivesPress,
} = require('../src/cards/mazeInput')

function pointerTarget(width, height) {
    const listeners = {}
    return {
        width,
        height,
        style: {},
        captured: null,
        setPointerCapture(id) { this.captured = id },
        releasePointerCapture() {},
        hasPointerCapture(id) { return this.captured === id },
        getBoundingClientRect() {
            return { left: 0, top: 0, right: width, bottom: height, width, height }
        },
        addEventListener(type, fn) {
            listeners[type] = listeners[type] || []
            listeners[type].push(fn)
        },
        removeEventListener() {},
        emit(type, event) {
            const fired = Object.assign({
                pointerId: 1,
                button: 0,
                pointerType: 'mouse',
                preventDefault() {},
            }, event)
            const list = listeners[type] || []
            list.forEach((fn) => fn(fired))
            const direct = this['on' + type]
            if (typeof direct === 'function') direct(fired)
        },
    }
}

function corridor() {
    const metrics = mazeMetrics(30)
    const cells = [E, W]
    const passable = (x, y) => gridPassable(cells, 2, metrics, x, y)
    return {
        metrics,
        start: cellCenter(0, 0, metrics),
        goal: cellCenter(1, 0, metrics),
        passable,
    }
}

function dragMouse(el, from, to, pointerType) {
    const down = { clientX: from.x, clientY: from.y, pointerId: 1, button: 0, pointerType }
    el.emit('pointerdown', down)
    el.emit('pointermove', { clientX: to.x, clientY: to.y, pointerId: 1, pointerType })
    el.emit('pointerup', { clientX: to.x, clientY: to.y, pointerId: 1, button: 0, pointerType })
}

test('a desktop mouse press lands on the maze start cell', function () {
    assert.equal(startCellReceivesPress({ width: 1280, height: 800 }), true)
    assert.equal(startCellReceivesPress({ width: 390, height: 844 }), true)
})

test('a mouse pointer drag follows the open corridor to the next grid cell', function () {
    const maze = corridor()
    const el = pointerTarget(1200, 1200)
    let player = { x: maze.start.x, y: maze.start.y }
    let offset = null
    bindMazePointer(el, {
        down(touches) {
            offset = { x: touches[0].x - player.x, y: touches[0].y - player.y }
        },
        move(touches) {
            const target = {
                x: Math.floor(touches[0].x - offset.x),
                y: Math.floor(touches[0].y - offset.y),
            }
            player = dragTo(player, target, maze.passable, maze.metrics.cellSize)
        },
        up() {},
    })
    dragMouse(el, maze.start, maze.goal, 'mouse')
    assert.deepEqual(player, maze.goal)
    assert.equal(el.style.touchAction, 'none')
    assert.equal(el.captured, 1)
})

test('a touch pointer drag uses the same corridor as the mouse', function () {
    const maze = corridor()
    const el = pointerTarget(1200, 1200)
    let player = { x: maze.start.x, y: maze.start.y }
    let offset = null
    bindMazePointer(el, {
        down(touches) {
            offset = { x: touches[0].x - player.x, y: touches[0].y - player.y }
        },
        move(touches) {
            player = dragTo(player, {
                x: Math.floor(touches[0].x - offset.x),
                y: Math.floor(touches[0].y - offset.y),
            }, maze.passable, maze.metrics.cellSize)
        },
        up() {},
    })
    dragMouse(el, maze.start, maze.goal, 'touch')
    assert.deepEqual(player, maze.goal)
})
