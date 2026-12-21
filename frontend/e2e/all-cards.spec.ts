import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

// Opens every built-in card in the switcher and fails on any uncaught error,
// unexpected console.error, or "Card has crashed" boundary. Regression for the
// Dec 9 2026 "Live site is crashing on cards" report.

// Logged on every load when REACT_APP_BACKEND_URL is unset (CI and the web build).
const BENIGN = [/Peer signaling server is not configured/]

function pick(device: typeof devices['Pixel 7']) {
    return { viewport: device.viewport, userAgent: device.userAgent, isMobile: device.isMobile, hasTouch: device.hasTouch, deviceScaleFactor: device.deviceScaleFactor }
}

const sizes = [
    { name: 'Pixel 7', ...pick(devices['Pixel 7']) },
    { name: 'desktop 1280x800', viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false },
]

// A stored Maze setting with no drawer.avatarColors (older or corrupt localStorage).
// Maze's setSettings read s.drawer.avatarColors.value and threw, and the card
// ErrorBoundary never reset, so every card showed "Card has crashed".
const STALE_MAZE = `(() => {
    localStorage.setItem('settingsVersion', '3')
    localStorage.setItem('allSettings', JSON.stringify({ Maze: { id: 'Maze', version: 1, drawer: { difficulty: { type: 'Slider', range: [0, 11], value: 3 } } }, Tentacles: { id: 'Tentacles' } }))
    localStorage.setItem('settings', JSON.stringify({ id: 'Maze', version: 1 }))
})()`

function watch(page: Page): string[] {
    const errors: string[] = []
    page.on('pageerror', error => errors.push('pageerror: ' + (error.stack || error.message)))
    page.on('console', message => {
        if (message.type() !== 'error') return
        const text = message.text()
        if (BENIGN.some(pattern => pattern.test(text))) return
        if (/Failed to load resource/.test(text)) {
            // The browser logs this for any 4xx/5xx response. It is not a JS error.
            // Fluid loads LDR_LLL1_0.png, which is missing everywhere and falls
            // back to HTML on Vercel (200) or 404s from scripts/serve-static.js.
            return
        }
        errors.push('console.error: ' + text)
    })
    return errors
}

async function stubApis(page: Page): Promise<void> {
    // Never reach live or paid APIs from CI.
    await page.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"mock":true}' }))
}

async function openSwitcher(page: Page): Promise<void> {
    // Picking a card closes the drawer. Clicking a tile toggles it too, so only
    // click the Cards button when the tiles are actually hidden.
    const tile = page.locator('button[id]:has(img[width="60"])').first()
    if (await tile.isVisible()) return
    await page.locator('#DrawerButton').click({ force: true })
    await expect(tile).toBeVisible()
}

async function switcherCardIds(page: Page): Promise<string[]> {
    // Every built-in card tile is a button with an id and a 60px preview image.
    return page.evaluate(() => Array.from(document.querySelectorAll('button[id]'))
        .filter(button => button.querySelector('img[width="60"]') != null)
        .map(button => button.id))
}

async function openSaveControls(page: Page): Promise<void> {
    const save = page.locator('[data-control="save"]')
    if (await save.isVisible()) return
    await page.locator('[data-control="world"]').click({ force: true })
    await expect(save).toBeVisible({ timeout: 10000 })
}

async function openEveryCard(page: Page): Promise<void> {
    const errors = watch(page)
    await stubApis(page)
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Cards' })).toBeVisible()
    await openSwitcher(page)
    const ids = await switcherCardIds(page)
    expect(ids.length).toBeGreaterThanOrEqual(10)
    const failures: string[] = []
    for (const id of ids) {
        await openSwitcher(page)
        // force: Open World's 3D scene keeps the main thread busy, so Playwright's
        // actionability checks on desktop can take many seconds per click.
        await page.locator('#' + id).click({ force: true })
        await page.waitForTimeout(700)
        const crashed = await page.getByText('Card has crashed').count()
        const found = errors.splice(0)
        if (crashed > 0) found.unshift('"Card has crashed" boundary shown')
        if (found.length > 0) failures.push(id + ':\n  ' + found.join('\n  '))
    }
    expect(failures, failures.join('\n')).toEqual([])
}

test.describe.configure({ timeout: 120_000 })

for (const size of sizes) {
    test.describe('all cards at ' + size.name, () => {
        test.use(size.name === 'Pixel 7' ? { viewport: size.viewport, userAgent: size.userAgent, isMobile: size.isMobile, hasTouch: size.hasTouch, deviceScaleFactor: size.deviceScaleFactor } : { viewport: size.viewport })

        test('every card opens without errors (clean state)', async ({ page }) => {
            await openEveryCard(page)
        })

        test('every card opens with a stale stored Maze setting', async ({ page }) => {
            await page.addInitScript(STALE_MAZE)
            await openEveryCard(page)
        })

        test('Open World opens a saved v1 world without errors', async ({ page }) => {
            const errors = watch(page)
            await stubApis(page)
            await page.goto('/?owtest=1')
            await expect(page.getByRole('button', { name: 'Cards' })).toBeVisible()
            await openSwitcher(page)
            await page.locator('#OpenWorld').click({ force: true })
            await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
            await openSaveControls(page)
            await page.locator('[data-control="save"]').click({ force: true })
            await expect(page.locator('[data-game-toast]')).toContainText('Saved', { timeout: 10000 })
            await page.evaluate(async () => {
                const db: IDBDatabase = await new Promise((resolve, reject) => {
                    const request = indexedDB.open('splashcall-assets', 2)
                    request.onsuccess = () => resolve(request.result)
                    request.onerror = () => reject(request.error)
                })
                const saves: { id: string, specHash: string }[] = await new Promise((resolve, reject) => {
                    const tx = db.transaction('saves', 'readonly')
                    const req = tx.objectStore('saves').getAll()
                    req.onsuccess = () => resolve(req.result)
                    req.onerror = () => reject(req.error)
                })
                if (saves.length === 0) throw new Error('no save')
                const save = saves[0]
                const asset: { hash: string, data: string } = await new Promise((resolve, reject) => {
                    const tx = db.transaction('assets', 'readonly')
                    const req = tx.objectStore('assets').get(save.specHash)
                    req.onsuccess = () => resolve(req.result)
                    req.onerror = () => reject(req.error)
                })
                const spec = JSON.parse(asset.data)
                delete spec.npcs
                delete spec.gems
                delete spec.landmarks
                delete spec.quests
                delete spec.itemDefs
                delete spec.dressing
                asset.data = JSON.stringify(spec)
                await new Promise<void>((resolve, reject) => {
                    const tx = db.transaction('assets', 'readwrite')
                    tx.objectStore('assets').put(asset)
                    tx.oncomplete = () => resolve()
                    tx.onerror = () => reject(tx.error)
                })
                db.close()
            })
            const load = page.locator('[data-control="load-save"]').first()
            if (!(await load.isVisible())) {
                await openSaveControls(page)
                await page.locator('[data-control="saves"]').click({ force: true })
            }
            await load.click({ force: true })
            await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
            await expect(page.getByText('Card has crashed')).toHaveCount(0)
            expect(errors, errors.join('\n')).toEqual([])
        })
    })
}
