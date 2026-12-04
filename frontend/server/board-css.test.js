const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const test = require('node:test')
const esbuild = require('esbuild')
const { webBundleBuildOptions } = require('../esbuild')

/*
Spec: Chess and Checkers boards render at full size in the viewport.

The esbuild web bundle must treat *.module.css as CSS modules. The class
names Board.tsx applies (chessroot, boardwrap, chessboard, char) resolve to
non-empty strings, and the same names are emitted in the CSS. chessroot fills
its parent (width and height 100%), boardwrap is position:absolute, and the
chessboard table fills that wrapper (width and height 100%, cells 12.5%).
That is what puts the 8x8 board in view at full size. loader.module.css is a
module too. Plain .css files stay global, so their class names are not renamed.
*/

const boardCss = path.join(__dirname, '../src/cards/Board.module.css')
const loaderCss = path.join(__dirname, '../src/loader.module.css')

test('web bundle resolves board CSS module classes and emits their layout', async function () {
    const plain = await bundleModules(false)
    assertBoardBundle(plain)
    const minified = await bundleModules(true)
    assertBoardBundle(minified)
})

async function bundleModules(minify) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-css-'))
    const probe = path.join(dir, 'probe.css')
    fs.writeFileSync(probe, '.splash-global-probe { color: #123456; }\n')
    const entry = path.join(dir, 'entry.js')
    fs.writeFileSync(entry, [
        'import board from ' + JSON.stringify(boardCss) + ';',
        'import loader from ' + JSON.stringify(loaderCss) + ';',
        'import ' + JSON.stringify(probe) + ';',
        'export { board, loader };',
        '',
    ].join('\n'))
    const outfile = path.join(dir, 'out.js')
    try {
        await esbuild.build(webBundleBuildOptions({
            entryPoints: [entry],
            outfile,
            format: 'cjs',
            minify,
            sourcemap: false,
        }))
        return {
            js: fs.readFileSync(outfile, 'utf8'),
            css: fs.readFileSync(path.join(dir, 'out.css'), 'utf8'),
            mod: require(outfile),
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true })
    }
}

function assertBoardBundle(built) {
    const board = built.mod.board
    const loader = built.mod.loader
    assert.equal(typeof board.chessboard, 'string', 'styles.chessboard is ' + JSON.stringify(board && board.chessboard))
    assert.equal(typeof board.boardwrap, 'string', 'styles.boardwrap is ' + JSON.stringify(board && board.boardwrap))
    for (const name of ['chessroot', 'boardwrap', 'chessboard', 'char']) {
        assert.equal(typeof board[name], 'string')
        assert.ok(board[name].length > 0, name + ' class is empty')
        assert.notEqual(board[name], name, name + ' was left as a global class')
        assert.ok(built.js.includes(board[name]), name + ' class is missing from out.js')
        assert.ok(built.css.includes('.' + board[name]), name + ' class is missing from out.css')
    }
    assert.notEqual(board.chessboard, board.boardwrap)

    const root = ruleBlock(built.css, board.chessroot)
    assert.match(root, /width:\s*100%/)
    assert.match(root, /height:\s*100%/)
    assert.match(root, /tileable-wood/)

    const wrap = ruleBlock(built.css, board.boardwrap)
    assert.match(wrap, /position:\s*absolute/)
    assert.match(wrap, /left:\s*50%/)
    assert.match(wrap, /top:\s*50%/)
    assert.match(wrap, /marble-background/)

    const table = ruleBlock(built.css, board.chessboard)
    assert.match(table, /width:\s*100%/)
    assert.match(table, /height:\s*100%/)
    const escapedBoard = escapeRegExp(board.chessboard)
    assert.match(built.css, new RegExp('\\.' + escapedBoard + '\\s+td\\s*\\{[^}]*width:\\s*12\\.5%'))
    assert.match(built.css, new RegExp('\\.' + escapedBoard + '\\s+td\\s*\\{[^}]*height:\\s*12\\.5%'))
    assert.equal(built.css.includes('../assets/tileable-wood.png'), false)
    assert.equal(built.css.includes('../assets/marble-background.jpg'), false)

    assert.equal(typeof loader.loadingContainer, 'string')
    assert.ok(loader.loadingContainer.length > 0)
    assert.equal(typeof loader['lds-ring'], 'string')
    assert.ok(loader['lds-ring'].length > 0)
    assert.notEqual(loader.loadingContainer, 'loadingContainer')
    assert.notEqual(loader['lds-ring'], 'lds-ring')
    assert.ok(built.css.includes('.' + loader.loadingContainer))
    assert.ok(built.css.includes('.' + loader['lds-ring']))
    assert.match(built.css, /@keyframes\s+lds-ring\b/)
    assert.match(built.css, /animation:\s*lds-ring\b/)
    assert.notEqual(board.chessboard, loader['lds-ring'])

    assert.match(built.css, /\.splash-global-probe\b/)
    assert.equal(built.css.includes('splash-global-probe__'), false)
}

function ruleBlock(css, className) {
    const match = css.match(new RegExp('\\.' + escapeRegExp(className) + '\\s*\\{([^}]*)\\}'))
    assert.ok(match, 'missing CSS block for .' + className)
    return match[1]
}

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
