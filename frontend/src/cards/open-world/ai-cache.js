/**
 * IndexedDB cache for AI world layers. Keyed by seed.
 * A second Imagine of the same idea reads this and skips the network.
 */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { deviceStore } = require('./asset-store')

const MAX_WORLDS = 30
const MAX_BYTES = 5 * 1024 * 1024
const memory = Object.create(null)

function cacheKey(seed) {
    return 'ai:v2:' + String(seed >>> 0)
}

async function readIndex(store) {
    const row = await store.getKv('ai:v2:index')
    if (row == null || typeof row.value !== 'string') return []
    try {
        const parsed = JSON.parse(row.value)
        return Array.isArray(parsed) ? parsed : []
    } catch (err) {
        return []
    }
}

async function writeIndex(store, index) {
    await store.putKv('ai:v2:index', JSON.stringify(index))
}

function withTimeout(promise, ms) {
    return Promise.race([
        promise,
        new Promise(function (resolve) {
            setTimeout(function () { resolve(null) }, ms)
        }),
    ])
}

async function readCachedLayer(seed) {
    const key = cacheKey(seed)
    if (memory[key] != null) return memory[key]
    try {
        const store = await withTimeout(deviceStore(), 8000)
        if (store == null) return null
        const row = await store.getKv(key)
        if (row == null || typeof row.value !== 'string') return null
        const hash = row.value
        const asset = await store.getAsset(hash)
        if (asset == null || typeof asset.data !== 'string') return null
        const parsed = JSON.parse(asset.data)
        const index = await readIndex(store)
        const next = index.filter(function (item) { return item.key !== key })
        next.push({ key: key, hash: hash, bytes: asset.size || asset.data.length, at: Date.now() })
        await writeIndex(store, next)
        memory[key] = parsed
        return parsed
    } catch (err) {
        return memory[key] != null ? memory[key] : null
    }
}

async function writeCachedLayer(seed, payload) {
    const key = cacheKey(seed)
    memory[key] = payload
    try {
        const store = await withTimeout(deviceStore(), 8000)
        if (store == null) return ''
        const text = JSON.stringify(payload)
        const hash = await store.putAsset(text, 'ai-layer')
        await store.putKv(key, hash)
        let index = await readIndex(store)
        index = index.filter(function (item) { return item.key !== key })
        index.push({ key: key, hash: hash, bytes: text.length, at: Date.now() })
        index.sort(function (a, b) { return a.at - b.at })
        let bytes = 0
        for (let i = 0; i < index.length; i++) bytes += index[i].bytes || 0
        while (index.length > MAX_WORLDS || bytes > MAX_BYTES) {
            const drop = index.shift()
            if (drop == null) break
            bytes -= drop.bytes || 0
            await store.deleteKv(drop.key)
        }
        await writeIndex(store, index)
        return hash
    } catch (err) {
        return ''
    }
}

module.exports = {
    cacheKey,
    readCachedLayer,
    writeCachedLayer,
}
