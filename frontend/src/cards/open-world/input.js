/** Desktop play keys. Space jumps once; a held repeat does not queue another jump. */

function jumpPressed(event) {
    if (event == null || event.typing === true) return false
    return event.code === 'Space' && event.repeat !== true
}

module.exports = {
    jumpPressed,
}
