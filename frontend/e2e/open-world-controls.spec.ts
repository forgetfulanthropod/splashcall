import { Page } from '@playwright/test'
import { expect, test } from './test-base'

function watchConsole(page: Page): string[] {
    const errors: string[] = []
    page.on('pageerror', error => errors.push('pageerror: ' + error.message))
    page.on('console', message => {
        if (message.type() !== 'error') return
        const text = message.text()
        if (text.indexOf('Failed to load resource') >= 0) return
        errors.push('console.error: ' + text)
    })
    return errors
}

const STEP_MS = 15_000

async function openWorld(page: Page): Promise<void> {
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#OpenWorld').click()
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
}

// The world frame loop keeps Playwright's actionability sampler from ever seeing
// two quiet animation frames on a slow runner (CI run 48448484158). Confirm the
// control ourselves, then send the tap.
async function controlReady(page: Page, selector: string): Promise<boolean> {
    return page.evaluate((sel) => new Promise<boolean>((resolve) => {
        const el = document.querySelector(sel)
        if (!(el instanceof HTMLElement)) {
            resolve(false)
            return
        }
        const box = () => {
            const r = el.getBoundingClientRect()
            return r.x + ',' + r.y + ',' + r.width + ',' + r.height
        }
        const first = box()
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                const style = getComputedStyle(el)
                const hidden = el.getAttribute('aria-hidden') === 'true'
                    || style.visibility === 'hidden'
                    || style.pointerEvents === 'none'
                const r = el.getBoundingClientRect()
                const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
                const onTop = hit === el || el.contains(hit)
                resolve(!hidden && r.width >= 8 && r.height >= 8 && box() === first && onTop)
            })
        })
    }), selector)
}

async function clickControl(page: Page, selector: string): Promise<void> {
    const control = page.locator(selector)
    await expect(control).toBeVisible({ timeout: STEP_MS })
    await expect(control).toBeEnabled({ timeout: STEP_MS })
    await expect.poll(() => controlReady(page, selector), { timeout: STEP_MS }).toBe(true)
    await control.click({ force: true, timeout: STEP_MS })
}

function overlaps(a: { left: number, right: number, top: number, bottom: number }, b: { left: number, right: number, top: number, bottom: number }): boolean {
    return a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5
}

type FrameReport = {
    distance: number
    playerHeightRatio: number
    viewportHeight: number
    occluders: { opacity: number, transparent: boolean, depthWrite: boolean }[]
}

async function frameReport(page: Page): Promise<FrameReport | null> {
    return page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { frameReport?: () => FrameReport } }).__openWorld
        if (hook == null || hook.frameReport == null) return null
        return hook.frameReport()
    })
}

async function expectFramed(page: Page): Promise<FrameReport> {
    let latest: FrameReport | null = null
    await expect.poll(async () => {
        latest = await frameReport(page)
        if (latest == null || latest.occluders.length === 0) return false
        const faded = latest.occluders.every((item) => item.transparent && item.depthWrite === false && item.opacity <= 0.3)
        return latest.distance >= 2.5 && latest.playerHeightRatio > 0.05 && latest.playerHeightRatio <= 0.35 && faded
    }, { timeout: STEP_MS }).toBe(true)
    const report = latest
    if (report == null) throw new Error('framed report missing')
    expect(report.distance).toBeGreaterThanOrEqual(2.5)
    expect(report.playerHeightRatio).toBeLessThanOrEqual(0.35)
    expect(report.occluders.length).toBeGreaterThan(0)
    for (const item of report.occluders) {
        expect(item.opacity).toBeLessThanOrEqual(0.3)
        expect(item.transparent).toBe(true)
        expect(item.depthWrite).toBe(false)
    }
    return report
}

