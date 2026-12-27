import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

// Pixel 7 Falling Sand: the 4-column element grid must sit low enough that every
// row, including LAVA / CRYO / FUSE / ???, is fully visible and tappable, with
// no large dead gap under the menu, and with Mic / Sound / Reload and Games /
// Settings left clear.

const pixel7 = devices['Pixel 7']

test.use({
    viewport: { width: 412, height: 915 },
    userAgent: pixel7.userAgent,
    isMobile: pixel7.isMobile,
    hasTouch: pixel7.hasTouch,
    deviceScaleFactor: pixel7.deviceScaleFactor,
})

async function openFallingSand(page: Page): Promise<void> {
    await page.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }))
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Cards' })).toBeVisible()
    const tile = page.locator('#FallingSand')
    if (!(await tile.isVisible())) await page.locator('#DrawerButton').click({ force: true })
    await expect(tile).toBeVisible()
    await tile.click({ force: true })
    await expect(page.locator('#menuWrapper')).toBeVisible({ timeout: 15000 })
    await expect(page.locator('.elementMenuButton').first()).toBeVisible({ timeout: 15000 })
}

function overlap(a: { left: number, top: number, right: number, bottom: number }, b: { left: number, top: number, right: number, bottom: number }): number {
    const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
    return ix * iy
}

test('Pixel 7 Falling Sand menu sits low, shows every element row, and leaves chrome tappable', async ({ page }) => {
    await openFallingSand(page)
    const layout = await page.evaluate(() => {
        const menu = document.getElementById('menuWrapper')
        const canvas = document.getElementById('mainCanvas')
        const buttons = Array.from(document.querySelectorAll('.elementMenuButton')) as HTMLInputElement[]
        const chromeSel = ['#MuteButton', '#VolumeControl', '#Reload', '#DrawerButton', '[aria-label="Settings"]']
        const extras = Array.from(document.querySelectorAll('#menuWrapper select, #menuWrapper input, #menuWrapper button')).map(el => el.getBoundingClientRect())
        const chrome = chromeSel.map(sel => {
            const el = document.querySelector(sel)
            return { sel, rect: el == null ? null : el.getBoundingClientRect() }
        })
        return {
            vh: window.innerHeight,
            menu: menu == null ? null : menu.getBoundingClientRect(),
            canvas: canvas == null ? null : canvas.getBoundingClientRect(),
            buttons: buttons.map(button => ({
                value: button.value,
                rect: button.getBoundingClientRect(),
                visible: button.getClientRects().length > 0,
            })),
            chrome,
            extras,
        }
    })
    expect(layout.menu, 'element menu').not.toBeNull()
    expect(layout.canvas, 'sand canvas').not.toBeNull()
    const menu = layout.menu!
    const gapBelow = layout.vh - menu.bottom
    expect(gapBelow, 'dead gap under Falling Sand menu').toBeLessThan(96)
    expect(menu.bottom, 'menu sits close to the bottom chrome').toBeGreaterThan(layout.vh * 0.86)
    expect(layout.canvas!.height, 'sand canvas keeps vertical room').toBeGreaterThan(450)

    for (const name of ['LAVA', 'CRYO', 'FUSE', '???', 'WALL', 'ERASER']) {
        const button = layout.buttons.find(item => item.value === name)
        expect(button, name + ' button exists').toBeTruthy()
        const rect = button!.rect
        expect(rect.height, name + ' height').toBeGreaterThanOrEqual(28)
        expect(rect.top, name + ' top stays in the menu').toBeGreaterThanOrEqual(menu.top - 1)
        expect(rect.bottom, name + ' is unclipped by the menu').toBeLessThanOrEqual(menu.bottom + 1)
        expect(rect.bottom, name + ' stays on screen').toBeLessThanOrEqual(layout.vh)
        const hit = await page.evaluate((label) => {
            const el = Array.from(document.querySelectorAll('.elementMenuButton')).find(node => (node as HTMLInputElement).value === label) as HTMLInputElement | undefined
            if (el == null) return null
            const box = el.getBoundingClientRect()
            const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
            return top === el || (top != null && el.contains(top))
        }, name)
        expect(hit, name + ' is tappable').toBe(true)
    }

    for (const item of layout.chrome) {
        expect(item.rect, item.sel + ' present').not.toBeNull()
        const chrome = item.rect!
        expect(chrome.width, item.sel + ' size').toBeGreaterThan(20)
        for (const button of layout.buttons) {
            expect(overlap(button.rect, chrome), item.sel + ' overlaps ' + button.value).toBe(0)
        }
        for (const extra of layout.extras) {
            if (extra.width < 2 || extra.height < 2) continue
            expect(overlap(extra, chrome), item.sel + ' overlaps a Falling Sand menu control').toBe(0)
        }
        const tapped = await page.evaluate((sel) => {
            const el = document.querySelector(sel)
            if (el == null) return false
            const box = el.getBoundingClientRect()
            const top = document.elementFromPoint(box.left + box.width / 2, box.top + Math.min(box.height / 2, 12))
            return top === el || (top != null && el.contains(top))
        }, item.sel)
        expect(tapped, item.sel + ' stays tappable').toBe(true)
    }
})
