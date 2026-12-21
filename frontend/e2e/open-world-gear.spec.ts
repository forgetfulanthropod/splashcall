import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

mkdirSync('/opt/cursor/artifacts', { recursive: true })

type BagSnap = { stacks: { id: string, qty: number }[] }
type WalletSnap = { gems: number, lifetime: number }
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
    await page.goto('/?owtest=1')
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#OpenWorld').click({ force: true })
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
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
        const hook = (window as unknown as { __openWorld?: { bag: () => BagSnap } }).__openWorld
        if (hook == null) return 0
        return hook.bag().stacks.filter(stack => stack.id === want).reduce((sum, stack) => sum + stack.qty, 0)
    }, itemId)).toBeGreaterThan(0)
}

async function talkTo(page: Page, id: string): Promise<void> {
    const opened = await page.evaluate((npcId) => {
        const hook = (window as unknown as { __openWorld?: { talkTo: (who: string) => boolean } }).__openWorld
        return hook != null && hook.talkTo(npcId)
    }, id)
    expect(opened).toBe(true)
    await expect(page.locator('[data-dialogue-panel]')).toBeVisible({ timeout: 15000 })
}

async function chooseBuy(page: Page): Promise<void> {
    const index = await page.evaluate(() => {
        const hook = (window as unknown as {
            __openWorld?: { dialogue: () => { choices: DialogueChoice[] } | null }
        }).__openWorld
        const view = hook == null || hook.dialogue == null ? null : hook.dialogue()
        if (view == null) return -1
        return view.choices.findIndex(choice => choice.kind === 'buy')
    })
    expect(index).toBeGreaterThanOrEqual(0)
    await page.evaluate((choice) => {
        const hook = (window as unknown as { __openWorld?: { choose: (index: number) => void } }).__openWorld
        if (hook != null) hook.choose(choice)
    }, index)
}

async function wallet(page: Page): Promise<WalletSnap> {
    return page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { wallet: () => WalletSnap } }).__openWorld
        return hook == null ? { gems: 0, lifetime: 0 } : hook.wallet()
    })
}

async function collectGemsUntil(page: Page, need: number): Promise<void> {
    for (let n = 0; n < 16; n++) {
        const have = (await wallet(page)).gems
        if (have >= need) return
        const framed = await page.evaluate(() => {
            const hook = (window as unknown as {
                __openWorld?: { gems: () => { spawns: { id: string, alive: boolean }[] }, frameGem: (id: string) => boolean }
            }).__openWorld
            if (hook == null) return false
            const gem = hook.gems().spawns.filter(item => item.alive)[0]
            return gem != null && hook.frameGem(gem.id)
        })
        if (!framed) break
        await expect(page.locator('[data-game-nearby]')).toContainText('Take ', { timeout: 10000 })
        const before = (await wallet(page)).gems
        await page.evaluate(() => {
            const hook = (window as unknown as { __openWorld?: { interact: () => void } }).__openWorld
            if (hook != null) hook.interact()
        })
        await expect.poll(async () => (await wallet(page)).gems).toBeGreaterThan(before)
    }
    expect((await wallet(page)).gems).toBeGreaterThanOrEqual(need)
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
    test.describe('gear at ' + size.name, () => {
        test.use(size.use)

        test('leaf cap raises defense, bag and gear tabs render, and the trader spends gems', async ({ page }) => {
            test.setTimeout(120_000)
            const errors = watchConsole(page)
            await openWorld(page)
            const defenseBefore = Number(await page.locator('[data-game-defense]').getAttribute('data-game-defense') || '0')
            await takeItem(page, 'leaf-cap')
            if (size.phone) await page.locator('[data-control="bag"]').click({ force: true })
            else await page.keyboard.press('KeyI')
            await expect(page.locator('[data-control="bag-panel"]')).toBeVisible()
            await expect(page.locator('[data-bag-grid]')).toBeVisible()
            await page.screenshot({ path: '/opt/cursor/artifacts/bag-tab-' + size.slug + '.png' })
            await page.locator('[data-control="bag-panel"] [data-control="gear-tab"]').click({ force: true })
            await expect(page.locator('[data-control="bag-panel"] [data-paper-doll]')).toBeVisible()
            await page.locator('[data-control="bag-panel"] [data-item-id="leaf-cap"]').first().click({ force: true })
            await expect(page.locator('[data-control="bag-panel"] [data-compare-card]')).toBeVisible()
            await page.locator('[data-control="bag-panel"] [data-compare-card] [data-control="equip"]').click({ force: true })
            await expect(page.locator('[data-game-defense]')).toHaveAttribute('data-game-defense', String(defenseBefore + 3))
            await expect(page.locator('[data-gear-delta="defense"]')).toContainText('+3')
            const gutter = await page.evaluate(() => {
                const sheet = document.querySelector('[data-control="bag-panel"]')
                if (!(sheet instanceof HTMLElement)) return { right: 0, width: 0, touch: 0 }
                const box = sheet.getBoundingClientRect()
                const tab = sheet.querySelector('[data-control="gear-tab"]')
                const tabBox = tab instanceof HTMLElement ? tab.getBoundingClientRect() : { height: 0, width: 0 }
                return { right: box.right, width: window.innerWidth, touch: Math.min(tabBox.height, tabBox.width) }
            })
            expect(gutter.right).toBeLessThanOrEqual(gutter.width - 112 + 0.5)
            expect(gutter.touch).toBeGreaterThanOrEqual(44)
            await page.screenshot({ path: '/opt/cursor/artifacts/gear-tab-' + size.slug + '.png' })
            await page.locator('[data-control="bag-panel"] [data-control="bag-close"]').click({ force: true })

            await talkTo(page, 'npc-tess')
            const price = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { dialogue: () => { choices: { label: string, kind: string }[] } | null }
                }).__openWorld
                const view = hook == null || hook.dialogue == null ? null : hook.dialogue()
                if (view == null) return 0
                const buy = view.choices.filter(choice => choice.kind === 'buy')[0]
                if (buy == null) return 0
                const match = buy.label.match(/\((\d+)\)/)
                return match == null ? 0 : Number(match[1])
            })
            expect(price).toBeGreaterThan(0)
            const gemsBefore = (await wallet(page)).gems
            expect(gemsBefore).toBeLessThan(price)
            await chooseBuy(page)
            await expect(page.locator('[data-dialogue-line]')).toContainText('gems')
            expect((await wallet(page)).gems).toBe(gemsBefore)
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
            await collectGemsUntil(page, price)
            const ready = (await wallet(page)).gems
            await talkTo(page, 'npc-tess')
            await chooseBuy(page)
            await expect.poll(async () => (await wallet(page)).gems).toBe(ready - price)
            expect(errors, errors.join('\n')).toEqual([])
        })
    })
}
