import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

mkdirSync('/opt/cursor/artifacts', { recursive: true })

type QuestRow = { id: string, title: string, state: string, counters: { [id: string]: { have: number, need: number, done: boolean } } }
type DialogueChoice = { label: string, kind: string }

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
    await page.addInitScript(() => {
        window.localStorage.setItem('ow-onboarding-v1', 'done')
    })
    await page.goto('/?owtest=1')
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#OpenWorld').click({ force: true })
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
}

async function talkTo(page: Page, id: string): Promise<void> {
    const opened = await page.evaluate((npcId) => {
        const hook = (window as unknown as { __openWorld?: { talkTo: (who: string) => boolean } }).__openWorld
        return hook != null && hook.talkTo(npcId)
    }, id)
    expect(opened).toBe(true)
    await expect(page.locator('[data-dialogue-panel]')).toBeVisible({ timeout: 15000 })
}

async function chooseLabel(page: Page, needle: string): Promise<void> {
    const index = await page.evaluate((text) => {
        const hook = (window as unknown as {
            __openWorld?: { dialogue: () => { choices: DialogueChoice[] } | null }
        }).__openWorld
        const view = hook == null || hook.dialogue == null ? null : hook.dialogue()
        if (view == null) return -1
        return view.choices.findIndex(choice => choice.label.indexOf(text) >= 0)
    }, needle)
    expect(index).toBeGreaterThanOrEqual(0)
    await page.evaluate((choice) => {
        const hook = (window as unknown as { __openWorld?: { choose: (index: number) => void } }).__openWorld
        if (hook != null) hook.choose(choice)
    }, index)
}

async function closeTalk(page: Page): Promise<void> {
    await page.evaluate(() => {
        const hook = (window as unknown as {
            __openWorld?: { dialogue: () => { choices: DialogueChoice[] } | null, choose: (index: number) => void }
        }).__openWorld
        if (hook == null || hook.dialogue == null) return
        const view = hook.dialogue()
        if (view == null) return
        const bye = view.choices.findIndex(choice => choice.kind === 'bye')
        if (bye >= 0) hook.choose(bye)
    })
    await expect(page.locator('[data-dialogue-panel]')).toHaveCount(0)
}

async function takeBerry(page: Page): Promise<void> {
    const id = await page.evaluate(() => {
        const hook = (window as unknown as {
            __openWorld?: { pickups: () => { id: string, item: string, alive: boolean }[], frameGem: (id: string) => boolean }
        }).__openWorld
        if (hook == null) return ''
        const berry = hook.pickups().find(item => item.item === 'berry' && item.alive)
        if (berry == null || !hook.frameGem(berry.id)) return ''
        return berry.id
    })
    expect(id.charAt(0)).toBe('p')
    await expect(page.locator('[data-game-nearby]')).toContainText('Take ', { timeout: 10000 })
    const before = Number(await page.locator('[data-bag-count]').getAttribute('data-bag-count') || '0')
    await page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { interact: () => void } }).__openWorld
        if (hook != null) hook.interact()
    })
    await expect.poll(async () => Number(await page.locator('[data-bag-count]').getAttribute('data-bag-count') || '0')).toBe(before + 1)
}

