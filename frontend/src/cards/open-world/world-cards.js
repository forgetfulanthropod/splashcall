/**
 * Worlds Hub cards: seeded offline worlds, Featured/Popular/New sorts,
 * likes, and visit counts. Network is used only when a backend URL exists.
 */

const LIKES_KEY = 'splashcall.ow.likes'
const VISITS_KEY = 'splashcall.ow.visits'

const FEATURED_IDS = ['seed-meadow', 'seed-harbor', 'seed-frost']

const SEEDED = [
    { id: 'seed-meadow', code: 'MEAD-0001', name: 'Meadow', creator: 'SplashCall', biome: 'meadow', color: '#7cb342', visits: 1280, likes: 96, players: 4, featured: true, createdAt: 1700000000000, owned: false },
    { id: 'seed-harbor', code: 'BEAH-002A', name: 'Harbor', creator: 'Mira', biome: 'beach', color: '#4fc3f7', visits: 860, likes: 74, players: 2, featured: true, createdAt: 1712000000000, owned: false },
    { id: 'seed-frost', code: 'FROS-009C', name: 'Frost Ridge', creator: 'Ken', biome: 'frost', color: '#b3e5fc', visits: 540, likes: 41, players: 1, featured: true, createdAt: 1718000000000, owned: false },
    { id: 'seed-dunes', code: 'DUNE-11A0', name: 'Dunes', creator: 'Rafi', biome: 'dunes', color: '#ffcc80', visits: 310, likes: 22, players: 0, featured: false, createdAt: 1724000000000, owned: false },
    { id: 'seed-ember', code: 'EMBR-77B2', name: 'Ember Camp', creator: 'Nia', biome: 'ember', color: '#ff8a65', visits: 190, likes: 18, players: 3, featured: false, createdAt: 1730000000000, owned: false },
]

function storageOf(storage) {
    if (storage != null) return storage
    try {
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
    } catch (err) {
        return null
    }
    return null
}

function readMap(storage, key) {
    const store = storageOf(storage)
    if (store == null) return {}
    try {
        const raw = store.getItem(key)
        if (raw == null) return {}
        const parsed = JSON.parse(raw)
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch (err) {
        return {}
    }
}

function writeMap(storage, key, map) {
    const store = storageOf(storage)
    if (store == null) return map
    try {
        store.setItem(key, JSON.stringify(map))
    } catch (err) {
        // Private mode still shows the live counts for this session.
    }
    return map
}

function seededWorlds() {
    return SEEDED.map(item => Object.assign({}, item))
}

function colorForBiome(biome) {
    const key = String(biome || '').toLowerCase()
    if (key === 'beach') return '#4fc3f7'
    if (key === 'frost' || key === 'snow') return '#b3e5fc'
    if (key === 'dunes' || key === 'desert') return '#ffcc80'
    if (key === 'ember' || key === 'volcanic') return '#ff8a65'
    if (key === 'swamp') return '#81c784'
    return '#7cb342'
}

function asCard(world, extras) {
    const src = world || {}
    const extra = extras || {}
    const id = String(src.id || extra.id || '')
    return {
        id: id,
        code: String(src.code || extra.code || ''),
        name: String(src.name || extra.name || 'World'),
        creator: String(src.creator || extra.creator || 'Traveler'),
        biome: String(src.biome || extra.biome || 'meadow'),
        color: String(src.color || extra.color || colorForBiome(src.biome || extra.biome)),
        thumbnail: String(src.thumbnail || extra.thumbnail || ''),
        visits: Math.max(0, Math.round(Number(src.visits != null ? src.visits : extra.visits) || 0)),
        likes: Math.max(0, Math.round(Number(src.likes != null ? src.likes : extra.likes) || 0)),
        players: Math.max(0, Math.round(Number(src.players != null ? src.players : (src.online != null ? src.online : extra.players)) || 0)),
        featured: src.featured === true || extra.featured === true || FEATURED_IDS.indexOf(id) >= 0,
        createdAt: Number(src.createdAt || src.savedAt || extra.createdAt) || 0,
        owned: src.owned === true || extra.owned === true,
        saved: extra.saved === true || src.saved === true,
    }
}

function savedAsCards(saved) {
    const list = Array.isArray(saved) ? saved : []
    return list.map(world => asCard(world, {
        creator: world.creator || 'You',
        owned: true,
        saved: true,
        createdAt: world.savedAt || world.createdAt || 0,
        visits: world.visits || 1,
        likes: world.likes || 0,
        players: world.players || 1,
        featured: false,
    }))
}

function mergeCards(online, saved, storage) {
    const likes = readMap(storage, LIKES_KEY)
    const visits = readMap(storage, VISITS_KEY)
    const byId = {}
    const seeded = seededWorlds()
    for (let i = 0; i < seeded.length; i++) byId[seeded[i].id] = asCard(seeded[i])
    const remote = Array.isArray(online) ? online : []
    for (let i = 0; i < remote.length; i++) {
        const card = asCard(remote[i], { creator: remote[i].creator || remote[i].hostName || 'Traveler' })
        if (card.id) byId[card.id] = card
    }
    const mine = savedAsCards(saved)
    for (let i = 0; i < mine.length; i++) byId[mine[i].id] = mine[i]
    const out = []
    const keys = Object.keys(byId)
    for (let i = 0; i < keys.length; i++) {
        const card = byId[keys[i]]
        if (likes[card.id]) card.likes = Math.max(card.likes, 0) + (likes[card.id] === true || likes[card.id] === 1 ? 1 : 0)
        if (visits[card.id]) card.visits = Math.max(card.visits, 0) + Math.max(0, Math.round(Number(visits[card.id]) || 0))
        card.liked = likes[card.id] === true || likes[card.id] === 1
        out.push(card)
    }
    return out
}

function sortFeatured(cards) {
    const list = (Array.isArray(cards) ? cards : []).filter(card => card && (card.featured === true || FEATURED_IDS.indexOf(card.id) >= 0))
    list.sort((a, b) => FEATURED_IDS.indexOf(a.id) - FEATURED_IDS.indexOf(b.id) || (b.visits - a.visits))
    if (list.length > 0) return list
    return sortPopular(cards).slice(0, 3)
}

function sortPopular(cards) {
    const list = (Array.isArray(cards) ? cards : []).slice()
    list.sort((a, b) => {
        const scoreA = (Number(a.visits) || 0) + (Number(a.likes) || 0) * 4
        const scoreB = (Number(b.visits) || 0) + (Number(b.likes) || 0) * 4
        return scoreB - scoreA || String(a.name).localeCompare(String(b.name))
    })
    return list
}

function sortNew(cards) {
    const list = (Array.isArray(cards) ? cards : []).slice()
    list.sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0) || String(a.name).localeCompare(String(b.name)))
    return list
}

