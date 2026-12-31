export type BubbleRect = {
    left: number
    top: number
    width: number
    height: number
    right: number
    bottom: number
}

export function wrapSpeechText(text: string, maxChars?: number): string[]
export function clampBubbleRect(input: {
    x: number
    y: number
    width: number
    height: number
    viewW: number
    viewH: number
    margin?: number
}): BubbleRect
export function bubbleFitsViewport(rect: BubbleRect, viewW: number, margin?: number): boolean
export function ellipsizeName(name: string, maxChars?: number): string
