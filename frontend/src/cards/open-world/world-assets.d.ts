export const IMAGE_MAX: number
export const MODEL_MAX: number
export function validateWorldAsset(file: { name?: string, type?: string, mimeType?: string, size?: number, sizeBytes?: number, kind?: string }): {
    ok: boolean
    error?: string
    kind?: 'texture' | 'sprite' | 'model'
    mimeType?: string
    sizeBytes?: number
    maxBytes?: number
}
export function proceduralAssetDataUrl(prompt?: string): string
