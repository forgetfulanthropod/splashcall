#!/usr/bin/env node
/**
 * Headless check that the Maze difficulty slider is wide enough to use.
 * See docs/maze-slider-width-spec.md.
 *
 *   node scripts/maze-slider-width.mjs --url https://splashcall.vercel.app
 *   node scripts/maze-slider-width.mjs --url http://127.0.0.1:4173 --out /tmp/maze-slider
 *
 * Exits 1 if any viewport's [data-reach-slider-input] is narrower than 120px.
 */
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const here = path.dirname(fileURLToPath(import.meta.url))

function loadPlaywright() {
    const tried = []
    const candidates = [
        'playwright',
        path.resolve(here, '../node_modules/playwright'),
    ]
    for (const id of candidates) {
        try {
            return require(id)
        } catch (err) {
            tried.push(id + ': ' + (err && err.code ? err.code : err))
        }
    }
    throw new Error('Cannot find playwright. Install it or run from a tree that has it.\n' + tried.join('\n'))
}

const { chromium } = loadPlaywright()

const args = process.argv.slice(2)
const urlIdx = args.indexOf('--url')
const outIdx = args.indexOf('--out')
const baseURL = urlIdx >= 0 ? args[urlIdx + 1] : 'https://splashcall.vercel.app'
const outDir = path.resolve(outIdx >= 0 ? args[outIdx + 1] : path.join(here, '..', 'maze-slider-shots'))
const MIN_WIDTH = 120
const SWITCHER_RIGHT_GUTTER = 120
const viewports = [
    { name: 'desktop-1280x800', width: 1280, height: 800, isMobile: false },
    { name: 'desktop-1920x1080', width: 1920, height: 1080, isMobile: false },
    { name: 'mobile-390x844', width: 390, height: 844, isMobile: true },
]

fs.mkdirSync(outDir, { recursive: true })

async function openMazeSettings(page) {
    await page.goto(baseURL.replace(/\/?$/, '/'), { waitUntil: 'networkidle', timeout: 60000 })
    const cards = page.locator('#DrawerButton')
    await cards.waitFor({ state: 'visible', timeout: 15000 })
    await cards.click()
    const maze = page.locator('#Maze').first()
    await maze.waitFor({ state: 'visible', timeout: 10000 })
    await maze.click()
    const settings = page.getByRole('button', { name: 'Settings' }).first()
    await settings.waitFor({ state: 'visible', timeout: 10000 })
    await settings.click()
    await page.getByText('easy', { exact: true }).first().waitFor({ timeout: 8000 })
}

const results = []
let failed = false
const browser = await chromium.launch({
    headless: true,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
})

for (const vp of viewports) {
    const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        isMobile: vp.isMobile,
        hasTouch: vp.isMobile,
        deviceScaleFactor: 1,
        permissions: ['microphone'],
    })
    const page = await context.newPage()
    const row = { viewport: vp.name, width: null, switcherRight: null, ok: false, error: null }
    try {
        await openMazeSettings(page)
        const measure = await page.evaluate(() => {
            const input = document.querySelector('[data-reach-slider-input]')
            const handle = document.querySelector('[data-reach-slider-handle]')
            const switcher = document.getElementById('DrawerButton')
            const box = (el) => {
                if (!el) return null
                const r = el.getBoundingClientRect()
                return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }
            }
            return { input: box(input), handle: box(handle), switcher: box(switcher), innerWidth: window.innerWidth }
        })
        await page.screenshot({ path: path.join(outDir, vp.name + '-settings.png') })
        const slider = measure.input
        row.width = slider ? slider.width : null
        row.switcherRight = measure.switcher ? measure.switcher.right : null
        row.innerWidth = measure.innerWidth
        const wideEnough = slider != null && slider.width >= MIN_WIDTH
        const switcherOnRight = measure.switcher != null
            && measure.switcher.right > measure.innerWidth - SWITCHER_RIGHT_GUTTER
        row.ok = wideEnough && switcherOnRight
        if (!row.ok) {
            failed = true
            row.error = !wideEnough
                ? `slider width ${row.width}px is below ${MIN_WIDTH}px`
                : `card switcher right edge ${row.switcherRight} is not in the right ${SWITCHER_RIGHT_GUTTER}px gutter`
        }
        console.log(
            (row.ok ? 'PASS' : 'FAIL') + ' ' + vp.name
            + ' slider=' + (row.width == null ? 'missing' : row.width.toFixed(1) + 'px')
            + ' switcherRight=' + (row.switcherRight == null ? 'missing' : row.switcherRight.toFixed(1))
            + (row.error ? '  ' + row.error : '')
        )
    } catch (err) {
        failed = true
        row.error = String(err)
        console.log('FAIL ' + vp.name + '  ' + row.error)
        await page.screenshot({ path: path.join(outDir, vp.name + '-error.png') }).catch(() => {})
    }
    results.push(row)
    await context.close()
}

await browser.close()
fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify({ baseURL, minWidth: MIN_WIDTH, results }, null, 2))
if (failed) {
    console.error('Maze difficulty slider width check failed. Results: ' + path.join(outDir, 'results.json'))
    process.exit(1)
}
console.log('All viewports passed (slider >= ' + MIN_WIDTH + 'px, card switcher on the right).')
