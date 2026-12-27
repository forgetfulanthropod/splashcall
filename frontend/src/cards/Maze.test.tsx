/* eslint-env jest */
import React from 'react'
import { act, render } from '@testing-library/react'
import Maze from './Maze'

// Stable context. A new settings object on every render would retrigger Maze effects.
const mockSettings = {
    id: 'Maze',
    drawer: {
        avatarColors: { value: ['#ebadff', '#7df59f'] },
    },
}
const mockTouch$ = {
    useSubscription(): void { /* local play only */ },
    emit(): void { /* local play only */ },
}
const mockState = {
    callerType: 'host' as const,
    settings: mockSettings,
    screenInfo: { width: 1440, height: 900 },
    touch$: mockTouch$,
}

jest.mock('../context', () => ({
    useAppContext: (): typeof mockState => ({
        callerType: mockState.callerType,
        settings: mockState.settings,
        aspect: { screenInfo: mockState.screenInfo },
        touch$: mockState.touch$,
    }),
}))

jest.mock('../connection/dataConn', () => ({
    emitDataEvent: (): void => { /* no peer in this test */ },
    onDataEvent: (): void => { /* no peer in this test */ },
    clearDataEvent: (): void => { /* no peer in this test */ },
}))

// d3-array v3 is ESM-only, and Create React App 4's Jest does not transform it.
jest.mock('d3-array', () => ({
    range: (start: number, stop?: number, step?: number): number[] => {
        let from = start
        let to = stop
        let delta = step
        if (to === undefined) {
            to = from
            from = 0
        }
        if (delta === undefined) delta = 1
        const values: number[] = []
        if (delta > 0) {
            for (let i = from; i < to; i += delta) values.push(i)
        } else if (delta < 0) {
            for (let i = from; i > to; i += delta) values.push(i)
        }
        return values
    },
}))

const arcs = new WeakMap<HTMLCanvasElement, Array<{ x: number, y: number }>>()
const contexts = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>()
const captureCalls: number[] = []

function installCanvas(): void {
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
        if (type !== '2d') return null
        const existing = contexts.get(this)
        if (existing != null) return existing
        const drawn: Array<{ x: number, y: number }> = []
        arcs.set(this, drawn)
        const ctx = {
            canvas: this,
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            lineCap: 'butt',
            globalCompositeOperation: 'source-over',
            setTransform(): void { /* recorded by the arc list */ },
            clearRect(): void { /* no bitmap in jsdom */ },
            fillRect(): void { /* no bitmap in jsdom */ },
            translate(): void { /* no bitmap in jsdom */ },
            save(): void { /* no bitmap in jsdom */ },
            restore(): void { /* no bitmap in jsdom */ },
            beginPath(): void { /* no bitmap in jsdom */ },
            fill(): void { /* no bitmap in jsdom */ },
            stroke(): void { /* no bitmap in jsdom */ },
            moveTo(): void { /* no bitmap in jsdom */ },
            lineTo(): void { /* no bitmap in jsdom */ },
            scale(): void { /* no bitmap in jsdom */ },
            drawImage(): void { /* no bitmap in jsdom */ },
            clip(): void { /* no bitmap in jsdom */ },
            arc(x: number, y: number): void { drawn.push({ x, y }) },
            getImageData: (): { data: number[] } => {
                const parent = this.parentElement
                const index = parent == null ? -1 : Array.prototype.indexOf.call(parent.children, this)
                // Maze paths are open. The avatar canvas must stay "empty" or the
                // other player is treated as having reached the goal.
                return { data: index === 1 ? [255, 255, 255, 255] : [0, 0, 0, 0] }
            },
        }
        const context = ctx as unknown as CanvasRenderingContext2D
        contexts.set(this, context)
        return context
    } as HTMLCanvasElement['getContext']

    HTMLCanvasElement.prototype.toDataURL = (): string => 'data:image/png;base64,aa'

    HTMLCanvasElement.prototype.getBoundingClientRect = function (this: HTMLCanvasElement): DOMRect {
        const cssW = parseFloat(this.style.width) || 0
        const bitmapW = this.width || 1
        const bitmapH = this.height || 1
        const cssH = cssW * bitmapH / bitmapW
        const left = (mockState.screenInfo.width - cssW) / 2
        const top = (mockState.screenInfo.height - cssH) / 2
        return {
            x: left,
            y: top,
            left,
            top,
            right: left + cssW,
            bottom: top + cssH,
            width: cssW,
            height: cssH,
            toJSON(): DOMRect { return this },
        } as DOMRect
    }

    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement): DOMRect {
        if (this.hasAttribute('data-maze-wrap')) {
            const width = mockState.screenInfo.width
            const height = mockState.screenInfo.height
            return {
                x: 0,
                y: 0,
                left: 0,
                top: 0,
                right: width,
                bottom: height,
                width,
                height,
                toJSON(): DOMRect { return this },
            } as DOMRect
        }
        return {
            x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0,
            toJSON(): DOMRect { return this },
        } as DOMRect
    }

    HTMLElement.prototype.setPointerCapture = function (this: HTMLElement, pointerId: number): void {
        captureCalls.push(pointerId)
    }
    HTMLElement.prototype.releasePointerCapture = function (): void { /* released on pointerup */ }
    HTMLElement.prototype.hasPointerCapture = function (): boolean { return false }
}

