import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

// Pixel 7 Maze: a thumb resting in the gray band below the square board
// (about y 654–904) must still steer the piece. Also keep the Cards switcher,
// Settings gear, and Mic/Sound/Reload cluster tappable and visually separate.

const pixel7 = devices['Pixel 7']

test.use({
    viewport: { width: 412, height: 915 },
    userAgent: pixel7.userAgent,
    isMobile: pixel7.isMobile,
    hasTouch: pixel7.hasTouch,
    deviceScaleFactor: pixel7.deviceScaleFactor,
})

type Avatar = { bitmapX: number, bitmapY: number, clientX: number, clientY: number, boardBottom: number }

async function avatarPos(page: Page): Promise<Avatar> {
    const spot = await page.evaluate(() => {
        const canvases = Array.from(document.querySelectorAll('canvas'))
        const avatar = canvases[3] as HTMLCanvasElement | undefined
        if (avatar == null) return null
        const ctx = avatar.getContext('2d')
        if (ctx == null) return null
        const { width, height } = avatar
        const data = ctx.getImageData(0, 0, width, height).data
        let sx = 0
        let sy = 0
        let n = 0
        for (let y = 0; y < height; y += 2) {
            for (let x = 0; x < width; x += 2) {
                const i = (y * width + x) * 4
                const r = data[i]
                const g = data[i + 1]
                const b = data[i + 2]
                const a = data[i + 3]
                if (a > 200 && r > 180 && b > 180 && g < 210 && r > g) {
                    sx += x
                    sy += y
                    n += 1
                }
            }
        }
        if (n === 0) return null
        const rect = avatar.getBoundingClientRect()
        const bx = sx / n
        const by = sy / n
        return {
            bitmapX: bx,
            bitmapY: by,
            clientX: rect.left + bx / width * rect.width,
            clientY: rect.top + by / height * rect.height,
            boardBottom: rect.bottom,
        }
    })
    if (spot == null) throw new Error('maze avatar was not drawn')
    return spot
}

async function waitForMaze(page: Page): Promise<Avatar> {
    await expect.poll(async () => {
        try {
            const spot = await avatarPos(page)
            return spot.bitmapX > 0
        } catch {
            return false
        }
    }, { timeout: 15000 }).toBe(true)
    return avatarPos(page)
}

async function touchDrag(page: Page, from: { x: number, y: number }, to: { x: number, y: number }): Promise<void> {
    const client = await page.context().newCDPSession(page)
    await client.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: from.x, y: from.y }],
    })
    const steps = 10
    for (let i = 1; i <= steps; i++) {
        await client.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{
                x: from.x + (to.x - from.x) * i / steps,
                y: from.y + (to.y - from.y) * i / steps,
            }],
        })
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(200)
}

function moved(before: Avatar, after: Avatar): number {
    return Math.hypot(after.bitmapX - before.bitmapX, after.bitmapY - before.bitmapY)
}

async function closeDrawerIfOpen(page: Page): Promise<void> {
    const tile = page.locator('#Maze')
    if (await tile.isVisible()) {
        await page.locator('#DrawerButton').click({ force: true })
        await expect(tile).toBeHidden()
    }
}

async function openMaze(page: Page): Promise<void> {
    await page.goto('/')
    if (await page.locator('[data-maze-wrap]').count() === 0) {
        await page.getByRole('button', { name: 'Cards' }).click()
        await page.locator('#Maze').click()
    }
    await closeDrawerIfOpen(page)
    await waitForMaze(page)
}

