import { mkdirSync } from 'fs'
import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

mkdirSync('/opt/cursor/artifacts', { recursive: true })

const pixel7 = devices['Pixel 7']

test.use({
    viewport: { width: 412, height: 915 },
    userAgent: pixel7.userAgent,
    isMobile: pixel7.isMobile,
    hasTouch: pixel7.hasTouch,
    deviceScaleFactor: pixel7.deviceScaleFactor,
})

async function stubApis(page: Page): Promise<void> {
    await page.route('**/api/**', route => route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'offline test' }),
    }))
    await page.route('**/api/imagine-world', route => route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Offline test mode (xAI blocked)' }),
    }))
    await page.route('**/worlds', route => {
        if (route.request().method() === 'GET') {
            return route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    worlds: [{ id: 'w-harbor', code: 'BEAH-002A', name: 'Harbor', biome: 'beach', players: 2, hostStatus: 'live' }],
                }),
            })
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 'w-harbor' }) })
    })
    await page.route('**/api/worlds', route => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
            worlds: [{ id: 'w-harbor', code: 'BEAH-002A', name: 'Harbor', biome: 'beach', players: 2, hostStatus: 'live' }],
        }),
    }))
}

async function openMeadow(page: Page): Promise<void> {
    await stubApis(page)
    await page.goto('/?owtest=1')
    await page.getByRole('button', { name: 'Cards' }).click()
    const card = page.locator('#OpenWorld')
    await card.click({ force: true })
    try {
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 15000 })
    } catch (err) {
        if (await card.isVisible()) await card.click({ force: true })
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
    }
}

async function cardsOverlap(page: Page): Promise<number> {
    return page.evaluate(() => {
        const cards = document.querySelector('a[aria-label="Cards"]')
        if (cards == null) return 0
        const c = cards.getBoundingClientRect()
        let px2 = 0
        const all = document.querySelectorAll('[data-game-ui], [data-combat-dock] button, [data-world-chat-toggle], [data-worlds-hub-toggle], [data-battle-action]')
        for (let i = 0; i < all.length; i++) {
            const el = all[i]
            const cs = getComputedStyle(el)
            if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0.01) continue
            const r = el.getBoundingClientRect()
            const ix = Math.max(0, Math.min(r.right, c.right) - Math.max(r.left, c.left))
            const iy = Math.max(0, Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top))
            px2 += ix * iy
        }
        return Math.round(px2)
    })
}

