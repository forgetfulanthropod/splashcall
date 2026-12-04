#!/usr/bin/env node

const esbuild = require('esbuild')
const { exec } = require("child_process")
const fs = require('fs')
const path = require('path')
const envFile = require("dotenv").config()
const { cssModulesPlugin } = require('./css-modules-plugin')

const buildDir = "build"
const all_keys = [
    "NODE_ENV",
    "REACT_APP_OVERRIDE_NODE_ENV",
    "REACT_APP_IS_LOCAL",
    "REACT_APP_BACKEND_URL",
    "REACT_APP_FIRE_API_KEY",
    "REACT_APP_FIRE_AUTH_DOMAIN",
    "REACT_APP_FIRE_PROJECT_ID",
    "REACT_APP_FIRE_STORAGE_BUCKET",
    "REACT_APP_FIRE_MESSAGING_SENDER_ID",
    "REACT_APP_FIRE_APP_ID",
    "REACT_APP_FIRE_MEASUREMENT_ID",
    "REACT_APP_IMAGINE_URL",
]

// .env fills gaps. A value already in the environment (CI, the shell) wins.
const parsedEnv = collectBuildEnv(envFile.parsed || {}, process.env, all_keys)

const args = process.argv.slice(2)
const shouldWatch = args.length === 1 && args[0] === 'watch'

const isProduction = parsedEnv.ESBUILD_NODE_ENV === "production"
parsedEnv.NODE_ENV = isProduction ? "production" : "development"
const shouldDoIos = parsedEnv.ESBUILD_DO_IOS === "yes"
const iosTarget = parsedEnv.ESBUILD_IOS_TARGET
const shouldOpenChrome = parsedEnv.ESBUILD_OPEN_CHROME === "yes"
const envObj = {}
all_keys.forEach(k => envObj["process.env." + k] = null)
Object.entries(parsedEnv).forEach(([k, v]) => envObj["process.env." + k] = JSON.stringify(String(v)))
function collectBuildEnv(fileEnv, processEnv, keys) {
    const merged = Object.assign({}, fileEnv || {})
    const source = processEnv || {}
    const wanted = new Set(keys || [])
    Object.keys(source).forEach(function (key) {
        if (source[key] == null) return
        if (wanted.has(key) || key.indexOf('REACT_APP_') === 0 || key.indexOf('ESBUILD_') === 0) {
            merged[key] = source[key]
        }
    })
    return merged
}

if (require.main === module) {
    console.log(envObj)
    main()
}

// Shared with the web bundle and the board CSS test. *.module.css goes through
// the CSS-module plugin. Plain .css stays on the global css loader.
function webBundleBuildOptions(extra) {
    return Object.assign({
        minify: isProduction,
        sourcemap: !isProduction,
        bundle: true,
        target: 'es6',
        loader: {
            '.ts': 'ts',
            '.tsx': 'tsx',
            '.svg': 'dataurl',
            '.css': 'css',
            '.png': 'file',
            '.jpg': 'file',
        },
        define: envObj,
        plugins: [cssModulesPlugin()],
    }, extra || {})
}

module.exports = { all_keys, collectBuildEnv, webBundleBuildOptions }

async function main() {
    fs.rmSync(buildDir, { "recursive": true, force: true })
    fs.mkdirSync(buildDir)
    copyFolderRecursiveSync('public', buildDir, makeSubdir = false)
    fs.renameSync(buildDir + '/esbuild-index.html', buildDir + '/index.html')
    esbuild.build(webBundleBuildOptions({
        entryPoints: ['src/index.tsx'],
        outfile: buildDir + '/out.js',
        watch: !shouldWatch ? null : {
            onRebuild(error, result) {
                if (error) { console.error(`watch at ${new Date()} failed:`, error) }
                else {
                    console.log(`watch build at ${new Date()} succeeded:`, result)
                    maybeDoIos()
                }
            }
        }
    }))
        .then(() => {
            console.log("built at " + new Date())
            maybeDoIos()
            // if (shouldOpenChrome){exec("")}
        })
        .catch((err) => { console.error(err) })
}

function maybeDoIos() {
    if (shouldDoIos) {
        exec("npx cap copy ios", forwardAll)
        if (iosTarget != null) {
            exec(`npx cap run ios --no-sync --target=${iosTarget}`, forwardAll)
        }
    }
}

function forwardAll(err, stdout, stderr) {
    err && console.error(err)
    stdout && console.log(stdout)
    stderr && console.error(stderr)
}

function copyFileSync(source, target) {
    let targetFile = target

    // If target is a directory, a new file with the same name will be created
    if (fs.existsSync(target)) {
        if (fs.lstatSync(target).isDirectory()) {
            targetFile = path.join(target, path.basename(source))
        }
    }

    fs.writeFileSync(targetFile, fs.readFileSync(source))
}

function copyFolderRecursiveSync(source, target, makeSubdir = true) {
    let files = []

    // Check if folder needs to be created or integrated
    const targetFolder = makeSubdir ? path.join(target, path.basename(source)) : target
    // const targetFolder = path.join(target, path.basename(source))
    if (!fs.existsSync(targetFolder)) {
        fs.mkdirSync(targetFolder)
    }

    // Copy
    if (fs.lstatSync(source).isDirectory()) {
        files = fs.readdirSync(source)
        files.forEach(function (file) {
            const curSource = path.join(source, file)
            if (fs.lstatSync(curSource).isDirectory()) {
                copyFolderRecursiveSync(curSource, targetFolder)
            } else {
                copyFileSync(curSource, targetFolder)
            }
        })
    }
}
