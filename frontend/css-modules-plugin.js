const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

// esbuild 0.12 has no local-css loader (that arrived in 0.18). Mobile builds
// use react-scripts, which already compiles *.module.css. This plugin is only
// the web bundle's missing step: local class names in, a default-export map out.
const TEXT_PREFIX = 'css-module-text:'

function cssModulesPlugin() {
    const cache = new Map()
    return {
        name: 'css-modules',
        setup(build) {
            build.onStart(() => { cache.clear() })

            build.onResolve({ filter: /^css-module-text:/ }, (args) => {
                const rel = args.path.slice(TEXT_PREFIX.length)
                return {
                    path: rel,
                    namespace: 'css-module-text',
                    sideEffects: true,
                    pluginData: { file: path.resolve(__dirname, rel) },
                }
            })

            build.onResolve({ filter: /\.module\.css$/ }, (args) => {
                if (args.path.indexOf(TEXT_PREFIX) === 0) return null
                const file = path.isAbsolute(args.path) ? args.path : path.resolve(args.resolveDir, args.path)
                return {
                    path: path.relative(__dirname, file).split(path.sep).join('/'),
                    namespace: 'css-module',
                    pluginData: { file },
                }
            })

            build.onLoad({ filter: /\.module\.css$/, namespace: 'css-module' }, (args) => {
                const file = args.pluginData.file
                const localized = localizeFile(file, cache)
                return {
                    contents: 'import ' + JSON.stringify(TEXT_PREFIX + args.path) + ';\n'
                        + 'export default ' + JSON.stringify(localized.exports) + ';\n',
                    loader: 'js',
                    resolveDir: path.dirname(file),
                    watchFiles: [file],
                }
            })

            build.onLoad({ filter: /\.module\.css$/, namespace: 'css-module-text' }, (args) => {
                const file = args.pluginData.file
                const localized = localizeFile(file, cache)
                return {
                    contents: localized.css,
                    loader: 'css',
                    resolveDir: path.dirname(file),
                    watchFiles: [file],
                }
            })
        },
    }
}

function localizeFile(file, cache) {
    const cached = cache.get(file)
    if (cached) return cached
    const css = fs.readFileSync(file, 'utf8')
    const localized = localizeCssModule(css, file)
    cache.set(file, localized)
    return localized
}

function localizeCssModule(css, file) {
    const exports = {}
    const next = css.replace(
        /url\((?:[^)(]+|\([^)(]*\))*\)|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(\.(-?[_a-zA-Z][_a-zA-Z0-9-]*))/g,
        (match, _dot, name) => {
            if (!name) return match
            if (!Object.prototype.hasOwnProperty.call(exports, name)) {
                exports[name] = localClass(file, name)
            }
            return '.' + exports[name]
        }
    )
    return { css: next, exports }
}

function localClass(file, name) {
    const rel = path.relative(__dirname, file).split(path.sep).join('/')
    const digest = crypto.createHash('sha256').update(rel + '\0' + name).digest('hex').slice(0, 6)
    const base = path.basename(file, '.module.css').replace(/[^A-Za-z0-9_-]/g, '_')
    return base + '_' + name + '__' + digest
}

module.exports = { cssModulesPlugin, localizeCssModule }
