import { devices, Page } from '@playwright/test'
import { expect, test } from './test-base'

// Regression guard for Open World HUD bloat and card-switcher overlap.
//
// Measures the share of the viewport covered by visible UI (the union of the visible UI rectangles,
// never the <canvas>) on the untouched default Meadow spawn, closed and with the World menu open,
// at Pixel 7 (412x915) and desktop (1280x800). Uses the same 2D sweep-line rectangle union as the
// live audit harness, with one fix: an element hidden by an ancestor's opacity (the health bar,
// whose HealthRow parent sits at opacity 0 while the player is at full health) is not counted.
//
// Thresholds are a ratchet on main c4797b8 (Pass 2A.1: corner pills, collapsed WASD hint, HealthRow
// unmounted at full health). Tighten them as later passes shrink the HUD.
// TODO(Pass 2A / shell trim): Pixel 7 hudUnionPct <= 15, and Designer gate 6 combined top+bottom
//   bands <= 24% (Pixel 7) and <= 16% (desktop). Desktop is already at the 10% target.

type Rect = { x: number, y: number, w: number, h: number, right: number, bottom: number }

type HudMetrics = {
    viewport: { width: number, height: number }
    hudUnionPct: number
    openWorldOnlyPct: number
    chromePct: number
    topBandPct: number
    bottomBandPct: number
    combinedBandPct: number
    widgetCount: number
    cardsFound: boolean
    cardsOverlapPx2: number
    cardsOverlaps: string[]
    creditsVisible: number
    questTopPct: number | null
    menuToggleVisible: boolean
    widgets: string[]
    hiddenByAncestor: string[]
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
    {
        name: 'Pixel 7',
        slug: 'pixel7',
        phone: true,
        hudMaxPct: 15.5, // TODO(Pass 2A / shell trim): 15
        // Playwright's Pixel 7 descriptor uses 412x839 (browser UI removed). The audit measures the
        // full 412x915 screen, so pin that size here.
        use: { ...phoneUse(devices['Pixel 7']), viewport: { width: 412, height: 915 } },
    },
    {
        name: 'desktop 1280x800',
        slug: 'desktop',
        phone: false,
        hudMaxPct: 10,
        use: {
            viewport: { width: 1280, height: 800 },
            isMobile: false,
            hasTouch: false,
            deviceScaleFactor: 1,
            userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
    },
]

// Offline and deterministic: every /api call is answered locally, so no creator (xAI) credits are
// touched. The two creator routes answer 403 like the live audit's offline mode.
async function stubApis(page: Page): Promise<void> {
    await page.route('**/api/**', route => route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'offline test' }),
    }))
    const offline = (route: { fulfill: (o: { status: number, contentType: string, body: string }) => Promise<void> }) => route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Offline test mode (xAI blocked)' }),
    })
    await page.route('**/api/imagine-world', offline)
    await page.route('**/api/world-talk', offline)
}

async function openMeadow(page: Page): Promise<void> {
    await stubApis(page)
    await page.goto('/?owtest=1')
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#OpenWorld').click({ force: true })
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
    await expect(page.locator('[data-top-strip]')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('[data-world-menu-toggle]')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('a[aria-label="Cards"]')).toBeVisible({ timeout: 10000 })
}