test('phone controls stay clear of the Cards label and still receive taps under a faded tree', async ({ page }) => {
    test.setTimeout(240_000)
    const errors = watchConsole(page)
    await openWorld(page)
    await expect(page.locator('[data-weapon-equipped="0"]')).toBeVisible()

    for (const size of [{ width: 412, height: 915 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size)
        await expect(page.locator('[data-control="interact"]')).toBeVisible()
        const hit = await page.evaluate(() => {
            function box(el: Element | null) {
                if (el == null) return null
                const r = el.getBoundingClientRect()
                return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
            }
            return {
                talk: box(document.querySelector('[data-control="interact"]')),
                bag: box(document.querySelector('[data-control="bag"]')),
                label: box(document.querySelector('[data-chrome="cards-label"]')),
                cards: box(document.querySelector('#DrawerButton')),
            }
        })
        expect(hit.talk).not.toBeNull()
        expect(hit.label).not.toBeNull()
        expect(hit.cards).not.toBeNull()
        expect(overlaps(hit.talk!, hit.label!)).toBe(false)
        expect(overlaps(hit.bag!, hit.label!)).toBe(false)
        expect(overlaps(hit.talk!, hit.cards!)).toBe(false)
        if (size.width === 390) expect(hit.talk!.right).toBeLessThanOrEqual(302.5)
    }

    await page.setViewportSize({ width: 412, height: 839 })
    const framed = await page.evaluate(() => {
        const canvas = document.querySelector('canvas')
        const hook = (window as unknown as { __openWorld?: { frameTree: () => boolean } }).__openWorld
        return {
            trees: canvas == null ? null : canvas.dataset.trees,
            hooked: hook != null,
            framed: hook != null && hook.frameTree(),
        }
    })
    expect(framed.hooked).toBe(true)
    expect(Number(framed.trees)).toBeGreaterThan(0)
    expect(framed.framed).toBe(true)
    await expect(page.locator('canvas[data-occluded="1"]')).toBeVisible({ timeout: STEP_MS })
    const pixel = await expectFramed(page)
    expect(pixel.viewportHeight).toBeGreaterThan(700)

    await page.setViewportSize({ width: 1280, height: 800 })
    const desktop = await expectFramed(page)
    expect(desktop.distance).toBeGreaterThanOrEqual(2.5)
    expect(desktop.playerHeightRatio).toBeLessThanOrEqual(0.35)

    await page.setViewportSize({ width: 390, height: 844 })
    const phone = await expectFramed(page)
    expect(phone.distance).toBeGreaterThanOrEqual(2.5)
    expect(phone.playerHeightRatio).toBeLessThanOrEqual(0.35)

    await page.setViewportSize({ width: 412, height: 915 })

    const aimed = await page.evaluate(() => {
        function topControl(selector: string): string | null {
            const el = document.querySelector(selector)
            if (el == null) return null
            const r = el.getBoundingClientRect()
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
            const control = hit == null ? null : hit.closest('[data-control]')
            return control == null ? null : control.getAttribute('data-control')
        }
        return { bag: topControl('[data-control="bag"]'), talk: topControl('[data-control="interact"]') }
    })
    expect(aimed.bag).toBe('bag')
    expect(aimed.talk).toBe('interact')

    await clickControl(page, '[data-control="bag"]')
    await expect(page.locator('[data-control="bag-panel"]')).toBeVisible({ timeout: STEP_MS })
    await clickControl(page, '[data-control="bag-close"]')
    await expect(page.locator('[data-control="bag-panel"]')).toHaveCount(0)

    const ticksBefore = await page.locator('[data-interact-ticks]').getAttribute('data-interact-ticks')
    await clickControl(page, '[data-control="interact"]')
    await expect.poll(async () => page.locator('[data-interact-ticks]').getAttribute('data-interact-ticks'), { timeout: STEP_MS }).not.toBe(ticksBefore)

    const talked = await page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { frameTalk: () => boolean, interact: () => void } }).__openWorld
        if (hook == null || !hook.frameTalk()) return false
        hook.interact()
        return true
    })
    expect(talked).toBe(true)
    await expect.poll(async () => page.evaluate(() => {
        const el = document.querySelector('[data-game-dialogue]')
        const talk = document.querySelector('[data-control="interact"]')
        const talkHidden = talk == null || getComputedStyle(talk).visibility === 'hidden'
        return el != null && talkHidden && document.querySelector('[data-game-nearby]') == null
    }), { timeout: STEP_MS }).toBe(true)
    const timing = await page.evaluate(() => {
        const el = document.querySelector('[data-game-dialogue]')
        const lineNode = el == null ? null : el.querySelector('[data-dialogue-line]')
        const line = lineNode == null ? '' : (lineNode.textContent || '')
        const min = el == null ? 0 : Number(el.getAttribute('data-dialogue-min'))
        const opened = el == null ? 0 : Number(el.getAttribute('data-dialogue-opened'))
        const hook = (window as unknown as { __openWorld?: { dialogueMin?: () => number | null } }).__openWorld
        return {
            line,
            min,
            opened,
            hookMin: hook == null || hook.dialogueMin == null ? null : hook.dialogueMin(),
        }
    })
    expect(timing.line.length).toBeGreaterThan(0)
    expect(timing.min).toBe(4000 + 60 * timing.line.length)
    expect(timing.hookMin).toBe(timing.min)
    await expect.poll(async () => page.evaluate(() => {
        const el = document.querySelector('[data-game-dialogue]')
        if (el == null) return 'closed'
        const opened = Number(el.getAttribute('data-dialogue-opened'))
        const min = Number(el.getAttribute('data-dialogue-min'))
        if (!(min > 0) || !(opened > 0)) return 'waiting'
        return performance.now() - opened >= min ? 'held' : 'waiting'
    }), { timeout: timing.min + 4000 }).toBe('held')
    const stillOpen = await page.evaluate(() => {
        const el = document.querySelector('[data-game-dialogue]')
        const talk = document.querySelector('[data-control="interact"]')
        const talkHidden = talk == null || getComputedStyle(talk).visibility === 'hidden'
        return el != null && talkHidden
    })
    expect(stillOpen).toBe(true)
    await page.locator('canvas').click({ force: true, position: { x: 24, y: 220 }, timeout: STEP_MS })
    await expect.poll(async () => page.evaluate(() => {
        const el = document.querySelector('[data-game-dialogue]')
        const talk = document.querySelector('[data-control="interact"]')
        if (el != null || talk == null) return false
        const style = getComputedStyle(talk)
        return style.visibility !== 'hidden' && talk.getBoundingClientRect().height >= 8
    }), { timeout: STEP_MS }).toBe(true)

    expect(errors).toEqual([])
})