async function quests(page: Page): Promise<QuestRow[]> {
    return page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { quests: () => QuestRow[] } }).__openWorld
        return hook == null ? [] : hook.quests()
    })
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
    test.describe('quests at ' + size.name, () => {
        test.use(size.use)

        test('Lina offers berries, the tracker counts them, and Bram takes the gift', async ({ page }) => {
            test.setTimeout(120_000)
            const errors = watchConsole(page)
            await openWorld(page)
            const seeded = await quests(page)
            expect(seeded.length).toBeGreaterThanOrEqual(3)
            expect(seeded.length).toBeLessThanOrEqual(5)
            expect(seeded.some(row => row.title === 'Hello, Meadow')).toBe(true)
            expect(seeded.some(row => row.title === 'Berries for Bram')).toBe(true)

            await talkTo(page, 'npc-lina')
            await chooseLabel(page, 'Berries for Bram')
            await expect(page.locator('[data-game-toast]')).toContainText('Quest added · Berries for Bram')
            await closeTalk(page)

            await takeBerry(page)
            await takeBerry(page)
            await expect(page.locator('[data-quest-tracker]')).toContainText('2/3')
            await expect(page.locator('[data-quest-tracker]')).toContainText(' m')
            await page.screenshot({ path: '/opt/cursor/artifacts/quest-tracker-' + size.slug + '.png' })

            await takeBerry(page)
            await talkTo(page, 'npc-bram')
            await chooseLabel(page, 'Give')
            await expect.poll(async () => {
                const rows = await quests(page)
                const berries = rows.filter(row => row.id === 'berries-for-bram')[0]
                return berries == null ? '' : berries.state
            }).toBe('completed')
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', '5')
            await expect(page.locator('[data-wallet]')).toContainText('5')
            await closeTalk(page)

            await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { openJournal: (tab?: string) => void } }).__openWorld
                if (hook != null) hook.openJournal('done')
            })
            if (!size.phone) {
                await page.evaluate(() => {
                    const hook = (window as unknown as { __openWorld?: { openJournal: (tab?: string) => void } }).__openWorld
                    if (hook != null) hook.openJournal('quests')
                })
            }
            await expect(page.locator('[data-quest-log]')).toBeVisible()
            if (size.phone) await expect(page.locator('[data-quest-log]')).toContainText('Done 1')
            else await expect(page.locator('[data-quest-log]')).toContainText('Berries for Bram')
            const gutter = await page.evaluate(() => {
                const sheet = document.querySelector('[data-quest-log]')
                if (!(sheet instanceof HTMLElement)) return { right: 0, width: 0, touch: 0 }
                const box = sheet.getBoundingClientRect()
                const close = sheet.querySelector('[data-control="quest-log-close"]')
                const closeBox = close instanceof HTMLElement ? close.getBoundingClientRect() : { height: 0, width: 0 }
                return { right: box.right, width: window.innerWidth, touch: Math.min(closeBox.height, closeBox.width) }
            })
            expect(gutter.right).toBeLessThanOrEqual(gutter.width - 112 + 0.5)
            expect(gutter.touch).toBeGreaterThanOrEqual(44)
            await page.screenshot({ path: '/opt/cursor/artifacts/quest-log-' + size.slug + '.png' })

            await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { openJournal: (tab?: string) => void } }).__openWorld
                if (hook != null) hook.openJournal('active')
            })
            await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { openJournal: (tab?: string) => void } }).__openWorld
                if (hook != null) hook.openJournal('active')
            })
            await page.locator('[data-control="quest-log-close"]').click({ force: true })
            await expect(page.locator('[data-quest-log]')).toHaveCount(0)

            await talkTo(page, 'npc-lina')
            await chooseLabel(page, 'Hello, Meadow')
            await closeTalk(page)
            const gemBefore = await page.locator('[data-gem-count]').getAttribute('data-gem-count')
            const gemmed = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { gems: () => { spawns: { id: string, alive: boolean }[] }, frameGem: (id: string) => boolean }
                }).__openWorld
                if (hook == null) return false
                const gem = hook.gems().spawns.filter(item => item.alive)[0]
                return gem != null && hook.frameGem(gem.id)
            })
            expect(gemmed).toBe(true)
            await expect(page.locator('[data-game-nearby]')).toContainText('Take ', { timeout: 10000 })
            await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { interact: () => void } }).__openWorld
                if (hook != null) hook.interact()
            })
            await expect(page.locator('[data-gem-count]')).not.toHaveAttribute('data-gem-count', gemBefore || '0')
            const bagBeforeGear = Number(await page.locator('[data-bag-count]').getAttribute('data-bag-count') || '0')
            const geared = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { pickups: () => { id: string, item: string, alive: boolean }[], frameGem: (id: string) => boolean }
                }).__openWorld
                if (hook == null) return false
                const blade = hook.pickups().find(item => item.item === 'meadow-blade' && item.alive)
                    || hook.pickups().find(item => item.item === 'leaf-cap' && item.alive)
                return blade != null && hook.frameGem(blade.id)
            })
            expect(geared).toBe(true)
            await expect(page.locator('[data-game-nearby]')).toContainText(/Take (Meadow blade|Leaf cap)/, { timeout: 10000 })
            await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { interact: () => void } }).__openWorld
                if (hook != null) hook.interact()
            })
            await expect.poll(async () => Number(await page.locator('[data-bag-count]').getAttribute('data-bag-count') || '0')).toBeGreaterThan(bagBeforeGear)
            if (size.phone) await page.locator('[data-control="bag"]').click({ force: true })
            else await page.keyboard.press('KeyI')
            await expect(page.locator('[data-control="bag-panel"]')).toBeVisible()
            await page.locator('[data-control="equip"]').first().click({ force: true })
            await talkTo(page, 'npc-lina')
            const hello = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { dialogue: () => { choices: DialogueChoice[] } | null }
                }).__openWorld
                const view = hook == null || hook.dialogue == null ? null : hook.dialogue()
                return view == null ? [] : view.choices.map(choice => choice.label)
            })
            const hand = hello.findIndex(label => label.indexOf('Hand in') >= 0)
            if (hand >= 0) {
                await page.evaluate((index) => {
                    const hook = (window as unknown as { __openWorld?: { choose: (index: number) => void } }).__openWorld
                    if (hook != null) hook.choose(index)
                }, hand)
            }
            await expect.poll(async () => {
                const rows = await quests(page)
                const row = rows.filter(item => item.id === 'hello-meadow')[0]
                return row == null ? '' : row.state
            }).toBe('completed')
            expect(errors, errors.join('\n')).toEqual([])
        })
    })
}