// Runs in the page. Keep it self-contained (no imports, no closure over test scope).
function measureHudInPage(): HudMetrics {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const vpArea = vw * vh

    function hasVisibleBg(cs: CSSStyleDeclaration): boolean {
        if (cs.backgroundImage && cs.backgroundImage !== 'none') return true
        const bg = cs.backgroundColor
        if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') return false
        const m = bg.match(/rgba?\(([^)]+)\)/)
        if (!m) return true
        const parts = m[1].split(',').map(s => parseFloat(s.trim()))
        if (parts.length === 4 && parts[3] <= 0.01) return false
        return true
    }

    function hasVisibleBorder(cs: CSSStyleDeclaration): boolean {
        for (const s of ['Top', 'Right', 'Bottom', 'Left']) {
            const w = parseFloat((cs as unknown as Record<string, string>)['border' + s + 'Width']) || 0
            if (w <= 0) continue
            const col = (cs as unknown as Record<string, string>)['border' + s + 'Color']
            if (col && col !== 'transparent' && col !== 'rgba(0, 0, 0, 0)') return true
        }
        return false
    }

    function hasDirectText(el: Element): boolean {
        for (let i = 0; i < el.childNodes.length; i++) {
            const n = el.childNodes[i]
            if (n.nodeType === 3 && n.textContent && n.textContent.trim().length > 0) return true
        }
        return false
    }

    function clipRect(r: DOMRect): Rect {
        const x1 = Math.max(0, Math.min(vw, r.left))
        const y1 = Math.max(0, Math.min(vh, r.top))
        const x2 = Math.max(0, Math.min(vw, r.right))
        const y2 = Math.max(0, Math.min(vh, r.bottom))
        return { x: x1, y: y1, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1), right: x2, bottom: y2 }
    }

    // Exact union area of axis-aligned rectangles: sweep vertical slabs between unique x edges,
    // and inside each slab merge the y intervals of the rectangles that span it.
    function rectUnionArea(rects: Rect[]): number {
        if (rects.length === 0) return 0
        const xs = Array.from(new Set(rects.reduce((acc: number[], r) => acc.concat([r.x, r.x + r.w]), []))).sort((a, b) => a - b)
        let area = 0
        for (let i = 0; i < xs.length - 1; i++) {
            const x1 = xs[i]
            const x2 = xs[i + 1]
            const dx = x2 - x1
            if (dx <= 0) continue
            const intervals: number[][] = []
            for (const r of rects) {
                if (r.x <= x1 && r.x + r.w >= x2 && r.h > 0) intervals.push([r.y, r.y + r.h])
            }
            if (intervals.length === 0) continue
            intervals.sort((a, b) => a[0] - b[0])
            let curS = intervals[0][0]
            let curE = intervals[0][1]
            let coveredY = 0
            for (let j = 1; j < intervals.length; j++) {
                if (intervals[j][0] <= curE) {
                    if (intervals[j][1] > curE) curE = intervals[j][1]
                } else {
                    coveredY += curE - curS
                    curS = intervals[j][0]
                    curE = intervals[j][1]
                }
            }
            coveredY += curE - curS
            area += dx * coveredY
        }
        return area
    }

    function rectIntersectionArea(a: Rect, b: Rect): number {
        const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
        const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
        return ix * iy
    }

    // Product of the opacities of every ancestor: a parent at opacity 0 hides its children even
    // though the children themselves report opacity 1.
    function ancestorOpacity(el: Element): number {
        let o = 1
        for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
            const v = parseFloat(getComputedStyle(p).opacity || '1')
            if (!isNaN(v)) o *= v
        }
        return o
    }

    function ancestorHidden(el: Element): boolean {
        for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
            const cs = getComputedStyle(p)
            if (cs.display === 'none' || cs.visibility === 'hidden') return true
        }
        return false
    }

    type Item = { el: Element, label: string, rect: Rect, isSwitcher: boolean, isChrome: boolean }
    const raw: Item[] = []
    const hiddenByAncestor: string[] = []
    const all = document.body.querySelectorAll('*')
    for (let k = 0; k < all.length; k++) {
        const el = all[k]
        const tag = el.tagName.toUpperCase()
        if (tag === 'CANVAS' || tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') continue
        if (el instanceof SVGElement && tag !== 'SVG') continue
        if (el.getAttribute('aria-hidden') === 'true') continue
        const cs = getComputedStyle(el)
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) continue
        const cr = clipRect(el.getBoundingClientRect())
        if (cr.w < 2 || cr.h < 2) continue
        // Skip full-viewport wrappers
        if (cr.w >= vw * 0.96 && cr.h >= vh * 0.96) continue

        const interactive = tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'A'
        const painted = hasVisibleBg(cs) || hasVisibleBorder(cs) || Boolean(cs.boxShadow && cs.boxShadow !== 'none') || hasDirectText(el) || tag === 'IMG' || tag === 'SVG'
        // pointer-events: none wrappers that paint nothing themselves are layout only.
        if (!painted && !(interactive && cs.pointerEvents !== 'none')) continue

        const label = (el.getAttribute('data-control') || el.getAttribute('data-chrome') || el.getAttribute('aria-label') || (el as HTMLElement).innerText || tag.toLowerCase()).trim().replace(/\s+/g, ' ').slice(0, 32)
        if (ancestorOpacity(el) <= 0.01 || ancestorHidden(el)) {
            hiddenByAncestor.push(label)
            continue
        }

        const isSwitcher = Boolean(el.closest('a[aria-label="Cards"]') || el.getAttribute('data-chrome') === 'cards-label')
        const isChrome = isSwitcher || Boolean(el.closest('[aria-label^="Call status"]') || el.closest('[aria-label="Start a call"]') || el.closest('.chrome-cluster') || el.closest('[aria-label="Unmute microphone"], [aria-label="Mute microphone"], [aria-label="Volume"], [aria-label^="Reload"]'))
        raw.push({ el, label, rect: cr, isSwitcher, isChrome })
    }

    const pct = (a: number) => Number(((a / vpArea) * 100).toFixed(2))
    const hudUnionPct = pct(rectUnionArea(raw.map(r => r.rect)))
    const openWorldOnlyPct = pct(rectUnionArea(raw.filter(r => !r.isChrome).map(r => r.rect)))
    const chromePct = pct(rectUnionArea(raw.filter(r => r.isChrome).map(r => r.rect)))

    // Top-level widgets: drop children fully contained in an ancestor that is itself counted.
    const kept: Item[] = []
    for (const item of raw) {
        let contained = false
        for (const other of raw) {
            if (other === item || !other.el.contains(item.el)) continue
            const o = other.rect
            const c = item.rect
            if (c.x >= o.x - 1 && c.y >= o.y - 1 && c.right <= o.right + 1 && c.bottom <= o.bottom + 1) {
                contained = true
                break
            }
        }
        if (!contained) kept.push(item)
    }

    let topBandPx = 0
    let minBottomTop = vh
    for (const item of kept) {
        const r = item.rect
        if (r.y < vh * 0.38 && r.bottom <= vh * 0.62 && r.bottom > topBandPx) topBandPx = r.bottom
        if (r.bottom > vh * 0.55 && r.y >= vh * 0.38 && r.y < minBottomTop) minBottomTop = r.y
    }
    const bottomBandPx = Math.max(0, vh - minBottomTop)
    const topBandPct = Number(((topBandPx / vh) * 100).toFixed(2))
    const bottomBandPct = Number(((bottomBandPx / vh) * 100).toFixed(2))

    const switcher = document.querySelector('a[aria-label="Cards"]')
    const switcherRect = switcher ? clipRect(switcher.getBoundingClientRect()) : null
    const cardsOverlaps: string[] = []
    let cardsOverlapPx2 = 0
    if (switcherRect && switcherRect.w > 0 && switcherRect.h > 0) {
        for (const item of kept) {
            if (item.isSwitcher) continue
            const inter = rectIntersectionArea(switcherRect, item.rect)
            if (inter > 0) {
                cardsOverlapPx2 += inter
                cardsOverlaps.push(item.label + ' ' + Math.round(inter) + 'px2')
            }
        }
    }

    let creditsVisible = 0
    const leaves = document.body.querySelectorAll('*')
    for (let k = 0; k < leaves.length; k++) {
        const e = leaves[k]
        if (e.children.length !== 0 || !/xAI credits/i.test(e.textContent || '')) continue
        const cs = getComputedStyle(e)
        const r = e.getBoundingClientRect()
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) continue
        if (ancestorOpacity(e) <= 0.01 || ancestorHidden(e)) continue
        if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > vh) continue
        if (cs.clip && cs.clip !== 'auto' && /rect\(0px,? 0px,? 0px,? 0px\)/.test(cs.clip)) continue
        if (cs.clipPath && cs.clipPath !== 'none' && /inset\(50%\)/.test(cs.clipPath)) continue
        creditsVisible++
    }

    const qt = document.querySelector('[data-quest-tracker]')
    const questTopPct = qt ? Number(((qt.getBoundingClientRect().top / vh) * 100).toFixed(2)) : null
    const toggle = document.querySelector('[data-world-menu-toggle]')
    const toggleRect = toggle ? toggle.getBoundingClientRect() : null
    const menuToggleVisible = Boolean(toggle && toggleRect && toggleRect.width > 0 && toggleRect.height > 0
        && getComputedStyle(toggle).visibility !== 'hidden' && parseFloat(getComputedStyle(toggle).opacity) > 0.01)

    return {
        viewport: { width: vw, height: vh },
        hudUnionPct,
        openWorldOnlyPct,
        chromePct,
        topBandPct,
        bottomBandPct,
        combinedBandPct: Number((topBandPct + bottomBandPct).toFixed(2)),
        widgetCount: kept.filter(e => !e.isSwitcher).length,
        cardsFound: Boolean(switcherRect && switcherRect.w > 0),
        cardsOverlapPx2: Number(cardsOverlapPx2.toFixed(1)),
        cardsOverlaps,
        creditsVisible,
        questTopPct,
        menuToggleVisible,
        widgets: kept.sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h)
            .map(i => i.label + '@' + Math.round(i.rect.x) + ',' + Math.round(i.rect.y) + ' ' + Math.round(i.rect.w) + 'x' + Math.round(i.rect.h)),
        hiddenByAncestor,
    }
}

