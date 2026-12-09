/**
 * Shared geometry for the looper dock and track headers.
 * The card switcher is a 60px button inset 15px from the screen edge.
 * The dock keeps an 8px gap to that button and never grows past 520px.
 */

// The Cards button is 60px plus a 1px border on each side, so its border box is 62px.
const SWITCHER_BUTTON = 62
const SWITCHER_PAD = 15
const SWITCHER_GAP = 8
const SWITCHER_INSET = SWITCHER_BUTTON + SWITCHER_PAD + SWITCHER_GAP

const DOCK_LEFT = 12
const DOCK_MAX = 520
const DOCK_PAD = 8

const COLUMN_MAX = 720
const LIST_PAD_X = 16
const ROW_PAD_X = 12

const DOCK_SCRIM = 194
const TUNE_PAD = DOCK_SCRIM + 16

const Z_SCRIM = 4
const Z_SONG = 30
const Z_TUNE = 36
const Z_PLAY = 40

const SONG_CLOSE_LABEL = 'Close song tools'
const SONG_HANDLE_LABEL = 'Song tools handle'
const TRACK_NAME_MAX = 40
const TAP_MIN = 44

function tuneChipLabel(track) {
    if (!track || track.bypass || !(track.strength > 0)) return 'Tune: Off'
    return 'Tune: On'
}

const PIE = 44
const PENCIL = 32
const GAP = 6
const MIN_NAME = 24
const WIDEST_KEY = 111
const WIDEST_TUNE = 90

function switcherLeft(viewportWidth) {
    return viewportWidth - SWITCHER_PAD - SWITCHER_BUTTON
}

function dockFrame(viewportWidth) {
    const room = Math.max(0, viewportWidth - DOCK_LEFT - SWITCHER_INSET)
    const width = Math.min(DOCK_MAX, room)
    return {
        left: DOCK_LEFT,
        width: width,
        right: DOCK_LEFT + width,
        maxWidth: DOCK_MAX,
    }
}

function columnFrame(viewportWidth) {
    const width = Math.min(COLUMN_MAX, Math.max(0, viewportWidth))
    const left = Math.max(0, (viewportWidth - width) / 2)
    return { left: left, width: width, right: left + width, maxWidth: COLUMN_MAX }
}

/** Phones keep a full-width auto-tune sheet. Wider windows use the track list. */
function tuneSheetFrame(viewportWidth) {
    const width = Math.max(0, viewportWidth)
    if (width <= COLUMN_MAX) return { left: 0, width: width, right: width }
    const column = columnFrame(width)
    return { left: column.left, width: column.width, right: column.right }
}

function headerInner(viewportWidth) {
    return columnFrame(viewportWidth).width - LIST_PAD_X * 2 - ROW_PAD_X * 2
}

function headerNeedsSecondRow(viewportWidth) {
    const need = MIN_NAME + PENCIL + PIE + WIDEST_KEY + WIDEST_TUNE + GAP * 4
    return headerInner(viewportWidth) < need
}

function nameSlot(viewportWidth, keyWidth, tuneWidth) {
    return headerInner(viewportWidth) - (PENCIL + PIE + keyWidth + tuneWidth + GAP * 4)
}

module.exports = {
    SWITCHER_INSET,
    DOCK_LEFT,
    DOCK_MAX,
    DOCK_PAD,
    COLUMN_MAX,
    DOCK_SCRIM,
    TUNE_PAD,
    Z_SCRIM,
    Z_SONG,
    Z_TUNE,
    Z_PLAY,
    SONG_CLOSE_LABEL,
    SONG_HANDLE_LABEL,
    TRACK_NAME_MAX,
    TAP_MIN,
    tuneChipLabel,
    switcherLeft,
    dockFrame,
    columnFrame,
    tuneSheetFrame,
    headerInner,
    headerNeedsSecondRow,
    nameSlot,
}
