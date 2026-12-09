#!/usr/bin/env node
/**
 * Headless layout check for the Voice Looper card.
 * Serves frontend/build, opens it in system Chrome, and taps Cards → Voice Looper.
 *
 *   node scripts/voice-looper-layout.mjs --out /tmp/looper-shots
 *   node scripts/voice-looper-layout.mjs --out /tmp/looper-shots --check
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const args = process.argv.slice(2)
const check = args.includes('--check')
const outIdx = args.indexOf('--out')
const outDir = path.resolve(outIdx >= 0 ? args[outIdx + 1] : path.join(root, 'looper-shots'))
const port = 4173
const VIEWPORTS = [
    { name: '390', width: 390, height: 844 },
    { name: '412', width: 412, height: 915 },
    { name: '1280', width: 1280, height: 800 },
]
const LONG_NAME = 'A very long vocal harmony name here!!!!!'

fs.mkdirSync(outDir, { recursive: true })

const serverLog = []
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    cwd: path.join(root, 'build'),
    stdio: ['ignore', 'pipe', 'pipe'],
})
server.stdout.on('data', (chunk) => serverLog.push(String(chunk)))
server.stderr.on('data', (chunk) => serverLog.push(String(chunk)))
server.on('exit', (code) => serverLog.push('server exit ' + code))

const chromeDir = path.join('/tmp', 'chrome-looper-' + process.pid)
fs.rmSync(chromeDir, { recursive: true, force: true })
const chrome = spawn('google-chrome', [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=9333',
    '--user-data-dir=' + chromeDir,
    '--window-size=1280,800',
    'about:blank',
], { stdio: 'ignore' })

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForOk(url, attempts) {
    let last = 'no response'
    for (let i = 0; i < attempts; i++) {
        try {
            const response = await fetch(url)
            if (response.ok) return response
            last = 'status ' + response.status
        } catch (err) {
            last = err instanceof Error ? err.message : String(err)
        }
        await sleep(200)
    }
    throw new Error('nothing answered at ' + url + ' (' + last + ') ' + serverLog.join('').slice(-400))
}

async function waitForJson(url, attempts) {
    for (let i = 0; i < attempts; i++) {
        try {
            const response = await fetch(url)
            if (response.ok) return await response.json()
        } catch (err) { /* chrome is still starting */ }
        await sleep(200)
    }
    throw new Error('nothing answered at ' + url)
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

function round(box) {
    if (box == null) return null
    const next = {}
    Object.keys(box).forEach((key) => {
        const value = box[key]
        next[key] = typeof value === 'number' ? Math.round(value * 10) / 10 : value
    })
    return next
}

