const assert = require('assert')
const test = require('node:test')
const fs = require('fs')
const path = require('path')
const { prepareStoredSettings } = require('../src/safeSettings')

// The live crash: settingsVersion is current, so nothing wipes storage, and the
// saved Maze value has no drawer. Maze then reads drawer.avatarColors.
const SEEDED_ALL_SETTINGS = {
    Maze: {
        id: 'Maze',
        version: 1,
        drawer: { difficulty: { type: 'Slider', range: [0, 11], value: 3 } },
    },
    Tentacles: { id: 'Tentacles' },
}
const SEEDED_SETTINGS = { id: 'Maze', version: 1 }

const MAZE_DEFAULTS = {
    id: 'Maze',
    version: 1,
    drawer: {
        difficulty: { type: 'Slider', range: [0, 11], value: 3, labels: ['easy', 'difficult'] },
        avatarColors: { type: 'ColorPickers', value: ['#ebadff', '#7df59f'] },
    },
    other: { isMutedWithoutOther: { value: true, type: 'bool' } },
}

const TENTACLE_DEFAULTS = {
    id: 'Tentacles',
    version: 20,
    drawer: {
        speed: { value: 0.3, type: 'SpeedSlider' },
        colors: { type: 'ColorPickers', value: ['#F5414C', '#ffed75', '#9EE6FF'] },
    },
}

function memoryStorage(seed) {
    const data = new Map()
    Object.keys(seed).forEach(key => data.set(key, seed[key]))
    return {
        getItem(key) {
            return data.has(key) ? data.get(key) : null
        },
        setItem(key, value) {
            data.set(key, String(value))
        },
    }
}

function seedCrashStorage() {
    return memoryStorage({
        settingsVersion: '3',
        myName: JSON.stringify('Charlie'),
        settings: JSON.stringify(SEEDED_SETTINGS),
        allSettings: JSON.stringify(SEEDED_ALL_SETTINGS),
    })
}

function readJson(storage, key) {
    return JSON.parse(storage.getItem(key))
}

test('stale saved Maze and Tentacles settings never reach a card', () => {
    const storage = seedCrashStorage()
    assert.equal(storage.getItem('settingsVersion'), '3')
    assert.equal(readJson(storage, 'myName'), 'Charlie')

    const settings = readJson(storage, 'settings')
    const allSettings = readJson(storage, 'allSettings')

    // Reproduces the production TypeError before anything is repaired.
    assert.throws(
        () => settings.drawer.avatarColors,
        (error) => error instanceof TypeError && /avatarColors/.test(error.message),
    )
    assert.throws(
        () => allSettings.Maze.drawer.avatarColors.value,
        (error) => error instanceof TypeError && /value/.test(error.message),
    )
    assert.throws(
        () => allSettings.Tentacles.drawer.colors.value,
        (error) => error instanceof TypeError && /colors/.test(error.message),
    )

    const safeActive = prepareStoredSettings(settings, MAZE_DEFAULTS)
    assert.deepEqual(safeActive.drawer.avatarColors.value, ['#ebadff', '#7df59f'])
    assert.equal(safeActive.drawer.difficulty.value, 3)
    assert.doesNotThrow(() => safeActive.drawer.avatarColors.value[0])

    // Same version, missing nested colour: keep the saved difficulty, fill the rest.
    const savedMaze = allSettings.Maze
    savedMaze.drawer.difficulty.value = 7
    const safeMaze = prepareStoredSettings(savedMaze, MAZE_DEFAULTS)
    assert.equal(safeMaze.drawer.difficulty.value, 7)
    assert.deepEqual(safeMaze.drawer.avatarColors.value, ['#ebadff', '#7df59f'])
    assert.equal(safeMaze.drawer.difficulty.labels[0], 'easy')
    assert.equal(safeMaze.other.isMutedWithoutOther.value, true)

    // Wrong version and no drawer: the card gets its current defaults, not the stub.
    const safeTentacles = prepareStoredSettings(allSettings.Tentacles, TENTACLE_DEFAULTS)
    assert.equal(safeTentacles.version, 20)
    assert.deepEqual(safeTentacles.drawer.colors.value, ['#F5414C', '#ffed75', '#9EE6FF'])
    assert.equal(safeTentacles.drawer.speed.value, 0.3)
    assert.doesNotThrow(() => safeTentacles.drawer.colors.value[0])

    assert.equal(MAZE_DEFAULTS.drawer.difficulty.value, 3)
    assert.equal(TENTACLE_DEFAULTS.version, 20)
})

test('a stale per-card version is dropped instead of merged', () => {
    const stored = {
        id: 'Maze',
        version: 0,
        drawer: { avatarColors: { value: ['not-a-colour'] } },
    }
    const safe = prepareStoredSettings(stored, MAZE_DEFAULTS)
    assert.equal(safe.version, 1)
    assert.deepEqual(safe.drawer.avatarColors.value, ['#ebadff', '#7df59f'])
})

test('hooks passes stored settings through the guard before setSettings', () => {
    const hooks = fs.readFileSync(path.join(__dirname, '../src/hooks.ts'), 'utf8')
    assert.match(hooks, /prepareStoredSettings\(/)
    assert.match(hooks, /setSettings\(safe\)/)
})
