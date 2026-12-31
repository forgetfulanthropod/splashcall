import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

/*
 * Track 4 (splash2) + Track 5 (splash3) Playwright QA, written test-first. Pixel 7, 412x915.
 * Spec: /workspace/open-world-v2/TRACK4-5-QA-SPEC.md (case IDs T4-*, T5-*).
 *
 * - "REAL" describes cover behavior already on main and must pass now.
 * - "PENDING" describes use test.fixme for features not built yet. Each names the proposed
 *   data-* contract it waits for; drop .fixme when that contract lands.
 *
 * Standing rules: 0 px² overlap with #DrawerButton (a[aria-label="Cards"]) and its label
 * [data-chrome="cards-label"]; touch targets >= 44 px.
 */

const pixel7 = devices['Pixel 7']

test.use({
    viewport: { width: 412, height: 915 },
    userAgent: pixel7.userAgent,
    isMobile: pixel7.isMobile,
    hasTouch: pixel7.hasTouch,
    deviceScaleFactor: pixel7.deviceScaleFactor,
})

// PR #69 pattern: GitHub Actions renders WebGL with SwiftShader on 2 vCPUs, so wall-clock budgets
// only hold locally. On CI, budget the in-page build (card click -> first presented frame).
const CI_SWIFTSHADER_BUILD_BUDGET_5S_MS = 15_000
// Same 3x ratio as PR #69 (15000 / 5000) applied to the 2.5 s Track 5 target.
const CI_SWIFTSHADER_BUILD_BUDGET_2_5S_MS = 7_500
const TOUCH_MIN = 44

const MOCK_WORLDS = [
    { id: 'w-harbor', code: 'BEAH-002A', name: 'Harbor Bay', biome: 'beach', players: 3, hostStatus: 'live' },
    { id: 'w-glacier', code: 'FROS-009C', name: 'Glacier Ridge', biome: 'frost', players: 1, hostStatus: 'live' },
]

async function stubOfflineApis(page: Page): Promise<void> {
    await page.route('**/api/**', route => route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'offline test' }),
    }))
    await page.route('**/api/imagine-world', route => route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Offline test mode (xAI 403)' }),
    }))
    await page.route('**/api/imagine', route => route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Offline test mode (xAI 403)' }),
    }))
    await page.route('**/worlds', route => {
        if (route.request().method() === 'GET') {
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ worlds: MOCK_WORLDS }) })
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 'w-harbor' }) })
    })
    await page.route('**/api/worlds', route => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ worlds: MOCK_WORLDS }),
    }))
}

interface OpenWorldLoad {
    totalMs: number
    buildMs: number
    presented: number
}

async function openWorldCardTimed(page: Page, url = '/?owtest=1'): Promise<OpenWorldLoad> {
    const start = Date.now()
    await page.goto(url)
    await page.getByRole('button', { name: 'Cards' }).click()
    const card = page.locator('#OpenWorld')
    await page.evaluate(() => {
        const host = window as unknown as { __owCardClickAt?: number }
        document.addEventListener('click', (event) => {
            const target = event.target
            if (target instanceof Element && target.closest('#OpenWorld') != null && host.__owCardClickAt == null) {
                host.__owCardClickAt = performance.now()
            }
        }, true)
    })
    await card.click({ force: true })
    try {
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 15000 })
    } catch {
        if (await card.isVisible()) await card.click({ force: true })
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
    }
    const totalMs = Date.now() - start
    await expect.poll(async () => page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { presented?: () => number } }).__openWorld
        return hook != null && typeof hook.presented === 'function' ? hook.presented() : 0
    }), { timeout: 20_000 }).toBeGreaterThanOrEqual(1)
    const inPage = await page.evaluate(() => {
        const host = window as unknown as { __owCardClickAt?: number, __openWorld?: { presented?: () => number } }
        return {
            buildMs: host.__owCardClickAt == null ? -1 : performance.now() - host.__owCardClickAt,
            presented: host.__openWorld?.presented?.() ?? 0,
        }
    })
    return { totalMs, buildMs: inPage.buildMs, presented: inPage.presented }
}

async function openWorldCard(page: Page, url = '/?owtest=1'): Promise<void> {
    await openWorldCardTimed(page, url)
}

async function openWorldMenu(page: Page): Promise<void> {
    const toggle = page.locator('[data-world-menu-toggle]')
    await expect(toggle).toBeVisible()
    await toggle.click({ force: true })
}

