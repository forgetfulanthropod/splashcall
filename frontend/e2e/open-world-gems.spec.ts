import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

// Gems are a wallet. Bag items, including the berry and the Meadow blade, are not.

type Gem = { id: string, item: string, alive: boolean, visible: boolean }
type Spawn = { id: string, x: number, z: number, value: number, alive: boolean }
type GemReport = { total: number, spawns: Spawn[] }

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

async function gemReport(page: Page): Promise<GemReport> {
    return page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { gems: () => GemReport } }).__openWorld
        return hook == null ? { total: 0, spawns: [] } : hook.gems()
    })
}

async function pickupList(page: Page, which: 'pickups' | 'livingGems'): Promise<Gem[]> {
    return page.evaluate((name) => {
        const hook = (window as unknown as {
            __openWorld?: { pickups: () => Gem[], livingGems: () => Gem[] }
        }).__openWorld
        if (hook == null) return []
        return name === 'livingGems' ? hook.livingGems() : hook.pickups()
    }, which)
}

const STEP_MS = 15_000

async function nearbyText(page: Page): Promise<string> {
    const text = await page.locator('[data-game-nearby]').textContent()
    return text == null ? '' : text.trim()
}

async function controlReady(page: Page, selector: string): Promise<boolean> {
    return page.evaluate((sel) => new Promise<boolean>((resolve) => {
        const el = document.querySelector(sel)
        if (!(el instanceof HTMLElement)) {
            resolve(false)
            return
        }
        const box = () => {
            const r = el.getBoundingClientRect()
            return r.x + ',' + r.y + ',' + r.width + ',' + r.height
        }
        const first = box()
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                const style = getComputedStyle(el)
                const hidden = el.getAttribute('aria-hidden') === 'true'
                    || style.visibility === 'hidden'
                    || style.pointerEvents === 'none'
                const r = el.getBoundingClientRect()
                const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
                const onTop = hit === el || el.contains(hit)
                resolve(!hidden && r.width >= 8 && r.height >= 8 && box() === first && onTop)
            })
        })
    }), selector)
}

async function clickControl(page: Page, selector: string): Promise<void> {
    const control = page.locator(selector)
    await expect(control).toBeVisible({ timeout: STEP_MS })
    await expect(control).toBeEnabled({ timeout: STEP_MS })
    await expect.poll(() => controlReady(page, selector), { timeout: STEP_MS }).toBe(true)
    await control.click({ force: true, timeout: STEP_MS })
}

async function tapWorld(page: Page): Promise<void> {
    const point = await page.evaluate(() => {
        const canvas = document.querySelector('canvas')
        if (canvas == null) return null
        const r = canvas.getBoundingClientRect()
        const spots: [number, number][] = [[0.62, 0.42], [0.55, 0.48], [0.72, 0.38], [0.48, 0.58]]
        for (let i = 0; i < spots.length; i++) {
            const x = r.left + r.width * spots[i][0]
            const y = r.top + r.height * spots[i][1]
            const hit = document.elementFromPoint(x, y)
            if (hit == null) continue
            if (hit.closest('[data-control], button, a, input, textarea') != null) continue
            return { x, y }
        }
        return null
    })
    expect(point, 'no uncovered point on the world').not.toBeNull()
    await page.mouse.click(point!.x, point!.y)
}

async function frameItem(page: Page, item: string): Promise<string> {
    const id = await page.evaluate((wanted) => {
        const hook = (window as unknown as {
            __openWorld?: { pickups: () => Gem[], frameGem: (id?: string) => boolean }
        }).__openWorld
        if (hook == null) return ''
        const found = hook.pickups().find(gem => gem.item === wanted && gem.alive)
        if (found == null || !hook.frameGem(found.id)) return ''
        return found.id
    }, item)
    expect(id).toBeTruthy()
    await expect.poll(() => nearbyText(page), { timeout: STEP_MS }).toContain('Take ')
    return id
}

