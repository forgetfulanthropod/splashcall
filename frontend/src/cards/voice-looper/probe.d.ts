export const PROBE_ID: string

export function probeId(tracks: { id?: string }[] | null | undefined): string

export function recordingsHeld(
    before: { id: string, audioId?: string, strength: number, bypass: boolean, bars: string | number }[],
    after: { id: string, audioId?: string, strength: number, bypass: boolean, bars: string | number }[],
): boolean
