import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'
import { generateWorld } from '../src/cards/open-world/worldgen'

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

async function blockCreators(page: Page, body?: string): Promise<void> {
    const payload = body || JSON.stringify({ error: 'Your team 65c1deadbeef has used all of its credits.' })
    const fulfill = (route: { fulfill: (opts: { status: number, contentType: string, body: string }) => Promise<void> }) => (
        route.fulfill({ status: 403, contentType: 'application/json', body: payload })
    )
    await page.route('**/api/imagine-world', fulfill)
    await page.route('**/api/world-talk', fulfill)
}

async function openWorld(page: Page, query = ''): Promise<void> {
    await page.goto('/?owtest=1' + query)
    await page.getByRole('button', { name: 'Cards' }).click()
    const card = page.locator('#OpenWorld')
    await card.click({ force: true })
    try {
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
    } catch (error) {
        // Same retry as open-world-track3-regression: if the card click did not open the world and
        // the card is still showing, click it once more. If the world still never becomes ready,
        // the failure is rethrown unchanged.
        if (!(await card.isVisible())) throw error
        await card.click({ force: true })
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
    }
}

async function takeItem(page: Page, itemId: string): Promise<void> {
    const id = await page.evaluate((want) => {
        const hook = (window as unknown as {
            __openWorld?: { pickups: () => { id: string, item: string, alive: boolean }[], frameGem: (id: string) => boolean }
        }).__openWorld
        if (hook == null) return ''
        const found = hook.pickups().find(item => item.item === want && item.alive)
        if (found == null || !hook.frameGem(found.id)) return ''
        return found.id
    }, itemId)
    expect(id.charAt(0)).toBe('p')
    await expect(page.locator('[data-game-nearby]')).toContainText('Take ', { timeout: 10000 })
    await page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { interact: () => void } }).__openWorld
        if (hook != null) hook.interact()
    })
    await expect.poll(async () => page.evaluate((want) => {
        const hook = (window as unknown as { __openWorld?: { bag: () => { stacks: { id: string, qty: number }[] } } }).__openWorld
        if (hook == null) return 0
        return hook.bag().stacks.filter(stack => stack.id === want).reduce((sum, stack) => sum + stack.qty, 0)
    }, itemId)).toBeGreaterThan(0)
}

async function openWorldMenu(page: Page): Promise<void> {
    const drawer = page.locator('[data-control="world-menu"]')
    if (await drawer.isVisible()) return
    await page.locator('[data-control="world"]').click({ force: true })
    await expect(drawer).toBeVisible({ timeout: 10_000 })
}

