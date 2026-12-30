/**
 * Friends join planning. Online join needs a reachable friend and signaling.
 * Otherwise fall back to a solo/offline world with a clear message.
 */

const store = require('./friends-store')

function joinFriendPlan(input) {
    const src = input && typeof input === 'object' ? input : {}
    const friend = src.friend && typeof src.friend === 'object' ? src.friend : {}
    const reachable = src.reachable === true
    const signaling = src.signaling === true
    const online = friend.online === true
    const soloWorld = String(friend.worldCode || friend.worldId || friend.world || '')
    if (reachable && signaling && online) {
        return { mode: 'join', message: '', soloWorld: soloWorld }
    }
    const name = String(friend.name || 'Friend')
    return {
        mode: 'offline',
        message: name + ' is offline. Online worlds coming soon.',
        soloWorld: soloWorld,
    }
}

module.exports = {
    joinFriendPlan,
    listFriends: store.listFriends,
    addFriend: store.addFriend,
    isFriend: store.isFriend,
    removeFriend: store.removeFriend,
    COMING_SOON: store.COMING_SOON,
}
