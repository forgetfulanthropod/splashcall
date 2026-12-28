import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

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
    await page.goto('/?owtest=1')
    await page.getByRole('button', { name: 'Cards' }).click()
    const card = page.locator('#OpenWorld')
    await card.scrollIntoViewIfNeeded()
    await card.click()
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 30000 })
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
    test.describe('relations at ' + size.name, () => {
        test.use(size.use)

        test('a hit makes friends wary, a refusal, and a cartoon tumble', async ({ page }) => {
            test.setTimeout(120_000)
            const errors = watchConsole(page)
            await blockCreators(page)
            await openWorld(page)
            // "You struck first." is a notice that clears after NOTICE_MS (3 s). Record every notice
            // from before the hit so a slow SwiftShader frame on CI cannot let it expire unseen
            // between Playwright polls. The assertion still requires that exact text to have shown.
            await page.evaluate(() => {
                const host = window as unknown as { __qaNotices?: string[] }
                const seen: string[] = []
                host.__qaNotices = seen
                const record = (): void => {
                    const nodes = document.querySelectorAll('[data-game-notice]')
                    for (let i = 0; i < nodes.length; i++) {
                        const text = (nodes[i].textContent || '').trim()
                        if (text.length > 0 && seen.indexOf(text) < 0) seen.push(text)
                    }
                }
                record()
                new MutationObserver(record).observe(document.body, { childList: true, subtree: true, characterData: true })
            })
            const struck = await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { hit: (id: string) => boolean } }).__openWorld
                return hook != null && hook.hit('npc-bram')
            })
            expect(struck).toBe(true)
            // Status and notices reach the HUD on the render loop, which is slow under CI SwiftShader.
            const hudTimeout = process.env.CI ? 20_000 : 5_000
            await expect(page.locator('[data-game-hostile]')).toHaveAttribute('data-game-hostile', /[1-9]/, { timeout: hudTimeout })
            await expect.poll(async () => {
                const live = await page.locator('[data-game-notice]').allTextContents()
                const seen = await page.evaluate(() => (window as unknown as { __qaNotices?: string[] }).__qaNotices || [])
                return live.concat(seen).join('\n')
            }, { timeout: hudTimeout }).toContain('You struck first.')
            await page.screenshot({ path: '/opt/cursor/artifacts/relations-notice-' + size.slug + '.png' })
            await expect(page.locator('[data-npc-tag="npc-lina"]')).toHaveAttribute('data-disposition', 'wary', { timeout: hudTimeout })
            await page.screenshot({ path: '/opt/cursor/artifacts/relations-wary-' + size.slug + '.png' })

            const refused = await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { talkTo: (id: string) => boolean } }).__openWorld
                return hook != null && hook.talkTo('npc-lina')
            })
            expect(refused).toBe(true)
            await expect(page.locator('[data-dialogue-line]')).toContainText("I'd rather not talk right now.", { timeout: hudTimeout })
            await page.screenshot({ path: '/opt/cursor/artifacts/relations-refuse-' + size.slug + '.png' })

            const madeUp = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: {
                        advance: (seconds: number) => boolean
                        dialogue: () => { choices: { kind: string, label: string }[], line: string } | null
                        choose: (index: number) => void
                    }
                }).__openWorld
                if (hook == null) return 'no-hook'
                const advanced = hook.advance(600)
                if (advanced !== true) return 'advance:' + String(advanced)
                const view = hook.dialogue()
                if (view == null) return 'no-dialogue'
                const index = view.choices.findIndex(choice => choice.kind === 'apologize' || choice.label.indexOf('sorry') >= 0)
                if (index < 0) return 'choices:' + view.choices.map(choice => choice.kind + '/' + choice.label).join('|')
                hook.choose(index)
                return 'ok'
            })
            expect(madeUp).toBe('ok')
            await expect(page.locator('[data-dialogue-line]')).toContainText('Thank you', { timeout: hudTimeout })

            const tumbling = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: {
                        dialogue: () => { choices: { kind: string }[] } | null
                        choose: (index: number) => void
                        frameTalk: (id: string) => boolean
                        frameBody: (id: string) => boolean
                        hit: (id: string) => boolean
                        tumbling: () => string[]
                    }
                }).__openWorld
                if (hook == null || hook.dialogue == null) return false
                const view = hook.dialogue()
                if (view != null) {
                    const bye = view.choices.findIndex(choice => choice.kind === 'bye')
                    if (bye >= 0) hook.choose(bye)
                }
                if (hook.frameTalk('npc-bram') !== true) return false
                for (let i = 0; i < 6; i++) {
                    hook.hit('npc-bram')
                    if (hook.tumbling().indexOf('npc-bram') >= 0) {
                        hook.frameBody('npc-bram')
                        return true
                    }
                }
                return false
            })
            expect(tumbling).toBe(true)
            await expect(page.locator('[data-dialogue-panel]')).toHaveCount(0)
            await page.waitForTimeout(900)
            await page.screenshot({ path: '/opt/cursor/artifacts/relations-tumble-' + size.slug + '.png' })
            expect(errors, errors.join('\n')).toEqual([])
        })
    })
}
