import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

const pixel7 = devices['Pixel 7']

const sizes = [
    {
        name: 'Pixel 7',
        slug: 'pixel7',
        use: {
            viewport: { width: 412, height: 915 },
            userAgent: pixel7.userAgent,
            isMobile: pixel7.isMobile,
            hasTouch: pixel7.hasTouch,
            deviceScaleFactor: pixel7.deviceScaleFactor,
        },
    },
    {
        name: 'desktop 1280x800',
        slug: 'desktop',
        use: {
            viewport: { width: 1280, height: 800 },
            isMobile: false,
            hasTouch: false,
            deviceScaleFactor: 1,
        },
    },
]

async function openMeadow(page: Page): Promise<void> {
    await page.goto('/?owtest=1')
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#OpenWorld').click({ force: true })
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
    await expect.poll(async () => page.evaluate(() => {
        const net = (window as unknown as { __openWorldNet?: unknown }).__openWorldNet
        return net != null
    }), { timeout: 8000 }).toBe(true)
}

async function switcherOverlap(page: Page, selector: string): Promise<{ drawer: number, label: number }> {
    return page.evaluate((sel) => {
        function area(a: DOMRect, b: DOMRect): number {
            const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
            const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
            return Math.round(ix * iy)
        }
        const node = document.querySelector(sel)
        const drawer = document.querySelector('#DrawerButton')
        const label = document.querySelector('[data-chrome="cards-label"]')
        if (node == null) return { drawer: 0, label: 0 }
        const r = node.getBoundingClientRect()
        return {
            drawer: drawer == null ? 0 : area(r, drawer.getBoundingClientRect()),
            label: label == null ? 0 : area(r, label.getBoundingClientRect()),
        }
    }, selector)
}

for (const size of sizes) {
    test.describe('Audit fixes at ' + size.name, () => {
        test.use(size.use)

        test('host migration Accept and Decline resolve the prompt', async ({ page }) => {
            test.setTimeout(90_000)
            await openMeadow(page)
            await page.evaluate(() => {
                const net = (window as unknown as { __openWorldNet?: { simulateHostDisconnect?: () => void } }).__openWorldNet
                net?.simulateHostDisconnect?.()
            })
            await expect(page.locator('[data-host-migration-prompt]')).toBeVisible({ timeout: 8000 })
            await page.locator('[data-host-migration-accept]').click()
            await expect(page.locator('[data-host-migration-prompt]')).toHaveCount(0)
            const accepted = await page.evaluate(() => {
                const net = (window as unknown as { __openWorldNet?: { state?: () => { role: string, pendingConfirmation: boolean } } }).__openWorldNet
                return net && net.state ? net.state() : null
            })
            expect(accepted).not.toBeNull()
            expect(accepted!.role).toBe('host')
            expect(accepted!.pendingConfirmation).toBe(false)

            await page.evaluate(() => {
                const net = (window as unknown as { __openWorldNet?: { simulateHostDisconnect?: () => void } }).__openWorldNet
                net?.simulateHostDisconnect?.()
            })
            await expect(page.locator('[data-host-migration-prompt]')).toBeVisible({ timeout: 8000 })
            await page.locator('[data-host-migration-decline]').click()
            await expect(page.locator('[data-host-migration-prompt]')).toHaveCount(0)
            const declined = await page.evaluate(() => {
                const net = (window as unknown as { __openWorldNet?: { state?: () => { role: string, pendingConfirmation: boolean } } }).__openWorldNet
                return net && net.state ? net.state() : null
            })
            expect(declined).not.toBeNull()
            expect(declined!.pendingConfirmation).toBe(false)
            expect(declined!.role === 'electing' || declined!.role === 'guest' || declined!.role === 'solo' || declined!.role === 'host').toBe(true)
        })
    })
}

test.describe('Audit fixes Pixel 7', () => {
    test.use({
        viewport: { width: 412, height: 915 },
        userAgent: pixel7.userAgent,
        isMobile: pixel7.isMobile,
        hasTouch: pixel7.hasTouch,
        deviceScaleFactor: pixel7.deviceScaleFactor,
    })

    test('chat renders /e cheer as a friendly line and shows one Wave chip', async ({ page }) => {
        test.setTimeout(60_000)
        await openMeadow(page)
        await page.locator('[data-world-menu-toggle]').click({ force: true })
        await page.locator('[data-world-chat-toggle]').click({ force: true })
        await expect(page.locator('[data-world-chat]')).toBeVisible()
        await expect(page.locator('[data-world-emote="wave"]')).toHaveCount(1)
        await expect(page.locator('[data-world-quick="Wave"]')).toHaveCount(0)
        await page.locator('[data-world-chat-input]').fill('/e cheer')
        await page.locator('[data-world-chat-send]').click({ force: true })
        const line = page.locator('[data-world-chat-line="emote"]').first()
        await expect(line).toContainText(/cheer/i)
        await expect(line).not.toContainText('/e')
    })

    test('Browse uses same-origin /api/worlds when it returns 200', async ({ page }) => {
        test.setTimeout(60_000)
        await page.route('**/api/worlds', route => route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ worlds: [{ id: 'w-harbor', code: 'BEAH-002A', name: 'Harbor', biome: 'beach', players: 2, creator: 'Mira' }] }),
        }))
        await openMeadow(page)
        await page.locator('[data-world-menu-toggle]').click({ force: true })
        await page.locator('[data-worlds-hub-toggle]').click({ force: true })
        await page.locator('[data-worlds-tab="browse"]').click({ force: true })
        await expect(page.locator('[data-world-card="w-harbor"]')).toBeVisible()
        await expect(page.locator('[data-worlds-offline-note]')).toHaveCount(0)
    })

    test('Worlds Hub scrim leaves the Games switcher uncovered', async ({ page }) => {
        test.setTimeout(60_000)
        await openMeadow(page)
        await page.locator('[data-world-menu-toggle]').click({ force: true })
        await page.locator('[data-worlds-hub-toggle]').click({ force: true })
        await expect(page.locator('[data-worlds-hub]')).toBeVisible()
        const overlap = await switcherOverlap(page, '[data-worlds-hub]')
        expect(overlap.drawer, 'hub vs DrawerButton').toBe(0)
        expect(overlap.label, 'hub vs Games label').toBe(0)
        await expect(page.locator('#DrawerButton')).toBeVisible()
    })

    test('offline create-and-play session makes no worlds slug 404s', async ({ page }) => {
        test.setTimeout(70_000)
        const missing: string[] = []
        page.on('response', res => {
            if (res.status() === 404) missing.push(res.request().method() + ' ' + res.url())
        })
        await openMeadow(page)
        await page.locator('[data-world-menu-toggle]').click({ force: true })
        await page.locator('[data-worlds-hub-toggle]').click({ force: true })
        await page.locator('[data-worlds-name]').fill('Harbor')
        await page.locator('[data-worlds-create-play]').click({ force: true })
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
        await page.waitForTimeout(4500)
        const slug = missing.filter(url => /\/api\/worlds\/.+\/(join|heartbeat|leave|claim-host)/.test(url))
        expect(slug, slug.join('\n')).toEqual([])
    })
})