test('Pixel 7 thumb drags from y 750 and y 850 move the Maze piece', async ({ page }) => {
    await openMaze(page)

    const layout = await page.evaluate(() => {
        const wrap = document.querySelector('[data-maze-wrap]')
        const board = document.querySelectorAll('canvas')[1]
        const wrapRect = wrap == null ? null : wrap.getBoundingClientRect()
        const boardRect = board == null ? null : board.getBoundingClientRect()
        function hit(x: number, y: number) {
            const el = document.elementFromPoint(x, y)
            return {
                tag: el == null ? null : el.tagName,
                mazeInput: el != null && (el as HTMLElement).closest('[data-maze-input], [data-maze-wrap]') != null,
                id: el == null ? null : (el as HTMLElement).id,
            }
        }
        return {
            wrap: wrapRect && { top: wrapRect.top, bottom: wrapRect.bottom, height: wrapRect.height },
            board: boardRect && { top: boardRect.top, bottom: boardRect.bottom },
            wrapTouchAction: wrap == null ? null : getComputedStyle(wrap).touchAction,
            hit750: hit(206, 750),
            hit850: hit(206, 850),
            cards: document.querySelector('#DrawerButton') && (() => {
                const r = document.querySelector('#DrawerButton')!.getBoundingClientRect()
                const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
                return el != null && (el.id === 'DrawerButton' || el.closest('#DrawerButton') != null)
            })(),
            settings: document.querySelector('.settings') && (() => {
                const r = document.querySelector('.settings')!.getBoundingClientRect()
                const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
                return el != null && el.closest('.settings') != null
            })(),
            mic: document.querySelector('#MuteButton') && (() => {
                const r = document.querySelector('#MuteButton')!.getBoundingClientRect()
                const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
                return el != null && el.closest('#MuteButton') != null
            })(),
            sound: document.querySelector('#VolumeControl button') && (() => {
                const r = document.querySelector('#VolumeControl button')!.getBoundingClientRect()
                const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
                return el != null && el.closest('#VolumeControl') != null
            })(),
            reload: document.querySelector('#Reload') && (() => {
                const r = document.querySelector('#Reload')!.getBoundingClientRect()
                const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
                return el != null && el.closest('#Reload') != null
            })(),
        }
    })

    expect(layout.wrap, 'full-height Maze wrap').not.toBeNull()
    expect(layout.board, 'square Maze board').not.toBeNull()
    expect(layout.board!.bottom).toBeLessThan(750)
    expect(layout.wrap!.bottom).toBeGreaterThan(850)
    expect(layout.wrapTouchAction).toBe('none')
    expect(layout.hit750.mazeInput, 'y 750 hits the Maze wrap, not a dead gray div').toBe(true)
    expect(layout.hit850.mazeInput, 'y 850 hits the Maze wrap, not a dead gray div').toBe(true)
    expect(layout.cards, 'Cards switcher stays tappable').toBe(true)
    expect(layout.settings, 'Settings gear stays tappable').toBe(true)
    expect(layout.mic, 'Mic stays tappable').toBe(true)
    expect(layout.sound, 'Sound stays tappable').toBe(true)
    expect(layout.reload, 'Reload stays tappable').toBe(true)

    async function dragUntilMoved(from: { x: number, y: number }, label: string): Promise<void> {
        const start = await avatarPos(page)
        const attempts = [
            { x: from.x - 50, y: from.y - 60 },
            { x: from.x + 50, y: from.y - 60 },
            { x: from.x - 50, y: from.y - 20 },
            { x: from.x, y: from.y - 70 },
        ]
        let last = start
        for (const to of attempts) {
            await touchDrag(page, from, to)
            last = await avatarPos(page)
            if (moved(start, last) > 8) return
        }
        expect(moved(start, last), label).toBeGreaterThan(8)
    }

    await dragUntilMoved({ x: 206, y: 750 }, 'drag starting at y 750 moves the avatar')
    await openMaze(page)
    await dragUntilMoved({ x: 206, y: 850 }, 'drag starting at y 850 moves the avatar')

    const chrome = await page.evaluate(() => {
        function box(selector: string) {
            const el = document.querySelector(selector)
            if (el == null) return null
            const r = el.getBoundingClientRect()
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
        }
        function overlaps(a: { left: number, right: number, top: number, bottom: number }, b: { left: number, right: number, top: number, bottom: number }) {
            return a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5
        }
        const label = box('[data-chrome="cards-label"]')
        const gear = box('.settings')
        const cards = box('#DrawerButton')
        return {
            labelText: (document.querySelector('[data-chrome="cards-label"]') as HTMLElement | null)?.innerText || '',
            label,
            gear,
            cards,
            labelGearOverlap: label != null && gear != null ? overlaps(label, gear) : true,
            gearCardsOverlap: gear != null && cards != null ? overlaps(gear, cards) : true,
        }
    })
    expect(chrome.labelText).toMatch(/games/i)
    expect(chrome.labelGearOverlap, 'Cards label must not sit under the Settings gear').toBe(false)
    expect(chrome.gearCardsOverlap, 'Settings gear must not cover the Cards button').toBe(false)
})

test('Pixel 7 Cards drawer explains switching games and tools', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('[data-chrome="cards-label"]')).toHaveText('Games')
    await page.getByRole('button', { name: 'Cards' }).click()
    await expect(page.locator('[data-chrome="cards-drawer-header"]')).toContainText('Switch games & tools')
    await expect(page.locator('#Maze')).toContainText('Drag to escape')
    await expect(page.locator('#OpenWorld')).toContainText('Walk and explore')
    await expect(page.locator('#CardCreator')).toContainText('Invent a toy')
})

test.describe('desktop mouse drag', () => {
    test.use({
        viewport: { width: 1280, height: 800 },
        isMobile: false,
        hasTouch: false,
    })

    test('desktop mouse drag still moves the Maze piece', async ({ page }) => {
        await openMaze(page)
        const start = await avatarPos(page)
        await page.mouse.move(start.clientX, start.clientY)
        await page.mouse.down()
        await page.mouse.move(start.clientX - 48, start.clientY - 36)
        await page.mouse.up()
        await page.waitForTimeout(200)
        const end = await avatarPos(page)
        expect(moved(start, end)).toBeGreaterThan(8)
    })
})
