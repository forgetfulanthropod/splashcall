/**
 * Local Open World friends. Persist on device. Join Friend stays offline
 * until a worlds backend is configured.
 */

const KEY = 'splashcall.ow.friends'
const COMING_SOON = 'Online worlds coming soon'

function storageOf(storage) {
    if (storage != null) return storage
    try {
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
    } catch (err) {
        return null
    }
    return null
}

function readList(storage) {
    const store = storageOf(storage)
    if (store == null) return []
    try {
        const raw = store.getItem(KEY)
        if (raw == null) return []
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed.filter(item => item && item.id) : []
    } catch (err) {
        return []
    }
}

function writeList(storage, list) {
    const store = storageOf(storage)
    if (store == null) return list
    try {
        store.setItem(KEY, JSON.stringify(list.slice(0, 48)))
    } catch (err) {
        // Private mode keeps friends for this session only if the caller holds them.
    }
    return list
}

function listFriends(storage) {
    return readList(storage)
}

function isFriend(id, storage) {
    const key = String(id || '')
    if (key.length === 0) return false
    const list = readList(storage)
    for (let i = 0; i < list.length; i++) {
        if (list[i].id === key) return true
    }
    return false
}

function addFriend(friend, storage) {
    const id = String(friend && friend.id || '').trim()
    if (id.length === 0 || id === 'local' || id === 'You') return listFriends(storage)
    const name = String(friend && friend.name || 'Traveler').trim().slice(0, 24) || 'Traveler'
    const worldId = String(friend && (friend.worldId || friend.world) || '').trim()
    const worldName = String(friend && friend.worldName || '').trim().slice(0, 40)
    const list = readList(storage).filter(item => item.id !== id)
    list.unshift({
        id: id,
        name: name,
        worldId: worldId,
        worldName: worldName,
        addedAt: Date.now(),
        online: friend && friend.online === true,
    })
    return writeList(storage, list)
}

function removeFriend(id, storage) {
    const key = String(id || '')
    return writeList(storage, readList(storage).filter(item => item.id !== key))
}

function backendReady(flag) {
    if (flag === true) return true
    if (flag === false) return false
    try {
        const raw = typeof process !== 'undefined' && process.env ? process.env.REACT_APP_BACKEND_URL : ''
        return typeof raw === 'string' && raw.trim() !== '' && raw.trim() !== 'localhost'
    } catch (err) {
        return false
    }
}

function joinFriend(friend, options) {
    const opts = options || {}
    const online = backendReady(opts.backend)
    const worldId = friend && (friend.worldId || friend.world) ? String(friend.worldId || friend.world) : ''
    if (!online) {
        return {
            ok: true,
            online: false,
            joined: false,
            note: COMING_SOON,
            fallback: 'local',
            worldId: worldId,
        }
    }
    return {
        ok: true,
        online: true,
        joined: worldId.length > 0,
        note: '',
        fallback: worldId.length > 0 ? 'host' : 'local',
        worldId: worldId,
    }
}

module.exports = {
    KEY,
    COMING_SOON,
    listFriends,
    isFriend,
    addFriend,
    removeFriend,
    joinFriend,
    backendReady,
}
