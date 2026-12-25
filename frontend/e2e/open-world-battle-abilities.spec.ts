import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

// Forward-compatible guards for the Zelda battle screen and the four special abilities
// (Designer ZELDA-UPGRADE-SPEC.md sections 4-6, gate G6).
//
// Hook / selector contract confirmed by splash2 for Pass 5A / 6A:
//   window.__openWorld: getWildFoes(), setBattleFocus(id|null), interactWildFoe(id, opts?),
//     triggerAbilityFx('gale'|'spin'|'aegis'|'pulse'), hitNearby(...), scanPulse(radius)
//   window.__openWorldBattle: { abilities(), cast(id), battle(), engage(target), action(name),
//     simulateTelegraph(), triggerVictory() }
//   DOM: [data-battle-overlay], [data-battle-mode], [data-battle-target], [data-battle-enemy-name],
//     [data-battle-enemy-hp], [data-battle-action="strike|guard|dodge|flee"], [data-victory-card],
//     [data-abilities-bar], [data-ability="gale|spin|aegis|pulse"] (data-ability-cd, data-ability-ready),
//     [data-pulse-ping], [data-aegis-active]
//
// On main 7e49445 none of these exist, so every test here skips with "Pending Pass 6A battle/ability
// hooks" and CI stays green. Each test activates by itself as soon as its hook or DOM lands.

export const ABILITIES = [
    { id: 'gale', name: 'Gale Lift', key: '1', cooldownS: 8, staminaPct: 20 },
    { id: 'spin', name: 'Spin Slash', key: '2', cooldownS: 6, staminaPct: 25 },
    { id: 'aegis', name: 'Aegis Ward', key: '3', cooldownS: 12, staminaPct: 0 },
    { id: 'pulse', name: 'Spirit Pulse', key: '4', cooldownS: 10, staminaPct: 0 },
] as const

const PENDING = 'Pending Pass 6A battle/ability hooks'
const GORE = /\b(blood|bloody|gore|gory|corpse|dismember\w*|wound\w*)\b/i

function phoneUse(device: typeof devices['Pixel 7']) {
    return {
        viewport: { width: 412, height: 915 },
        userAgent: device.userAgent,
        isMobile: device.isMobile,
        hasTouch: device.hasTouch,
        deviceScaleFactor: device.deviceScaleFactor,
    }
}

const viewports = [
    { name: 'Pixel 7', slug: 'pixel7', use: phoneUse(devices['Pixel 7']) },
    {
        name: 'desktop 1280x800',
        slug: 'desktop',
        use: {
            viewport: { width: 1280, height: 800 },
            isMobile: false,
            hasTouch: false,
            deviceScaleFactor: 1,
            userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
    },
]

type Availability = { battleHook: boolean, battleDom: boolean, abilityDom: boolean, abilityHook: boolean, wildFoes: boolean }

async function availability(page: Page): Promise<Availability> {
    return page.evaluate(() => {
        const w = window as unknown as { __openWorld?: Record<string, unknown>, __openWorldBattle?: Record<string, unknown> }
        const battle = w.__openWorldBattle
        const ow = w.__openWorld || {}
        return {
            battleHook: battle != null && typeof battle.engage === 'function',
            battleDom: document.querySelector('[data-battle-overlay], [data-battle-action]') != null,
            abilityDom: document.querySelector('[data-abilities-bar], [data-ability]') != null,
            abilityHook: (battle != null && typeof battle.cast === 'function') || typeof ow.triggerAbilityFx === 'function',
            wildFoes: typeof ow.getWildFoes === 'function',
        }
    })
}

function watchErrors(page: Page): string[] {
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

async function openMeadow(page: Page): Promise<void> {
    await page.route('**/api/**', route => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'offline test' }) }))
    const offline = (route: { fulfill: (o: { status: number, contentType: string, body: string }) => Promise<void> }) => route.fulfill({
        status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Offline test mode (xAI blocked)' }),
    })
    await page.route('**/api/imagine-world', offline)
    await page.route('**/api/world-talk', offline)
    await page.goto('/?owtest=1')
    await page.getByRole('button', { name: 'Cards' }).click()
    const card = page.locator('#OpenWorld')
    await card.scrollIntoViewIfNeeded()
    await card.click({ force: true })
    const canvas = page.locator('canvas[data-ready="1"]')
    try {
        await expect(canvas).toBeVisible({ timeout: 15000 })
    } catch (e) {
        // The card switcher can swallow the first pick while it is still animating open.
        if (await card.isVisible()) await card.click({ force: true })
        await expect(canvas).toBeVisible({ timeout: 20000 })
    }
}

