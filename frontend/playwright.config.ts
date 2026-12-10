import { defineConfig, devices } from '@playwright/test'

// Smoke test for the built web app. Run `ESBUILD_NODE_ENV=production ./esbuild.js` first.
// Pixel-like phone viewport with Chromium's fake microphone so getUserMedia never prompts.
const port = Number(process.env.PW_PORT || 3100)

export default defineConfig({
    testDir: './e2e',
    timeout: 30_000,
    retries: process.env.CI ? 1 : 0,
    // Two workers on CI: looper-layers.spec.ts is ~95 s of real-time audio and uses little CPU, so it
    // overlaps with the Open World specs instead of running after them.
    workers: process.env.CI ? 2 : 1,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    use: {
        ...devices['Pixel 7'],
        baseURL: `http://127.0.0.1:${port}`,
        permissions: ['microphone'],
        launchOptions: {
            args: [
                '--use-fake-ui-for-media-stream',
                '--use-fake-device-for-media-stream',
                // CI has no GPU. Use ANGLE's SwiftShader backend explicitly: the page's main thread no
                // longer waits on every software-rendered WebGL frame, which Open World (three.js)
                // otherwise throttles to ~1-2 fps and starves Playwright's rAF-based actionability checks.
                // e2e/test-base.ts drains the queued frames between tests.
                '--use-angle=swiftshader',
            ],
        },
        trace: 'retain-on-failure',
    },
    webServer: {
        command: 'node scripts/serve-static.js',
        url: `http://127.0.0.1:${port}/`,
        env: { PORT: String(port) },
        reuseExistingServer: !process.env.CI,
    },
})