async function setIdea(page: Page, idea: string): Promise<void> {
    await openWorldMenu(page)
    await page.evaluate((value) => {
        const input = document.querySelector('input[aria-label="What world do you imagine?"]')
        if (!(input instanceof HTMLInputElement)) return
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
        if (setter == null || setter.set == null) return
        setter.set.call(input, value)
        input.dispatchEvent(new Event('input', { bubbles: true }))
    }, idea)
    await expect(page.locator('[data-control="imagine"]')).toBeEnabled({ timeout: 15000 })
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
    { name: 'Pixel 7', slug: 'pixel7', phone: true, use: phoneUse(devices['Pixel 7']) },
    {
        name: 'desktop 1280x800',
        slug: 'desktop',
        phone: false,
        use: {
            viewport: { width: 1280, height: 800 },
            isMobile: false,
            hasTouch: false,
            deviceScaleFactor: 1,
            userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
    },
]

for (const size of viewports) {
    test.describe('polish at ' + size.name, () => {
        test.use(size.use)

        test('humanoids, gear, biomes, unequip, empty bag, and notices', async ({ page }) => {
            test.setTimeout(180_000)
            const errors = watchConsole(page)
            await blockCreators(page)
            await openWorld(page)
            const humans = await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { humans: () => number } }).__openWorld
                return hook == null ? 0 : hook.humans()
            })
            expect(humans).toBeGreaterThanOrEqual(5)
            await page.screenshot({ path: '/opt/cursor/artifacts/p7-humanoids-' + size.slug + '.png' })

            await takeItem(page, 'meadow-blade')
            await takeItem(page, 'leaf-cap')
            await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { equip: (id: string) => void } }).__openWorld
                if (hook == null) return
                hook.equip('meadow-blade')
                hook.equip('leaf-cap')
            })
            await expect.poll(async () => page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { loadout: () => { head: string | null, weapon: string | null } } }).__openWorld
                return hook == null ? '' : String(hook.loadout().head) + '/' + String(hook.loadout().weapon)
            })).toBe('leaf-cap/meadow-blade')
            await page.screenshot({ path: '/opt/cursor/artifacts/p7-gear-world-' + size.slug + '.png' })

            if (size.phone) await page.locator('[data-control="bag"]').click({ force: true })
            else await page.keyboard.press('KeyI')
            await expect(page.locator('[data-control="bag-panel"]')).toBeVisible()
            await expect(page.locator('[data-bag-grid] [data-item-id="leaf-cap"]')).toHaveCount(0)
            await expect(page.locator('[data-bag-grid] [data-item-id="meadow-blade"]')).toHaveCount(0)
            await page.locator('[data-control="bag-panel"] [data-control="gear-tab"]').click({ force: true })
            await expect(page.locator('[data-paper-doll]')).toBeVisible()
            await page.screenshot({ path: '/opt/cursor/artifacts/p7-gear-tab-' + size.slug + '.png' })

            const pin = await page.evaluate(() => {
                const sheet = document.querySelector('[data-control="bag-panel"]')
                const close = document.querySelector('[data-control="bag-close"]')
                const gear = document.querySelector('[data-control="gear-tab"]')
                if (!(sheet instanceof HTMLElement) || !(close instanceof HTMLElement) || !(gear instanceof HTMLElement)) {
                    return { sticky: false, closeTop: 0, sheetTop: 0 }
                }
                const body = sheet.querySelector('[data-sheet-body]')
                if (body instanceof HTMLElement) body.scrollTop = 240
                else sheet.scrollTop = 240
                const closeBox = close.getBoundingClientRect()
                const sheetBox = sheet.getBoundingClientRect()
                return {
                    sticky: closeBox.top >= sheetBox.top - 1 && closeBox.bottom <= sheetBox.bottom + 1,
                    closeTop: closeBox.top,
                    sheetTop: sheetBox.top,
                    gearVisible: gear.getBoundingClientRect().height >= 40,
                }
            })
            expect(pin.sticky).toBe(true)
            expect(pin.gearVisible).toBe(true)
            await page.evaluate(() => {
                const sheet = document.querySelector('[data-control="bag-panel"]')
                const body = sheet instanceof HTMLElement ? sheet.querySelector('[data-sheet-body]') : null
                if (body instanceof HTMLElement) body.scrollTop = 0
                else if (sheet instanceof HTMLElement) sheet.scrollTop = 0
            })

            const unequip = page.locator('[data-paper-doll] [data-control="unequip"][data-slot="head"]')
            await expect(unequip).toBeVisible()
            const overlap = await page.evaluate(() => {
                const button = document.querySelector('[data-paper-doll] [data-control="unequip"][data-slot="head"]')
                const reload = Array.from(document.querySelectorAll('button, [role="button"]')).find(node => (node.textContent || '').trim() === 'Reload')
                if (!(button instanceof HTMLElement) || !(reload instanceof HTMLElement)) return false
                const a = button.getBoundingClientRect()
                const b = reload.getBoundingClientRect()
                return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
            })
            expect(overlap).toBe(false)
            await unequip.click({ force: true })
            await expect.poll(async () => page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { loadout: () => { head: string | null } } }).__openWorld
                return hook == null ? 'missing' : hook.loadout().head
            })).toBe(null)

            await page.locator('[data-control="bag-panel"] [data-control="bag-close"]').click({ force: true })

            await setIdea(page, 'a quiet beach')
            await openWorldMenu(page)
            await page.locator('[data-control="imagine"]').click({ force: true })
            await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
            await expect.poll(async () => page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { biome: () => { palette: { ground: string } } | null } }).__openWorld
                return hook == null || hook.biome() == null ? '' : hook.biome()!.palette.ground
            // Default poll timeout is 5 s; a biome rebuild on CI's SwiftShader can take longer than that.
            }), { timeout: process.env.CI ? 20_000 : 5_000 }).toBe(generateWorld('a quiet beach').dressing!.palette.ground)
            await page.screenshot({ path: '/opt/cursor/artifacts/p7-beach-' + size.slug + '.png' })

            await setIdea(page, 'ember ridge')
            await openWorldMenu(page)
            await page.locator('[data-control="imagine"]').click({ force: true })
            await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
            await expect.poll(async () => page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { biome: () => { palette: { ground: string } } | null } }).__openWorld
                return hook == null || hook.biome() == null ? '' : hook.biome()!.palette.ground
            }), { timeout: process.env.CI ? 20_000 : 5_000 }).toBe(generateWorld('ember ridge').dressing!.palette.ground)
            await page.screenshot({ path: '/opt/cursor/artifacts/p7-ember-' + size.slug + '.png' })

            await setIdea(page, 'a lantern meadow')
            await openWorldMenu(page)
            await page.locator('[data-control="imagine"]').click({ force: true })
            await expect(page.locator('[data-game-note]')).toContainText('credits', { timeout: 15000 })
            const note = await page.locator('[data-game-note]').innerText()
            expect(note.includes('65c1deadbeef')).toBe(false)
            expect(note.toLowerCase().includes('team')).toBe(false)
            expect(errors, errors.join('\n')).toEqual([])
        })

        test('?ai=0 disables AI POSTs after the address bar is rewritten', async ({ page }) => {
            test.setTimeout(90_000)
            const posts: string[] = []
            await page.route('**/api/imagine-world', async (route) => {
                if (route.request().method() === 'POST') posts.push(route.request().postData() || '')
                if (route.request().method() === 'GET') {
                    await route.fulfill({
                        status: 200,
                        contentType: 'application/json',
                        body: JSON.stringify({ ok: true, mock: false, model: 'grok-4.7', ai: true, art: false, schemaVersions: [1, 2] }),
                    })
                    return
                }
                await route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"no"}' })
            })
            await openWorld(page, '&ai=0')
            await setIdea(page, 'a lantern meadow')
            await openWorldMenu(page)
            await page.locator('[data-control="imagine"]').click({ force: true })
            await page.waitForTimeout(900)
            expect(posts).toEqual([])
        })
    })
}