// Area (px2) of visible Open World / battle UI that intersects the Cards switcher.
async function cardsOverlap(page: Page): Promise<{ found: boolean, px2: number, hits: string[] }> {
    return page.evaluate(() => {
        const cards = document.querySelector('a[aria-label="Cards"]')
        if (cards == null) return { found: false, px2: 0, hits: [] }
        const c = cards.getBoundingClientRect()
        let px2 = 0
        const hits: string[] = []
        const all = document.querySelectorAll('[data-game-ui], [data-battle-overlay] button, [data-battle-action], [data-ability], [data-abilities-bar]')
        for (let i = 0; i < all.length; i++) {
            const el = all[i]
            if (el === cards || cards.contains(el) || el.contains(cards)) continue
            const cs = getComputedStyle(el)
            if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0.01) continue
            if (el.getAttribute('aria-hidden') === 'true') continue
            const r = el.getBoundingClientRect()
            if (r.width < 2 || r.height < 2) continue
            const ix = Math.max(0, Math.min(r.right, c.right) - Math.max(r.left, c.left))
            const iy = Math.max(0, Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top))
            if (ix * iy > 0) {
                px2 += ix * iy
                hits.push((el.getAttribute('data-battle-action') || el.getAttribute('data-ability') || el.getAttribute('data-control') || el.tagName) + ' ' + Math.round(ix * iy))
            }
        }
        return { found: c.width > 0, px2: Math.round(px2), hits }
    })
}

async function engageBattle(page: Page): Promise<string> {
    return page.evaluate(() => {
        const w = window as unknown as {
            __openWorld?: { getWildFoes?: () => { id: string }[], interactWildFoe?: (id: string) => unknown, setBattleFocus?: (id: string | null) => unknown }
            __openWorldBattle?: { engage?: (target: unknown) => unknown }
        }
        const foes = w.__openWorld != null && typeof w.__openWorld.getWildFoes === 'function' ? w.__openWorld.getWildFoes() : []
        const foe = foes.length > 0 ? foes[0] : null
        if (w.__openWorldBattle != null && typeof w.__openWorldBattle.engage === 'function') {
            w.__openWorldBattle.engage(foe == null ? undefined : foe.id)
            return 'battle.engage'
        }
        if (foe != null && w.__openWorld != null && typeof w.__openWorld.interactWildFoe === 'function') {
            w.__openWorld.interactWildFoe(foe.id)
            return 'interactWildFoe'
        }
        if (foe != null && w.__openWorld != null && typeof w.__openWorld.setBattleFocus === 'function') {
            w.__openWorld.setBattleFocus(foe.id)
            return 'setBattleFocus'
        }
        return 'dom-only'
    })
}

async function battleAction(page: Page, name: string): Promise<void> {
    const button = page.locator('[data-battle-action="' + name + '"]')
    if (await button.count() > 0 && await button.first().isVisible()) {
        await button.first().click({ force: true })
        return
    }
    await page.evaluate((action) => {
        const b = (window as unknown as { __openWorldBattle?: { action?: (n: string) => unknown } }).__openWorldBattle
        if (b != null && typeof b.action === 'function') b.action(action)
    }, name)
}