const PAGE = String.raw`
var LONG = ${JSON.stringify(LONG_NAME)}
function hashSamples(samples) {
    let hash = 2166136261
    const stride = Math.max(1, Math.floor(samples.length / 4096))
    for (let i = 0; i < samples.length; i += stride) {
        const bits = Math.round((samples[i] || 0) * 10000)
        hash ^= bits
        hash = Math.imul(hash, 16777619)
    }
    hash = (hash ^ samples.length) >>> 0
    return 'a' + hash.toString(16) + 'x' + samples.length
}
function box(el) {
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
}
function dock() {
    const play = document.getElementById('VoiceLooperPlay')
    if (!play) return null
    const panel = play.parentElement
    const bar = panel ? panel.parentElement : null
    return { play: box(play), panel: box(panel), bar: box(bar) }
}
function switcher() {
    return box(document.getElementById('DrawerButton'))
}
function songSheet() {
    return box(document.querySelector('[aria-label="Song"]'))
}
function tuneDialog() {
    return document.querySelector('[aria-label^="Auto-tune"]')
}
function hit(el) {
    if (!el) return { ok: false, found: false, tag: '', label: '' }
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    const top = document.elementFromPoint(x, y)
    const ok = top === el || (top != null && el.contains(top))
    return {
        ok,
        found: true,
        x, y,
        tag: top ? top.tagName : '',
        label: top ? (top.getAttribute('aria-label') || top.id || top.textContent || '').trim().slice(0, 40) : '',
    }
}
function nameEl(card, name) {
    return [...card.querySelectorAll('span')].find((el) => {
        const text = el.textContent || ''
        return text === name || text === name + ' ·' || el.getAttribute('title') === name
    }) || null
}
function headerOf(card) {
    const slider = card.querySelector('[role="slider"]')
    if (!slider) return null
    const head = [...card.children].find((el) => el.contains(slider))
    const chips = [...head.querySelectorAll('button')].filter((button) => {
        const label = button.getAttribute('aria-label') || ''
        return label.indexOf('Rename') !== 0
    })
    const tune = chips.find((button) => (button.textContent || '').indexOf('Tune') === 0)
    const key = chips.find((button) => button !== tune)
    const headBox = box(head)
    const tuneBox = box(tune)
    const keyBox = box(key)
    const pie = box(slider)
    return {
        name: (card.id || '').replace('loop-track-', ''),
        pieX: pie ? pie.x : null,
        keyX: keyBox ? keyBox.x : null,
        tuneX: tuneBox ? tuneBox.x : null,
        keyY: keyBox && headBox ? keyBox.y - headBox.y : null,
        tuneY: tuneBox && headBox ? tuneBox.y - headBox.y : null,
        rowH: headBox ? headBox.height : null,
        pie,
        keyText: key ? key.textContent : '',
        tuneText: tune ? tune.textContent : '',
    }
}
function headers() {
    return [...document.querySelectorAll('[id^="loop-track-"]')].map(headerOf).filter(Boolean)
}
function longNameInfo() {
    const card = [...document.querySelectorAll('[id^="loop-track-"]')].find((el) => (el.textContent || '').indexOf(LONG) >= 0)
    if (!card) return null
    const el = nameEl(card, LONG)
    if (!el) return null
    const style = getComputedStyle(el)
    const nameBox = el.getBoundingClientRect()
    const cardBox = card.getBoundingClientRect()
    return {
        title: el.getAttribute('title'),
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        text: el.textContent,
        textOverflow: style.textOverflow,
        overflowX: style.overflowX,
        whiteSpace: style.whiteSpace,
        minWidth: style.minWidth,
        display: style.display,
        right: nameBox.right,
        cardRight: cardBox.right,
    }
}
function scrollParent(el) {
    let node = el ? el.parentElement : null
    while (node) {
        const style = getComputedStyle(node)
        if (/(auto|scroll)/.test(style.overflowY)) return node
        node = node.parentElement
    }
    return document.documentElement
}
function columnInfo() {
    const card = document.querySelector('[id^="loop-track-"]')
    const title = [...document.querySelectorAll('h1')].find((el) => el.textContent === 'Voice Looper')
    const list = card ? card.parentElement : null
    const header = title ? title.parentElement : null
    const scroller = scrollParent(header || list)
    const frame = scroller.getBoundingClientRect()
    return {
        list: box(list),
        header: box(header),
        mid: frame.left + scroller.clientWidth / 2,
    }
}
function laneInfo() {
    const sheet = document.querySelector('[aria-label="Song"]')
    if (!sheet) return []
    return [...sheet.querySelectorAll('span')].filter((el) => el.textContent && el.textContent.trim().length > 0).map((el) => {
        const style = getComputedStyle(el)
        return {
            text: (el.textContent || '').trim(),
            title: el.getAttribute('title'),
            nowrap: style.whiteSpace === 'nowrap',
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            height: el.getBoundingClientRect().height,
        }
    })
}
function tabInfo() {
    const sheet = document.querySelector('[aria-label="Song"]')
    if (!sheet) return null
    const buttons = [...sheet.querySelectorAll('button')]
    const names = ['Song', 'Mic', 'Chords', 'Distort', 'Revisions', 'Other']
    const tabs = names.map((name) => buttons.find((button) => (button.textContent || '').trim() === name)).filter(Boolean)
    if (tabs.length === 0) return null
    const strip = tabs[0].parentElement
    const stripBox = box(strip)
    const last = tabs[tabs.length - 1]
    last.scrollIntoView({ inline: 'end', block: 'nearest' })
    const after = box(last)
    const style = getComputedStyle(strip)
    return {
        count: tabs.length,
        overflowX: style.overflowX,
        strip: stripBox,
        last: after,
        lastClipped: last.scrollWidth > last.clientWidth + 1,
        lastInside: after.right <= strip.getBoundingClientRect().right + 1.5 && after.left >= strip.getBoundingClientRect().left - 1.5,
    }
}
function closeLabels() {
    return {
        close: document.querySelectorAll('[aria-label="Close song tools"]').length,
        handle: document.querySelectorAll('[aria-label="Song tools handle"]').length,
    }
}
function libraryTrack() {
    try {
        const raw = JSON.parse(localStorage.getItem('splash-looper-songs') || 'null')
        const song = raw && raw.songs && raw.songs[0]
        const track = song && song.tracks && song.tracks[0]
        if (!track) return null
        return {
            id: track.id,
            name: track.name,
            audioId: track.audioId,
            strength: track.strength,
            bypass: track.bypass,
            bars: track.bars,
            count: song.tracks.length,
            names: song.tracks.map((item) => item.name),
        }
    } catch (err) {
        return null
    }
}
function tuneChip(card) {
    return [...card.querySelectorAll('button')].find((button) => (button.textContent || '').indexOf('Tune') === 0) || null
}
function selectedBars(card) {
    const buttons = [...card.querySelectorAll('button')]
    const lengths = buttons.filter((button) => /^(1 bar|2 bars|4 bars|8 bars|Free)$/.test((button.textContent || '').trim()))
    const on = lengths.find((button) => {
        const bg = getComputedStyle(button).backgroundColor
        return bg === 'rgb(47, 122, 69)'
    })
    return on ? on.textContent.trim() : ''
}
function waveMark(card) {
    const canvas = card ? card.querySelector('canvas') : null
    if (!canvas) return { green: 0, sum: 0 }
    const ctx = canvas.getContext('2d')
    if (!ctx) return { green: 0, sum: 0 }
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let green = 0
    let sum = 0
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 1] > data[i] + 25 && data[i + 1] > 70 && data[i + 2] < 140) green++
        if (i % 16 === 0) sum = (sum + data[i] + data[i + 1] * 3 + data[i + 2] * 7) % 1000003
    }
    return { green, sum }
}
async function seedTake() {
    const rate = new AudioContext().sampleRate
    const samples = new Float32Array(rate)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(2 * Math.PI * 220 * i / rate) * 0.4
    const audioId = hashSamples(samples) + 'r' + rate
    const library = {
        version: 1,
        activeId: 'song-1',
        songs: [{
            id: 'song-1',
            name: 'Song 1',
            bpm: 90,
            tracks: [{
                id: 'track-1',
                name: 'Track 1',
                root: 0,
                scale: 'Major',
                strength: 40,
                bypass: false,
                volume: 80,
                muted: false,
                bars: 4,
                audioId,
            }],
        }],
    }
    localStorage.setItem('splash-looper-songs', JSON.stringify(library))
    await new Promise((resolve, reject) => {
        const request = indexedDB.open('splash-looper', 1)
        request.onupgradeneeded = () => {
            const db = request.result
            if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio')
        }
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
            const db = request.result
            const tx = db.transaction('audio', 'readwrite')
            tx.objectStore('audio').put({ samples, rate, refs: 1 }, audioId)
            tx.oncomplete = () => resolve(audioId)
            tx.onerror = () => reject(tx.error)
        }
    })
    return { audioId, rate }
}
function seedFour() {
    localStorage.setItem('splash-looper-songs', JSON.stringify({
        version: 1,
        activeId: 'song-1',
        songs: [{
            id: 'song-1',
            name: 'Song 1',
            bpm: 90,
            tracks: [
                { id: 'track-a', name: 'A', strength: 0, bars: 'free', root: 0, scale: 'Major', bypass: false },
                { id: 'track-1', name: 'Track 1', strength: 0, bars: 'free', root: 0, scale: 'Major', bypass: false },
                { id: 'track-long', name: LONG, strength: 0, bars: 'free', root: 0, scale: 'Major', bypass: false },
                { id: 'track-4', name: 'Track 4', strength: 0, bars: 'free', root: 0, scale: 'Major', bypass: false },
            ],
        }],
    }))
}
function clearStore() {
    localStorage.removeItem('splash-looper-songs')
    localStorage.removeItem('settings')
}
async function openLooper() {
    window.dispatchEvent(new Event('splashcall-dismiss-intro'))
    const drawer = document.getElementById('DrawerButton')
    if (!drawer) throw new Error('no Cards button')
    drawer.click()
    for (let i = 0; i < 40 && !document.getElementById('VoiceLooper'); i++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
    }
    const tile = document.getElementById('VoiceLooper')
    if (!tile) throw new Error('no Voice Looper card')
    tile.scrollIntoView({ block: 'nearest', inline: 'center' })
    tile.click()
    for (let i = 0; i < 50 && !document.getElementById('VoiceLooperPlay'); i++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
    }
    if (!document.getElementById('VoiceLooperPlay')) throw new Error('looper did not open')
    await new Promise((resolve) => setTimeout(resolve, 80))
    if (document.getElementById('VoiceLooper')) document.getElementById('DrawerButton').click()
    for (let i = 0; i < 20 && document.getElementById('VoiceLooper'); i++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
    }
    window.dispatchEvent(new Event('splashcall-dismiss-intro'))
    await new Promise((resolve) => setTimeout(resolve, 420))
}
function resultsText() {
    const node = document.getElementById('VoiceLooperTestResults')
    return node ? node.innerText : ''
}
function boxSize(el) {
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { w: r.width, h: r.height }
}
function tapReport() {
    const card = document.querySelector('[id^="loop-track-"]')
    const rename = document.querySelector('[aria-label^="Rename "]')
    const headerTune = card ? [...card.querySelectorAll('button')].find((button) => (button.textContent || '').indexOf('Tune') === 0) : null
    const dialog = tuneDialog()
    const key = dialog ? [...dialog.querySelectorAll('button')].find((button) => (button.textContent || '').trim() === 'C') : null
    const close = dialog ? [...dialog.querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === 'Close') : null
    const sheetTune = dialog ? [...dialog.querySelectorAll('button')].filter((button) => (button.textContent || '').indexOf('Tune') === 0).pop() : null
    const song = document.querySelector('[aria-label="Song"]')
    const steps = song ? [...song.querySelectorAll('button')].filter((button) => /^[+\\-\u2212]$/.test((button.textContent || '').trim())) : []
    return {
        rename: boxSize(rename),
        headerTune: boxSize(headerTune),
        key: boxSize(key),
        close: boxSize(close),
        sheetTune: boxSize(sheetTune),
        steps: steps.map(boxSize),
    }
}
function tuneHits() {
    const dialog = tuneDialog()
    if (!dialog) return { open: false }
    dialog.scrollTop = dialog.scrollHeight
    const volume = dialog.querySelector('[aria-label="Volume"]')
    const tune = [...dialog.querySelectorAll('button')].filter((button) => (button.textContent || '').indexOf('Tune') === 0).pop()
    return { open: true, volume: hit(volume), tune: hit(tune), dialog: box(dialog) }
}
`

