import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

// A tap on the meadow used to swing, even while the prompt said "Take".
// The gem stayed in the world and the count stayed at 0.

type Gem = { id: string, item: string, alive: boolean, visible: boolean }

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
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#OpenWorld').click({ force: true })
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
}

async function livingGems(page: Page): Promise<Gem[]> {
    return page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { livingGems: () => Gem[] } }).__openWorld
        return hook == null ? [] : hook.livingGems()
    })
}

const STEP_MS = 15_000

async function nearbySaysTake(page: Page): Promise<boolean> {
    const text = await page.locator('[data-game-nearby]').textContent()
    return text != null && text.trim().indexOf('Take ') === 0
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
    { name: 'Pixel 7', use: phoneUse(devices['Pixel 7']) },
    {
        name: 'desktop 1280x800',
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
    test.describe('gem pickup at ' + size.name, () => {
        test.use(size.use)

        test('tapping the world next to a gem collects it', async ({ page }) => {
            test.setTimeout(90_000)
            const errors = watchConsole(page)
            await openWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', '0', { timeout: STEP_MS })

            const target = await page.evaluate(() => {
                const hook = (window as unknown as {
                    __openWorld?: { livingGems: () => Gem[], frameGem: (id?: string) => boolean }
                }).__openWorld
                if (hook == null) return null
                const gems = hook.livingGems()
                const berry = gems.find(gem => gem.item === 'berry' && gem.alive)
                if (berry == null || !hook.frameGem(berry.id)) return null
                return berry.id
            })
            expect(target).toBeTruthy()
            await expect.poll(() => nearbySaysTake(page), { timeout: STEP_MS }).toBe(true)

            await tapWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', '1', { timeout: STEP_MS })
            await expect.poll(async () => {
                const gems = await livingGems(page)
                const gem = gems.find(item => item.id === target)
                return gem != null && gem.alive === false && gem.visible === false
            }, { timeout: STEP_MS }).toBe(true)

            const stillThere = (await livingGems(page)).filter(gem => gem.alive)
            expect(stillThere.some(gem => gem.id === target)).toBe(false)
            expect(errors).toEqual([])
        })
    })
}
