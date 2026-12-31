/**
 * Keep speech bubbles inside the viewport with a margin.
 * Used by remote overlays and unit tests. Pixel 7 is 412 px wide.
 */

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value))
}

function ellipsizeName(name, maxChars) {
    const limit = Math.max(6, maxChars || 14)
    const raw = String(name || 'Visitor')
    if (raw.length <= limit) return raw
    return raw.slice(0, limit - 1) + '…'
}

function wrapSpeechText(text, maxChars) {
    const limit = Math.max(8, maxChars || 22)
    const raw = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 96)
    if (raw.length === 0) return []
    const words = raw.split(' ')
    const lines = []
    let line = ''
    for (let i = 0; i < words.length; i++) {
        const word = words[i]
        const next = line.length === 0 ? word : line + ' ' + word
        if (next.length <= limit) {
            line = next
            continue
        }
        if (line.length > 0) lines.push(line)
        if (word.length > limit) {
            let rest = word
            while (rest.length > limit) {
                lines.push(rest.slice(0, limit))
                rest = rest.slice(limit)
            }
            line = rest
        } else {
            line = word
        }
        if (lines.length >= 3) break
    }
    if (line.length > 0 && lines.length < 3) lines.push(line)
    return lines
}

function clampBubbleRect(input) {
    const src = input && typeof input === 'object' ? input : {}
    const viewW = Math.max(1, Number(src.viewW) || 412)
    const viewH = Math.max(1, Number(src.viewH) || 915)
    const margin = Math.max(6, Number(src.margin) || 10)
    const width = Math.max(48, Math.min(viewW - margin * 2, Number(src.width) || 160))
    const height = Math.max(28, Math.min(viewH - margin * 2, Number(src.height) || 44))
    const cx = Number(src.x) || 0
    const cy = Number(src.y) || 0
    let left = cx - width / 2
    let top = cy - height
    left = clamp(left, margin, viewW - margin - width)
    top = clamp(top, margin, viewH - margin - height)
    return {
        left: Math.round(left),
        top: Math.round(top),
        width: Math.round(width),
        height: Math.round(height),
        right: Math.round(left + width),
        bottom: Math.round(top + height),
    }
}

function bubbleFitsViewport(rect, viewW, margin) {
    const pad = margin == null ? 10 : margin
    if (rect == null) return false
    return rect.left >= pad - 0.5
        && rect.right <= viewW - pad + 0.5
        && rect.width <= viewW - pad * 2 + 0.5
}

module.exports = {
    wrapSpeechText,
    clampBubbleRect,
    bubbleFitsViewport,
    ellipsizeName,
}