let cdp

async function evalPage(expression) {
    return cdp.eval(expression)
}

async function run(body) {
    return evalPage('(async () => {\n' + PAGE + '\n' + body + '\n})()')
}

async function go(viewport) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: 1,
        mobile: viewport.width < 800,
    })
    const coarse = viewport.width < 800
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: coarse, maxTouchPoints: 5 })
    await cdp.send('Emulation.setEmulatedMedia', {
        media: 'screen',
        features: [
            { name: 'pointer', value: coarse ? 'coarse' : 'fine' },
            { name: 'hover', value: coarse ? 'none' : 'hover' },
        ],
    })
    await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/' })
    await sleep(400)
    for (let i = 0; i < 40; i++) {
        const ready = await evalPage(`!!document.getElementById('DrawerButton')`)
        if (ready) return
        await sleep(150)
    }
    throw new Error('app did not boot at ' + viewport.name)
}

async function shot(name) {
    await sleep(250)
    const image = await cdp.send('Page.captureScreenshot', { format: 'png' })
    const file = path.join(outDir, name + '.png')
    fs.writeFileSync(file, Buffer.from(image.data, 'base64'))
    return file
}

async function clickTest() {
    const point = await evalPage(`(() => {
        const el = document.getElementById('VoiceLooperTest')
        if (!el) return null
        el.scrollIntoView({ block: 'center', inline: 'nearest' })
        const r = el.getBoundingClientRect()
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })()`)
    if (point == null) throw new Error('no Test button')
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 })
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 })
}

