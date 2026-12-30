export const KEY: string
export const COMING_SOON: string

export type Friend = {
    id: string
    name: string
    worldId: string
    worldName: string
    addedAt: number
    online: boolean
}

export type JoinFriendResult = {
    ok: boolean
    online: boolean
    joined: boolean
    note: string
    fallback: 'local' | 'host'
    worldId: string
}

export function listFriends(storage?: Storage | null): Friend[]
export function isFriend(id: string, storage?: Storage | null): boolean
export function addFriend(friend: { id: string, name?: string, worldId?: string, world?: string, worldName?: string, online?: boolean }, storage?: Storage | null): Friend[]
export function removeFriend(id: string, storage?: Storage | null): Friend[]
export function joinFriend(friend: { id?: string, worldId?: string, world?: string } | null, options?: { backend?: boolean }): JoinFriendResult
export function backendReady(flag?: boolean): boolean
