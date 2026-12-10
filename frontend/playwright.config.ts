import { defineConfig, devices } from '@playwright/test'

// Smoke test for the built web app. Run `ESBUILD_NODE_ENV=production ./esbuild.js` first.
// Pixel-like phone viewport with Chromium's fake microphone so getUserMedia never prompts.
const port = Number(process.env.PW_PORT || 3100)

export default defineConfig({
    testDir: './e2e',
    timeout: 30_000,
    retries: process.env.CI ? 1 : 0,
    workers: 1,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    use: {
        ...devices['Pixel 7'],
        baseURL: `http://127.0.0.1:${port}`,
        permissions: ['microphone'],
        launchOptions: {
            args: [
                '--use-fake-ui-for-media-stream',
                '--use-fake-device-for-media-stream',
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