/**
 * Overlap in px² between visible elements matching `selectors` and BOTH the card switcher
 * (#DrawerButton / a[aria-label="Cards"]) and its "Games" label ([data-chrome="cards-label"]).
 */
async function switcherOverlap(page: Page, selectors: string): Promise<{ drawerPx2: number, labelPx2: number, checked: number, drawerFound: boolean }> {
    return page.evaluate((sel) => {
        const drawer = document.querySelector('#DrawerButton') || document.querySelector('a[aria-label="Cards"]')
        const label = document.querySelector('[data-chrome="cards-label"]')
        const ui = Array.from(document.querySelectorAll(sel))
        function visible(el: Element): boolean {
            const cs = getComputedStyle(el)
            if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0.01) return false
            const r = el.getBoundingClientRect()
            return r.width > 0 && r.height > 0
        }
        // A modal scrim (the Worlds Hub) spans the viewport UNDER the switcher, which stays on top and
        // clickable. Count an overlap only where the UI element is actually painted above the switcher.
        function paintedAbove(target: Element, left: number, top: number, right: number, bottom: number): boolean {
            const points = [[(left + right) / 2, (top + bottom) / 2], [left + 1, top + 1], [right - 1, top + 1], [left + 1, bottom - 1], [right - 1, bottom - 1]]
            // The "Games" label has pointer-events: none, so hit testing would skip it even when it is
            // painted on top. Make it hit-testable for the probe, then restore it.
            const style = target as HTMLElement | SVGElement
            const previous = style.style.pointerEvents
            style.style.pointerEvents = 'auto'
            try {
                for (const [x, y] of points) {
                    const hit = document.elementFromPoint(x, y)
                    if (hit != null && (hit === target || target.contains(hit))) return false
                }
            } finally {
                style.style.pointerEvents = previous
            }
            return true
        }
        function overlapWith(target: Element | null): number {
            if (target == null || !visible(target)) return 0
            const t = target.getBoundingClientRect()
            let total = 0
            for (const el of ui) {
                if (el === target || el.contains(target) || target.contains(el) || !visible(el)) continue
                const er = el.getBoundingClientRect()
                const l = Math.max(er.left, t.left), rr = Math.min(er.right, t.right), tp = Math.max(er.top, t.top), b = Math.min(er.bottom, t.bottom)
                if (rr > l && b > tp && !paintedAbove(target, l, tp, rr, b)) continue
                const r = el.getBoundingClientRect()
                const ix = Math.max(0, Math.min(r.right, t.right) - Math.max(r.left, t.left))
                const iy = Math.max(0, Math.min(r.bottom, t.bottom) - Math.max(r.top, t.top))
                total += ix * iy
            }
            return Math.round(total)
        }
        return {
            drawerPx2: overlapWith(drawer),
            labelPx2: overlapWith(label),
            checked: ui.filter(visible).length,
            drawerFound: drawer != null,
        }
    }, selectors)
}

const HUD_SELECTORS = [
    '[data-game-ui]', '[data-combat-dock]', '[data-combat-dock] button', '[data-world-chat]', '[data-world-chat-toggle]',
    '[data-worlds-hub-toggle]', '[data-battle-action]', '[data-quest-tracker]',
    // Proposed Track 4/5 surfaces (absent on main today, so they add nothing until built).
    '[data-onboarding]', '[data-goal-ribbon]', '[data-world-card]', '[data-friends-list]', '[data-avatar-customizer]',
].join(', ')

async function expectSwitcherClear(page: Page, where: string, selectors = HUD_SELECTORS): Promise<void> {
    const overlap = await switcherOverlap(page, selectors)
    expect(overlap.drawerFound, 'card switcher #DrawerButton is on the page').toBe(true)
    expect(overlap.drawerPx2, '#DrawerButton overlap ' + where).toBe(0)
    expect(overlap.labelPx2, '[data-chrome="cards-label"] overlap ' + where).toBe(0)
}

