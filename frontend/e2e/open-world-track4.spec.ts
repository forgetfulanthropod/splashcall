import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

mkdirSync('/opt/cursor/artifacts', { recursive: true })

const pixel7 = devices['Pixel 7']

type Size = {
    name: string
    slug: string
    use: Record<string, unknown>
}

const sizes: Size[] = [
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
            userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
    },
]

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

async function stubApis(page: Page): Promise<void> {
    await page.route('**/api/**', route => route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'offline test' }),
    }))
    await page.route('**/api/imagine-world', route => route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Offline test mode (xAI blocked)' }),
    }))
}

async function openMeadow(page: Page, query = ''): Promise<void> {
    await stubApis(page)
    await page.goto('/' + query)
    await page.getByRole('button', { name: 'Cards' }).click()
    const card = page.locator('#OpenWorld')
    await card.click({ force: true })
    try {
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 15000 })
    } catch (err) {
        if (await card.isVisible()) await card.click({ force: true })
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
    }
}

async function switcherOverlap(page: Page, selector: string): Promise<number> {
    return page.evaluate((sel) => {
        const cards = document.querySelector('a[aria-label="Cards"]')
        const node = document.querySelector(sel)
        if (cards == null || node == null) return 0
        const c = cards.getBoundingClientRect()
        const r = node.getBoundingClientRect()
        const cs = getComputedStyle(node)
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0.01) return 0
        const ix = Math.max(0, Math.min(r.right, c.right) - Math.max(r.left, c.left))
        const iy = Math.max(0, Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top))
        return Math.round(ix * iy)
    }, selector)
}

async function oneLine(page: Page, selector: string): Promise<boolean> {
    return page.evaluate((sel) => {
        const el = document.querySelector(sel)
        if (!(el instanceof HTMLElement)) return false
        const style = getComputedStyle(el)
        const line = el.querySelector('*') instanceof HTMLElement ? getComputedStyle(el.querySelector('*') as HTMLElement) : style
        return (line.whiteSpace === 'nowrap' || style.whiteSpace === 'nowrap') && el.getBoundingClientRect().height <= 36
    }, selector)
}

