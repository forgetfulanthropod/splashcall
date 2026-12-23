import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'
import { generateWorld } from '../src/cards/open-world/worldgen'

mkdirSync('/opt/cursor/artifacts', { recursive: true })

const IDEA = 'a lantern meadow'

type Pose = { x: number, y: number, z: number, yaw: number, anim: number }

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

function layerFor(idea: string) {
    const world = generateWorld(idea)
    return {
        schemaVersion: 2,
        name: 'Lantern Meadow',
        palette: world.palette,
        npcs: (world.npcs || []).map((npc, index) => ({
            id: npc.id,
            name: index === 0 ? 'Liora' : npc.name,
            role: npc.role,
            tint: npc.look.tint,
            accessory: npc.look.accessory,
            lines: ['The lantern path is kind today.'],
            barks: ['Welcome, traveler.'],
        })),
        landmarks: (world.landmarks || []).map(mark => ({ id: mark.id, name: mark.name })),
        items: (world.itemDefs || []).slice(0, 4).map(item => ({ id: item.id, name: item.name })),
        quests: [],
    }
}

async function openWorld(page: Page, query: string): Promise<void> {
    await page.goto('/?owtest=1' + query)
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#OpenWorld').click({ force: true })
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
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
    await expect(page.locator('[data-control="imagine"]')).toBeEnabled({ timeout: 15_000 })
}

async function imagine(page: Page): Promise<void> {
    await openWorldMenu(page)
    await page.locator('[data-control="imagine"]').click({ force: true })
}