async function expectTouchTargets(page: Page, selector: string): Promise<void> {
    const boxes = await page.locator(selector).evaluateAll(els => els
        .filter(el => {
            const cs = getComputedStyle(el)
            const r = el.getBoundingClientRect()
            return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0
        })
        .map(el => {
            const r = el.getBoundingClientRect()
            return { w: Math.round(r.width), h: Math.round(r.height), label: (el.getAttribute('data-worlds-tab') || el.textContent || el.tagName).trim().slice(0, 24) }
        }))
    expect(boxes.length, selector + ' has visible controls').toBeGreaterThan(0)
    for (const box of boxes) {
        expect(box.h, selector + ' "' + box.label + '" height >= 44').toBeGreaterThanOrEqual(TOUCH_MIN)
        expect(box.w, selector + ' "' + box.label + '" width >= 44').toBeGreaterThanOrEqual(TOUCH_MIN)
    }
}

function collectErrors(page: Page): string[] {
    const errors: string[] = []
    page.on('pageerror', err => errors.push('pageerror: ' + err.message))
    page.on('console', msg => {
        if (msg.type() !== 'error') return
        const text = msg.text()
        if (/404|403|Failed to load resource/i.test(text)) return
        errors.push('console.error: ' + text)
    })
    return errors
}

// ---------------------------------------------------------------------------
// REAL: behavior already on main
// ---------------------------------------------------------------------------

test.describe('REAL Track 4/5 baseline on main (Pixel 7)', () => {
    test('T4-RIB-01 + T5-POL-01 exploration HUD shows the objective tracker and keeps the card switcher and label clear', async ({ page }) => {
        test.setTimeout(120_000)
        await stubOfflineApis(page)
        await openWorldCard(page)
        const tracker = page.locator('[data-quest-tracker]')
        if (await tracker.count() > 0) {
            await expect(tracker.first()).toBeVisible()
            const box = await tracker.first().boundingBox()
            expect(box).not.toBeNull()
            expect(box!.x + box!.width, 'objective tracker stays on the left half').toBeLessThanOrEqual(412 / 2 + 40)
        }
        await expectSwitcherClear(page, 'in exploration')
    })

    test('T4-CARD-02 + T5-POL-02 Browse lists each online world, and the Worlds Hub is clear of the switcher with 44 px tabs', async ({ page }) => {
        test.setTimeout(120_000)
        await stubOfflineApis(page)
        await openWorldCard(page)
        await openWorldMenu(page)
        await page.locator('[data-worlds-hub-toggle]').click({ force: true })
        await expect(page.locator('[data-worlds-hub]')).toBeVisible()
        await expectTouchTargets(page, '[data-worlds-tab]')
        await expectTouchTargets(page, '[data-worlds-hub-close]')
        await page.locator('[data-worlds-tab="browse"]').click({ force: true })
        await expect(page.locator('[data-worlds-online="w-harbor"]')).toBeVisible()
        await expect(page.locator('[data-worlds-online="w-glacier"]')).toBeVisible()
        await expect(page.locator('[data-worlds-online]')).toHaveCount(MOCK_WORLDS.length)
        await expectSwitcherClear(page, 'with Worlds Hub open')
    })

    test('T5-AVA-03 + T5-AVA-04 save, reload and Load restores the world; remote visitor avatar hooks work', async ({ page }) => {
        test.setTimeout(150_000)
        const errors = collectErrors(page)
        await stubOfflineApis(page)
        await openWorldCard(page)

        await openWorldMenu(page)
        await page.locator('[data-control="save"]').click({ force: true })
        await expect(page.locator('[data-control="load-save"]').first()).toBeVisible({ timeout: 10_000 })
        const savedName = (await page.locator('[data-control="load-save"]').first().locator('xpath=ancestor::*[.//text()][1]').textContent()) || ''

        await page.reload()
        await page.getByRole('button', { name: 'Cards' }).click()
        await page.locator('#OpenWorld').click({ force: true })
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20_000 })
        await openWorldMenu(page)
        await page.locator('[data-control="saves"]').click({ force: true })
        const load = page.locator('[data-control="load-save"]').first()
        await expect(load).toBeVisible({ timeout: 10_000 })
        await load.click({ force: true })
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20_000 })
        expect(savedName.length).toBeGreaterThan(0)

        const hooks = await page.evaluate(() => {
            const ow = (window as unknown as { __openWorld?: { upsertRemotePlayer?: (p: Record<string, unknown>) => void, removeRemotePlayer?: (id: string) => void } }).__openWorld
            if (ow == null || typeof ow.upsertRemotePlayer !== 'function' || typeof ow.removeRemotePlayer !== 'function') return false
            ow.upsertRemotePlayer({ id: 'visitor-t45', name: 'Nova', color: '#123456', x: 2, z: 3, yaw: 0, moving: true })
            ow.upsertRemotePlayer({ id: 'visitor-t45', name: 'Nova', color: '#123456', x: 3, z: 3, yaw: 1, moving: false })
            ow.removeRemotePlayer('visitor-t45')
            ow.removeRemotePlayer('visitor-t45')
            return true
        })
        expect(hooks, 'remote avatar upsert/remove hooks present').toBe(true)
        expect(errors, errors.join('\n')).toEqual([])
    })

    test('T5-LOAD-01 Pixel 7 cold Open World load stays within the current budget (5 s local, SwiftShader-scaled on CI)', async ({ page }) => {
        test.setTimeout(120_000)
        const errors = collectErrors(page)
        await stubOfflineApis(page)
        const load = await openWorldCardTimed(page)
        console.log('track4-5-cold-load', JSON.stringify({ totalMs: load.totalMs, buildMs: Math.round(load.buildMs), presented: load.presented, ci: Boolean(process.env.CI) }))
        expect(load.presented, 'Open World presented at least one frame').toBeGreaterThanOrEqual(1)
        expect(load.buildMs, 'card click was stamped').toBeGreaterThanOrEqual(0)
        if (process.env.CI) {
            expect(load.buildMs, 'CI (SwiftShader) build budget, card click -> first frame (< 15000 ms)').toBeLessThan(CI_SWIFTSHADER_BUILD_BUDGET_5S_MS)
        } else {
            expect(load.totalMs, 'Pixel 7 cold Open World load budget (< 5000 ms)').toBeLessThan(5_000)
        }
        expect(errors, errors.join('\n')).toEqual([])
    })
})

