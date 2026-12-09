export function barSamples(bpm: number, sampleRate: number): number
export function loopLengthSamples(input: { samples?: number, sampleRate?: number, bpm?: number, bars?: number | 'free' | null }): number
export function freshLooper(opts?: { sampleRate?: number, bpm?: number }): LooperState
export function reduceLooper(state: LooperState, action: LooperAction): LooperState
export function captureDecision(mode: string): CaptureDecision
export function mixdown(state: LooperState, start: number, length: number): Float32Array
export function latencySamples(timing: { sampleRate?: number, outputLatency?: number, baseLatency?: number }): number
export function shiftEarlier(samples: Float32Array, count: number): Float32Array
export function rmsOf(samples: Float32Array | null | undefined): number
export function sine(rate: number, freq: number, samples: number, amp?: number): Float32Array

export type LooperTrack = { id: string, bars: number | string, muted: boolean, buffer: Float32Array | null }
export type LooperState = {
    sampleRate: number
    bpm: number
    position: number
    playing: boolean
    masterSamples: number
    tracks: LooperTrack[]
    micStops: number
    contextClosed: boolean
    workletRecreated: number
}
export type LooperAction =
    | { type: 'play' }
    | { type: 'stop' }
    | { type: 'mute', id: string }
    | { type: 'clear', id: string }
    | { type: 'record', id: string, pcm: Float32Array, bars?: number | 'free', overdub?: boolean }
    | { type: 'capture', mode: string }
export type CaptureDecision = {
    resumeContext: boolean
    reuseMic: boolean
    stopMicTracks: boolean
    closeContext: boolean
    recreateWorklet: boolean
    startFileRecorder: boolean
    fileRecorderUsesClone: boolean
}
