import { Page } from '@playwright/test'
import { expect, test } from './test-base'
import { PLAY_RADIUS } from '../src/cards/open-world/constants'
import { generateWorld } from '../src/cards/open-world/worldgen'
import { bindTerrainLayout, pondRimY, terrainHeight } from '../src/cards/open-world/terrain'

// Zelda world-density guards (Designer ZELDA-UPGRADE-SPEC.md section 6, gate G5, plus the perf budget).
//
// Baseline assertions hold on main 7e49445 (Pass 4A + 4B): 135 m play radius, >= 12 m playable relief
// in every biome, the Meadow pond basin dips >= 0.35 m below its rim, 5-6 landmarks per biome, and no
// console/page errors.
//
// Strict G5 assertions (relief >= 18 m, buildings >= 5 per hub, trees >= the per-biome minimum) run
// only once window.__openWorld exposes the Pass 5A/5B metadata (getBuildings, getForestZones,
// getCliffZones, getTerrainInfo) or when ZELDA_STRICT=1. Until then the measured values are logged as
// annotations marked "pending Pass 5A/5B hook", so CI stays green on 7e49445 and tightens by itself
// when the hooks land.

export const ZELDA_TARGETS = {
    minReliefM: 18,
    minBuildingsPerHub: 5,
    minTreesPerBiome: 120,
    minTreesByBiome: { meadow: 150, frost: 150, ember: 120, dunes: 90, beach: 90 } as { [biome: string]: number },
    minPondDipM: 0.35,
    maxIdleHudP7Pct: 15,
    maxIdleHudDkPct: 10,
    maxBandP7Pct: 24,
    maxBandDkPct: 16,
    minTouchPx: 44,
    maxDrawsDesktop: 140,
    maxDrawsPixel7: 110,
    maxTriangles: 120000,
}

// Baseline floors that 7e49445 meets today.
const BASELINE = { minPlayRadiusM: 100, minReliefM: 12, minLandmarks: 5 }

const BIOMES = [
    { biome: 'meadow', idea: 'meadow' },
    { biome: 'beach', idea: 'a quiet beach' },
    { biome: 'ember', idea: 'ember ridge' },
    { biome: 'dunes', idea: 'sand dunes at noon' },
    { biome: 'frost', idea: 'frost' },
]

type SourceMetrics = { reliefM: number, pondDipM: number | null, landmarks: number }

// Playable relief: min/max of the shared terrain height inside the rim start (122 m), 2 m grid.
function sourceMetrics(idea: string): SourceMetrics {
    const world = generateWorld(idea)
    bindTerrainLayout(world)
    let min = Infinity
    let max = -Infinity
    for (let x = -PLAY_RADIUS; x <= PLAY_RADIUS; x += 2) {
        for (let z = -PLAY_RADIUS; z <= PLAY_RADIUS; z += 2) {
            if (Math.hypot(x, z) > 122) continue
            const h = terrainHeight(x, z, world.hills)
            if (h < min) min = h
            if (h > max) max = h
        }
    }
    const pond = world.landmarks.filter((mark: { kind: string }) => mark.kind === 'pond')[0]
    const pondDipM = pond == null ? null : pondRimY(pond, world.hills) - terrainHeight(pond.x, pond.z, world.hills)
    return { reliefM: Number((max - min).toFixed(2)), pondDipM: pondDipM == null ? null : Number(pondDipM.toFixed(3)), landmarks: world.landmarks.length }
}

type HookMeta = {
    keys: string[]
    buildings: number | null
    forestZones: number | null
    treesFromZones: number | null
    cliffZones: number | null
    terrainRelief: number | null
    playRadius: number | null
    wildFoes: number | null
}