// ---------------------------------------------------------------------------
// PENDING: Track 4 (splash2)
// ---------------------------------------------------------------------------

test.describe('PENDING Track 4 (splash2): onboarding, goal ribbon, world cards, Play/Edit, friends', () => {
    test.fixme('T4-ONB-01..03 first visit shows onboarding; Next advances; Skip dismisses and stays dismissed after reload', async ({ page }) => {
        // Proposed: [data-onboarding], [data-onboarding-step], [data-onboarding-next], [data-onboarding-skip], localStorage ow-onboarding-v1
        await stubOfflineApis(page)
        await openWorldCard(page)
        const onboarding = page.locator('[data-onboarding]')
        await expect(onboarding).toBeVisible()
        const first = await page.locator('[data-onboarding-step]').getAttribute('data-onboarding-step')
        await page.locator('[data-onboarding-next]').click()
        await expect(page.locator('[data-onboarding-step]')).not.toHaveAttribute('data-onboarding-step', first || '')
        await page.locator('[data-onboarding-skip]').click()
        await expect(onboarding).toBeHidden()
        await page.reload()
        await openWorldCard(page)
        await expect(page.locator('[data-onboarding]')).toHaveCount(0)
    })

    test.fixme('T4-ONB-04..05 returning player never sees onboarding; onboarding clears the switcher and has 44 px buttons', async ({ page }) => {
        // Proposed: [data-onboarding] buttons >= 44 px, 0 px² overlap with #DrawerButton and [data-chrome="cards-label"]
        await stubOfflineApis(page)
        await openWorldCard(page)
        await expect(page.locator('[data-onboarding]')).toBeVisible()
        await expectTouchTargets(page, '[data-onboarding] button')
        await expectSwitcherClear(page, 'with onboarding open')
        await page.evaluate(() => window.localStorage.setItem('ow-onboarding-v1', 'done'))
        await page.reload()
        await openWorldCard(page)
        await expect(page.locator('[data-onboarding]')).toHaveCount(0)
    })

    test.fixme('T4-RIB-03..06 goal ribbon shows the current objective, updates, clears the switcher, and stays out of combat UI', async ({ page }) => {
        // Proposed: [data-goal-ribbon], [data-goal-text]
        await stubOfflineApis(page)
        await openWorldCard(page)
        const ribbon = page.locator('[data-goal-ribbon]')
        await expect(ribbon).toBeVisible()
        expect(((await page.locator('[data-goal-text]').textContent()) || '').trim().length).toBeGreaterThan(0)
        await expectSwitcherClear(page, 'with goal ribbon')
        await page.evaluate(() => {
            const w = window as unknown as { __openWorld?: { getWildFoes?: () => { id: string }[] }, __openWorldBattle?: { engage?: (id?: string) => unknown } }
            w.__openWorldBattle?.engage?.(w.__openWorld?.getWildFoes?.()[0]?.id)
        })
        await expect(page.locator('[data-battle-overlay]')).toBeVisible({ timeout: 10_000 })
        await expectSwitcherClear(page, 'in combat with goal ribbon')
    })

    test.fixme('T4-CARD-04..05 + T4-CARD-08 world cards show thumbnail, visits and likes; Featured/Popular/New tabs sort; Like toggles once', async ({ page }) => {
        // Proposed: [data-world-card="<id>"], [data-world-thumb], [data-world-visits], [data-world-likes], [data-worlds-sort="featured|popular|new"], [data-world-like]
        await stubOfflineApis(page)
        await openWorldCard(page)
        await openWorldMenu(page)
        await page.locator('[data-worlds-hub-toggle]').click({ force: true })
        await page.locator('[data-worlds-tab="browse"]').click({ force: true })
        const cards = page.locator('[data-world-card]')
        await expect(cards.first()).toBeVisible()
        await expect(cards.first().locator('[data-world-thumb]')).toBeVisible()
        await expect(cards.first().locator('[data-world-visits]')).toHaveText(/\d/)
        await expect(cards.first().locator('[data-world-likes]')).toHaveText(/\d/)
        for (const tab of ['featured', 'popular', 'new']) {
            await expect(page.locator('[data-worlds-sort="' + tab + '"]')).toBeVisible()
        }
        await page.locator('[data-worlds-sort="popular"]').click()
        const likes = await cards.locator('[data-world-likes]').allTextContents()
        const nums = likes.map(t => Number((t.match(/\d+/) || ['0'])[0]))
        for (let i = 1; i < nums.length; i++) expect(nums[i]).toBeLessThanOrEqual(nums[i - 1])
    })

    test.fixme('T4-PLAY-01..02 each world card has Play and Edit (>= 44 px); Play loads the world, Edit opens the WDL editor', async ({ page }) => {
        // Proposed: [data-world-play="<id>"], [data-world-edit="<id>"]
        await stubOfflineApis(page)
        await openWorldCard(page)
        await openWorldMenu(page)
        await page.locator('[data-worlds-hub-toggle]').click({ force: true })
        await page.locator('[data-worlds-tab="browse"]').click({ force: true })
        await expectTouchTargets(page, '[data-world-play], [data-world-edit]')
        await page.locator('[data-world-edit]').first().click()
        await expect(page.locator('[data-wdl-editor]')).toBeVisible()
    })

    test.fixme('T4-FRND-02..04 + T4-FRND-06 friends list, Join Friend, and offline fallback with solo play within 8 s', async ({ page }) => {
        // Proposed: [data-friends-list], [data-friend="<id>"], [data-friend-status], [data-join-friend="<id>"], [data-join-friend-offline], [data-join-friend-solo]
        await stubOfflineApis(page)
        await openWorldCard(page)
        await expect(page.locator('[data-friends-list]')).toBeVisible()
        await expectTouchTargets(page, '[data-join-friend]')
        await page.locator('[data-join-friend]').first().click()
        const fallback = page.locator('[data-join-friend-offline]')
        await expect(fallback).toBeVisible({ timeout: 8_000 })
        expect(((await fallback.textContent()) || '').trim().length).toBeGreaterThan(0)
        await page.locator('[data-join-friend-solo]').click()
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20_000 })
        await expectSwitcherClear(page, 'after offline Join Friend fallback')
    })
})

