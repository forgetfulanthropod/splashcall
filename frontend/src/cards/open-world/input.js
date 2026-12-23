/** Desktop play keys. Space jumps once; a held repeat does not queue another jump. */

function jumpPressed(event) {
    if (event == null || event.typing === true) return false
    return event.code === 'Space' && event.repeat !== true
}

function typingEvent(event) {
    if (event == null) return false
    if (event.typing === true) return true
    const tag = event.tag
    return tag === 'INPUT' || tag === 'TEXTAREA'
}

function abilityFromKey(event) {
    if (event == null || typingEvent(event) || event.dialogue === true || event.repeat === true) return null
    const code = event.code
    if (code === 'Digit1' || code === 'Numpad1') return 'gale'
    if (code === 'Digit2' || code === 'Numpad2') return 'spin'
    if (code === 'Digit3' || code === 'Numpad3') return 'aegis'
    if (code === 'Digit4' || code === 'Numpad4') return 'pulse'
    return null
}

function battleActionFromKey(event, inBattle) {
    if (event == null || typingEvent(event) || event.dialogue === true || event.repeat === true) return null
    if (event.code === 'Tab') return 'lock'
    if (event.code === 'Escape') return 'flee'
    if (inBattle !== true) return null
    if (event.code === 'KeyF') return 'strike'
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') return 'guard'
    if (event.code === 'Space') return 'dodge'
    return null
}

module.exports = {
    jumpPressed,
    typingEvent,
    abilityFromKey,
    battleActionFromKey,
}