test('gear sheet unequip stays tappable and clear of Reload', async ({ page }) => {
    test.setTimeout(90_000)
    const errors = watchConsole(page)
    await openWorld(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await clickControl(page, '[data-control="bag"]')
    await expect(page.locator('[data-control="bag-panel"]')).toBeVisible({ timeout: STEP_MS })
    await clickControl(page, '[data-control="gear-tab"]')
    const layout = await page.evaluate(() => {
        const sheet = document.querySelector('[data-control="bag-panel"]')
        const close = document.querySelector('[data-control="bag-close"]')
        const reload = Array.from(document.querySelectorAll('button, [role="button"]')).find(node => (node.textContent || '').trim() === 'Reload')
        if (!(sheet instanceof HTMLElement) || !(close instanceof HTMLElement)) return null
        const sheetBox = sheet.getBoundingClientRect()
        const closeBox = close.getBoundingClientRect()
        const reloadBox = reload instanceof HTMLElement ? reload.getBoundingClientRect() : null
        return {
            closeH: closeBox.height,
            closeW: closeBox.width,
            sheetRight: sheetBox.right,
            width: window.innerWidth,
            closeReload: reloadBox == null ? false : closeBox.left < reloadBox.right && closeBox.right > reloadBox.left && closeBox.top < reloadBox.bottom && closeBox.bottom > reloadBox.top,
        }
    })
    expect(layout).not.toBeNull()
    expect(layout!.closeH).toBeGreaterThanOrEqual(44)
    expect(layout!.closeW).toBeGreaterThanOrEqual(44)
    expect(layout!.sheetRight).toBeLessThanOrEqual(layout!.width - 112 + 0.5)
    expect(layout!.closeReload).toBe(false)
    expect(errors).toEqual([])
})
