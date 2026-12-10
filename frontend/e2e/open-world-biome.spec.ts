import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'
import { meadowFog } from '../src/cards/open-world/biome'

// Imagined worlds pick up fog and props from the prompt. A 403 still uses that dressing.

type DressProp = { id: string, kind: string, x: number, z: number, yaw: number }
type BiomeReport = {
    fog: { color: string, near: number, far: number, density: number }
    palette: { ground: string, foliage: string, sky: string }
    kits: string[]
    props: DressProp[]
}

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
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards' }).click()
    const card = page.locator('#OpenWorld')
    await card.scrollIntoViewIfNeeded()
    await card.click()
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 30000 })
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

async function setIdea(page: Page, idea: string): Promise<void> {
    await page.evaluate((value) => {
        const input = document.querySelector('input[aria-label="What world do you imagine?"]')
        if (!(input instanceof HTMLInputElement)) return
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
        if (setter == null || setter.set == null) return
        setter.set.call(input, value)
        input.dispatchEvent(new Event('input', { bubbles: true }))
    }, idea)
    await expect(page.locator('[data-control="imagine"]')).toBeEnabled({ timeout: 15_000 })
    await expect.poll(() => controlReady(page, '[data-control="imagine"]'), { timeout: 15_000 }).toBe(true)
}

async function imagine(page: Page, idea: string): Promise<void> {
    await setIdea(page, idea)
    await page.locator('[data-control="imagine"]').click()
}

async function readBiome(page: Page): Promise<BiomeReport | null> {
    return page.evaluate(() => {
        const hook = (window as unknown as {
            __openWorld?: { biome?: () => BiomeReport | null }
        }).__openWorld
        if (hook == null || hook.biome == null) return null
        return hook.biome()
    })
}

function propKey(report: BiomeReport): string {
    return report.props.map(prop => [prop.id, prop.kind, prop.x, prop.z, prop.yaw].join(':')).join('|')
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
    { name: 'Pixel 7', slug: 'pixel7', use: phoneUse(devices['Pixel 7']) },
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

for (const size of viewports) {
    test.describe('biome dressing at ' + size.name, () => {
        test.use(size.use)

        test('a misty fishing village and a desert bazaar', async ({ page }) => {
            test.setTimeout(120_000)
            const errors = watchConsole(page)
            const meadow = meadowFog()
            await blockCreators(page)
            await openWorld(page)

            await imagine(page, 'a misty fishing village')
            await expect.poll(async () => {
                const report = await readBiome(page)
                return report == null ? '' : report.kits.join(',')
            }, { timeout: 15_000 }).toBe('village')
            const village = await readBiome(page)
            expect(village).not.toBeNull()
            expect(village!.fog.density).toBeGreaterThan(meadow.density)
            expect(village!.props.some(prop => prop.kind === 'hut')).toBe(true)
            expect(village!.props.some(prop => prop.kind === 'dock')).toBe(true)
            await expect(page.locator('[data-place]')).toHaveText('Misty Fishing Village')
            const villageKey = propKey(village!)
            await page.waitForTimeout(500)
            const hutsInView = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: {
                        biome: () => { props: { kind: string, x: number, z: number }[] }
                        project: (x: number, z: number, lift?: number) => { inView: boolean }
                        pose: () => { x: number, z: number }
                    }
                }).__openWorld
                if (hook == null) return -1
                const pose = hook.pose()
                if (Math.hypot(pose.x, pose.z) > 1.5) return -1
                const props = hook.biome().props
                let seen = 0
                for (let i = 0; i < props.length; i++) {
                    if (props[i].kind !== 'hut') continue
                    if (hook.project(props[i].x, props[i].z, 1.2).inView) seen += 1
                }
                return seen
            })
            expect(hutsInView).toBeGreaterThanOrEqual(2)
            await page.screenshot({ path: '/opt/cursor/artifacts/biome-village-after-' + size.slug + '.png' })

            await page.reload()
            await openWorld(page)
            await imagine(page, 'a misty fishing village')
            await expect.poll(async () => {
                const report = await readBiome(page)
                return report == null ? '' : propKey(report)
            }, { timeout: 15_000 }).toBe(villageKey)

            await imagine(page, 'a desert bazaar')
            await expect.poll(async () => {
                const report = await readBiome(page)
                return report == null ? '' : report.kits.join(',')
            }, { timeout: 15_000 }).toBe('bazaar')
            const bazaar = await readBiome(page)
            expect(bazaar).not.toBeNull()
            expect(bazaar!.palette.ground).toBe('#c4a15a')
            expect(bazaar!.props.some(prop => prop.kind === 'stall')).toBe(true)
            await expect(page.locator('[data-place]')).toHaveText('Desert Bazaar')
            await page.waitForTimeout(500)
            await page.screenshot({ path: '/opt/cursor/artifacts/biome-bazaar-after-' + size.slug + '.png' })
            expect(errors, errors.join('\n')).toEqual([])
        })
    })
}
