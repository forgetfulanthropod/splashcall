import { expect, test, Page } from '@playwright/test'

// See docs/maze-slider-width-spec.md. The track must stay wide enough to drag
// on desktop (where it previously collapsed to ~2px) and on phones.
const MIN_SLIDER_WIDTH = 120
const SWITCHER_RIGHT_GUTTER = 120

const viewports = [
    { name: 'desktop 1280x800', width: 1280, height: 800, isMobile: false },
    { name: 'desktop 1920x1080', width: 1920, height: 1080, isMobile: false },
    { name: 'phone 390x844', width: 390, height: 844, isMobile: true },
]

async function openMazeDifficultySlider(page: Page) {
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#Maze').click()
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(page.getByText('easy', { exact: true })).toBeVisible()
    return page.locator('[data-reach-slider-input]')
}

for (const viewport of viewports) {
    test.describe(viewport.name, () => {
        test.use({
            viewport: { width: viewport.width, height: viewport.height },
            isMobile: viewport.isMobile,
            hasTouch: viewport.isMobile,
        })

        test('Maze difficulty slider is at least 120px wide', async ({ page }) => {
            const slider = await openMazeDifficultySlider(page)
            const box = await slider.boundingBox()
            expect(box, 'the difficulty slider should be in the layout').not.toBeNull()
            expect(box!.width).toBeGreaterThanOrEqual(MIN_SLIDER_WIDTH)

            const switcher = await page.locator('#DrawerButton').boundingBox()
            expect(switcher, 'the card switcher should be visible').not.toBeNull()
            expect(switcher!.x + switcher!.width).toBeGreaterThan(viewport.width - SWITCHER_RIGHT_GUTTER)
        })
    })
}
