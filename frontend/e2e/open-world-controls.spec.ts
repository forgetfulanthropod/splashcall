import { expect, test, Page } from '@playwright/test'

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

async function openWorld(page: Page): Promise<void> {
    await page.goto('/')
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#OpenWorld').click()
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })
}

function overlaps(a: { left: number, right: number, top: number, bottom: number }, b: { left: number, right: number, top: number, bottom: number }): boolean {
    return a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5
}

test('phone controls stay clear of the Cards label and still receive taps under a faded tree', async ({ page }) => {
    const errors = watchConsole(page)
    await openWorld(page)
    await expect(page.locator('[data-weapon-equipped="0"]')).toBeVisible()

    for (const size of [{ width: 412, height: 915 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(size)
        await page.waitForTimeout(200)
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

    await page.setViewportSize({ width: 412, height: 915 })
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
    await expect(page.locator('canvas[data-occluded="1"]')).toBeVisible({ timeout: 3000 })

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

    await page.locator('[data-control="bag"]').click()
    await expect(page.locator('[data-control="bag-panel"]')).toBeVisible()
    await page.locator('[data-control="bag-close"]').click()
    await expect(page.locator('[data-control="bag-panel"]')).toHaveCount(0)

    const ticksBefore = await page.locator('[data-interact-ticks]').getAttribute('data-interact-ticks')
    await page.locator('[data-control="interact"]').click()
    await expect.poll(async () => page.locator('[data-interact-ticks]').getAttribute('data-interact-ticks')).not.toBe(ticksBefore)

    await page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { frameTalk: () => boolean, interact: () => void } }).__openWorld
        if (hook == null || !hook.frameTalk()) return
        hook.interact()
    })
    await expect(page.locator('[data-game-dialogue]')).toBeVisible()
    await expect(page.locator('[data-control="interact"]')).toBeHidden()
    await expect(page.locator('[data-game-nearby]')).toHaveCount(0)
    await expect(page.locator('[data-control="interact"]')).toBeVisible({ timeout: 6000 })

    expect(errors).toEqual([])
})
