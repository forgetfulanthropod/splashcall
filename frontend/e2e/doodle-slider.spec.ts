import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

// Doodle brush-size slider must stay clear of Undo/Redo and the tool buttons
// while the tool picker is open, and must not cover Games or Mic/Sound/Reload.

const pixel7 = devices['Pixel 7']

type Box = { x: number, y: number, width: number, height: number }

function overlapArea(a: Box | null, b: Box | null): number {
    if (a == null || b == null) return Number.POSITIVE_INFINITY
    const x = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
    const y = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
    return x * y
}

async function closeDrawerIfOpen(page: Page): Promise<void> {
    const tile = page.locator('#Doodle')
    if (await tile.isVisible()) {
        await page.locator('#DrawerButton').click({ force: true })
        await expect(tile).toBeHidden()
    }
}

async function openDoodle(page: Page): Promise<void> {
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Cards' })).toBeVisible()
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#Doodle').click()
    await closeDrawerIfOpen(page)
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible()
    await expect(page.locator('canvas')).toBeVisible()
}

async function openToolPicker(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Tools' }).click()
    await expect(page.locator('[data-doodle-slider]')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Brush' })).toBeVisible()
}

async function boxesFor(page: Page): Promise<Record<string, Box | null>> {
    return page.evaluate(() => {
        function box(el: Element | null): Box | null {
            if (el == null) return null
            const r = el.getBoundingClientRect()
            return { x: r.x, y: r.y, width: r.width, height: r.height }
        }
        const slider = document.querySelector('[data-doodle-slider]')
        const handle = document.querySelector('[data-reach-slider-handle]')
        return {
            slider: box(slider),
            handle: box(handle),
            undo: box(document.querySelector('button[aria-label="Undo"]')),
            redo: box(document.querySelector('button[aria-label="Redo"]')),
            tools: box(document.querySelector('button[aria-label="Tools"]')),
            brush: box(document.querySelector('[data-doodle-tool="brush"]')),
            eraser: box(document.querySelector('[data-doodle-tool="eraser"]')),
            bucket: box(document.querySelector('[data-doodle-tool="bucket"]')),
            games: box(document.querySelector('#DrawerButton')),
            gamesLabel: box(document.querySelector('[data-chrome="cards-label"]')),
            mic: box(document.querySelector('#MuteButton')),
            sound: box(document.querySelector('#VolumeControl')),
            reload: box(document.querySelector('#Reload')),
        }
    })
}

function assertClear(layout: Record<string, Box | null>, label: string): void {
    const sliderParts = [layout.slider, layout.handle]
    const others = [
        ['undo', layout.undo],
        ['redo', layout.redo],
        ['tools', layout.tools],
        ['brush', layout.brush],
        ['eraser', layout.eraser],
        ['bucket', layout.bucket],
        ['games', layout.games],
        ['gamesLabel', layout.gamesLabel],
        ['mic', layout.mic],
        ['sound', layout.sound],
        ['reload', layout.reload],
    ] as const
    for (const slider of sliderParts) {
        expect(slider, label + ' slider is laid out').not.toBeNull()
        for (const [name, other] of others) {
            expect(other, label + ' ' + name + ' is laid out').not.toBeNull()
            expect(overlapArea(slider, other), label + ' slider overlaps ' + name).toBe(0)
        }
    }
    expect(overlapArea(layout.undo, layout.redo), label + ' Undo overlaps Redo').toBe(0)
    expect(overlapArea(layout.undo, layout.brush), label + ' Undo overlaps Brush').toBe(0)
    expect(overlapArea(layout.redo, layout.tools), label + ' Redo overlaps Tools').toBe(0)
}

async function paintedPixels(page: Page): Promise<number> {
    return page.evaluate(() => {
        const canvas = document.querySelector('canvas') as HTMLCanvasElement | null
        if (canvas == null) return 0
        const ctx = canvas.getContext('2d')
        if (ctx == null) return 0
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
        let painted = 0
        for (let i = 0; i < data.length; i += 16) {
            if (data[i] < 230 || data[i + 1] < 230 || data[i + 2] < 230) painted += 1
        }
        return painted
    })
}

async function drawStroke(page: Page): Promise<void> {
    const canvas = page.locator('canvas')
    const box = await canvas.boundingBox()
    expect(box, 'Doodle canvas').not.toBeNull()
    const start = { x: box!.x + box!.width * 0.28, y: box!.y + box!.height * 0.32 }
    const end = { x: box!.x + box!.width * 0.52, y: box!.y + box!.height * 0.46 }
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 8 })
    await page.mouse.up()
}