// Reads the Pass 5A window.__openWorld metadata when present. Never throws on 7e49445.
function readHookMetaInPage(): HookMeta {
    const hook = (window as unknown as { __openWorld?: Record<string, unknown> }).__openWorld || {}
    const call = (name: string): unknown => {
        const fn = hook[name]
        if (typeof fn !== 'function') return undefined
        try { return (fn as () => unknown).call(hook) } catch (e) { return undefined }
    }
    const len = (v: unknown): number | null => Array.isArray(v) ? v.length : null
    const buildings = call('getBuildings')
    const zones = call('getForestZones')
    let treesFromZones: number | null = null
    if (Array.isArray(zones)) {
        let sum = 0
        let counted = false
        for (const zone of zones) {
            const z = zone as { trees?: unknown, treeCount?: unknown }
            if (typeof z.treeCount === 'number') { sum += z.treeCount; counted = true }
            else if (typeof z.trees === 'number') { sum += z.trees; counted = true }
            else if (Array.isArray(z.trees)) { sum += z.trees.length; counted = true }
        }
        treesFromZones = counted ? sum : null
    }
    const terrain = call('getTerrainInfo') as { playRadius?: unknown, relief?: unknown } | undefined
    const treeCount = hook.treeCount
    return {
        keys: Object.keys(hook).filter(k => /^(get|set|apply|hit|scan|trigger|interact)[A-Z]/.test(k)),
        buildings: len(buildings),
        forestZones: len(zones),
        treesFromZones: treesFromZones != null ? treesFromZones : (typeof treeCount === 'number' ? treeCount : null),
        cliffZones: len(call('getCliffZones')),
        terrainRelief: terrain != null && typeof terrain.relief === 'number' ? terrain.relief : null,
        playRadius: terrain != null && typeof terrain.playRadius === 'number' ? terrain.playRadius : null,
        wildFoes: len(call('getWildFoes')),
    }
}

function watchErrors(page: Page): string[] {
    const errors: string[] = []
    page.on('pageerror', error => errors.push('pageerror: ' + error.message))
    page.on('console', message => {
        if (message.type() !== 'error') return
        const text = message.text()
        if (text.indexOf('Failed to load resource') >= 0) return
        if (text.indexOf('Peer signaling server is not configured') >= 0) return
        errors.push('console.error: ' + text)
    })
    return errors
}

async function stubOffline(page: Page): Promise<void> {
    await page.route('**/api/**', route => route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'offline test' }) }))
    const offline = (route: { fulfill: (o: { status: number, contentType: string, body: string }) => Promise<void> }) => route.fulfill({
        status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Offline test mode (xAI blocked)' }),
    })
    await page.route('**/api/imagine-world', offline)
    await page.route('**/api/world-talk', offline)
}

async function worldKey(page: Page): Promise<string> {
    return page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { seed: () => number, landmarks: () => { x: number }[] } }).__openWorld
        return hook == null ? '' : hook.seed() + '|' + hook.landmarks().map(m => m.x).join(',')
    })
}

async function imagine(page: Page, idea: string): Promise<void> {
    const before = await worldKey(page)
    await page.locator('[data-world-menu-toggle]').click()
    await expect(page.locator('[data-control="world-menu"]')).toBeVisible({ timeout: 10000 })
    await page.evaluate((value) => {
        const input = document.querySelector('input[aria-label="What world do you imagine?"]')
        if (!(input instanceof HTMLInputElement)) return
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
        if (setter == null || setter.set == null) return
        setter.set.call(input, value)
        input.dispatchEvent(new Event('input', { bubbles: true }))
    }, idea)
    await page.waitForTimeout(300)
    await page.locator('[data-control="imagine"]').click({ force: true })
    await page.waitForFunction((prev) => {
        const hook = (window as unknown as { __openWorld?: { seed: () => number, landmarks: () => { x: number }[] } }).__openWorld
        if (hook == null || document.querySelector('canvas[data-ready="1"]') == null) return false
        return hook.seed() + '|' + hook.landmarks().map(m => m.x).join(',') !== prev
    }, before, { timeout: 20000 })
    if (await page.locator('[data-control="world-menu"]').isVisible()) await page.locator('[data-world-menu-toggle]').click()
    await expect(page.locator('[data-control="world-menu"]')).toHaveCount(0, { timeout: 10000 })
}

async function readScene(page: Page): Promise<{ trees: number | null, landmarks: string[], perf: { calls: number, triangles: number } }> {
    return page.evaluate(() => {
        const hook = (window as unknown as { __openWorld?: { landmarks: () => { kind: string }[], perf: () => { calls: number, triangles: number } } }).__openWorld
        const canvas = document.querySelector('canvas[data-ready="1"]') as HTMLElement | null
        const trees = canvas != null && canvas.dataset.trees != null ? Number(canvas.dataset.trees) : null
        return {
            trees: trees != null && Number.isFinite(trees) ? trees : null,
            landmarks: hook == null ? [] : hook.landmarks().map(m => m.kind),
            perf: hook == null ? { calls: 0, triangles: 0 } : hook.perf(),
        }
    })
}

