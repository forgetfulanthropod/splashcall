import fs from 'fs'
import os from 'os'
import path from 'path'
import { expect, Page, test } from '@playwright/test'
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { cents, detectPitch, sine, wavBytes } = require('../server/tune-audio')

// Chromium's fake microphone loops a 452 Hz tone (A4 + 47 cents). We record a
// take through the real auto-tune worklet and read the pitch back off the
// looper's output AnalyserNode while the take plays.
const wavPath = path.join(os.tmpdir(), 'splash-autotune-452.wav')
fs.writeFileSync(wavPath, wavBytes(sine(452, 20, 0.5)))

test.use({
    launchOptions: {
        args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            '--use-file-for-fake-audio-capture=' + wavPath,
            '--autoplay-policy=no-user-gesture-required',
        ],
    },
})

const cases = [
    { title: 'Tune on in C major snaps a 452 Hz voice to A4', strength: 100, key: null, want: 440 },
    { title: 'Tune on in Ab major (A is out of key) snaps 452 Hz to Bb4', strength: 100, key: 'Ab', want: 466.16 },
    { title: 'Tune off leaves a 452 Hz voice at 452 Hz', strength: 0, key: null, want: 452 },
]

for (const item of cases) {
    test(item.title, async ({ page }) => {
        test.setTimeout(60_000)
        const errors: string[] = []
        page.on('pageerror', (error) => errors.push(error.message))
        await page.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
        await openLooper(page)

        if (item.strength > 0 || item.key != null) {
            await page.getByRole('button', { name: 'Tune: Off' }).first().click()
            const sheet = page.getByRole('dialog', { name: 'Auto-tune Track 1' })
            await expect(sheet).toBeVisible()
            if (item.key != null) await sheet.getByRole('button', { name: item.key, exact: true }).click()
            if (item.strength > 0) await setRange(sheet.getByRole('slider', { name: 'Strength' }), item.strength)
            await expect(sheet.getByRole('switch')).toHaveAttribute('aria-checked', item.strength > 0 ? 'true' : 'false')
            await sheet.getByRole('button', { name: 'Close' }).click()
        }
        await expect(page.getByRole('button', { name: item.strength > 0 ? 'Tune: On' : 'Tune: Off' }).first()).toBeVisible()

        const rec = page.locator('button[aria-label="Record Track 1"]')
        await rec.click()
        await page.waitForTimeout(3500)
        await rec.click()
        await expect.poll(async () => (await output(page)).rms, { timeout: 15_000 }).toBeGreaterThan(0.02)

        // Median pitch over ~2 s of output frames, skipping frames that miss.
        const pitches: number[] = []
        let worst = 0
        let nan = 0
        for (let i = 0; i < 25; i++) {
            const frame = await output(page)
            nan += frame.nan
            worst = Math.max(worst, frame.peak)
            if (frame.rms > 0.02) {
                const found = detectPitch(Float32Array.from(frame.samples), frame.rate)
                if (found.hz > 0) pitches.push(found.hz)
            }
            await page.waitForTimeout(80)
        }
        pitches.sort((a, b) => a - b)
        const median = pitches[Math.floor(pitches.length / 2)] || 0
        console.log(item.title + ': median ' + median.toFixed(2) + ' Hz from ' + pitches.length + ' frames, peak ' + worst.toFixed(3))
        expect(pitches.length).toBeGreaterThan(10)
        expect(Math.abs(cents(median, item.want))).toBeLessThanOrEqual(15)
        expect(nan).toBe(0)
        const takePeak = (await output(page)).takePeak
        test.info().annotations.push({ type: 'levels', description: 'output peak ' + worst.toFixed(3) + ', take peak ' + takePeak.toFixed(3) + ' (input 0.5)' })
        if (item.strength === 0) {
            expect(takePeak).toBeLessThanOrEqual(0.55)
            expect(worst).toBeLessThan(1)
        }
        expect(errors).toEqual([])
    })
}

