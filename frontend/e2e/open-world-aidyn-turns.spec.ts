import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'
import fs from 'fs'
import path from 'path'

// Aidyn turn-based combat: enemies never strike on the player's turn or after
// Victory, the turn strip uses friendly names, Victory stays readable, and the
// production bundle still contains the wired vfx.ts pylon / spell methods.

const pixel7 = devices['Pixel 7']

test.use({
    viewport: { width: 412, height: 915 },
    userAgent: pixel7.userAgent,
    isMobile: pixel7.isMobile,
    hasTouch: pixel7.hasTouch,
    deviceScaleFactor: pixel7.deviceScaleFactor,
})

async function openMeadow(page: Page): Promise<void> {
    await page.route('**/api/**', route => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'offline test' }) }))
    await page.goto('/?owtest=1')
    await page.getByRole('button', { name: 'Cards' }).click()
    const card = page.locator('#OpenWorld')
    await card.scrollIntoViewIfNeeded()
    await card.click({ force: true })
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
}

async function engageFirstFoe(page: Page): Promise<void> {
    await page.evaluate(() => {
        const w = window as unknown as {
            __openWorld?: { getWildFoes?: () => { id: string }[] }
            __openWorldBattle?: { engage?: (id?: string) => unknown }
        }
        const foes = w.__openWorld != null && typeof w.__openWorld.getWildFoes === 'function' ? w.__openWorld.getWildFoes() : []
        if (w.__openWorldBattle != null && typeof w.__openWorldBattle.engage === 'function') {
            w.__openWorldBattle.engage(foes[0] == null ? undefined : foes[0].id)
        }
    })
    await expect(page.locator('[data-battle-overlay]')).toBeVisible({ timeout: 10000 })
}

test('enemies deal 0 damage on player-turn and after Victory, with friendly names and a Continue button', async ({ page }) => {
    test.setTimeout(60_000)
    await openMeadow(page)
    await engageFirstFoe(page)

    const order = page.locator('[data-aidyn-turn-order]')
    await expect(order).toBeVisible()
    const orderText = (await order.innerText()).trim()
    expect(orderText, 'turn order uses You').toMatch(/You/)
    expect(orderText, 'turn order never shows raw foe ids').not.toMatch(/foe-/)
    expect(orderText, 'turn order names the foe').toMatch(/Moss Slime|Ruin Construct|Training Golem|Foe/)

    await expect(page.locator('canvas[data-ready="1"]')).toHaveAttribute('data-aidyn-pylons', '1')

    const hpStart = await page.evaluate(() => (window as unknown as { __openWorldBattle: { battle: () => { playerHp: number, mode: string } } }).__openWorldBattle.battle())
    expect(hpStart.mode).toBe('player-turn')
    await page.waitForTimeout(2200)
    const hpWait = await page.evaluate(() => (window as unknown as { __openWorldBattle: { battle: () => { playerHp: number, mode: string } } }).__openWorldBattle.battle())
    expect(hpWait.mode).toBe('player-turn')
    expect(hpWait.playerHp, 'no real-time damage during player-turn').toBe(hpStart.playerHp)

    await page.evaluate(() => {
        const battle = (window as unknown as { __openWorldBattle: { triggerVictory: () => unknown } }).__openWorldBattle
        battle.triggerVictory()
    })
    const card = page.locator('[data-victory-card]')
    await expect(card).toBeVisible({ timeout: 8000 })
    await expect(page.locator('[data-damage-pop]')).toHaveCount(0)
    const overlayText = await page.locator('[data-battle-overlay]').innerText()
    expect(overlayText).not.toMatch(/KNOCKOUT|KNOCKED OUT|NICE!/)
    const cont = page.locator('[data-victory-continue], [data-control="victory-continue"]')
    await expect(cont).toBeVisible()
    const box = await cont.boundingBox()
    expect(box, 'Continue button box').not.toBeNull()
    expect(box!.height, 'Continue is 44 px tappable').toBeGreaterThanOrEqual(44)

    const hpVictory = await page.evaluate(() => (window as unknown as { __openWorldBattle: { battle: () => { playerHp: number } } }).__openWorldBattle.battle().playerHp)
    await page.waitForTimeout(2200)
    const hpStill = await page.evaluate(() => (window as unknown as { __openWorldBattle: { battle: () => { playerHp: number, mode: string } } }).__openWorldBattle.battle())
    expect(hpStill.mode).toBe('victory')
    expect(hpStill.playerHp, 'no damage while Victory is open').toBe(hpVictory)

    await cont.click({ force: true })
    await expect(card).toHaveCount(0)
    await page.waitForTimeout(2200)
    const after = await page.evaluate(() => {
        const battle = (window as unknown as { __openWorldBattle: { battle: () => { playerHp: number, mode: string } } }).__openWorldBattle.battle()
        const foes = (window as unknown as { __openWorld: { getWildFoes: () => { defeated: boolean, state: string }[] } }).__openWorld.getWildFoes()
        return { battle, foe: foes[0] }
    })
    expect(after.battle.mode).toBe('idle')
    expect(after.foe.defeated, 'knocked-down foe stays defeated after Continue').toBe(true)
    await expect(page.locator('[data-battle-overlay]')).toHaveCount(0)
    await page.waitForTimeout(1500)
    const quiet = await page.evaluate(() => {
        const battle = (window as unknown as { __openWorldBattle: { battle: () => { mode: string } } }).__openWorldBattle.battle()
        const foes = (window as unknown as { __openWorld: { getWildFoes: () => { defeated: boolean }[] } }).__openWorld.getWildFoes()
        return { mode: battle.mode, defeated: foes[0] != null && foes[0].defeated }
    })
    expect(quiet.mode, 'no immediate re-engage after Continue').toBe('idle')
    expect(quiet.defeated, 'foe stays down after Continue').toBe(true)
})

test('production bundle keeps Aidyn vfx pylon and spell methods', async () => {
    const buildDir = path.join(__dirname, '..', 'build')
    const files = fs.readdirSync(buildDir).filter(name => name.endsWith('.js'))
    expect(files.length).toBeGreaterThan(0)
    const bundle = files.map(name => fs.readFileSync(path.join(buildDir, name), 'utf8')).join('\n')
    for (const token of ['ow-vfx', 'setMovementPylons', 'triggerFireball', 'triggerLightning', 'triggerHeal']) {
        expect(bundle.indexOf(token) >= 0, 'bundle missing ' + token).toBe(true)
    }
    const world = fs.readFileSync(path.join(__dirname, '..', 'src/cards/open-world/world.ts'), 'utf8')
    expect(world).toContain('setMovementPylons')
    expect(world).toContain('setTacticalCues')
    expect(world).toContain('setMeleeRangeFlash')
})