test.describe('Open World Zelda richness', () => {
    test('world scale, relief, pond basin and density metrics (baseline now, strict G5 once Pass 5A/5B hooks land)', async ({ page }) => {
        test.setTimeout(90_000)
        const errors = watchErrors(page)
        await stubOffline(page)
        await page.goto('/?owtest=1')
        await page.getByRole('button', { name: 'Cards' }).click()
        await page.locator('#OpenWorld').click({ force: true })
        await expect(page.locator('canvas[data-ready="1"]')).toBeVisible({ timeout: 30000 })

        const strictEnv = process.env.ZELDA_STRICT === '1'
        const rows: string[] = []
        expect(PLAY_RADIUS, 'PLAY_RADIUS (135 m world)').toBeGreaterThanOrEqual(BASELINE.minPlayRadiusM)

        for (let i = 0; i < BIOMES.length; i++) {
            const { biome, idea } = BIOMES[i]
            if (i > 0) await imagine(page, idea)
            const scene = await readScene(page)
            const meta = await page.evaluate(readHookMetaInPage)
            const src = sourceMetrics(idea)
            const reliefM = meta.terrainRelief != null ? Number(meta.terrainRelief.toFixed(2)) : src.reliefM
            const trees = meta.treesFromZones != null ? meta.treesFromZones : scene.trees
            const treeTarget = ZELDA_TARGETS.minTreesByBiome[biome] || ZELDA_TARGETS.minTreesPerBiome
            const hooksPresent = meta.buildings != null || meta.forestZones != null || meta.cliffZones != null || meta.terrainRelief != null
            const strict = strictEnv || hooksPresent

            const row = {
                biome,
                reliefM,
                reliefSource: meta.terrainRelief != null ? 'getTerrainInfo' : 'terrain.js',
                landmarks: scene.landmarks.length,
                landmarkKinds: scene.landmarks.join(','),
                buildingCount: meta.buildings,
                treeCount: trees,
                treeTarget,
                forestZones: meta.forestZones,
                cliffZones: meta.cliffZones,
                pondDipM: src.pondDipM,
                draws: scene.perf.calls,
                triangles: scene.perf.triangles,
                mode: strict ? 'strict' : 'baseline (pending Pass 5A/5B hook)',
            }
            rows.push(JSON.stringify(row))
            console.log('[richness] ' + JSON.stringify(row))
            test.info().annotations.push({ type: 'richness-' + biome, description: JSON.stringify(row) })

            // Baseline: true on 7e49445.
            expect(reliefM, biome + ' playable relief (m)').toBeGreaterThanOrEqual(BASELINE.minReliefM)
            expect(scene.landmarks.length, biome + ' landmarks').toBeGreaterThanOrEqual(BASELINE.minLandmarks)
            expect(trees, biome + ' tree count readable from canvas[data-trees] or getForestZones').not.toBeNull()
            if (biome === 'meadow') {
                expect(scene.landmarks, 'Meadow has the lm-pond landmark').toContain('pond')
                expect(src.pondDipM, 'Meadow pond basin: rim y minus center y (m)').not.toBeNull()
                expect(src.pondDipM as number, 'Meadow pond basin dip (m)').toBeGreaterThanOrEqual(ZELDA_TARGETS.minPondDipM)
            }

            // Strict G5: only with the Pass 5A/5B metadata or ZELDA_STRICT=1.
            if (strict) {
                expect(reliefM, biome + ' G5 relief (m)').toBeGreaterThanOrEqual(ZELDA_TARGETS.minReliefM)
                if (meta.buildings != null || strictEnv) {
                    expect(meta.buildings == null ? 0 : meta.buildings, biome + ' G5 buildings per hub (getBuildings)').toBeGreaterThanOrEqual(ZELDA_TARGETS.minBuildingsPerHub)
                }
                expect(trees as number, biome + ' G5 trees').toBeGreaterThanOrEqual(treeTarget)
            }
            if (meta.playRadius != null) expect(meta.playRadius, 'getTerrainInfo().playRadius').toBeGreaterThanOrEqual(BASELINE.minPlayRadiusM)
        }
        expect(errors, errors.join('\n')).toEqual([])
    })
})
