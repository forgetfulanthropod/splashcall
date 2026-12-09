#!/usr/bin/env node
/**
 * Record three layers with Chromium's fake microphone.
 *
 *   node scripts/voice-looper-layers.mjs
 *
 * Flags match a real-device check: fake mic UI, a generated wav as the
 * capture file, an Android phone user agent, and touch.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const port = 4174
const wavPath = '/tmp/looper-mic.wav'
const android = 'Mozilla/5.0 (Linux; Android 13; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'

writeWav(wavPath, 48000, 4, 440)

const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    cwd: path.join(root, 'build'),
    stdio: 'ignore',
})
const chromeDir = '/tmp/chrome-looper-layers-' + process.pid
fs.rmSync(chromeDir, { recursive: true, force: true })
const chrome = spawn('google-chrome', [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--use-file-for-fake-audio-capture=' + wavPath,
    '--autoplay-policy=no-user-gesture-required',
    '--user-agent=' + android,
    '--remote-debugging-port=9335',
    '--user-data-dir=' + chromeDir,
    '--window-size=412,915',
    'about:blank',
], { stdio: 'ignore' })

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

function writeWav(file, rate, seconds, freq) {
    const n = Math.floor(rate * seconds)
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
        const sample = Math.sin(2 * Math.PI * freq * i / rate) * 0.65
        data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sample * 32767))), 44 + i * 2)
    }
    fs.writeFileSync(file, data)
}

async function waitOk(url) {
    for (let i = 0; i < 40; i++) {
        try {
            const response = await fetch(url)
            if (response.ok) return response
        } catch (err) { /* still starting */ }
        await sleep(150)
    }
    throw new Error('nothing at ' + url)
}

async function waitJson(url) {
    for (let i = 0; i < 40; i++) {
        try {
            const response = await fetch(url)
            if (response.ok) return await response.json()
        } catch (err) { /* chrome is still starting */ }
        await sleep(150)
    }
    throw new Error('nothing at ' + url)
}

class Cdp {
    constructor(ws) {
        this.ws = ws
        this.next = 1
        this.pending = new Map()
        this.ws.addEventListener('message', (event) => {
            const message = JSON.parse(event.data)
            if (message.id == null || !this.pending.has(message.id)) return
            const pending = this.pending.get(message.id)
            this.pending.delete(message.id)
            if (message.error) pending.reject(new Error(message.error.message || JSON.stringify(message.error)))
            else pending.resolve(message.result)
        })
    }

    send(method, params) {
        const id = this.next++
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject })
            this.ws.send(JSON.stringify({ id, method, params: params || {} }))
        })
    }

    async eval(expression) {
        const result = await this.send('Runtime.evaluate', {
            expression,
            awaitPromise: true,
            returnByValue: true,
        })
        if (result.exceptionDetails) {
            const text = result.exceptionDetails.exception && result.exceptionDetails.exception.description
                ? result.exceptionDetails.exception.description
                : JSON.stringify(result.exceptionDetails)
            throw new Error(text)
        }
        return result.result ? result.result.value : undefined
    }
}

const PAGE = String.raw`
function greenOf(card) {
    const canvas = card ? card.querySelector('canvas') : null
    if (!canvas) return 0
    const ctx = canvas.getContext('2d')
    if (!ctx) return 0
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let green = 0
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 1] > data[i] + 25 && data[i + 1] > 70 && data[i + 2] < 140) green++
    }
    return green
}
function cards() {
    return [...document.querySelectorAll('[id^="loop-track-"]')]
}
async function openLooper() {
    window.dispatchEvent(new Event('splashcall-dismiss-intro'))
    document.getElementById('DrawerButton').click()
    for (let i = 0; i < 40 && !document.getElementById('VoiceLooper'); i++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
    }
    const tile = document.getElementById('VoiceLooper')
    tile.scrollIntoView({ block: 'nearest', inline: 'center' })
    tile.click()
    for (let i = 0; i < 50 && !document.getElementById('VoiceLooperPlay'); i++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
    }
    await new Promise((resolve) => setTimeout(resolve, 80))
    if (document.getElementById('VoiceLooper')) document.getElementById('DrawerButton').click()
    window.dispatchEvent(new Event('splashcall-dismiss-intro'))
    await new Promise((resolve) => setTimeout(resolve, 300))
}
async function recordLayer(index) {
    while (cards().length <= index) {
        document.getElementById('VoiceLooperAdd').click()
        await new Promise((resolve) => setTimeout(resolve, 80))
    }
    const card = cards()[index]
    card.scrollIntoView({ block: 'center' })
    const one = [...card.querySelectorAll('button')].find((button) => (button.textContent || '').trim() === '1 bar')
    one.click()
    await new Promise((resolve) => setTimeout(resolve, 120))
    const rec = [...card.querySelectorAll('button')].find((button) => (button.getAttribute('aria-label') || '').indexOf('Record ') === 0)
    rec.click()
    let energy = 0
    for (let i = 0; i < 40; i++) {
        await new Promise((resolve) => setTimeout(resolve, 250))
        energy = greenOf(cards()[index])
        if (energy > 20) break
    }
    return { id: cards()[index].id, energy }
}
`

async function main() {
    await waitOk('http://127.0.0.1:' + port + '/')
    const list = await waitJson('http://127.0.0.1:9335/json/list')
    const page = list.find((target) => target.type === 'page')
    const ws = new WebSocket(page.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
        ws.addEventListener('open', resolve)
        ws.addEventListener('error', reject)
    })
    const cdp = new Cdp(ws)
    await cdp.send('Page.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 1, mobile: true })
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    await cdp.send('Emulation.setEmulatedMedia', {
        media: 'screen',
        features: [{ name: 'pointer', value: 'coarse' }, { name: 'hover', value: 'none' }],
    })
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/' })
    for (let i = 0; i < 40; i++) {
        const ready = await cdp.eval(`!!document.getElementById('DrawerButton')`)
        if (ready) break
        await sleep(150)
    }
    const layers = await cdp.eval(`(async () => {\n${PAGE}\nawait openLooper();\nconst out = [];\nfor (let i = 0; i < 3; i++) out.push(await recordLayer(i));\nreturn out;\n})()`)
    console.log(JSON.stringify(layers, null, 2))
    const failed = !Array.isArray(layers) || layers.length !== 3 || layers.some((layer) => !(layer.energy > 0))
    chrome.kill('SIGKILL')
    server.kill('SIGKILL')
    if (failed) {
        console.log('FAIL layers ' + JSON.stringify(layers))
        process.exitCode = 1
    } else {
        console.log('PASS 3 layers with energy')
    }
}

main().catch((err) => {
    console.error(err)
    try { chrome.kill('SIGKILL') } catch (e) { /* already gone */ }
    try { server.kill('SIGKILL') } catch (e) { /* already gone */ }
    process.exit(1)
})
