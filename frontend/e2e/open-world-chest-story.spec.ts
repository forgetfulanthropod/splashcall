import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

mkdirSync('/opt/cursor/artifacts', { recursive: true })

function watchConsole(page: Page): string[] {
    const errors: string[] = []
    page.on('pageerror', error => errors.push('pageerror: ' + error.message))
    page.on('console', message => {
        if (message.type() !== 'error') return
        const text = message.text()
        if (text.indexOf('Failed to load resource') >= 0) return
        if (text.indexOf('Peer signaling server is not configured') >= 0) return
        errors.push('console.error: ' + text)
    })
    return errors
}

async function blockCreators(page: Page): Promise<void> {
    const body = JSON.stringify({ error: 'Your team has used all of its credits.' })
    const fulfill = (route: { fulfill: (opts: { status: number, contentType: string, body: string }) => Promise<void> }) => (
        route.fulfill({ status: 403, contentType: 'application/json', body })
    )
    await page.route('**/api/imagine-world', fulfill)
    await page.route('**/api/world-talk', fulfill)
}

async function openWorld(page: Page): Promise<void> {
    await blockCreators(page)
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#OpenWorld').click({ force: true })
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
}

function phoneUse(device: typeof devices['Pixel 7']) {
    return {
        viewport: device.viewport,
        userAgent: device.userAgent,
        isMobile: device.isMobile,
        hasTouch: device.hasTouch,
        deviceScaleFactor: device.deviceScaleFactor,
    }
}

const viewports = [
    {
        name: 'Pixel 7',
        slug: 'pixel7',
        phone: true,
        shot: '/opt/cursor/artifacts/chest-faust-pixel7.png',
        use: { ...phoneUse(devices['Pixel 7']), viewport: { width: 412, height: 915 } },
    },
    {
        name: 'phone 390x844',
        slug: 'phone390',
        phone: true,
        shot: '',
        use: { ...phoneUse(devices['Pixel 7']), viewport: { width: 390, height: 844 } },
    },
    {
        name: 'desktop 1280x800',
        slug: 'desktop',
        phone: false,
        shot: '/opt/cursor/artifacts/chest-faust-desktop.png',
        use: {
            viewport: { width: 1280, height: 800 },
            isMobile: false,
            hasTouch: false,
            deviceScaleFactor: 1,
            userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
    },
]

async function cardsOverlap(page: Page, selector: string): Promise<number> {
    return page.evaluate((sel) => {
        const story = document.querySelector(sel)
        const cards = document.querySelector('#DrawerButton') || document.querySelector('[data-chrome="cards-label"]')
        if (story == null || cards == null) return 0
        const a = story.getBoundingClientRect()
        const b = cards.getBoundingClientRect()
        const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
        const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
        return Math.round(ix * iy)
    }, selector)
}

for (const size of viewports) {
    test.describe('chest story at ' + size.name, () => {
        test.use(size.use)

        test('Open chest tap plays a Faust story and grants loot once', async ({ page }) => {
            test.setTimeout(90_000)
            const errors = watchConsole(page)
            await openWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', '0', { timeout: 15000 })

            const framed = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { frameChest?: (id?: string) => boolean, chests?: () => { id: string, opened: boolean }[] }
                }).__openWorld
                if (hook == null || typeof hook.frameChest !== 'function') return ''
                const list = typeof hook.chests === 'function' ? hook.chests() : []
                const open = list.filter(chest => !chest.opened)[0]
                if (open == null) return hook.frameChest() ? 'any' : ''
                return hook.frameChest(open.id) ? open.id : ''
            })
            expect(framed).toBeTruthy()

            const nearby = page.locator('[data-game-nearby]')
            await expect(nearby).toContainText('Open chest', { timeout: 15000 })
            const box = await nearby.boundingBox()
            expect(box).not.toBeNull()
            if (size.phone) {
                expect(box!.height).toBeGreaterThanOrEqual(44)
                expect(box!.width).toBeGreaterThanOrEqual(44)
            }
            const hit = await page.evaluate(() => {
                const el = document.querySelector('[data-game-nearby]')
                if (el == null) return null
                const r = el.getBoundingClientRect()
                const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
                return top == null ? null : (top === el || el.contains(top) ? 'nearby' : (top.getAttribute('data-control') || top.tagName))
            })
            expect(hit).toBe('nearby')

            if (size.phone) await nearby.tap()
            else await nearby.click()

            const story = page.locator('[data-chest-story]')
            await expect(story).toBeVisible({ timeout: 10000 })
            await expect(page.locator('[data-chest-story-title]')).not.toHaveText('')
            await expect(page.locator('[data-chest-story-text]')).toContainText(/study|spirit|moment|lantern|astrolabe|parchment|scholar|Stay awhile|candle|brass/i)
            if (size.shot) await page.screenshot({ path: size.shot, fullPage: false })
            expect(await cardsOverlap(page, '[data-chest-story] [role="dialog"]')).toBe(0)

            const continueBtn = page.locator('[data-chest-story-continue]')
            if (await continueBtn.count()) {
                if (size.phone) await continueBtn.tap()
                else await continueBtn.click()
            }
            const choice = page.locator('[data-chest-story-choice="0"]')
            await expect(choice).toBeVisible({ timeout: 8000 })
            const choiceBox = await choice.boundingBox()
            expect(choiceBox).not.toBeNull()
            expect(choiceBox!.height).toBeGreaterThanOrEqual(44)
            if (size.phone) await choice.tap()
            else await choice.click()

            await expect(page.locator('[data-chest-story-loot]')).toContainText(/Gem/, { timeout: 8000 })
            const claim = page.locator('[data-control="chest-story-claim"]')
            await expect(claim).toBeVisible()
            if (size.phone) await claim.tap()
            else await claim.click()
            await expect(story).toHaveCount(0)

            const gems = Number(await page.locator('[data-gem-count]').getAttribute('data-gem-count'))
            const bag = Number(await page.locator('[data-bag-count]').getAttribute('data-bag-count'))
            expect(gems).toBeGreaterThan(0)
            expect(bag).toBeGreaterThan(0)

            const opened = await page.evaluate((id) => {
                const hook = (window as unknown as {
                    __openWorld?: { chests?: () => { id: string, opened: boolean }[], openChest?: (id?: string) => boolean, frameChest?: (id?: string) => boolean }
                }).__openWorld
                if (hook == null || typeof hook.chests !== 'function') return { opened: false, again: true }
                const list = hook.chests()
                const chest = list.filter(item => item.id === id)[0] || list.filter(item => item.opened)[0]
                if (chest != null && typeof hook.frameChest === 'function') hook.frameChest(chest.id)
                const again = typeof hook.openChest === 'function' ? hook.openChest(chest == null ? undefined : chest.id) : true
                return { opened: chest != null && chest.opened, again }
            }, framed)
            expect(opened.opened).toBe(true)
            expect(opened.again).toBe(false)
            await expect(page.locator('[data-chest-story]')).toHaveCount(0)
            expect(Number(await page.locator('[data-gem-count]').getAttribute('data-gem-count'))).toBe(gems)
            expect(errors).toEqual([])
        })
    })
}