async function measureHud(page: Page): Promise<HudMetrics> {
    return page.evaluate(measureHudInPage)
}

// Measure once the HUD has stopped moving (CSS transitions such as the 220 ms health-bar fade),
// instead of sleeping a fixed time. Resolves with the last measurement.
async function settledHud(page: Page): Promise<HudMetrics> {
    let last = await measureHud(page)
    let stable = 0
    const deadline = Date.now() + 6000
    while (stable < 3 && Date.now() < deadline) {
        await page.waitForTimeout(150)
        const next = await measureHud(page)
        stable = next.hudUnionPct === last.hudUnionPct && next.widgetCount === last.widgetCount
            && next.topBandPct === last.topBandPct && next.bottomBandPct === last.bottomBandPct ? stable + 1 : 0
        last = next
    }
    return last
}

for (const size of viewports) {
    test.describe('Open World HUD budget at ' + size.name, () => {
        test.use(size.use)

        test('HUD stays within the budget and clear of the Cards switcher, closed and with the World menu open', async ({ page }) => {
            await openMeadow(page)
            const closed = await settledHud(page)

            await page.locator('[data-world-menu-toggle]').click()
            await expect(page.locator('[data-control="world-menu"]')).toBeVisible({ timeout: 10000 })
            const open = await settledHud(page)
            // Pass 2A.1 moved the offline status into the expanded World drawer.
            const offline = page.locator('[data-control="world-menu"] [data-offline-indicator]')
            const offlineVisible = await offline.isVisible()
            const offlineText = offlineVisible ? ((await offline.textContent()) || '').trim() : ''
            await page.locator('[data-world-menu-toggle]').click()
            await expect(page.locator('[data-control="world-menu"]')).toHaveCount(0, { timeout: 10000 })

            const summary = {
                viewport: size.slug + ' ' + closed.viewport.width + 'x' + closed.viewport.height,
                hudUnionPct: closed.hudUnionPct,
                openWorldOnlyPct: closed.openWorldOnlyPct,
                chromePct: closed.chromePct,
                topBandPct: closed.topBandPct,
                bottomBandPct: closed.bottomBandPct,
                combinedBandPct: closed.combinedBandPct,
                widgetCount: closed.widgetCount,
                cardsOverlapPx2: closed.cardsOverlapPx2,
                menuOpenCardsOverlapPx2: open.cardsOverlapPx2,
                questTopPct: closed.questTopPct,
                creditsVisible: closed.creditsVisible,
                menuOpenHudUnionPct: open.hudUnionPct,
                menuOpenOfflineIndicatorVisible: offlineVisible,
            }
            console.log('[hud-budget] ' + JSON.stringify(summary))
            console.log('[hud-budget] ' + size.slug + ' widgets: ' + closed.widgets.join(' | '))
            console.log('[hud-budget] ' + size.slug + ' menu-open widgets: ' + open.widgets.join(' | '))
            console.log('[hud-budget] ' + size.slug + ' skipped (hidden by ancestor): ' + JSON.stringify(closed.hiddenByAncestor))

            expect(closed.viewport).toEqual(size.phone ? { width: 412, height: 915 } : { width: 1280, height: 800 })
            expect(closed.cardsFound, 'Cards switcher a[aria-label="Cards"] is on screen').toBe(true)
            expect(closed.hudUnionPct, 'HUD union % of viewport (closed)').toBeLessThanOrEqual(size.hudMaxPct)
            expect(closed.cardsOverlapPx2, 'Cards overlap px2, menu closed: ' + closed.cardsOverlaps.join(', ')).toBe(0)
            expect(open.cardsOverlapPx2, 'Cards overlap px2, World menu open: ' + open.cardsOverlaps.join(', ')).toBe(0)
            expect(closed.creditsVisible, 'visible "xAI credits" text, menu closed').toBe(0)
            expect(open.creditsVisible, 'visible "xAI credits" text, World menu open').toBe(0)
            expect(closed.menuToggleVisible, '[data-world-menu-toggle] present and visible').toBe(true)
            // The creator routes answer 403, so the world is offline and the open drawer must say so.
            expect(offlineVisible, '[data-offline-indicator] visible inside the expanded World menu').toBe(true)
            expect(offlineText, 'offline indicator text').toContain('Offline')
            if (size.phone) {
                // Designer hard gate 5: the quest whisper sits in the top 20% of the screen, never over the player.
                expect(closed.questTopPct, 'quest whisper [data-quest-tracker] top edge, % of viewport height').not.toBeNull()
                expect(closed.questTopPct as number).toBeLessThan(20)
            }
        })
    })
}
