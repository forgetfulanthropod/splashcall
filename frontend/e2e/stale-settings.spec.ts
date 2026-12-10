import { Page } from '@playwright/test'
import { expect, test } from './test-base'

// Visible built-in cards. Voice is hidden in the switcher, so this is the 14 a saved session can open.
const CARD_IDS = [
    'Tentacles',
    'FallingSand',
    'Doodle',
    'FluidSimulation',
    'Snowflake',
    'Maze',
    'PhotoStack',
    'FlatWaves',
    'Chess',
    'Checkers',
    'BouncyBalls',
    'OpenWorld',
    'CardCreator',
    'VoiceLooper',
]

function seedStaleSettings(): void {
    localStorage.setItem('settingsVersion', '3')
    localStorage.setItem('myName', JSON.stringify('Charlie'))
    localStorage.setItem('settings', JSON.stringify({ id: 'Maze', version: 1 }))
    localStorage.setItem('allSettings', JSON.stringify({
        Maze: {
            id: 'Maze',
            version: 1,
            drawer: { difficulty: { type: 'Slider', range: [0, 11], value: 3 } },
        },
        Tentacles: { id: 'Tentacles' },
    }))
}

async function assertCardAlive(page: Page, id: string): Promise<void> {
    await expect(page.getByText('Card has crashed'), id).toHaveCount(0)
    await expect(page.getByText('Card manager has crashed'), id).toHaveCount(0)
}

test('stale saved settings do not crash any card', async ({ page }) => {
    test.setTimeout(120_000)
    await page.addInitScript(seedStaleSettings)
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Cards' })).toBeVisible()
    await page.waitForTimeout(500)
    await assertCardAlive(page, 'initial Maze')

    for (const id of CARD_IDS) {
        await page.getByRole('button', { name: 'Cards' }).click()
        const tile = page.locator('#' + id)
        await tile.scrollIntoViewIfNeeded()
        await tile.click()
        await page.waitForTimeout(400)
        await assertCardAlive(page, id)
    }
})