async function painted(page: Page): Promise<void> {
    await page.evaluate(() => new Promise<void>(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    }))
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
    test.describe('gems at ' + size.name, () => {
        test.use(size.use)

        test('the meadow opens with real gems', async ({ page }) => {
            test.setTimeout(60_000)
            const errors = watchConsole(page)
            await openWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', '0', { timeout: STEP_MS })
            await expect(page.locator('[data-bag-count]')).toHaveAttribute('data-bag-count', '0')
            const report = await gemReport(page)
            expect(report.total).toBeGreaterThanOrEqual(8)
            expect(report.total).toBeLessThanOrEqual(14)
            const near = report.spawns.filter(gem => Math.hypot(gem.x, gem.z) <= 6)
            expect(near.length).toBeGreaterThanOrEqual(2)
            await expect(page.locator('[data-wallet]')).toContainText('Gems 0')
            await expect(page.locator('[data-wallet]')).toContainText('Bag 0')
            expect(errors).toEqual([])
        })

        test('taking an item does not count as a gem', async ({ page }) => {
            test.setTimeout(60_000)
            const errors = watchConsole(page)
            await openWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', '0', { timeout: STEP_MS })

            const berry = await frameItem(page, 'berry')
            await expect.poll(() => nearbyText(page), { timeout: STEP_MS }).toBe('Take Berry')
            await tapWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', '0', { timeout: STEP_MS })
            await expect(page.locator('[data-bag-count]')).toHaveAttribute('data-bag-count', '1', { timeout: STEP_MS })
            await expect.poll(async () => {
                const gems = await pickupList(page, 'pickups')
                const gem = gems.find(item => item.id === berry)
                return gem != null && gem.alive === false && gem.visible === false
            }, { timeout: STEP_MS }).toBe(true)

            const blade = await frameItem(page, 'meadow-blade')
            await expect.poll(() => nearbyText(page), { timeout: STEP_MS }).toBe('Take Meadow blade')
            await tapWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', '0', { timeout: STEP_MS })
            await expect(page.locator('[data-bag-count]')).toHaveAttribute('data-bag-count', '2', { timeout: STEP_MS })
            await expect.poll(async () => {
                const gems = await pickupList(page, 'livingGems')
                const gem = gems.find(item => item.id === blade)
                return gem != null && gem.alive === false
            }, { timeout: STEP_MS }).toBe(true)
            expect(errors).toEqual([])
        })

        test('tap collects a gem', async ({ page }) => {
            test.setTimeout(60_000)
            const errors = watchConsole(page)
            await openWorld(page)
            const before = await gemReport(page)
            const target = before.spawns.find(gem => gem.id === 'g0' && gem.alive)
            expect(target).toBeTruthy()
            const framed = await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { frameGem: (id?: string) => boolean } }).__openWorld
                return hook != null && hook.frameGem('g0')
            })
            expect(framed).toBe(true)
            await expect.poll(() => nearbyText(page), { timeout: STEP_MS }).toBe('Take ◆ Gem')
            await painted(page)
            await page.screenshot({ path: '/opt/cursor/artifacts/open-world-p1-meadow-' + size.slug + '-before.png' })

            await tapWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', String(target!.value), { timeout: STEP_MS })
            await expect(page.locator('[data-bag-count]')).toHaveAttribute('data-bag-count', '0')
            await expect.poll(async () => {
                const report = await gemReport(page)
                const gem = report.spawns.find(item => item.id === 'g0')
                return gem != null && gem.alive === false
            }, { timeout: STEP_MS }).toBe(true)
            await painted(page)
            await page.screenshot({ path: '/opt/cursor/artifacts/open-world-p1-meadow-' + size.slug + '-after.png' })
            expect(errors).toEqual([])
        })

        test('walk-over collects a gem', async ({ page }) => {
            test.setTimeout(60_000)
            const errors = watchConsole(page)
            await openWorld(page)
            const framed = await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { frameGem: (id?: string) => boolean } }).__openWorld
                return hook != null && hook.frameGem('g0')
            })
            expect(framed).toBe(true)
            await expect.poll(async () => {
                const report = await gemReport(page)
                const gem = report.spawns.find(item => item.id === 'g0')
                return gem != null && gem.alive === true
            }, { timeout: STEP_MS }).toBe(true)

            let release: () => Promise<void>
            if (size.phone) {
                const stick = page.locator('[data-control="joystick"]')
                await expect(stick).toBeVisible({ timeout: STEP_MS })
                const box = await stick.boundingBox()
                expect(box).not.toBeNull()
                const x = box!.x + box!.width / 2
                const y = box!.y + box!.height / 2
                await page.mouse.move(x, y)
                await page.mouse.down()
                await page.mouse.move(x, y - 34)
                release = async () => { await page.mouse.up() }
            } else {
                await page.evaluate(() => {
                    const active = document.activeElement
                    if (active instanceof HTMLElement) active.blur()
                })
                await page.keyboard.down('w')
                release = async () => { await page.keyboard.up('w') }
            }
            try {
                await expect.poll(async () => {
                    const count = await page.locator('[data-gem-count]').getAttribute('data-gem-count')
                    return count
                }, { timeout: STEP_MS }).not.toBe('0')
            } finally {
                await release()
            }
            await expect.poll(async () => {
                const report = await gemReport(page)
                const gem = report.spawns.find(item => item.id === 'g0')
                return gem != null && gem.alive === false
            }, { timeout: STEP_MS }).toBe(true)
            expect(errors).toEqual([])
        })

        test('a save keeps the wallet and does not respawn the gem', async ({ page }) => {
            test.setTimeout(90_000)
            const errors = watchConsole(page)
            await openWorld(page)
            const before = await gemReport(page)
            const target = before.spawns.find(gem => gem.id === 'g0')
            expect(target).toBeTruthy()
            const framed = await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { frameGem: (id?: string) => boolean } }).__openWorld
                return hook != null && hook.frameGem('g0')
            })
            expect(framed).toBe(true)
            await expect.poll(() => nearbyText(page), { timeout: STEP_MS }).toBe('Take ◆ Gem')
            await tapWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', String(target!.value), { timeout: STEP_MS })

            if (size.phone) await clickControl(page, '[data-control="world"]')
            await clickControl(page, '[data-control="save"]')
            await expect(page.locator('[data-control="load-save"]').first()).toBeVisible({ timeout: STEP_MS })

            await page.reload()
            await openWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', '0', { timeout: STEP_MS })
            if (size.phone) await clickControl(page, '[data-control="world"]')
            await clickControl(page, '[data-control="saves"]')
            await clickControl(page, '[data-control="load-save"]')
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', String(target!.value), { timeout: STEP_MS })
            await expect.poll(async () => {
                const report = await gemReport(page)
                const gem = report.spawns.find(item => item.id === 'g0')
                return gem != null && gem.alive === false
            }, { timeout: STEP_MS }).toBe(true)
            const still = await gemReport(page)
            expect(still.spawns.filter(gem => gem.alive).some(gem => gem.id === 'g0')).toBe(false)
            expect(errors).toEqual([])
        })
    })
}
