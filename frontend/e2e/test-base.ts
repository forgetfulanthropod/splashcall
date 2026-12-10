import { test as base, expect } from '@playwright/test'

// Shared `test` for every spec: two CI-speed measures that do not change what a spec asserts.
//
// 1. WebGL backing-store scale. CI has no GPU, so Chromium renders WebGL (Open World's three.js
//    scene, 1280x800 on desktop) in software with SwiftShader. Open World reads
//    window.devicePixelRatio to size its canvas, so a smaller ratio means proportionally fewer
//    pixels to shade. CSS layout, hit testing and every selector are unchanged; no spec compares
//    pixels. Set RENDER_SCALE=1 to render at the phone/desktop ratio instead.
// 2. Drain the GPU queue before the browser is reused. With --use-angle=swiftshader (see
//    playwright.config.ts) the page's main thread no longer waits on each software-rendered frame,
//    but the frames still queue up in the GPU process. Closing the page does not cancel them, so
//    the NEXT test's browser.newContext() sat behind them (up to ~20 s on 2 vCPUs). Navigating to
//    about:blank stops the loop and waits here, in the test that caused it.
const scale = Number(process.env.RENDER_SCALE || 0.5)

export const test = base.extend({
    page: async ({ page }, use) => {
        if (scale > 0 && scale < 1) {
            await page.addInitScript((value: number) => {
                const real = window.devicePixelRatio
                Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => Math.min(real, value) })
            }, scale)
        }
        await use(page)
        await page.goto('about:blank').catch(() => undefined)
    },
})

export { expect }
