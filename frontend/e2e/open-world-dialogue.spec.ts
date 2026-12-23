import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

// Talk framing, offline lines, and a swing that stays on the person you face.

type NpcPin = {
    id: string
    name: string
    archetype: string
    mood: string
    x: number
    z: number
    health: number
    traits: string[]
    home: string
    relationships: { npcId: string, kind: string, strength: number }[]
    facing: number
}
type DialogueChoice = { label: string, kind: string }
type ScreenPoint = { x: number, y: number }
type SpeakerScreen = { npcId: string, name: string, head: ScreenPoint, feet: ScreenPoint } | null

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

async function npcs(page: Page): Promise<NpcPin[]> {
    return page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { npcs: () => NpcPin[] } }).__openWorld
        return hook == null ? [] : hook.npcs()
    })
}

async function talkTo(page: Page, id: string): Promise<void> {
    const name = await page.evaluate((npcId) => {
        const hook = (window as unknown as {
            __openWorld?: { npcs: () => NpcPin[], talkTo: (who: string) => boolean }
        }).__openWorld
        if (hook == null || hook.talkTo(npcId) !== true) return ''
        const found = hook.npcs().filter(npc => npc.id === npcId)[0]
        return found == null ? '' : found.name
    }, id)
    expect(name.length).toBeGreaterThan(0)
    await expect(page.locator('[data-dialogue-panel]')).toBeVisible({ timeout: 15000 })
}

async function assertFramingSettles(page: Page, npcId: string): Promise<void> {
    const opened = await page.evaluate((id) => {
        const canvas = document.querySelector('canvas')
        if (canvas instanceof HTMLCanvasElement) delete canvas.dataset.talkAt
        const hook = (window as unknown as { __openWorld?: { talkTo: (who: string) => boolean } }).__openWorld
        return hook != null && hook.talkTo(id)
    }, npcId)
    expect(opened).toBe(true)
    await expect.poll(async () => page.evaluate(() => {
        const canvas = document.querySelector('canvas')
        return canvas instanceof HTMLCanvasElement ? canvas.dataset.talkAt || '' : ''
    }), { timeout: 5000 }).not.toBe('')
    await page.waitForTimeout(500)
    await page.evaluate(() => new Promise<void>(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    }))
    const mid = await page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { speakerScreen: () => SpeakerScreen } }).__openWorld
        return hook == null || hook.speakerScreen == null ? null : hook.speakerScreen()
    })
    await page.waitForTimeout(800)
    const late = await page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { speakerScreen: () => SpeakerScreen } }).__openWorld
        return hook == null || hook.speakerScreen == null ? null : hook.speakerScreen()
    })
    expect(mid).not.toBeNull()
    expect(late).not.toBeNull()
    const box = page.viewportSize()
    const width = box == null ? 800 : box.width
    const height = box == null ? 600 : box.height
    const limitX = width * 0.03
    const limitY = height * 0.03
    expect(Math.abs(mid!.head.x - late!.head.x)).toBeLessThanOrEqual(limitX)
    expect(Math.abs(mid!.head.y - late!.head.y)).toBeLessThanOrEqual(limitY)
    expect(Math.abs(mid!.feet.x - late!.feet.x)).toBeLessThanOrEqual(limitX)
    expect(Math.abs(mid!.feet.y - late!.feet.y)).toBeLessThanOrEqual(limitY)
}

async function assertSpeakerAbovePanel(page: Page): Promise<void> {
    let last = ''
    try {
    await expect.poll(async () => {
        last = await page.evaluate(() => {
            const hook = (window as unknown as {
                __openWorld?: { speakerScreen: () => SpeakerScreen }
            }).__openWorld
            const panel = document.querySelector('[data-dialogue-panel]')
            if (hook == null || hook.speakerScreen == null || panel == null) return 'missing'
            const screen = hook.speakerScreen()
            if (screen == null) return 'no-screen'
            const top = panel.getBoundingClientRect().top
            const ok = screen.head.y < top - 4 && screen.feet.y < top - 4
            return JSON.stringify({ ok, head: screen.head, feet: screen.feet, top, height: window.innerHeight })
        })
        return last.indexOf('"ok":true') >= 0
    }, { timeout: 5000 }).toBe(true)
    } catch (err) {
        console.log('FRAME ' + last)
        throw err
    }
    const framed = await page.evaluate(() => {
        const hook = (window as unknown as {
            __openWorld?: { speakerScreen: () => SpeakerScreen }
        }).__openWorld
        const panel = document.querySelector('[data-dialogue-panel]')
        const screen = hook == null || hook.speakerScreen == null ? null : hook.speakerScreen()
        const box = panel == null ? null : panel.getBoundingClientRect()
        return { screen, top: box == null ? 0 : box.top, height: window.innerHeight }
    })
    expect(framed.screen).not.toBeNull()
    const headFrac = framed.screen!.head.y / framed.height
    expect(headFrac).toBeGreaterThan(0.12)
    expect(headFrac).toBeLessThan(0.4)
    expect(framed.screen!.head.y).toBeLessThan(framed.top - 4)
    expect(framed.screen!.feet.y).toBeLessThan(framed.top - 4)
}

