/**
 * Phone render budget for Open World.
 * A coarse pointer shades at 1x and builds a coarser ground mesh.
 * Desktop stays at the existing 1.5 cap (1.25 on low-core machines).
 */

function phoneRender(opts) {
    const o = opts || {}
    const mobile = o.mobile === true
    const dpr = Number(o.devicePixelRatio) > 0 ? Number(o.devicePixelRatio) : 1
    const cores = Number(o.cores) > 0 ? Number(o.cores) : 8
    const mem = o.memory
    const fullSegments = Number(o.groundSegments) > 0 ? Number(o.groundSegments) : 136
    let cap = 1.5
    if (mobile) cap = 1
    else if ((mem != null && mem <= 4) || cores <= 4) cap = 1.25
    return {
        pixelRatio: Math.min(dpr, cap),
        shadows: !mobile,
        groundSegments: mobile ? Math.min(64, fullSegments) : fullSegments,
        detail: mobile ? 0.4 : 1,
        wind: !mobile,
    }
}

function currentPhoneRender(groundSegments) {
    let mobile = false
    let dpr = 1
    let cores = 8
    let memory
    if (typeof window !== 'undefined') {
        dpr = window.devicePixelRatio || 1
        const nav = navigator
        cores = nav.hardwareConcurrency || 8
        memory = nav.deviceMemory
        try {
            mobile = (window.matchMedia != null && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth < 900
        } catch (_err) {
            mobile = window.innerWidth < 900
        }
    }
    return phoneRender({
        mobile,
        devicePixelRatio: dpr,
        cores,
        memory,
        groundSegments,
    })
}

function dressCount(count, detail) {
    const n = Math.max(0, Math.round(Number(count) || 0))
    if (n === 0) return 0
    const scale = detail == null ? 1 : Number(detail)
    if (!(scale < 1)) return n
    return Math.max(8, Math.round(n * scale))
}

module.exports = { phoneRender, currentPhoneRender, dressCount }
