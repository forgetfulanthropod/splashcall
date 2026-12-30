export function joinFriendPlan(input: {
    friend?: { id?: string, name?: string, worldCode?: string, worldId?: string, world?: string, online?: boolean } | null
    reachable?: boolean
    signaling?: boolean
}): { mode: 'join' | 'offline', message: string, soloWorld: string }

export function listFriends(storage?: Storage | null): import('./friends-store').Friend[]
export function addFriend(friend: { id: string, name?: string, worldId?: string, world?: string, worldName?: string, online?: boolean }, storage?: Storage | null): import('./friends-store').Friend[]
export function isFriend(id: string, storage?: Storage | null): boolean
export const COMING_SOON: string