function assert(list, cond, message) {
    list.push({ pass: Boolean(cond), message })
}

async function main() {
    await waitForOk('http://127.0.0.1:' + port + '/', 50)
    const version = await waitForJson('http://127.0.0.1:9333/json/version', 40)
    const list = await waitForJson('http://127.0.0.1:9333/json/list', 10)
    const page = list.find((target) => target.type === 'page')
    const socketUrl = page && page.webSocketDebuggerUrl ? page.webSocketDebuggerUrl : version.webSocketDebuggerUrl
    const ws = new WebSocket(socketUrl)
    await new Promise((resolve, reject) => {
        ws.addEventListener('open', resolve)
        ws.addEventListener('error', reject)
    })
    cdp = new Cdp(ws)
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')

    const report = { viewports: [], checks: [] }
    for (const viewport of VIEWPORTS) {
        const block = { viewport, states: {}, checks: [] }
        console.log('viewport ' + viewport.name)
        try {
            await go(viewport)
            await run('clearStore(); return true')
            await go(viewport)
            await run('await openLooper(); return true')
            block.states.idle = await shot(viewport.name + '-idle')
            const idle = await run('return { dock: dock(), switcher: switcher(), column: columnInfo(), tracks: headers().length }')
            block.idle = roundTree(idle)
            console.log('  idle')

            await run('seedFour(); return true')
            await go(viewport)
            await run(`await openLooper(); return true`)
            await run(`const card = document.getElementById('loop-track-track-long')
                if (card) card.scrollIntoView({ block: 'start', inline: 'nearest' })
                return true`)
            block.states.tracks = await shot(viewport.name + '-tracks')
            const tracks = await run('return { headers: headers(), longName: longNameInfo(), column: columnInfo(), dock: dock(), switcher: switcher() }')
            block.tracks = roundTree(tracks)
            console.log('  tracks')

            await run(`const card = document.getElementById('loop-track-track-1')
                const tune = [...card.querySelectorAll('button')].find((button) => (button.textContent || '').indexOf('Tune') === 0)
                tune.scrollIntoView({ block: 'start' })
                tune.click()
                return true`)
            await sleep(200)
            await run('const dialog = tuneDialog(); if (dialog) dialog.scrollTop = dialog.scrollHeight; return true')
            block.states.tune = await shot(viewport.name + '-tune')
            const tune = await run('return Object.assign(tuneHits(), { taps: tapReport() })')
            block.tune = roundTree(tune)
            await run(`const opener = document.querySelector('[aria-label="Open song tools"]')
                if (opener) opener.click()
                return true`)
            await sleep(150)
            const tuneWithSong = await run('return tuneHits()')
            block.tuneWithSong = roundTree(tuneWithSong)
            await run(`const dialog = tuneDialog()
                const close = dialog && [...dialog.querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === 'Close')
                if (close) close.click()
                return true`)
            console.log('  tune')

            await run(`const opener = document.querySelector('[aria-label="Open song tools"]')
                if (opener) opener.click()
                return true`)
            await sleep(200)
            block.states.song = await shot(viewport.name + '-song')
            const song = await run('return { sheet: songSheet(), switcher: switcher(), dock: dock(), lanes: laneInfo(), tabs: tabInfo(), labels: closeLabels(), taps: tapReport() }')
            block.song = roundTree(song)
            console.log('  song')

            await run('return await seedTake()')
            await go(viewport)
            await run('await openLooper(); return true')
            let energy = 0
            for (let i = 0; i < 30; i++) {
                const mark = await run(`return waveMark(document.getElementById('loop-track-track-1'))`)
                energy = mark && mark.green ? mark.green : 0
                if (energy > 0) break
                await sleep(150)
            }
            const before = await run(`const card = document.getElementById('loop-track-track-1')
                const mark = waveMark(card)
                return {
                    tune: tuneChip(card) ? tuneChip(card).textContent.trim() : '',
                    bars: selectedBars(card),
                    green: mark.green,
                    sum: mark.sum,
                    stored: libraryTrack(),
                }`)
            block.beforeTest = roundTree(before)
            await clickTest()
            let results = ''
            for (let i = 0; i < 80; i++) {
                results = await run('return resultsText()')
                if (results && results.indexOf('Magic wand') >= 0) break
                await sleep(250)
            }
            await sleep(700)
            const after = await run(`const card = document.getElementById('loop-track-track-1')
                const mark = waveMark(card)
                return {
                    tune: tuneChip(card) ? tuneChip(card).textContent.trim() : '',
                    bars: selectedBars(card),
                    green: mark.green,
                    sum: mark.sum,
                    stored: libraryTrack(),
                    results: resultsText(),
                }`)
            block.afterTest = roundTree(after)
            block.states.test = await shot(viewport.name + '-test')
            judge(block, viewport, before, after, idle, tracks, tune, tuneWithSong, song)
        } catch (err) {
            block.error = err instanceof Error ? err.message : String(err)
            block.checks.push('ERROR ' + block.error)
        }
        report.viewports.push(block)
        report.checks.push(...block.checks.map((line) => viewport.name + ' ' + line))
    }

    const failed = report.checks.filter((line) => line.indexOf(' FAIL') >= 0 || line.indexOf('ERROR') >= 0)
    report.failed = failed.length
    report.passed = report.checks.filter((line) => line.indexOf(' PASS') >= 0).length
    fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2))
    console.log(report.checks.join('\n'))
    console.log('passed ' + report.passed + ' failed ' + report.failed)
    console.log('report ' + path.join(outDir, 'report.json'))
    await shutdown()
    if (check && (failed.length > 0 || report.passed === 0)) process.exitCode = 1
}

