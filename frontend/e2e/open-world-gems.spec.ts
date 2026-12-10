import { devices, expect, test, Page } from '@playwright/test'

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

async function tapWorld(page: Page): Promise<void> {
    const canvas = page.locator('canvas')
    const box = await canvas.boundingBox()
    if (box == null) throw new Error('canvas has no box')
    await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.42)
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
            test.setTimeout(45_000)
            const errors = watchConsole(page)
            await openWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', '0')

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
            await expect(page.locator('[data-game-nearby]')).toContainText('Take', { timeout: 5000 })

            await tapWorld(page)
            await expect(page.locator('[data-gem-count]')).toHaveAttribute('data-gem-count', '1', { timeout: 8000 })
            await expect.poll(async () => {
                const gems = await livingGems(page)
                const gem = gems.find(item => item.id === target)
                return gem != null && gem.alive === false && gem.visible === false
            }, { timeout: 8000 }).toBe(true)

            const stillThere = (await livingGems(page)).filter(gem => gem.alive)
            expect(stillThere.some(gem => gem.id === target)).toBe(false)
            expect(errors).toEqual([])
        })
    })
}