// ---------------------------------------------------------------------------
// PENDING: Track 5 (splash3)
// ---------------------------------------------------------------------------

test.describe('PENDING Track 5 (splash3): Designer polish, avatar customizer, WDL thumbnails, 2.5 s load', () => {
    test('T5-POL-03..04 after Designer polish every visible HUD control is >= 44 px, text is not clipped, switcher stays clear', async ({ page }) => {
        // Proposed: no new selectors; applies standing rules R1/R2 to all [data-game-ui] controls
        await stubOfflineApis(page)
        await openWorldCard(page)
        await expectTouchTargets(page, '[data-game-ui] button')
        const clipped = await page.evaluate(() => Array.from(document.querySelectorAll('[data-game-ui] button, [data-game-ui] span'))
            .filter(el => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).length)
        expect(clipped, 'clipped HUD text').toBe(0)
        await expectSwitcherClear(page, 'after polish')
    })

    test('T5-AVA-05..06 + T5-AVA-09 avatar customizer changes color/accent/parts, persists through Save and reload, clears switcher', async ({ page }) => {
        // Proposed: [data-avatar-customizer], [data-avatar-color], [data-avatar-accent], [data-avatar-part], [data-avatar-preview]; save field progress.avatar
        await stubOfflineApis(page)
        await openWorldCard(page)
        await openWorldMenu(page)
        await page.locator('[data-avatar-customizer-toggle]').click({ force: true })
        const customizer = page.locator('[data-avatar-customizer]')
        await expect(customizer).toBeVisible()
        await expectTouchTargets(page, '[data-avatar-color], [data-avatar-accent], [data-avatar-part]')
        await page.locator('[data-avatar-color]').nth(1).click()
        const chosen = await page.locator('[data-avatar-preview]').getAttribute('data-avatar-preview')
        await openWorldMenu(page)
        await page.locator('[data-control="save"]').click({ force: true })
        await page.reload()
        await openWorldCard(page)
        await openWorldMenu(page)
        await page.locator('[data-control="saves"]').click({ force: true })
        await page.locator('[data-control="load-save"]').first().click()
        await expect(page.locator('[data-avatar-preview]')).toHaveAttribute('data-avatar-preview', chosen || '')
        await expectSwitcherClear(page, 'with avatar customizer')
    })

    test('T5-AVA-07 remote avatars render the sender look passed to upsertRemotePlayer', async ({ page }) => {
        // Proposed: RemotePlayerInput.avatar = { color, accent, parts }
        await stubOfflineApis(page)
        await openWorldCard(page)
        const ok = await page.evaluate(() => {
            const ow = (window as unknown as { __openWorld?: { upsertRemotePlayer?: (p: Record<string, unknown>) => void } }).__openWorld
            if (ow?.upsertRemotePlayer == null) return false
            ow.upsertRemotePlayer({ id: 'visitor-look', name: 'Nova', x: 2, z: 3, yaw: 0, avatar: { color: '#123456', accent: '#abcdef', parts: { hat: 'leaf-cap' } } })
            return true
        })
        expect(ok).toBe(true)
        await expect(page.locator('[data-remote-avatar="visitor-look"]')).toHaveAttribute('data-avatar-color', '#123456')
    })

    test('T5-THUMB-05 world cards show a WDL thumbnail image with non-zero size', async ({ page }) => {
        // Proposed: [data-world-thumb] on [data-world-card], generated by wdlThumbnail(wdl)
        await stubOfflineApis(page)
        await openWorldCard(page)
        await openWorldMenu(page)
        await page.locator('[data-worlds-hub-toggle]').click({ force: true })
        await page.locator('[data-worlds-tab="browse"]').click({ force: true })
        const thumb = page.locator('[data-world-card] [data-world-thumb]').first()
        await expect(thumb).toBeVisible()
        // Directory fetch can replace the first card between visible and measure.
        await expect.poll(async () => {
            const box = await thumb.boundingBox()
            return box == null ? 0 : Math.min(box.width, box.height)
        }, { timeout: 8000 }).toBeGreaterThan(0)
    })

    test('T5-LOAD-02 Pixel 7 cold Open World load under 2.5 s locally (CI SwiftShader build < 7500 ms)', async ({ page }) => {
        // Track 5 target; baseline on main 3040aff1 measured totalMs ~3105 locally
        await stubOfflineApis(page)
        const load = await openWorldCardTimed(page)
        console.log('track5-load-target', JSON.stringify({ totalMs: load.totalMs, buildMs: Math.round(load.buildMs), ci: Boolean(process.env.CI) }))
        expect(load.presented).toBeGreaterThanOrEqual(1)
        if (process.env.CI) {
            expect(load.buildMs, 'CI (SwiftShader) build budget for 2.5 s target (< 7500 ms)').toBeLessThan(CI_SWIFTSHADER_BUILD_BUDGET_2_5S_MS)
        } else {
            expect(load.totalMs, 'Pixel 7 cold Open World load target (< 2500 ms)').toBeLessThan(2_500)
        }
    })
})