for (const size of viewports) {
    test.describe('Open World battle and abilities at ' + size.name, () => {
        test.use(size.use)

        test('battle screen: lock-on, Strike/Guard/Dodge/Flee, Victory, E-rated, Cards switcher clear', async ({ page }) => {
            test.setTimeout(60_000)
            const errors = watchErrors(page)
            await openMeadow(page)
            const avail = await availability(page)
            test.skip(!(avail.battleHook || avail.battleDom), PENDING)

            const how = await engageBattle(page)
            const overlay = page.locator('[data-battle-overlay]')
            await expect(overlay, 'battle overlay after ' + how).toBeVisible({ timeout: 10000 })
            await expect(page.locator('[data-battle-target], [data-battle-enemy-name]').first(), 'lock-on target / enemy name').toBeVisible({ timeout: 10000 })
            for (const action of ['attack', 'item', 'guard', 'flee']) {
                await expect(page.locator('[data-battle-action="' + action + '"]'), 'battle control ' + action).toHaveCount(1)
            }
            await expect(page.locator('[data-aidyn-radar]'), 'Aidyn combat radar').toBeVisible()
            await expect(page.locator('[data-aidyn-hp-end]'), 'END hp segment').toBeVisible()
            await expect(page.locator('[data-aidyn-hp-sta]'), 'STA hp segment').toBeVisible()
            await expect(page.locator('[data-aidyn-hp-lvl]'), 'LVL hp segment').toBeVisible()
            await expect(page.locator('[data-aidyn-spell]'), 'Aidyn spell buttons').toHaveCount(7)
            await expect(page.locator('[data-battle-overlay][data-aidyn-target-mode]'), 'targeting mode').toHaveCount(1)
            await expect(page.locator('[data-aidyn-target-id]').first(), 'selected target').toBeVisible()
            await expect(page.locator('[data-battle-action="ranged"]'), 'ranged bow toggle').toHaveCount(1)

            // E-rating: no gore wording in the battle UI and no red-splatter markers.
            const overlayText = (await overlay.innerText().catch(() => '')) || ''
            expect(overlayText, 'battle overlay text is E-rated').not.toMatch(GORE)
            await expect(page.locator('[data-gore], [data-blood], .blood, .gore'), 'no blood/gore markers').toHaveCount(0)

            const locked = await cardsOverlap(page)
            expect(locked.found, 'Cards switcher present in battle').toBe(true)
            expect(locked.px2, 'Cards overlap px2 in battle: ' + locked.hits.join(', ')).toBe(0)

            await battleAction(page, 'guard')
            await battleAction(page, 'item')
            await battleAction(page, 'attack')
            const afterStrike = await cardsOverlap(page)
            expect(afterStrike.px2, 'Cards overlap px2 after Strike: ' + afterStrike.hits.join(', ')).toBe(0)

            // Victory: force it through the test hook when available, else keep striking.
            const forced = await page.evaluate(() => {
                const b = (window as unknown as { __openWorldBattle?: { triggerVictory?: () => unknown } }).__openWorldBattle
                if (b != null && typeof b.triggerVictory === 'function') { b.triggerVictory(); return true }
                return false
            })
            if (!forced) {
                for (let i = 0; i < 12 && await page.locator('[data-victory-card], [data-battle-mode="victory"]').count() === 0; i++) {
                    await battleAction(page, 'attack')
                    await page.waitForTimeout(250)
                }
            }
            await expect(page.locator('[data-victory-card], [data-battle-mode="victory"]').first(), 'victory state').toBeVisible({ timeout: 10000 })
            await expect(page.locator('[data-aidyn-xp-train]'), 'XP training controls').toBeVisible()
            const victoryText = (await page.locator('[data-victory-card]').allInnerTexts()).join(' ')
            expect(victoryText, 'victory card is E-rated').not.toMatch(GORE)

            // Flee leaves battle (fresh engage first if victory already closed it).
            if (await overlay.isVisible()) {
                const flee = page.locator('[data-battle-action="flee"]')
                if (await flee.count() > 0 && await flee.first().isVisible()) await flee.first().click({ force: true })
            }
            test.info().annotations.push({ type: 'battle-' + size.slug, description: 'engaged via ' + how + ', Cards overlap ' + locked.px2 + ' px2' })
            expect(errors, errors.join('\n')).toEqual([])
        })

        test('four special abilities fire with cooldowns, in and out of combat', async ({ page }) => {
            test.setTimeout(60_000)
            const errors = watchErrors(page)
            await openMeadow(page)
            const avail = await availability(page)
            test.skip(!(avail.abilityDom || avail.abilityHook), PENDING)

            // Outside combat: every ability pip is present in the open world.
            if (avail.abilityDom) {
                await expect(page.locator('[data-abilities-bar]'), 'abilities bar in the open world').toBeVisible({ timeout: 10000 })
                for (const ability of ABILITIES) {
                    await expect(page.locator('[data-ability="' + ability.id + '"]'), ability.name + ' pip').toHaveCount(1)
                }
                const idleCards = await cardsOverlap(page)
                expect(idleCards.px2, 'Cards overlap px2 with ability pips: ' + idleCards.hits.join(', ')).toBe(0)
            }

            const results: string[] = []
            for (const ability of ABILITIES) {
                const pip = page.locator('[data-ability="' + ability.id + '"]')
                if (avail.abilityDom && await pip.count() > 0) {
                    // Dispatch on the pip itself: a forced tap/click lands on whatever is painted on top
                    // (on Pixel 7 the call chrome sits over the bottom-left dock area).
                    await pip.first().dispatchEvent('pointerdown')
                    await pip.first().dispatchEvent('click')
                } else {
                    await page.evaluate((id) => {
                        const w = window as unknown as { __openWorld?: { triggerAbilityFx?: (id: string) => unknown }, __openWorldBattle?: { cast?: (id: string) => unknown } }
                        if (w.__openWorldBattle != null && typeof w.__openWorldBattle.cast === 'function') w.__openWorldBattle.cast(id)
                        else if (w.__openWorld != null && typeof w.__openWorld.triggerAbilityFx === 'function') w.__openWorld.triggerAbilityFx(id)
                    }, ability.id)
                }
                await page.waitForTimeout(200)
                let state = ''
                if (avail.abilityDom && await pip.count() > 0) {
                    const ready = await pip.first().getAttribute('data-ability-ready')
                    const cd = await pip.first().getAttribute('data-ability-cd')
                    state = 'ready=' + ready + ' cd=' + cd
                    expect(ready === '0' || ready === 'false' || (cd != null && parseFloat(cd) > 0),
                        ability.name + ' enters cooldown after use (' + state + ')').toBe(true)
                }
                if (ability.id === 'aegis' && await page.locator('[data-aegis-active]').count() > 0) {
                    await expect(page.locator('[data-aegis-active]').first(), 'Aegis Ward dome active').toBeVisible({ timeout: 3000 })
                    state += ' aegis-active'
                }
                if (ability.id === 'pulse' && await page.locator('[data-pulse-ping]').count() > 0) {
                    await expect(page.locator('[data-pulse-ping]').first(), 'Spirit Pulse ping').toBeVisible({ timeout: 3000 })
                    state += ' pulse-ping'
                }
                if (ability.id === 'gale') {
                    const gliding = await page.evaluate(() => {
                        const g = (window as unknown as { __openWorld?: { gliding?: () => boolean } }).__openWorld
                        return g != null && typeof g.gliding === 'function' ? g.gliding() : null
                    })
                    state += ' gliding=' + gliding
                }
                results.push(ability.name + ' (' + state.trim() + ')')
            }
            const cards = await cardsOverlap(page)
            expect(cards.px2, 'Cards overlap px2 after abilities: ' + cards.hits.join(', ')).toBe(0)
            test.info().annotations.push({ type: 'abilities-' + size.slug, description: results.join('; ') })
            console.log('[abilities ' + size.slug + '] ' + results.join('; '))
            expect(errors, errors.join('\n')).toEqual([])
        })
    })
}