async function assertChoices(page: Page): Promise<void> {
    const boxes = await page.locator('[data-dialogue-choice]').evaluateAll(els => els.map(el => {
        const r = el.getBoundingClientRect()
        return { height: r.height, width: r.width, right: r.right, kind: el.getAttribute('data-choice-kind') }
    }))
    expect(boxes.length).toBeGreaterThanOrEqual(3)
    expect(boxes.length).toBeLessThanOrEqual(4)
    const width = page.viewportSize()?.width ?? 0
    const gutter = width - 112
    for (const box of boxes) {
        expect(box.height).toBeGreaterThanOrEqual(44)
        expect(box.width).toBeGreaterThanOrEqual(44)
        expect(box.right).toBeLessThanOrEqual(gutter + 0.5)
    }
    const line = await page.locator('[data-dialogue-line]').innerText()
    expect(line.includes('{')).toBe(false)
    expect(line.toLowerCase().includes('at sun')).toBe(false)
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
    test.describe('dialogue at ' + size.name, () => {
        test.use(size.use)

        test('the speaker sits above the panel, and a swing does not hit Lina from beside Bram', async ({ page }) => {
            test.setTimeout(120_000)
            const errors = watchConsole(page)
            await openWorld(page)
            await paint(page)
            const cast = await npcs(page)
            const lina = cast.filter(npc => npc.id === 'npc-lina')[0]
            expect(lina).toBeTruthy()
            expect(lina.traits.length).toBeGreaterThanOrEqual(2)
            expect(lina.traits.length).toBeLessThanOrEqual(3)
            expect(lina.home.length).toBeGreaterThan(0)
            expect(lina.relationships.length).toBeGreaterThanOrEqual(1)
            await page.screenshot({ path: '/opt/cursor/artifacts/dialogue-lina-before-' + size.slug + '.png' })

            await assertFramingSettles(page, 'npc-lina')
            await assertSpeakerAbovePanel(page)
            await assertChoices(page)
            await expect(page.locator('[data-speaker="Lina"]')).toBeVisible()
            await paint(page)
            await page.screenshot({ path: '/opt/cursor/artifacts/dialogue-lina-after-' + size.slug + '.png' })
            await expect(page.locator('[data-dialogue-panel]')).toBeVisible()

            await page.evaluate(() => {
                const button = document.querySelector('[data-control="attack"]')
                if (button instanceof HTMLElement) {
                    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))
                }
            })
            await paint(page)
            await expect(page.locator('[data-game-hostile]')).toHaveAttribute('data-game-hostile', '0')
            await expect(page.locator('[data-dialogue-panel]')).toBeVisible()

            await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { dialogue: () => { choices: DialogueChoice[] } | null, choose: (index: number) => void }
                }).__openWorld
                if (hook == null || hook.dialogue == null) return
                const view = hook.dialogue()
                if (view == null) return
                hook.choose(view.choices.findIndex(choice => choice.kind === 'bye'))
            })
            await expect(page.locator('[data-dialogue-panel]')).toHaveCount(0)

            const before = (await npcs(page)).filter(npc => npc.id === 'npc-lina')[0]
            const framed = await page.evaluate(() => {
                const hook = (window as unknown as { __openWorld?: { frameTalk: (id: string) => boolean } }).__openWorld
                return hook != null && hook.frameTalk('npc-bram')
            })
            expect(framed).toBe(true)
            await paint(page)
            const layout = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { npcs: () => NpcPin[], pose?: () => { x: number, z: number, yaw: number } }
                }).__openWorld
                return {
                    people: hook == null ? [] : hook.npcs(),
                    pose: hook == null || hook.pose == null ? null : hook.pose(),
                }
            })
            const linaNow = layout.people.filter(npc => npc.id === 'npc-lina')[0]
            const linaDist = layout.pose == null || linaNow == null
                ? 0
                : Math.hypot(linaNow.x - layout.pose.x, linaNow.z - layout.pose.z)
            expect(linaDist).toBeGreaterThan(2.4)
            const bramPin = layout.people.filter(npc => npc.id === 'npc-bram')[0]
            await page.waitForTimeout(1200)
            const bramHeld = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { npcs: () => NpcPin[], pose?: () => { x: number, z: number } }
                }).__openWorld
                return {
                    people: hook == null ? [] : hook.npcs(),
                    pose: hook == null || hook.pose == null ? null : hook.pose(),
                }
            })
            const bramNow = bramHeld.people.filter(npc => npc.id === 'npc-bram')[0]
            expect(bramPin).toBeTruthy()
            expect(bramNow).toBeTruthy()
            expect(Math.hypot(bramNow.x - bramPin.x, bramNow.z - bramPin.z)).toBeLessThan(0.4)
            const bramDist = bramHeld.pose == null
                ? 99
                : Math.hypot(bramNow.x - bramHeld.pose.x, bramNow.z - bramHeld.pose.z)
            expect(bramDist).toBeLessThanOrEqual(2.3)
            expect(bramNow.mood === 'peaceful' || bramNow.mood === 'neutral').toBe(true)
            const toward = bramHeld.pose == null
                ? bramNow.facing
                : Math.atan2(bramHeld.pose.x - bramNow.x, bramHeld.pose.z - bramNow.z)
            const turn = Math.atan2(Math.sin(bramNow.facing - toward), Math.cos(bramNow.facing - toward))
            expect(Math.abs(turn)).toBeLessThan(0.45)
            await page.locator('[data-control="attack"]').click({ force: true })
            await paint(page)
            await paint(page)
            await paint(page)
            const after = (await npcs(page)).filter(npc => npc.id === 'npc-lina')[0]
            expect(after.health).toBe(before.health)
            expect(after.mood === 'peaceful' || after.mood === 'neutral').toBe(true)

            await page.locator('[data-control="world"]').click({ force: true })
            await expect(page.locator('[data-control="world-menu"]')).toBeVisible()
            await page.locator('input[aria-label="What world do you imagine?"]').fill('a misty fishing village')
            await page.locator('[data-control="imagine"]').click({ force: true })
            await expect.poll(async () => {
                const ready = await page.locator('canvas').getAttribute('data-ready')
                const people = await npcs(page)
                if (ready !== '1' || people.length === 0 || people[0].name === 'Lina') return ''
                return people[0].name
            }, { timeout: 20000 }).not.toBe('')
            const seeded = await npcs(page)
            expect(seeded[0].name).not.toBe('Lina')
            await page.screenshot({ path: '/opt/cursor/artifacts/dialogue-seed-before-' + size.slug + '.png' })
            await talkTo(page, seeded[0].id)
            await assertSpeakerAbovePanel(page)
            await assertChoices(page)
            await paint(page)
            await page.screenshot({ path: '/opt/cursor/artifacts/dialogue-seed-after-' + size.slug + '.png' })

            if (size.phone) {
                await page.evaluate(() => {
                    const hook = (window as unknown as {
                        __openWorld?: { dialogue: () => { choices: DialogueChoice[] } | null, choose: (index: number) => void }
                    }).__openWorld
                    if (hook == null || hook.dialogue == null) return
                    const view = hook.dialogue()
                    if (view == null) return
                    hook.choose(view.choices.findIndex(choice => choice.kind === 'bye'))
                })
                await expect(page.locator('[data-dialogue-panel]')).toHaveCount(0)
                const gemmed = await page.evaluate(() => {
                    const hook = (window as unknown as {
                        __openWorld?: { gems: () => { spawns: { id: string, alive: boolean }[] }, frameGem: (id: string) => boolean }
                    }).__openWorld
                    if (hook == null) return false
                    const gem = hook.gems().spawns.filter(item => item.alive)[0]
                    return gem != null && hook.frameGem(gem.id)
                })
                expect(gemmed).toBe(true)
                await paint(page)
                await page.screenshot({ path: '/opt/cursor/artifacts/village-gem-closeup-pixel7.png' })
                const pond = await page.evaluate(() => {
                    const hook = (window as unknown as {
                        __openWorld?: { frameLandmark: (id?: string) => boolean }
                    }).__openWorld
                    return hook != null && hook.frameLandmark()
                })
                expect(pond).toBe(true)
                await paint(page)
                await page.screenshot({ path: '/opt/cursor/artifacts/pond-joystick-pixel7.png' })
            }

            expect(errors).toEqual([])
        })
    })
}