test('Pixel 7 combat HUD is a compact dock and Worlds Hub covers create, share, browse, meet, WDL, and host migration', async ({ page }) => {
    test.setTimeout(90_000)
    await openMeadow(page)

    await page.locator('[data-world-menu-toggle]').click({ force: true })
    await expect(page.locator('[data-world-chat-toggle]')).toBeVisible()
    const chatBox = await page.locator('[data-world-chat-toggle]').boundingBox()
    expect(chatBox, 'Chat toggle box').not.toBeNull()
    expect(chatBox!.height).toBeGreaterThanOrEqual(44)
    await page.locator('[data-world-menu-toggle]').click({ force: true })

    await page.evaluate(() => {
        const w = window as unknown as {
            __openWorld?: { getWildFoes?: () => { id: string }[] }
            __openWorldBattle?: { engage?: (id?: string) => unknown }
        }
        const foes = w.__openWorld != null && typeof w.__openWorld.getWildFoes === 'function' ? w.__openWorld.getWildFoes() : []
        w.__openWorldBattle?.engage?.(foes[0] == null ? undefined : foes[0].id)
    })
    await expect(page.locator('[data-battle-overlay]')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('[data-combat-dock]')).toBeVisible()
    await expect(page.locator('[data-combat-dock] button')).toHaveCount(4)
    await expect(page.locator('[data-objective-cue], [data-combat-cue]').first()).toBeVisible()
    await expect(page.locator('[data-combat-cue]')).toContainText(/Your turn|Strike or cast|Enemy turn/)
    await expect(page.locator('[data-abilities-bar]')).toHaveCount(0)
    await expect(page.locator('[data-game-nearby]')).toHaveCount(0)
    await expect(page.locator('[data-world-chat-toggle], [data-world-chat]')).toHaveCount(0)
    const spell = page.locator('[data-aidyn-spell="fireball"]')
    await expect(spell).toBeHidden()
    await page.locator('[data-combat-spell]').click({ force: true })
    await expect(spell).toBeVisible()
    await page.locator('[data-combat-spell]').click({ force: true })
    expect(await cardsOverlap(page), 'Games switcher stays clear in combat').toBe(0)
    await page.screenshot({ path: '/opt/cursor/artifacts/combat-hud-pixel7.png' })

    await page.evaluate(() => {
        const battle = (window as unknown as { __openWorldBattle?: { action?: (name: string) => unknown } }).__openWorldBattle
        battle?.action?.('flee')
    })
    await expect(page.locator('[data-battle-overlay]')).toHaveCount(0, { timeout: 8000 })

    await page.locator('[data-world-menu-toggle]').click({ force: true })
    await page.locator('[data-world-chat-toggle]').click({ force: true })
    await expect(page.locator('[data-world-chat]')).toBeVisible()
    await page.locator('[data-world-emote="wave"]').click({ force: true })
    await expect(page.locator('[data-world-chat-feed]')).toContainText(/wave|Wave/)
    await page.locator('[data-world-chat-toggle]').click({ force: true })
    await page.locator('[data-world-menu-toggle]').click({ force: true })

    await page.locator('[data-world-menu-toggle]').click({ force: true })
    await expect(page.locator('[data-worlds-hub-toggle]')).toBeVisible()
    const worldsBtn = await page.locator('[data-worlds-hub-toggle]').boundingBox()
    expect(worldsBtn!.height).toBeGreaterThanOrEqual(44)
    await page.locator('[data-worlds-hub-toggle]').click({ force: true })
    await expect(page.locator('[data-worlds-hub]')).toBeVisible()
    await page.screenshot({ path: '/opt/cursor/artifacts/worlds-hub-pixel7.png' })

    await page.locator('[data-worlds-name]').fill('Harbor')
    await page.locator('[data-worlds-biome="beach"]').click({ force: true })
    await page.locator('[data-worlds-create-play]').click({ force: true })
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })

    await page.locator('[data-world-menu-toggle]').click({ force: true })
    await page.locator('[data-worlds-hub-toggle]').click({ force: true })
    await page.locator('[data-worlds-tab="share"]').click({ force: true })
    await expect(page.locator('[data-worlds-share-url]')).toContainText('world=')
    await expect(page.locator('[data-worlds-share-code]')).toContainText(/[A-Z]{4}-[0-9A-F]{4}/)

    await page.locator('[data-worlds-tab="browse"]').click({ force: true })
    await expect(page.locator('[data-worlds-online="w-harbor"], [data-worlds-offline-note]').first()).toBeVisible()
    await expect(page.locator('[data-worlds-join-code]')).toBeVisible()

    await page.locator('[data-worlds-tab="wdl"]').click({ force: true })
    await expect(page.locator('[data-wdl-editor]')).toBeVisible()
    await expect(page.locator('[data-wdl-status]')).toBeVisible()
    await page.locator('[data-wdl-apply]').click({ force: true })

    await page.locator('[data-worlds-tab="assets"]').click({ force: true })
    await expect(page.locator('[data-worlds-asset-input]')).toBeVisible()
    await expect(page.locator('[data-worlds-generate-asset]')).toBeVisible()

    await page.locator('[data-worlds-tab="meet"]').click({ force: true })
    await page.locator('[data-worlds-emote="Wave"]').click({ force: true })
    await page.locator('[data-worlds-hub-close]').click({ force: true })

    await page.evaluate(() => {
        const net = (window as unknown as { __openWorldNet?: { simulateRemotePlayer?: (p: unknown) => void, simulateHostDisconnect?: () => void } }).__openWorldNet
        net?.simulateRemotePlayer?.({ id: 'peer-z', name: 'Zed', x: 2, z: 1, yaw: 0, emote: 'wave', emoteAt: Date.now(), chat: 'Wave' })
        net?.simulateHostDisconnect?.()
    })
    await expect(page.locator('[data-host-migration-prompt]')).toBeVisible({ timeout: 8000 })
    await expect(page.locator('[data-host-migration-accept]')).toBeVisible()
    await expect(page.locator('[data-host-migration-decline]')).toBeVisible()
    const accept = await page.locator('[data-host-migration-accept]').boundingBox()
    expect(accept!.height).toBeGreaterThanOrEqual(44)
    await page.screenshot({ path: '/opt/cursor/artifacts/host-migration-pixel7.png' })
    await page.locator('[data-host-migration-decline]').click({ force: true })
})