async function dragBrushSlider(page: Page): Promise<void> {
    const slider = page.locator('[data-doodle-slider] [data-reach-slider-input]')
    const box = await slider.boundingBox()
    expect(box, 'brush-size slider').not.toBeNull()
    const x = box!.x + box!.width / 2
    const fromY = box!.y + box!.height * 0.82
    const toY = box!.y + box!.height * 0.22
    await page.mouse.move(x, fromY)
    await page.mouse.down()
    await page.mouse.move(x, toY, { steps: 10 })
    await page.mouse.up()
}

const viewports = [
    {
        name: 'Pixel 7 412x915',
        screenshot: '/opt/cursor/artifacts/doodle-slider-pixel7.png',
        use: {
            viewport: { width: 412, height: 915 },
            userAgent: pixel7.userAgent,
            isMobile: pixel7.isMobile,
            hasTouch: pixel7.hasTouch,
            deviceScaleFactor: pixel7.deviceScaleFactor,
        },
    },
    {
        name: 'desktop 1280x800',
        screenshot: '/opt/cursor/artifacts/doodle-slider-desktop.png',
        use: {
            viewport: { width: 1280, height: 800 },
            isMobile: false,
            hasTouch: false,
        },
    },
]

for (const viewport of viewports) {
    test.describe(viewport.name, () => {
        test.use(viewport.use)

        test.describe.configure({ timeout: 60_000 })

        test('brush-size slider stays clear of Undo/Redo and still draws', async ({ page }) => {
            await openDoodle(page)
            await openToolPicker(page)

            const before = await boxesFor(page)
            assertClear(before, viewport.name)

            const valueBefore = await page.locator('[data-reach-slider-handle]').getAttribute('aria-valuenow')
            await dragBrushSlider(page)
            await expect(page.locator('[data-doodle-slider]')).toBeVisible()
            const valueAfter = await page.locator('[data-reach-slider-handle]').getAttribute('aria-valuenow')
            expect(Number(valueAfter), 'dragging the slider changes brush size').toBeGreaterThan(Number(valueBefore))
            await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
            await expect(page.getByRole('button', { name: 'Redo' })).toBeDisabled()

            const afterDrag = await boxesFor(page)
            assertClear(afterDrag, viewport.name + ' after slider drag')

            await page.screenshot({ path: viewport.screenshot, fullPage: true })

            const blank = await paintedPixels(page)
            await drawStroke(page)
            await expect.poll(() => paintedPixels(page)).toBeGreaterThan(blank + 8)
            await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled()

            await page.getByRole('button', { name: 'Undo' }).click()
            await expect.poll(() => paintedPixels(page)).toBeLessThanOrEqual(blank + 2)
            await expect(page.getByRole('button', { name: 'Redo' })).toBeEnabled()

            await page.getByRole('button', { name: 'Redo' }).click()
            await expect.poll(() => paintedPixels(page)).toBeGreaterThan(blank + 8)

            await openToolPicker(page)
            await page.getByRole('button', { name: 'Bucket' }).click()
            await expect(page.locator('[data-doodle-slider]')).toHaveCount(0)
            const canvas = page.locator('canvas')
            const canvasBox = await canvas.boundingBox()
            expect(canvasBox).not.toBeNull()
            await page.mouse.click(canvasBox!.x + canvasBox!.width * 0.2, canvasBox!.y + canvasBox!.height * 0.2)
            await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled()
        })
    })
}
