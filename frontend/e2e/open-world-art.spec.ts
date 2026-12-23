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

async function openWorld(page: Page): Promise<void> {
    await page.goto('/?owtest=1')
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
    test.describe('open world art at ' + size.name, () => {
        test.use(size.use)

        test('knocked-down humanoid lies low with a horizontal pose', async ({ page }) => {
            test.setTimeout(120_000)
            const errors = watchConsole(page)
            await page.route('**/api/imagine-world', route => route.fulfill({
                status: 403,
                contentType: 'application/json',
                body: JSON.stringify({ error: 'Your team has used all of its credits.' }),
            }))
            await openWorld(page)
            const down = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: {
                        npcs: () => { id: string }[]
                        hit: (id: string) => boolean
                        tumbling: () => string[]
                        frameBody: (id: string) => boolean
                        advance: (seconds: number) => boolean
                    }
                }).__openWorld
                if (hook == null) return ''
                const id = hook.npcs()[0] == null ? '' : hook.npcs()[0].id
                if (id.length === 0) return ''
                for (let i = 0; i < 8; i++) hook.hit(id)
                if (hook.tumbling().indexOf(id) < 0) return ''
                hook.frameBody(id)
                return id
            })
            expect(down.length).toBeGreaterThan(0)
            await expect.poll(async () => page.evaluate((id) => {
                const hook = (window as unknown as {
                    __openWorld?: {
                        fallenPose: () => { id: string, headY: number, feetY: number, span: number, lying: boolean }[]
                    }
                }).__openWorld
                if (hook == null || hook.fallenPose == null) return false
                const pose = hook.fallenPose().filter(row => row.id === id)[0]
                return pose != null && pose.lying && pose.headY - pose.feetY < 0.95 && pose.span > 0.7
            }, down), { timeout: 25000 }).toBe(true)
            await page.screenshot({ path: '/opt/cursor/artifacts/art-knockdown-' + size.slug + '.png' })
            expect(errors, errors.join('\n')).toEqual([])
        })

        test('applyLayerFixture refreshes the live ground palette', async ({ page }) => {
            test.setTimeout(90_000)
            const errors = watchConsole(page)
            await page.route('**/api/imagine-world', route => route.fulfill({
                status: 403,
                contentType: 'application/json',
                body: JSON.stringify({ error: 'Your team has used all of its credits.' }),
            }))
            await openWorld(page)
            const before = await page.evaluate(async () => {
                const hook = (window as unknown as {
                    __openWorld?: {
                        pose: () => { x: number, z: number }
                        project: (x: number, z: number, lift?: number) => { x: number, y: number, inView: boolean }
                        sample: (x: number, y: number) => Promise<{ r: number, g: number, b: number, luma: number }>
                    }
                }).__openWorld
                if (hook == null) return null
                const pose = hook.pose()
                const spot = hook.project(pose.x + 1.8, pose.z + 1.2, 0.05)
                if (!spot.inView) return null
                return hook.sample(spot.x, spot.y)
            })
            expect(before).not.toBeNull()
            const layer = {
                schemaVersion: 2,
                name: 'Painted Meadow',
                palette: { low: '#c45a2a', high: '#e8a060', rock: '#8a4a32', fog: '#f0c090' },
                npcs: (generateWorld('meadow').npcs || []).map(npc => ({
                    id: npc.id,
                    name: npc.name,
                    role: npc.role,
                    tint: npc.look.tint,
                    accessory: npc.look.accessory,
                    lines: ['The paint is still wet.'],
                    barks: ['Look at the ground.'],
                })),
                quests: [],
            }
            const applied = await page.evaluate((json) => {
                const hook = (window as unknown as {
                    __openWorld?: { applyLayerFixture: (value: unknown) => boolean, getPose: () => { x: number, z: number } | null }
                }).__openWorld
                if (hook == null) return { ok: false, pose: null }
                const pose = hook.getPose()
                return { ok: hook.applyLayerFixture(json), pose }
            }, layer)
            expect(applied.ok).toBe(true)
            await page.waitForTimeout(300)
            const after = await page.evaluate(async () => {
                const hook = (window as unknown as {
                    __openWorld?: {
                        pose: () => { x: number, z: number }
                        getPose: () => { x: number, z: number } | null
                        project: (x: number, z: number, lift?: number) => { x: number, y: number, inView: boolean }
                        sample: (x: number, y: number) => Promise<{ r: number, g: number, b: number, luma: number }>
                    }
                }).__openWorld
                if (hook == null) return null
                const pose = hook.pose()
                const spot = hook.project(pose.x + 1.8, pose.z + 1.2, 0.05)
                if (!spot.inView) return { pixel: null, pose: hook.getPose() }
                return { pixel: await hook.sample(spot.x, spot.y), pose: hook.getPose() }
            })
            expect(after).not.toBeNull()
            expect(after!.pixel).not.toBeNull()
            expect(after!.pose!.x).toBe(applied.pose!.x)
            expect(after!.pose!.z).toBe(applied.pose!.z)
            const beforeWarm = before!.r - before!.g
            const afterWarm = after!.pixel!.r - after!.pixel!.g
            expect(afterWarm).toBeGreaterThan(beforeWarm + 0.04)
            expect(errors, errors.join('\n')).toEqual([])
        })
    })
}
