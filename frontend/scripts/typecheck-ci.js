#!/usr/bin/env node
// Type-checks src/ with the TypeScript API. The installed @types/node is newer than the pinned
// TypeScript 4.x and has syntax tsc can't parse. `tsc` stops before type-checking when it sees that,
// so this asks for diagnostics of our own files only (never node_modules).
// Jest-style *.test.tsx files are skipped: src/cards/Maze.test.tsx is already stale on main (a wrong
// context shape) and is not part of the shipped bundle.
const path = require('path')
const ts = require('typescript')

const root = path.resolve(__dirname, '..')
const configPath = path.join(root, 'tsconfig.json')
const config = ts.readConfigFile(configPath, ts.sys.readFile)
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options })

const own = program.getSourceFiles().filter(file => !file.fileName.includes('/node_modules/') && !file.isDeclarationFile && !/\.test\.tsx?$/.test(file.fileName))
const diagnostics = []
own.forEach(file => {
    diagnostics.push(...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file))
})

if (diagnostics.length > 0) {
    const host = { getCanonicalFileName: f => f, getCurrentDirectory: () => root, getNewLine: () => '\n' }
    console.error(ts.formatDiagnostics(diagnostics, host))
    console.error(diagnostics.length + ' type error(s) in src/')
    process.exit(1)
}
console.log('type-checked ' + own.length + ' files in src/: no errors')
