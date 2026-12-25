/**
 * Bag and loadout pieces of a world save. Pure data so Node tests can
 * restore a mid-quest bag without IndexedDB.
 */

function normalizeBag(bag) {
    if (bag == null || !Array.isArray(bag.stacks)) return null
    const stacks = []
    for (let i = 0; i < bag.stacks.length; i++) {
        const stack = bag.stacks[i]
        if (stack == null || typeof stack.id !== 'string' || stack.id.length === 0) continue
        const qty = Math.max(0, Math.round(Number(stack.qty) || 0))
        if (qty < 1) continue
        stacks.push({ id: stack.id, qty: qty })
    }
    return { stacks: stacks }
}

function normalizeLoadout(loadout) {
    if (loadout == null || typeof loadout !== 'object') return null
    return {
        head: typeof loadout.head === 'string' ? loadout.head : null,
        body: typeof loadout.body === 'string' ? loadout.body : null,
        weapon: typeof loadout.weapon === 'string' ? loadout.weapon : null,
        offhand: typeof loadout.offhand === 'string' ? loadout.offhand : null,
        accessory: typeof loadout.accessory === 'string' ? loadout.accessory : null,
    }
}

function restoreKit(progress) {
    const source = progress && typeof progress === 'object' ? progress : {}
    return {
        bag: normalizeBag(source.bag) || { stacks: [] },
        loadout: normalizeLoadout(source.loadout) || {
            head: null, body: null, weapon: null, offhand: null, accessory: null,
        },
    }
}

function normalizeOpenedChests(value) {
    const source = Array.isArray(value) ? value : []
    const out = []
    for (let i = 0; i < source.length; i++) {
        if (typeof source[i] !== 'string' || source[i].length === 0) continue
        if (out.indexOf(source[i]) >= 0) continue
        out.push(source[i])
    }
    return out
}

function mergeCollectedWithChests(collected, opened) {
    const gems = Array.isArray(collected) ? collected.filter(function (id) { return typeof id === 'string' }) : []
    const chests = normalizeOpenedChests(opened)
    const out = gems.slice()
    for (let i = 0; i < chests.length; i++) {
        if (out.indexOf(chests[i]) < 0) out.push(chests[i])
    }
    return out
}

function chestAlreadyOpen(opened, collected, id) {
    if (typeof id !== 'string' || id.length === 0) return false
    const chests = normalizeOpenedChests(opened)
    if (chests.indexOf(id) >= 0) return true
    return Array.isArray(collected) && collected.indexOf(id) >= 0
}

module.exports = {
    normalizeBag,
    normalizeLoadout,
    restoreKit,
    normalizeOpenedChests,
    mergeCollectedWithChests,
    chestAlreadyOpen,
}