// jsdom 16 has mouse and touch events, and no PointerEvent.
class PointerEventPolyfill extends MouseEvent {
    pointerId: number
    pointerType: string
    constructor(type: string, props: MouseEventInit & { pointerId?: number, pointerType?: string } = {}) {
        super(type, props)
        this.pointerId = props.pointerId == null ? 1 : props.pointerId
        this.pointerType = props.pointerType == null ? 'mouse' : props.pointerType
    }
}

function mazeWrap(root: HTMLElement): HTMLElement {
    const wrap = root.querySelector('[data-maze-wrap]')
    if (wrap == null) throw new Error('maze wrap missing')
    return wrap as HTMLElement
}

function targetAt(root: HTMLElement, x: number, y: number): Element {
    const wrap = mazeWrap(root)
    const rect = wrap.getBoundingClientRect()
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return wrap
    return root
}

function playerClient(root: HTMLElement): { x: number, y: number, bitmapX: number, bitmapY: number } {
    const avatar = root.querySelectorAll('canvas')[3] as HTMLCanvasElement
    const drawn = arcs.get(avatar)
    if (drawn == null || drawn.length === 0) throw new Error('player was not drawn')
    const spot = drawn[0]
    const rect = avatar.getBoundingClientRect()
    return {
        bitmapX: spot.x,
        bitmapY: spot.y,
        x: rect.left + spot.x / avatar.width * rect.width,
        y: rect.top + spot.y / avatar.height * rect.height,
    }
}

function playerBitmap(root: HTMLElement): { x: number, y: number } {
    const avatar = root.querySelectorAll('canvas')[3] as HTMLCanvasElement
    const drawn = arcs.get(avatar)
    if (drawn == null || drawn.length === 0) return { x: 0, y: 0 }
    if (drawn.length < 2) return drawn[drawn.length - 1]
    // drawAvatar arcs the local player, then the remote player.
    return drawn[drawn.length - 2]
}

function distanceMoved(root: HTMLElement, start: { bitmapX: number, bitmapY: number }): number {
    const now = playerBitmap(root)
    return Math.hypot(now.x - start.bitmapX, now.y - start.bitmapY)
}

// The other avatar is the local start, drawn flipped. At 1280x800 that circle
// sits near (270, 30), above the old 800x500 input band (screen y 150 to 650).
function mirroredAvatarClient(root: HTMLElement, local: { bitmapX: number, bitmapY: number }): { x: number, y: number } {
    const avatar = root.querySelectorAll('canvas')[3] as HTMLCanvasElement
    const rect = avatar.getBoundingClientRect()
    const x = avatar.width - local.bitmapX
    const y = avatar.height - local.bitmapY
    return {
        x: rect.left + x / avatar.width * rect.width,
        y: rect.top + y / avatar.height * rect.height,
    }
}

async function finishMaze(): Promise<void> {
    // generate() awaits once before it starts the walk, and the avatar is
    // drawn in a promise callback after the last interval tick.
    await act(async () => {
        await Promise.resolve()
        jest.advanceTimersByTime(60000)
        await Promise.resolve()
        await Promise.resolve()
    })
}

function dispatchMouse(target: Element, type: string, x: number, y: number): void {
    target.dispatchEvent(new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        button: 0,
        buttons: type === 'mouseup' ? 0 : 1,
    }))
}

function dispatchTouch(target: Element, type: string, x: number, y: number): void {
    const event = new Event(type, { bubbles: true, cancelable: true })
    const touch = { identifier: 1, clientX: x, clientY: y }
    Object.defineProperty(event, 'touches', {
        value: type === 'touchend' ? [] : [touch],
    })
    // jsdom does not wire ontouch* properties to dispatchEvent. Browsers do.
    const handler = (target as unknown as Record<string, unknown>)['on' + type]
    if (typeof handler === 'function') handler.call(target, event)
    target.dispatchEvent(event)
}

function dispatchPointer(target: Element, type: string, x: number, y: number, pointerType: string): void {
    target.dispatchEvent(new PointerEventPolyfill(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        button: 0,
        buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
        pointerId: 1,
        pointerType,
    }))
}

function drag(target: Element, from: { x: number, y: number }, to: { x: number, y: number }, kind: 'mouse' | 'touch' | 'pointer'): void {
    if (kind === 'mouse') {
        dispatchMouse(target, 'mousedown', from.x, from.y)
        dispatchMouse(target, 'mousemove', to.x, to.y)
        dispatchMouse(target, 'mouseup', to.x, to.y)
    } else if (kind === 'touch') {
        dispatchTouch(target, 'touchstart', from.x, from.y)
        dispatchTouch(target, 'touchmove', to.x, to.y)
        dispatchTouch(target, 'touchend', to.x, to.y)
    } else {
        dispatchPointer(target, 'pointerdown', from.x, from.y, 'mouse')
        dispatchPointer(target, 'pointermove', to.x, to.y, 'mouse')
        dispatchPointer(target, 'pointerup', to.x, to.y, 'mouse')
    }
    act(() => {
        jest.advanceTimersByTime(1000)
    })
}

