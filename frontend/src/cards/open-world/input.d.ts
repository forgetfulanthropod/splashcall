export function jumpPressed(event: { code?: string, repeat?: boolean, typing?: boolean } | null): boolean
export function typingEvent(event: { typing?: boolean, tag?: string } | null): boolean
export function abilityFromKey(event: { code?: string, repeat?: boolean, typing?: boolean, dialogue?: boolean, tag?: string } | null): 'gale' | 'spin' | 'aegis' | 'pulse' | null
export function battleActionFromKey(
    event: { code?: string, repeat?: boolean, typing?: boolean, dialogue?: boolean, tag?: string } | null,
    inBattle: boolean
): 'lock' | 'flee' | 'strike' | 'guard' | 'dodge' | null
