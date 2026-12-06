import { expect, test, Page } from '@playwright/test'

function watchConsole(page: Page): string[] {
    const errors: string[] = []
    page.on('pageerror', error => errors.push('pageerror: ' + error.message))
    page.on('console', message => {
        if (message.type() !== 'error') return
        errors.push('console.error: ' + message.text())
    })
    return errors
}

async function openCard(page: Page, id: string): Promise<void> {
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#' + id).click()
    await expect(page.getByText('Card has crashed')).toHaveCount(0)
}

test('the app loads on a phone without console errors', async ({ page }) => {
    const errors = watchConsole(page)
    await page.goto('/')
    await expect(page.locator('#root')).not.toBeEmpty()
    await expect(page.getByRole('button', { name: 'Cards' })).toBeVisible()
    await page.waitForTimeout(1000)
    expect(errors).toEqual([])
})

test('Voice Looper renders its transport and a first track', async ({ page }) => {
    const errors = watchConsole(page)
    await page.goto('/')
    await openCard(page, 'VoiceLooper')
    await expect(page.locator('#VoiceLooperPlay')).toBeVisible()
    await expect(page.locator('#VoiceLooperStop')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Record / }).first()).toBeVisible()
    expect(errors).toEqual([])
})

test('Open World renders', async ({ page }) => {
    const errors = watchConsole(page)
    await page.goto('/')
    await openCard(page, 'OpenWorld')
    await expect(page.getByRole('button', { name: 'Jump' })).toBeVisible()
    expect(errors).toEqual([])
})