function cardsForTab(tab, cards) {
    if (tab === 'featured') return sortFeatured(cards)
    if (tab === 'popular') return sortPopular(cards)
    if (tab === 'new') return sortNew(cards)
    return Array.isArray(cards) ? cards.slice() : []
}

function sortWorldCards(list, tab) {
    const cards = Array.isArray(list) ? list.slice() : []
    if (tab === 'featured') {
        return cards.filter(card => card && card.featured === true)
    }
    if (tab === 'popular') {
        cards.sort((a, b) => {
            const scoreA = (Number(a && a.likes) || 0) + (Number(a && a.visits) || 0)
            const scoreB = (Number(b && b.likes) || 0) + (Number(b && b.visits) || 0)
            if (scoreB !== scoreA) return scoreB - scoreA
            return String(a && a.id || '').localeCompare(String(b && b.id || ''))
        })
        return cards
    }
    if (tab === 'new') {
        cards.sort((a, b) => {
            const delta = (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0)
            if (delta !== 0) return delta
            return String(a && a.id || '').localeCompare(String(b && b.id || ''))
        })
        return cards
    }
    return cards
}

function isLiked(id, storage) {
    const map = readMap(storage, LIKES_KEY)
    return map[String(id)] === true || map[String(id)] === 1
}

function toggleLike(id, storage) {
    const key = String(id || '')
    if (key.length === 0) return readMap(storage, LIKES_KEY)
    const map = readMap(storage, LIKES_KEY)
    if (map[key]) delete map[key]
    else map[key] = true
    return writeMap(storage, LIKES_KEY, map)
}

function recordVisit(id, storage) {
    const key = String(id || '')
    if (key.length === 0) return readMap(storage, VISITS_KEY)
    const map = readMap(storage, VISITS_KEY)
    map[key] = Math.max(0, Math.round(Number(map[key]) || 0)) + 1
    return writeMap(storage, VISITS_KEY, map)
}

function backendConfigured(env) {
    const raw = env != null ? env : (typeof process !== 'undefined' && process.env ? process.env.REACT_APP_BACKEND_URL : '')
    return typeof raw === 'string' && raw.trim() !== '' && raw.trim() !== 'localhost'
}

async function readWorldList(fetchImpl, url) {
    const response = await fetchImpl(url, { cache: 'no-store' })
    if (!response || !response.ok) return null
    const type = response.headers && typeof response.headers.get === 'function' ? (response.headers.get('content-type') || '') : 'application/json'
    if (type && type.indexOf('json') < 0) return null
    const data = await response.json()
    if (Array.isArray(data)) return data
    if (data && Array.isArray(data.worlds)) return data.worlds
    return null
}

async function loadDirectory(options) {
    const opts = options || {}
    const saved = Array.isArray(opts.saved) ? opts.saved : []
    const storage = opts.storage
    const fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null)
    const base = String(opts.backendUrl || '').replace(/\/$/, '')
    const urls = []
    if (base.length > 0) urls.push(base + '/worlds')
    if (opts.sameOrigin !== false) urls.push('/api/worlds')
    if (fetchImpl == null || urls.length === 0) {
        return { cards: mergeCards([], saved, storage), offline: true, fetched: false }
    }
    let fetched = false
    for (let i = 0; i < urls.length; i++) {
        try {
            fetched = true
            const worlds = await readWorldList(fetchImpl, urls[i])
            if (worlds == null) continue
            return { cards: mergeCards(worlds, saved, storage), offline: false, fetched: true }
        } catch (err) {
            // Try the same-origin directory next.
        }
    }
    return { cards: mergeCards([], saved, storage), offline: true, fetched: fetched }
}

module.exports = {
    LIKES_KEY,
    VISITS_KEY,
    FEATURED_IDS,
    seededWorlds,
    colorForBiome,
    asCard,
    savedAsCards,
    mergeCards,
    sortFeatured,
    sortPopular,
    sortNew,
    cardsForTab,
    sortWorldCards,
    isLiked,
    toggleLike,
    recordVisit,
    backendConfigured,
    loadDirectory,
}
