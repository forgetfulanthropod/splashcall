import fs from 'fs'
import os from 'os'
import path from 'path'
import { expect, test } from '@playwright/test'

// One long tone file so each take, about 30s apart, captures a different pitch.
// Chromium loops this file into the fake microphone.
const wavPath = path.join(os.tmpdir(), 'splash-looper-tones.wav')
writeTones(wavPath)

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

type LayerSnap = {
    err?: string
    playing: boolean
    elapsed: number
    failed: string
    phase: string | null
    tracks: { id: string, rms: number, bufLen: number, sources: number }[]
    output: number
}

test('three takes about 30s apart all keep playing', async ({ page }) => {
    test.setTimeout(180_000)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))

    await page.goto('/')
    await page.evaluate(() => window.dispatchEvent(new Event('splashcall-dismiss-intro')))
    await page.getByRole('button', { name: 'Cards' }).click()
    await page.locator('#VoiceLooper').click()
    await expect(page.locator('#VoiceLooperPlay')).toBeVisible()
    if (await page.locator('#VoiceLooper').count()) {
        await page.getByRole('button', { name: 'Cards' }).click()
    }

    const started = Date.now()
    const at = async (seconds: number): Promise<void> => {
        const wait = started + seconds * 1000 - Date.now()
        if (wait > 0) await page.waitForTimeout(wait)
    }

    await page.locator('button[aria-label="Record Track 1"]').click()
    await page.waitForTimeout(4000)
    await page.locator('button[aria-label="Record Track 1"]').click()
    await expect.poll(async () => (await read(page)).tracks[0]?.rms ?? 0, { timeout: 15_000 }).toBeGreaterThan(0.02)

    await page.locator('#VoiceLooperAdd').click()
    await at(48)
    await page.locator('button[aria-label="Record Track 2"]').click()
    await expect(page.getByText('Waiting for bar')).toBeVisible({ timeout: 5_000 })
    await expect.poll(async () => (await read(page)).tracks.find((track) => track.id !== 'track-1')?.rms ?? 0, { timeout: 20_000 }).toBeGreaterThan(0.02)

    await page.locator('#VoiceLooperAdd').click()
    await at(78)
    await page.locator('button[aria-label="Record Track 3"]').click()
    await expect.poll(async () => {
        const snap = await read(page)
        const third = snap.tracks[2]
        return third != null && third.rms > 0.02 && snap.phase == null
    }, { timeout: 25_000 }).toBe(true)

    await at(96)
    const snap = await read(page)
    expect(snap.err).toBeUndefined()
    expect(snap.failed).toBe('')
    expect(snap.playing).toBe(true)
    expect(snap.elapsed).toBeGreaterThan(85)
    expect(snap.tracks).toHaveLength(3)
    for (const track of snap.tracks) {
        expect(track.bufLen).toBeGreaterThan(1000)
        expect(track.rms).toBeGreaterThan(0.02)
        expect(track.sources).toBeGreaterThan(0)
    }
    expect(snap.output).toBeGreaterThan(0.01)
    expect(errors).toEqual([])
})

async function read(page: import('@playwright/test').Page): Promise<LayerSnap> {
    return page.evaluate(() => {
        const el = document.querySelector('#VoiceLooperPlay') as HTMLElement | null
        if (el == null) return { err: 'no play button', playing: false, elapsed: 0, failed: '', phase: null, tracks: [], output: 0 }
        const key = Object.keys(el).find((name) => name.startsWith('__reactFiber') || name.startsWith('__reactInternalInstance'))
        let fiber = key ? (el as unknown as Record<string, { return?: unknown, memoizedState?: { memoizedState?: unknown, next?: unknown } }>)[key] : null
        let engine: {
            tracks: Map<string, { buffer: AudioBuffer | null, sources: unknown[], gain: GainNode }>
            pendingAudio: Map<string, { samples: Float32Array }>
            outputAnalyser: AnalyserNode | null
            ctx: AudioContext | null
            playing: boolean
            failed: string
            recording: { phase: string } | null
            songElapsed: () => number
        } | null = null
        let guard = 0
        while (fiber && engine == null && guard < 80) {
            guard += 1
            let hook = fiber.memoizedState
            let hops = 0
            while (hook && hops < 200) {
                hops += 1
                const value = hook.memoizedState as { current?: { tracks?: Map<string, unknown>, snapshot?: () => void } } | null
                if (value && value.current && value.current.tracks instanceof Map && typeof value.current.snapshot === 'function') {
                    engine = value.current as NonNullable<typeof engine>
                    break
                }
                hook = hook.next as typeof hook
            }
            fiber = fiber.return as typeof fiber
        }
        if (engine == null) return { err: 'engine not found', playing: false, elapsed: 0, failed: '', phase: null, tracks: [], output: 0 }
        const rmsOf = (samples: Float32Array | null): number => {
            if (samples == null || samples.length === 0) return 0
            let sum = 0
            for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
            return Math.sqrt(sum / samples.length)
        }
        const tracks: LayerSnap['tracks'] = []
        engine.tracks.forEach((track, id) => {
            const data = track.buffer ? track.buffer.getChannelData(0) : null
            tracks.push({ id, rms: rmsOf(data), bufLen: data ? data.length : 0, sources: track.sources.length })
        })
        let output = 0
        if (engine.outputAnalyser) {
            const bins = new Float32Array(engine.outputAnalyser.fftSize)
            engine.outputAnalyser.getFloatTimeDomainData(bins)
            output = rmsOf(bins)
        }
        return {
            playing: engine.playing,
            elapsed: engine.songElapsed(),
            failed: engine.failed || '',
            phase: engine.recording ? engine.recording.phase : null,
            tracks,
            output,
        }
    })
}

function writeTones(file: string): void {
    const rate = 48000
    const seconds = 96
    const n = rate * seconds
    const data = Buffer.alloc(44 + n * 2)
    data.write('RIFF', 0)
    data.writeUInt32LE(36 + n * 2, 4)
    data.write('WAVE', 8)
    data.write('fmt ', 12)
    data.writeUInt32LE(16, 16)
    data.writeUInt16LE(1, 20)
    data.writeUInt16LE(1, 22)
    data.writeUInt32LE(rate, 24)
    data.writeUInt32LE(rate * 2, 28)
    data.writeUInt16LE(2, 32)
    data.writeUInt16LE(16, 34)
    data.write('data', 36)
    data.writeUInt32LE(n * 2, 40)
    for (let i = 0; i < n; i++) {
        const t = i / rate
        const freq = t < 20 ? 220 : t < 55 ? 440 : 880
        const sample = Math.sin(2 * Math.PI * freq * i / rate) * 0.6
        data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sample * 32767))), 44 + i * 2)
    }
    fs.writeFileSync(file, data)
}