function judge(block, viewport, before, after, idle, tracks, tune, tuneWithSong, song) {
    const checks = block.checks
    const sw = idle && idle.switcher
    const bar = idle && idle.dock && idle.dock.bar
    const play = idle && idle.dock && idle.dock.play
    const sheet = song && song.sheet
    assertLine(checks, sw && bar && bar.right <= sw.left - 8, 'bar clears switcher by 8px (' + fmt(bar) + ' vs switcher ' + fmt(sw) + ')')
    assertLine(checks, sw && sheet && sheet.right <= sw.left - 8, 'sheet clears switcher by 8px (' + fmt(sheet) + ')')
    if (viewport.width === 1280) {
        assertLine(checks, bar && bar.width <= 400, 'desktop bar hugs its buttons (' + (bar && bar.width) + ')')
        assertLine(checks, bar && bar.width >= 240, 'desktop bar still holds the buttons (' + (bar && bar.width) + ')')
        assertLine(checks, play && play.left <= 40, 'Play left edge <= 40 (' + (play && play.left) + ')')
        const dialog = tune && tune.dialog
        const list = tracks && tracks.column && tracks.column.list
        assertLine(checks, dialog && list && dialog.width <= list.width + 1, 'tune sheet is no wider than the list (' + (dialog && dialog.width) + ' vs ' + (list && list.width) + ')')
        assertLine(checks, dialog && sw && dialog.right <= sw.left - 8, 'tune sheet clears the switcher (' + fmt(dialog) + ')')
        assertLine(checks, dialog && list && Math.abs((dialog.left + dialog.width / 2) - (list.left + list.width / 2)) <= 16, 'tune sheet is centered on the list')
        const header = tracks && tracks.column && tracks.column.header
        assertLine(checks, list && list.width <= 724, 'list width <= 720 (' + (list && list.width) + ')')
        assertLine(checks, header && header.width <= 724, 'header width <= 720 (' + (header && header.width) + ')')
        const mid = tracks && tracks.column && tracks.column.mid
        assertLine(checks, list && mid != null && Math.abs((list.left + list.width / 2) - mid) <= 2, 'list is centered')
        assertLine(checks, header && mid != null && Math.abs((header.left + header.width / 2) - mid) <= 2, 'header is centered')
    }
    const heads = tracks && tracks.headers ? tracks.headers : []
    assertLine(checks, heads.length === 4, 'four track headers (' + heads.length + ')')
    if (heads.length >= 2) {
        const base = heads[0]
        heads.slice(1).forEach((head) => {
            assertLine(checks, near(head.pieX, base.pieX), head.name + ' pie x matches (' + head.pieX + ' vs ' + base.pieX + ')')
            assertLine(checks, near(head.keyX, base.keyX), head.name + ' key x matches')
            assertLine(checks, near(head.tuneX, base.tuneX), head.name + ' tune x matches')
            assertLine(checks, near(head.rowH, base.rowH), head.name + ' row height matches (' + head.rowH + ' vs ' + base.rowH + ')')
            assertLine(checks, near(head.tuneY, base.tuneY), head.name + ' tune y matches (' + head.tuneY + ' vs ' + base.tuneY + ')')
            assertLine(checks, near(head.keyY, base.keyY), head.name + ' key y matches')
        })
    }
    const longName = tracks && tracks.longName
    const ellipsisStyles = longName && longName.textOverflow === 'ellipsis' && longName.overflowX === 'hidden' && longName.whiteSpace === 'nowrap' && longName.minWidth === '0px'
    assertLine(checks, ellipsisStyles, 'long name uses ellipsis styles (' + (longName && longName.textOverflow) + ')')
    assertLine(checks, longName && longName.right <= longName.cardRight + 1, 'long name stays inside its card')
    if (viewport.width <= 412) {
        assertLine(checks, longName && longName.scrollWidth > longName.clientWidth, 'long name ellipsizes')
    }
    if (viewport.width === 1280) {
        const clipped = longName && longName.scrollWidth > longName.clientWidth + 1
        assertLine(checks, ellipsisStyles && longName && longName.title === LONG_NAME && (clipped || longName.clientWidth + 1 >= longName.scrollWidth) && longName.right <= longName.cardRight + 1, 'desktop long name ellipsizes instead of hard-clipping (' + (longName && Math.round(longName.clientWidth)) + 'px box / ' + (longName && Math.round(longName.scrollWidth)) + 'px text)')
    }
    assertLine(checks, longName && longName.title === LONG_NAME, 'long name title attribute')
    if (viewport.width <= 412) {
        const phoneDialog = tune && tune.dialog
        assertLine(checks, phoneDialog && phoneDialog.width >= viewport.width - 2, 'tune sheet stays full width on a phone (' + (phoneDialog && phoneDialog.width) + ')')
    }
    assertLine(checks, tune && tune.volume && tune.volume.ok, 'volume slider is the hit target (' + (tune && tune.volume && tune.volume.label) + ')')
    assertLine(checks, tune && tune.tune && tune.tune.ok, 'tune chip is the hit target (' + (tune && tune.tune && tune.tune.label) + ')')
    assertLine(checks, tuneWithSong && tuneWithSong.volume && tuneWithSong.volume.ok, 'volume slider stays hittable with song tools open')
    assertLine(checks, tuneWithSong && tuneWithSong.tune && tuneWithSong.tune.ok, 'tune chip stays hittable with song tools open')
    const labels = song && song.labels
    assertLine(checks, labels && labels.close === 1, 'one Close song tools label (' + (labels && labels.close) + ')')
    assertLine(checks, labels && labels.handle === 1, 'song tools handle has its own label')
    const tabs = song && song.tabs
    assertLine(checks, tabs && tabs.count === 6 && tabs.lastInside && !tabs.lastClipped, 'song tabs fit or scroll (' + (tabs && tabs.count) + ')')
    const taps = tune && tune.taps
    const steps = song && song.taps && song.taps.steps ? song.taps.steps : []
    const tall = (box, min) => box && box.h >= min - 0.5 && box.w >= min - 0.5
    if (viewport.width <= 412) {
        assertLine(checks, tall(taps && taps.rename, 44), 'rename tap is 44px (' + fmtTap(taps && taps.rename) + ')')
        assertLine(checks, tall(taps && taps.close, 44), 'close tap is 44px (' + fmtTap(taps && taps.close) + ')')
        assertLine(checks, taps && taps.headerTune && taps.headerTune.h >= 43.5, 'header tune chip is 44px tall (' + fmtTap(taps && taps.headerTune) + ')')
        assertLine(checks, taps && taps.key && taps.key.h >= 43.5, 'key chip is 44px tall (' + fmtTap(taps && taps.key) + ')')
        assertLine(checks, taps && taps.sheetTune && taps.sheetTune.h >= 43.5, 'sheet tune chip is 44px tall (' + fmtTap(taps && taps.sheetTune) + ')')
    }
    assertLine(checks, steps.length >= 4 && steps.every((step) => tall(step, 44)), 'song steppers are 44px (' + steps.map(fmtTap).join(', ') + ')')
    const lanes = song && song.lanes ? song.lanes : []
    const longLane = lanes.find((lane) => lane.text.indexOf('A very long') === 0)
    assertLine(checks, longLane && longLane.nowrap && longLane.height <= 22, 'long lane name is one line (' + (longLane && longLane.height) + ')')
    assertLine(checks, before && before.tune === 'Tune: On' && before.bars === '4 bars' && before.green > 0, 'pre-recorded Track 1 is loaded (' + (before && before.tune) + ' ' + (before && before.bars) + ' green ' + (before && before.green) + ')')
    const sameTune = after && before && after.tune === before.tune
    const sameBars = after && before && after.bars === before.bars
    const sameEnergy = after && before && after.sum === before.sum && after.green > 0
    const sameAudio = after && before && after.stored && before.stored && after.stored.audioId === before.stored.audioId && after.stored.strength === before.stored.strength && after.stored.bypass === before.stored.bypass && after.stored.bars === before.stored.bars && after.stored.count === 1
    assertLine(checks, sameTune && sameBars && sameEnergy && sameAudio, 'Test leaves Track 1 unchanged')
    const text = after && after.results ? after.results : ''
    ;['Saved', 'Waveform', 'Playback', 'Auto-tune', 'Magic wand'].forEach((name) => {
        assertLine(checks, text.indexOf('Pass · ' + name) >= 0, 'Test passes ' + name)
    })
}

function assertLine(list, cond, message) {
    list.push((cond ? ' PASS ' : ' FAIL ') + message)
}

function near(a, b) {
    return typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1
}

function fmtTap(box) {
    if (!box) return 'missing'
    return Math.round(box.w) + 'x' + Math.round(box.h)
}

function fmt(box) {
    if (!box) return 'missing'
    return 'l=' + Math.round(box.left) + ' r=' + Math.round(box.right) + ' w=' + Math.round(box.width)
}

function roundTree(value) {
    if (Array.isArray(value)) return value.map(roundTree)
    if (value && typeof value === 'object') {
        const next = {}
        Object.keys(value).forEach((key) => { next[key] = roundTree(value[key]) })
        return next
    }
    if (typeof value === 'number') return Math.round(value * 10) / 10
    return value
}

async function shutdown() {
    try { chrome.kill('SIGKILL') } catch (err) { /* already gone */ }
    try { server.kill('SIGKILL') } catch (err) { /* already gone */ }
}

process.on('SIGINT', () => { shutdown().then(() => process.exit(1)) })
main().catch(async (err) => {
    console.error(err)
    await shutdown()
    process.exit(1)
})