for (const size of sizes) {
    test.describe('Track 4 at ' + size.name, () => {
        test.use(size.use)

        test('onboarding shows once, advances, Skip works, and the goal ribbon stays one line clear of Cards', async ({ page }) => {
            test.setTimeout(150_000)
            const errors = watchConsole(page)
            await openMeadow(page)

            const onboard = page.locator('[data-onboarding]')
            await expect(onboard).toBeVisible({ timeout: 10000 })
            await expect(onboard).toHaveAttribute('data-onboarding-step', 'move')
            await expect(onboard).toContainText('1. Move')
            const skip = page.locator('[data-onboarding-skip]')
            await expect(skip).toBeVisible()
            const skipBox = await skip.boundingBox()
            expect(skipBox, 'Skip target').not.toBeNull()
            expect(skipBox!.height).toBeGreaterThanOrEqual(44)
            expect(skipBox!.width).toBeGreaterThanOrEqual(44)

            const ribbon = page.locator('[data-goal-ribbon]')
            await expect(ribbon).toBeVisible()
            await expect(ribbon).toContainText('1. Move')
            expect(await oneLine(page, '[data-goal-ribbon]'), 'goal ribbon is one line').toBe(true)
            expect(await switcherOverlap(page, '[data-onboarding]'), 'onboarding vs Cards').toBe(0)
            expect(await switcherOverlap(page, '[data-goal-ribbon]'), 'ribbon vs Cards').toBe(0)
            await page.screenshot({ path: '/opt/cursor/artifacts/track4-onboard-step1-' + size.slug + '.png' })
            await page.screenshot({ path: '/opt/cursor/artifacts/track4-goal-ribbon-' + size.slug + '.png' })

            const startPose = await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { getPose?: () => { x: number, z: number } | null } }).__openWorld
                return hook && hook.getPose ? hook.getPose() : { x: 0, z: 0 }
            })
            if (size.slug === 'pixel7') {
                const stick = page.locator('[data-control="joystick"]')
                await expect(stick).toBeVisible({ timeout: 8000 })
                const box = await stick.boundingBox()
                expect(box).not.toBeNull()
                const x = box!.x + box!.width / 2
                const y = box!.y + box!.height / 2
                await page.mouse.move(x, y)
                await page.mouse.down()
                await page.mouse.move(x, y - 34)
            } else {
                await page.keyboard.down('w')
            }
            await expect.poll(async () => page.evaluate((origin) => {
                const hook = (window as unknown as { __openWorld?: { getPose?: () => { x: number, z: number } | null } }).__openWorld
                const pose = hook && hook.getPose ? hook.getPose() : null
                if (pose == null || origin == null) return 0
                return Math.hypot(pose.x - origin.x, pose.z - origin.z)
            }, startPose), { timeout: 12000 }).toBeGreaterThan(0.7)
            if (size.slug === 'pixel7') await page.mouse.up()
            else await page.keyboard.up('w')
            await expect(onboard).toHaveAttribute('data-onboarding-step', 'talk', { timeout: 8000 })
            await expect(ribbon).toContainText('Talk to an NPC')

            await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { talkTo: (id: string) => boolean, npcs: () => { id: string }[] } }).__openWorld
                const npcs = hook && hook.npcs ? hook.npcs() : []
                if (hook && npcs[0]) hook.talkTo(npcs[0].id)
            })
            await expect(page.locator('[data-onboarding]')).toHaveAttribute('data-onboarding-step', 'gate', { timeout: 10000 })

            await skip.click({ force: true })
            await expect(page.locator('[data-onboarding]')).toHaveCount(0)
            const stored = await page.evaluate(() => window.localStorage.getItem('ow-onboarding-v1'))
            expect(stored === 'skipped' || stored === 'done').toBe(true)

            await page.goto('/')
            await expect(page.getByRole('button', { name: 'Cards' })).toBeVisible({ timeout: 20000 })
            await openMeadow(page)
            await expect(page.locator('[data-onboarding]')).toHaveCount(0)
            await expect(page.locator('[data-goal-ribbon]')).toBeVisible()
            expect(errors, errors.join('\n')).toEqual([])
        })

        test('Worlds Hub cards, tabs, likes, Play/Edit, Add friend, and Join Friend stay offline-safe', async ({ page }) => {
            test.setTimeout(90_000)
            const errors = watchConsole(page)
            await page.addInitScript(() => {
                window.localStorage.setItem('ow-onboarding-v1', 'done')
            })
            await openMeadow(page, '?owtest=1')

            await expect.poll(async () => page.evaluate(() => {
                const net = (window as unknown as { __openWorldNet?: { simulateRemotePlayer?: (p: unknown) => void } }).__openWorldNet
                if (net == null || typeof net.simulateRemotePlayer !== 'function') return false
                net.simulateRemotePlayer({ id: 'peer-z', name: 'Zed', x: 2, z: 1, yaw: 0 })
                return true
            }), { timeout: 8000 }).toBe(true)

            await page.locator('[data-world-menu-toggle]').click({ force: true })
            await page.locator('[data-world-chat-toggle]').click({ force: true })
            await expect(page.locator('[data-world-chat]')).toBeVisible()
            await expect(page.locator('[data-world-chat-players]')).toContainText('Zed')
            const add = page.locator('[data-add-friend="peer-z"]')
            await expect(add).toBeVisible()
            const addBox = await add.boundingBox()
            expect(addBox!.height).toBeGreaterThanOrEqual(44)
            await add.click({ force: true })
            await page.locator('[data-world-chat-toggle]').click({ force: true })

            await page.locator('[data-worlds-hub-toggle]').click({ force: true })
            await expect(page.locator('[data-worlds-hub]')).toBeVisible()
            await page.locator('[data-worlds-tab="featured"]').click({ force: true })
            await expect(page.locator('[data-world-card]').first()).toBeVisible()
            await expect(page.locator('[data-world-card-meta]').first()).toContainText(/visits/)
            await expect(page.locator('[data-world-card-meta]').first()).toContainText(/likes/)
            await expect(page.locator('[data-world-card-meta]').first()).toContainText(/playing/)
            await page.locator('[data-worlds-tab="popular"]').click({ force: true })
            await expect(page.locator('[data-world-card]').first()).toBeVisible()
            await page.locator('[data-worlds-tab="new"]').click({ force: true })
            await expect(page.locator('[data-world-card]').first()).toBeVisible()
            await page.screenshot({ path: '/opt/cursor/artifacts/track4-worlds-hub-' + size.slug + '.png' })

            await page.locator('[data-worlds-tab="create"]').click({ force: true })
            await page.locator('[data-worlds-name]').fill('My Pier')
            await page.locator('[data-worlds-create-play]').click({ force: true })
            await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })

            await page.locator('[data-world-menu-toggle]').click({ force: true })
            await page.locator('[data-worlds-hub-toggle]').click({ force: true })
            await page.locator('[data-worlds-tab="browse"]').click({ force: true })
            const owned = page.locator('[data-world-card][data-worlds-saved]')
            await expect(owned.first()).toBeVisible()
            await expect(owned.first().locator('[data-world-play]')).toBeVisible()
            await expect(owned.first().locator('[data-world-edit]')).toBeVisible()
            await owned.first().locator('[data-world-like]').click({ force: true })
            await owned.first().locator('[data-world-edit]').click({ force: true })
            await expect(page.locator('[data-wdl-editor]')).toBeVisible()

            await page.locator('[data-worlds-tab="friends"]').click({ force: true })
            await expect(page.locator('[data-friends-list]')).toBeVisible()
            await expect(page.locator('[data-friends-list]')).toContainText('Zed')
            await expect(page.locator('[data-online-coming-soon]')).toContainText('Online worlds coming soon')
            await page.locator('[data-join-friend="peer-z"]').click({ force: true })
            await expect(page.locator('[data-online-coming-soon]').first()).toContainText('Online worlds coming soon')
            await page.screenshot({ path: '/opt/cursor/artifacts/track4-friends-' + size.slug + '.png' })
            expect(errors, errors.join('\n')).toEqual([])
        })
    })
}
