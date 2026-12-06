#!/usr/bin/env node
// Tiny static server for the built web app (build/). Used by the Playwright smoke test so CI
// needs no extra download. Unknown paths fall back to index.html like `serve -s`.
const http = require('http')
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..', process.env.SERVE_DIR || 'build')
const port = Number(process.env.PORT || 3100)
const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.svg': 'image/svg+xml',
}

http.createServer(function (req, res) {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    let file = path.join(root, pathname)
    if (!file.startsWith(root)) { res.writeHead(403).end(); return }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        file = path.extname(pathname) ? '' : path.join(root, 'index.html')
    }
    if (!file || !fs.existsSync(file)) { res.writeHead(404).end('not found'); return }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
}).listen(port, '127.0.0.1', function () {
    console.log('serving ' + root + ' on http://127.0.0.1:' + port)
})
