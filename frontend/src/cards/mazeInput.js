/* eslint-env browser, node */
/**
 * Maze pointer input and the grid the player walks.
 *
 * The hit canvas used to take the screen's aspect ratio, so on a wide desktop
 * it was a short band and the starting cell received no mouse events. Phones
 * are tall, so the same canvas covered the square maze and touch worked.
 */

const MAZE_BITMAP = 1200
const N = 1
const S = 2
const W = 4
const E = 8

function mazeMetrics(cellSize) {
    const spacing = cellSize / 2
    const cells = Math.floor((MAZE_BITMAP - spacing) / (cellSize + spacing))
    return { cellSize, spacing, cells, bitmap: MAZE_BITMAP }
}

function cellCenter(col, row, metrics) {
    const { cellSize, spacing } = metrics
    return {
        x: col * cellSize + (col + 1) * spacing + cellSize / 2,
        y: row * cellSize + (row + 1) * spacing + cellSize / 2,
    }
}

function startCell(metrics) {
    const last = metrics.cells - 1
    return cellCenter(last, last, metrics)
}

/** Bitmap of the canvas that receives the drag. It matches the square maze. */
function hitBitmap() {
    return mazeBitmap()
}

function mazeBitmap() {
    return { width: MAZE_BITMAP, height: MAZE_BITMAP }
}

function layerBox(bitmap, screen) {
    const cssWidth = Math.min(screen.width, screen.height)
    const cssHeight = cssWidth * (bitmap.height / bitmap.width)
    const top = (screen.height - cssHeight) / 2
    return {
        top,
        height: cssHeight,
        bottom: top + cssHeight,
        cssWidth,
    }
}

function bitmapToLayerY(bitmapY, box) {
    return box.top + bitmapY * (box.height / MAZE_BITMAP)
}

/** True when a press on the player's start cell lands on the hit canvas. */
function startCellReceivesPress(screen) {
    const metrics = mazeMetrics(30)
    const playerY = bitmapToLayerY(startCell(metrics).y, layerBox(mazeBitmap(), screen))
    const hit = layerBox(hitBitmap(screen), screen)
    return playerY >= hit.top && playerY < hit.bottom
}

function gridPassable(cells, cellWidth, metrics, x, y) {
    const px = Math.floor(x)
    const py = Math.floor(y)
    const { cellSize, spacing } = metrics
    const pitch = cellSize + spacing
    for (let i = 0; i < cells.length; i++) {
        if (!(cells[i] > 0) && cells[i] !== 0) continue
        const col = i % cellWidth
        const row = (i / cellWidth) | 0
        const cx = col * pitch + spacing
        const cy = row * pitch + spacing
        if (px >= cx && px < cx + cellSize && py >= cy && py < cy + cellSize) return true
        if ((cells[i] & E) && px >= (col + 1) * pitch && px < (col + 1) * pitch + spacing && py >= cy && py < cy + cellSize) return true
        if ((cells[i] & S) && py >= (row + 1) * pitch && py < (row + 1) * pitch + spacing && px >= cx && px < cx + cellSize) return true
    }
    return false
}

/**
 * One chunk of the maze drag. Matches the on-screen stepper: up to one
 * drag-unit on Y, then one on X, and a single pixel once the pointer is close.
 */
function dragStep(last, target, passable, cellSize) {
    const spacing = cellSize / 2
    const dragUnit = spacing - 2
    const probe = cellSize / 4
    let x = last.x
    let y = last.y
    const dx = target.x - x
    const dy = target.y - y
    const xDirection = dx < 0 ? -1 : (dx > 0 ? 1 : 0)
    const yDirection = dy < 0 ? -1 : (dy > 0 ? 1 : 0)

    if (yDirection !== 0) {
        const xes = [
            x - (xDirection || 1) * (probe - 1),
            x,
            x + (xDirection || 1) * (probe - 1),
        ]
        const yEdge = y + probe * yDirection
        const yDiff = Math.abs(target.y - y)
        const steps = yDiff > dragUnit ? dragUnit : (yDiff > 0 ? 1 : 0)
        for (let diff = steps; diff >= 1; diff--) {
            const open = xes.every((px) => passable(px, yEdge + yDirection * diff))
            if (open) {
                y += diff * yDirection
                break
            }
        }
    }

    if (xDirection !== 0) {
        const ys = [
            y - (yDirection || 1) * (probe - 1),
            y,
            y + (yDirection || 1) * (probe - 1),
        ]
        const xEdge = x + probe * xDirection
        const xDiff = Math.abs(target.x - x)
        const steps = xDiff > dragUnit ? dragUnit : (xDiff > 0 ? 1 : 0)
        for (let diff = steps; diff >= 1; diff--) {
            const open = ys.every((py) => passable(xEdge + xDirection * diff, py))
            if (open) {
                x += diff * xDirection
                break
            }
        }
    }

    return { x, y }
}

function dragTo(last, target, passable, cellSize) {
    let pos = { x: last.x, y: last.y }
    for (let i = 0; i < 4000; i++) {
        const next = dragStep(pos, target, passable, cellSize)
        if (next.x === pos.x && next.y === pos.y) return pos
        pos = next
    }
    return pos
}

/**
 * One pointer path for mouse, touch, and trackpad. Capture keeps the drag
 * when the pointer leaves the maze, and touch-action stops the browser
 * from turning the gesture into a scroll.
 */
function bindMazePointer(el, handlers) {
    el.style.touchAction = 'none'
    let active = null

    function point(e) {
        const rect = el.getBoundingClientRect()
        const width = rect.right - rect.left || 1
        const height = rect.bottom - rect.top || 1
        return {
            x: (e.clientX - rect.left) / width * el.width,
            y: (e.clientY - rect.top) / height * el.height,
        }
    }

    function onDown(e) {
        if (e.button != null && e.button !== 0) return
        if (active != null) return
        active = e.pointerId
        if (typeof e.preventDefault === 'function') e.preventDefault()
        if (typeof el.setPointerCapture === 'function') el.setPointerCapture(e.pointerId)
        handlers.down([point(e)])
    }

    function onMove(e) {
        if (active !== e.pointerId) return
        handlers.move([point(e)])
    }

    function onUp(e) {
        if (active !== e.pointerId) return
        active = null
        handlers.up([point(e)])
        if (typeof el.hasPointerCapture === 'function' && el.hasPointerCapture(e.pointerId) === true && typeof el.releasePointerCapture === 'function') {
            el.releasePointerCapture(e.pointerId)
        }
    }

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
}

module.exports = {
    MAZE_BITMAP,
    N,
    S,
    W,
    E,
    mazeMetrics,
    cellCenter,
    startCell,
    hitBitmap,
    mazeBitmap,
    startCellReceivesPress,
    gridPassable,
    dragStep,
    dragTo,
    bindMazePointer,
}