test('Tune on keeps the recorded take at or below the input peak', async ({ page }) => {
    test.setTimeout(60_000)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
    await openLooper(page)

    await page.getByRole('button', { name: 'Tune: Off' }).first().click()
    const sheet = page.getByRole('dialog', { name: 'Auto-tune Track 1' })
    await expect(sheet).toBeVisible()
    await setRange(sheet.getByRole('slider', { name: 'Strength' }), 100)
    await expect(sheet.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
    await sheet.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('button', { name: 'Tune: On' }).first()).toBeVisible()

    const rec = page.locator('button[aria-label="Record Track 1"]')
    await rec.click()
    await page.waitForTimeout(3500)
    await rec.click()
    await expect.poll(async () => (await output(page)).rms, { timeout: 15_000 }).toBeGreaterThan(0.02)

    let worst = 0
    for (let i = 0; i < 25; i++) {
        const frame = await output(page)
        worst = Math.max(worst, frame.peak)
        await page.waitForTimeout(80)
    }
    const takePeak = (await output(page)).takePeak
    expect(takePeak).toBeLessThanOrEqual(0.55)
    expect(worst).toBeLessThan(1)
    expect(errors).toEqual([])
})

async function openLooper(page: Page): Promise<void> {
    await page.goto('/')
    await page.evaluate(() => window.dispatchEvent(new Event('splashcall-dismiss-intro')))
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#VoiceLooper').click()
    await expect(page.locator('#VoiceLooperPlay')).toBeVisible()
    if (await page.locator('#VoiceLooper').count()) {
        await page.getByRole('button', { name: 'Cards' }).click()
    }
}

/** React listens for input events, so set the value the way a drag would. */
async function setRange(slider: import('@playwright/test').Locator, value: number): Promise<void> {
    await slider.evaluate((el, next) => {
        const input = el as HTMLInputElement
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        setter?.call(input, String(next))
        input.dispatchEvent(new Event('input', { bubbles: true }))
    }, value)
}

type Frame = { samples: number[], rate: number, rms: number, peak: number, nan: number, takePeak: number }

/** One frame from the looper's output analyser, found through React's fiber (no test hook in the app). */
async function output(page: Page): Promise<Frame> {
    return page.evaluate(() => {
        const empty = { samples: [], rate: 48000, rms: 0, peak: 0, nan: 0, takePeak: 0 }
        const el = document.querySelector('#VoiceLooperPlay') as HTMLElement | null
        if (el == null) return empty
        const key = Object.keys(el).find((name) => name.startsWith('__reactFiber') || name.startsWith('__reactInternalInstance'))
        let fiber = key ? (el as unknown as Record<string, { return?: unknown, memoizedState?: { memoizedState?: unknown, next?: unknown } }>)[key] : null
        let engine: { outputAnalyser: AnalyserNode | null, ctx: AudioContext | null, tracks: Map<string, { buffer: AudioBuffer | null }> } | null = null
        let guard = 0
        while (fiber && engine == null && guard < 80) {
            guard += 1
            let hook = fiber.memoizedState
            let hops = 0
            while (hook && hops < 200) {
                hops += 1
                const value = hook.memoizedState as { current?: { tracks?: Map<string, unknown>, snapshot?: () => void } } | null
                if (value && value.current && value.current.tracks instanceof Map && typeof value.current.snapshot === 'function') {
                    engine = value.current as unknown as NonNullable<typeof engine>
                    break
                }
                hook = hook.next as typeof hook
            }
            fiber = fiber.return as typeof fiber
        }
        if (engine == null || engine.outputAnalyser == null || engine.ctx == null) return empty
        const bins = new Float32Array(engine.outputAnalyser.fftSize)
        engine.outputAnalyser.getFloatTimeDomainData(bins)
        let sum = 0
        let peak = 0
        let nan = 0
        for (let i = 0; i < bins.length; i++) {
            const v = bins[i]
            if (!Number.isFinite(v)) { nan++; continue }
            sum += v * v
            peak = Math.max(peak, Math.abs(v))
        }
        let takePeak = 0
        engine.tracks.forEach((track) => {
            const data = track.buffer ? track.buffer.getChannelData(0) : null
            if (data) for (let i = 0; i < data.length; i++) takePeak = Math.max(takePeak, Math.abs(data[i]))
        })
        return { samples: Array.from(bins), rate: engine.ctx.sampleRate, rms: Math.sqrt(sum / bins.length), peak, nan, takePeak }
    })
}
