import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

// Offline talk. The creator routes stay blocked. Lina opens a real panel.

type NpcPin = { id: string, name: string, archetype: string, mood: string, x: number, z: number }
type DialogueChoice = { label: string, kind: string }
type DialogueView = { npcId: string, line: string, choices: DialogueChoice[] } | null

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

async function paint(page: Page): Promise<void> {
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
    test.describe('dialogue at ' + size.name, () => {
        test.use(size.use)

        test('talking to Lina opens a panel, Attack does nothing, and Bye closes it', async ({ page }) => {
            test.setTimeout(90_000)
            const errors = watchConsole(page)
            await openWorld(page)
            await paint(page)
            await page.screenshot({ path: '/opt/cursor/artifacts/dialogue-meadow-before-' + size.slug + '.png' })

            await expect.poll(() => page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { npcs?: () => NpcPin[] }
                }).__openWorld
                return hook != null && hook.npcs != null && hook.npcs().length > 0
            }), { timeout: 15000 }).toBe(true)

            const talked = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { npcs: () => NpcPin[], talkTo: (id: string) => boolean }
                }).__openWorld
                if (hook == null) return ''
                const first = hook.npcs()[0]
                if (first == null || hook.talkTo(first.id) !== true) return ''
                return first.name
            })
            expect(talked).toBe('Lina')
            await expect(page.locator('[data-dialogue-panel]')).toBeVisible({ timeout: 15000 })
            await expect(page.locator('[data-speaker="Lina"]')).toBeVisible()
            const line = await page.locator('[data-dialogue-line]').innerText()
            expect(line.length).toBeGreaterThan(0)
            expect(line.includes('{')).toBe(false)

            const boxes = await page.locator('[data-dialogue-choice]').evaluateAll((els) => els.map(el => {
                const r = el.getBoundingClientRect()
                return { height: r.height, right: r.right, kind: el.getAttribute('data-choice-kind') }
            }))
            expect(boxes.length).toBeGreaterThanOrEqual(3)
            expect(boxes.length).toBeLessThanOrEqual(4)
            const width = page.viewportSize()?.width ?? 0
            const gutter = width - 112
            const asks = boxes.filter(box => box.kind !== 'bye')
            expect(asks.length).toBeGreaterThanOrEqual(2)
            expect(asks.length).toBeLessThanOrEqual(3)
            expect(boxes[boxes.length - 1].kind).toBe('bye')
            for (const box of boxes) {
                expect(box.height).toBeGreaterThanOrEqual(44)
                expect(box.right).toBeLessThanOrEqual(gutter + 0.5)
            }
            await paint(page)
            await page.screenshot({ path: '/opt/cursor/artifacts/dialogue-meadow-after-' + size.slug + '.png' })

            await page.locator('[data-control="attack"]').click({ force: true })
            await paint(page)
            await expect(page.locator('[data-game-hostile]')).toHaveAttribute('data-game-hostile', '0')
            await expect(page.locator('[data-dialogue-panel]')).toBeVisible()

            await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { dialogue: () => DialogueView, choose: (index: number) => void }
                }).__openWorld
                if (hook == null || hook.dialogue == null) return
                const view = hook.dialogue()
                if (view == null) return
                const index = view.choices.findIndex(choice => choice.kind === 'bye')
                hook.choose(index)
            })
            await expect(page.locator('[data-dialogue-panel]')).toHaveCount(0)
            expect(errors).toEqual([])
        })
    })
}