beforeAll(() => {
    installCanvas()
    window.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent
})

beforeEach(() => {
    captureCalls.length = 0
    jest.useFakeTimers()
})

afterEach(() => {
    jest.clearAllTimers()
    jest.useRealTimers()
})

describe('Maze drag', () => {
    it('moves the player when a desktop mouse drags the piece', async () => {
        mockState.screenInfo = { width: 1440, height: 900 }
        const view = render(<Maze />)
        await finishMaze()
        const root = view.container
        const start = playerClient(root)
        const from = { x: start.x, y: start.y }
        const to = { x: start.x - 48, y: start.y - 72 }
        const hit = targetAt(root, from.x, from.y)
        drag(hit, from, to, 'mouse')
        expect(distanceMoved(root, start)).toBeGreaterThan(8)
    })

    it('moves the player when a pointer drag starts on the avatar outside the old desktop band', async () => {
        mockState.screenInfo = { width: 1280, height: 800 }
        const view = render(<Maze />)
        await finishMaze()
        const root = view.container
        const local = playerClient(root)
        const from = mirroredAvatarClient(root, local)
        const maze = root.querySelectorAll('canvas')[1] as HTMLCanvasElement
        const wrap = mazeWrap(root)
        const wrapRect = wrap.getBoundingClientRect()
        const mazeRect = maze.getBoundingClientRect()

        // The old input canvas was about 800x500, from screen y 150 to 650.
        expect(from.x).toBeCloseTo(270, 0)
        expect(from.y).toBeCloseTo(30, 0)
        expect(from.y).toBeLessThan(150)

        // Hold the pointer through the drag steps. Releasing cancels the rest.
        const dx = 40
        const hit = targetAt(root, from.x, from.y)
        dispatchPointer(hit, 'pointerdown', from.x, from.y, 'mouse')
        dispatchPointer(hit, 'pointermove', from.x + dx, from.y, 'mouse')
        act(() => { jest.advanceTimersByTime(1000) })
        dispatchPointer(hit, 'pointerup', from.x + dx, from.y, 'mouse')
        const moved = playerBitmap(root)
        const scaleX = maze.width / mazeRect.width
        expect(Math.abs((moved.x - local.bitmapX) - dx * scaleX)).toBeLessThan(2)
        expect(Math.abs(moved.y - local.bitmapY)).toBeLessThan(2)

        expect(wrapRect.height).toBe(mockState.screenInfo.height)
        expect(wrapRect.width).toBe(mockState.screenInfo.width)
        expect(mazeRect.top).toBeGreaterThanOrEqual(wrapRect.top)
        expect(mazeRect.bottom).toBeLessThanOrEqual(wrapRect.bottom)
    })

    it('moves the player when a finger drags the piece', async () => {
        mockState.screenInfo = { width: 390, height: 844 }
        const view = render(<Maze />)
        await finishMaze()
        const root = view.container
        const start = playerClient(root)
        const from = { x: start.x, y: start.y }
        const to = { x: start.x - 24, y: start.y - 40 }
        const hit = targetAt(root, from.x, from.y)
        drag(hit, from, to, 'touch')
        expect(distanceMoved(root, start)).toBeGreaterThan(8)
    })

    it('captures a pointer so the drag continues if the cursor leaves the maze', async () => {
        mockState.screenInfo = { width: 1440, height: 900 }
        const view = render(<Maze />)
        await finishMaze()
        const root = view.container
        const start = playerClient(root)
        const from = { x: start.x, y: start.y }
        const to = { x: start.x - 48, y: start.y - 72 }
        const hit = targetAt(root, from.x, from.y)
        drag(hit, from, to, 'pointer')
        expect(captureCalls).toContain(1)
        expect(distanceMoved(root, start)).toBeGreaterThan(8)
    })

    it('moves the player when a phone thumb drags from the gray band below the board', async () => {
        mockState.screenInfo = { width: 412, height: 915 }
        const view = render(<Maze />)
        await finishMaze()
        const root = view.container
        const start = playerClient(root)
        const maze = root.querySelectorAll('canvas')[1] as HTMLCanvasElement
        const board = maze.getBoundingClientRect()
        expect(start.y).toBeGreaterThan(board.top)
        expect(board.bottom).toBeLessThan(750)

        const from750 = { x: 206, y: 750 }
        expect(targetAt(root, from750.x, from750.y)).toBe(mazeWrap(root))
        drag(targetAt(root, from750.x, from750.y), from750, { x: 160, y: 690 }, 'touch')
        expect(distanceMoved(root, start)).toBeGreaterThan(8)

        const afterFirst = playerClient(root)
        const from850 = { x: 206, y: 850 }
        drag(targetAt(root, from850.x, from850.y), from850, { x: 170, y: 800 }, 'pointer')
        expect(distanceMoved(root, afterFirst)).toBeGreaterThan(8)
    })
})
