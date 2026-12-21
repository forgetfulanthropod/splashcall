import { devices } from '@playwright/test'
import { expect, test } from './test-base'

test.use({
    viewport: devices['Pixel 7'].viewport,
    userAgent: devices['Pixel 7'].userAgent,
    isMobile: devices['Pixel 7'].isMobile,
    hasTouch: devices['Pixel 7'].hasTouch,
    deviceScaleFactor: devices['Pixel 7'].deviceScaleFactor,
})

test('open world reports Pixel 7 frame time, draw calls, and heap without crashing', async ({ page }) => {
    test.setTimeout(90_000)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/api/imagine-world', route => route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Your team has used all of its credits.' }),
    }))
    await page.goto('/?owtest=1')
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#OpenWorld').click({ force: true })
    await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 20000 })

    const client = await page.context().newCDPSession(page)
    await client.send('Performance.enable')
    const before = await page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { perf: () => { calls: number, triangles: number, frame: number } } }).__openWorld
        return hook == null ? { calls: 0, triangles: 0, frame: 0 } : hook.perf()
    })
    await page.waitForTimeout(1200)
    const after = await page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { perf: () => { calls: number, triangles: number, frame: number }, humans: () => number } }).__openWorld
        return hook == null ? { calls: 0, triangles: 0, frame: 0, humans: 0 } : Object.assign(hook.perf(), { humans: hook.humans() })
    })
    const metrics = await client.send('Performance.getMetrics')
    const heap = metrics.metrics.filter(row => row.name === 'JSHeapUsedSize')[0]
    const frames = Math.max(0, after.frame - before.frame)
    const frameMs = frames > 0 ? 1200 / frames : 1200
    // Software GL on CI is allowed to be slow. These numbers are a report, not a hard budget.
    console.log(JSON.stringify({
        viewport: '390x844',
        frames,
        frameMs: Math.round(frameMs * 10) / 10,
        drawCalls: after.calls,
        triangles: after.triangles,
        jsHeap: heap == null ? 0 : heap.value,
        humans: after.humans,
    }))
    expect(errors, errors.join('\n')).toEqual([])
    expect(after.frame).toBeGreaterThan(before.frame)
    expect(after.calls).toBeGreaterThan(0)
    expect(after.calls).toBeLessThan(400)
    expect(after.humans).toBeGreaterThanOrEqual(5)
    if (heap != null) expect(heap.value).toBeLessThan(512 * 1024 * 1024)
})