for (const size of viewports) {
    test.describe('open world AI at ' + size.name, () => {
        test.use(size.use)

        test('flag off or ai false makes zero POST calls', async ({ page }) => {
            test.setTimeout(90_000)
            const posts: string[] = []
            await page.route('**/api/imagine-world', async (route) => {
                if (route.request().method() === 'POST') posts.push(route.request().postData() || '')
                if (route.request().method() === 'GET') {
                    await route.fulfill({
                        status: 200,
                        contentType: 'application/json',
                        body: JSON.stringify({ ok: true, mock: false, model: 'grok-4.7', ai: false, art: false, schemaVersions: [1, 2] }),
                    })
                    return
                }
                await route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"no"}' })
            })
            await openWorld(page, '&ai=0')
            await setIdea(page, IDEA)
            await imagine(page)
            await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
            await page.waitForTimeout(800)
            expect(posts).toEqual([])

            posts.length = 0
            await openWorld(page, '&ai=1')
            await setIdea(page, IDEA)
            await imagine(page)
            await page.waitForTimeout(800)
            expect(posts).toEqual([])
        })

        test('fixture layer adds details without moving the player or quests', async ({ page }) => {
            test.setTimeout(120_000)
            const errors = watchConsole(page)
            const layer = layerFor(IDEA)
            await page.route('**/api/imagine-world', async (route) => {
                if (route.request().method() === 'GET') {
                    await route.fulfill({
                        status: 200,
                        contentType: 'application/json',
                        body: JSON.stringify({ ok: true, mock: false, model: 'grok-4.7', ai: true, art: false, schemaVersions: [1, 2] }),
                    })
                    return
                }
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        world: layer,
                        model: 'grok-4.7',
                        schemaVersion: 2,
                        cached: false,
                        mock: false,
                        art: null,
                    }),
                })
            })
            await page.route('**/api/world-talk', async (route) => {
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ npcId: 'npc', lines: ['Hello.'], mock: true, model: 'grok-4.7' }),
                })
            })
            await openWorld(page, '&ai=1')
            await setIdea(page, IDEA)
            await imagine(page)
            await expect(page.locator('[data-game-note]')).toContainText('Details added', { timeout: 20000 })
            await expect(page.locator('[data-game-note]')).toContainText('✨ Details added')
            const before = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: {
                        getPose: () => Pose | null
                        npcs: () => { id: string, name: string, x: number, z: number }[]
                        quests: () => { id: string, state: string, counters: unknown }[]
                    }
                }).__openWorld
                return hook == null ? null : { pose: hook.getPose(), npcs: hook.npcs(), quests: hook.quests() }
            })
            expect(before).not.toBeNull()
            expect(before!.npcs.some(npc => npc.name === 'Liora')).toBe(true)
            const pose = before!.pose
            const quests = JSON.stringify(before!.quests)
            await page.waitForTimeout(400)
            const after = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { getPose: () => Pose | null, quests: () => unknown }
                }).__openWorld
                return hook == null ? null : { pose: hook.getPose(), quests: hook.quests() }
            })
            expect(after!.pose).toEqual(pose)
            expect(JSON.stringify(after!.quests)).toBe(quests)
            await page.screenshot({ path: '/opt/cursor/artifacts/ai-details-' + size.slug + '.png' })
            expect(errors, errors.join('\n')).toEqual([])
        })

        test('second Imagine of the same idea hits the cache with zero network', async ({ page }) => {
            test.setTimeout(120_000)
            let calls = 0
            const layer = layerFor(IDEA)
            await page.route('**/api/imagine-world', async (route) => {
                calls += 1
                if (route.request().method() === 'GET') {
                    await route.fulfill({
                        status: 200,
                        contentType: 'application/json',
                        body: JSON.stringify({ ok: true, mock: false, model: 'grok-4.7', ai: true, art: false, schemaVersions: [1, 2] }),
                    })
                    return
                }
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify({ world: layer, model: 'grok-4.7', schemaVersion: 2, cached: false, mock: false, art: null }),
                })
            })
            await openWorld(page, '&ai=1')
            await setIdea(page, IDEA)
            await imagine(page)
            await expect(page.locator('[data-game-note]')).toContainText('Details added', { timeout: 20000 })
            const firstCalls = calls
            expect(firstCalls).toBeGreaterThan(0)
            await setIdea(page, IDEA)
            await imagine(page)
            await expect.poll(async () => page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { aiState: () => { source: string } } }).__openWorld
                return hook == null ? '' : hook.aiState().source
            })).toBe('ai-cached')
            expect(calls).toBe(firstCalls)
        })

        test('a 403 keeps the offline world and shows the notice once', async ({ page }) => {
            test.setTimeout(90_000)
            const body = JSON.stringify({ error: 'Your team has used all of its credits.' })
            await page.route('**/api/imagine-world', async (route) => {
                await route.fulfill({ status: 403, contentType: 'application/json', body })
            })
            await openWorld(page, '&ai=1')
            await setIdea(page, IDEA)
            await imagine(page)
            await expect(page.locator('[data-game-note]')).toContainText('credits', { timeout: 15000 })
            const notes = await page.locator('[data-game-note]').count()
            expect(notes).toBe(1)
            const expected = generateWorld(IDEA)
            await expect.poll(async () => page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { seed: () => number } }).__openWorld
                return hook == null ? 0 : hook.seed()
            })).toBe(expected.seed)
        })

        test('QuestTracker hides during dialogue and Save/Load keeps berries', async ({ page }) => {
            test.setTimeout(120_000)
            await page.route('**/api/imagine-world', async (route) => {
                await route.fulfill({
                    status: 403,
                    contentType: 'application/json',
                    body: JSON.stringify({ error: 'Your team has used all of its credits.' }),
                })
            })
            await openWorld(page, '')
            const opened = await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { talkTo: (who: string) => boolean } }).__openWorld
                return hook != null && hook.talkTo('npc-lina')
            })
            expect(opened).toBe(true)
            await expect(page.locator('[data-dialogue-panel]')).toBeVisible({ timeout: 15000 })
            await expect(page.locator('[data-quest-tracker]')).toHaveCount(0)
            const overlap = await page.evaluate(() => {
                const talk = document.querySelector('[data-dialogue-panel]')
                const tracker = document.querySelector('[data-quest-tracker]')
                const name = document.querySelector('[data-speaker]')
                if (!(talk instanceof HTMLElement)) return { hidden: false, nameClear: false }
                if (tracker != null) return { hidden: false, nameClear: false }
                const speaker = name instanceof HTMLElement ? name.getBoundingClientRect() : talk.getBoundingClientRect()
                return { hidden: true, nameClear: speaker.width > 0 }
            })
            expect(overlap.hidden).toBe(true)
            expect(overlap.nameClear).toBe(true)

            await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { dialogue: () => { choices: { kind: string }[] } | null, choose: (index: number) => void }
                }).__openWorld
                if (hook == null || hook.dialogue == null) return
                const view = hook.dialogue()
                if (view == null) return
                const bye = view.choices.findIndex(choice => choice.kind === 'bye')
                if (bye >= 0) hook.choose(bye)
            })
            await expect(page.locator('[data-dialogue-panel]')).toHaveCount(0)

            await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { talkTo: (who: string) => boolean, choose: (index: number) => void, dialogue: () => { choices: { label: string }[] } | null } }).__openWorld
                if (hook == null) return
                hook.talkTo('npc-lina')
            })
            await expect(page.locator('[data-dialogue-panel]')).toBeVisible({ timeout: 15000 })
            await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { dialogue: () => { choices: { label: string }[] } | null, choose: (index: number) => void }
                }).__openWorld
                const view = hook == null || hook.dialogue == null ? null : hook.dialogue()
                if (view == null || hook == null) return
                const index = view.choices.findIndex(choice => choice.label.indexOf('Berries for Bram') >= 0)
                if (index >= 0) hook.choose(index)
            })
            await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { dialogue: () => { choices: { kind: string }[] } | null, choose: (index: number) => void }
                }).__openWorld
                if (hook == null || hook.dialogue == null) return
                const view = hook.dialogue()
                if (view == null) return
                const bye = view.choices.findIndex(choice => choice.kind === 'bye')
                if (bye >= 0) hook.choose(bye)
            })

            async function takeBerry(): Promise<void> {
                const before = Number(await page.locator('[data-bag-count]').getAttribute('data-bag-count') || '0')
                await page.evaluate(() => {
                    const hook = (window as unknown as {
                        __openWorld?: { pickups: () => { id: string, item: string, alive: boolean }[], frameGem: (id: string) => boolean, interact: () => void }
                    }).__openWorld
                    if (hook == null) return
                    const berry = hook.pickups().find(item => item.item === 'berry' && item.alive)
                    if (berry != null) hook.frameGem(berry.id)
                })
                await expect(page.locator('[data-game-nearby]')).toContainText('Take ', { timeout: 10000 })
                await page.evaluate(() => {
                    const hook = (window as unknown as { __openWorld?: { interact: () => void } }).__openWorld
                    if (hook != null) hook.interact()
                })
                await expect.poll(async () => Number(await page.locator('[data-bag-count]').getAttribute('data-bag-count') || '0')).toBe(before + 1)
            }
            await takeBerry()
            await takeBerry()
            await expect(page.locator('[data-bag-count]')).toHaveAttribute('data-bag-count', '2')

            await openWorldMenu(page)
            await page.locator('[data-control="save"]').click({ force: true })
            await expect(page.locator('[data-game-toast]')).toContainText('Saved', { timeout: 10000 })
            await page.reload()
            await openWorld(page, '')
            await openWorldMenu(page)
            await page.locator('[data-control="saves"]').click({ force: true })
            await page.locator('[data-control="load-save"]').first().click({ force: true })
            await expect(page.locator('[data-bag-count]')).toHaveAttribute('data-bag-count', '2', { timeout: 15000 })
            const berries = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { quests: () => { id: string, counters: { [id: string]: { have: number, need: number } } }[] }
                }).__openWorld
                if (hook == null) return ''
                const row = hook.quests().filter(item => item.id === 'berries-for-bram')[0]
                if (row == null) return ''
                const keys = Object.keys(row.counters)
                const counter = row.counters['has-berries'] || (keys.length > 0 ? row.counters[keys[0]] : null)
                return counter == null ? '' : counter.have + '/' + counter.need
            })
            expect(berries).toBe('2/3')
        })
    })
}