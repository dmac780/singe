#!/usr/bin/env node

/**
 * singe.js
 * @author dmac780
 * @description Minimalist hot-reload dev server for HTML / JS / CSS
 */

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { WebSocketServer } from 'ws'

const args    = process.argv.slice(2)
const ROOT    = process.cwd()
const PUB_DIR = path.join(ROOT, 'public')
const PORT    = args[0] ? parseInt(args[0], 10) : 5173
const WS_PORT = args[1] ? parseInt(args[1], 10) : PORT + 1

if (!fs.existsSync(PUB_DIR)) {
    console.error('\n❌ Error: No "public" directory found in the current working directory.')
    console.error(`\n   Expected: ${PUB_DIR}`)
    console.error('\n   Please create a "public" folder and add your HTML/JS/CSS files there.')
    console.error('\n   Example structure:')
    console.error('   ├── public/')
    console.error('   │   ├── index.html')
    console.error('   └── package.json\n')
    process.exit(1)
}

if (!fs.statSync(PUB_DIR).isDirectory()) {
    console.error('\n❌ Error: "public" exists but is not a directory.\n')
    process.exit(1)
}

const exists = fs.existsSync
const read   = p => fs.readFileSync(p, 'utf-8')

const contentType = file => ({
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp'
}[path.extname(file)] || 'text/plain')


/**
 * Rewrites imports to use the module resolver
 * @param {string} code - The code to rewrite
 * @returns {string} The rewritten code
 */
function rewriteImports(code) {
    return code.replace(
        /from\s+['"]([^'"]+)['"]/g,
        (match, dep) => {
            // If it starts with ./, ../, /, or https://, leave it as-is
            if (/^(\.\/|\.\.\/|\/|https?:\/\/)/.test(dep)) {
                return `from "${dep}"`;
            }
            // Otherwise, rewrite as a local module
            return `from "/__modules__/${dep}.js"`;
        }
    )
}


/**
 * Resolves a node module URL to its file path
 * @param {string} url - The URL to resolve
 * @returns {string} The file path of the module
 */
function resolveNodeModule(url) {
    const pkg     = url.replace('/__modules__/', '').replace('.js', '')
    const pkgDir  = path.join(ROOT, 'node_modules', pkg)
    const pkgJson = JSON.parse(read(path.join(pkgDir, 'package.json')))
    const entry   = pkgJson.module || pkgJson.main

    return path.join(pkgDir, entry)
}

const CLIENT_SCRIPT = `
  (function() {
      const ws      = new WebSocket('ws://' + location.hostname + ':${WS_PORT}');
      ws.onmessage  = (e) => { if (e.data === 'reload') location.reload(); };
      ws.onclose    = () => { setTimeout(() => location.reload(), 1000); };

      const host    = document.createElement('div');
      const shadow  = host.attachShadow({mode: 'open'});
      const overlay = document.createElement('div');

      overlay.style.cssText = 'display: none; position: fixed; inset: 0; background: rgba(10,0,0,0.98); color: #ff5f56; padding: 2rem; z-index: 2147483647; overflow: auto; font-family: system-ui, -apple-system, sans-serif; pointer-events: auto; align-items: center; justify-content: center;';
      shadow.appendChild(overlay);

      function ensureMounted() {
          if (!host.parentElement) (document.body || document.documentElement).appendChild(host);
      }

      function showError(msg) {
          ensureMounted();

          overlay.style.display = 'flex';
          overlay.innerHTML     = '';
          
          const wrapper         = document.createElement('div');
          wrapper.style.cssText = 'max-width: 1000px; width: 100%; animation: singe-fade 0.2s ease-out;';
          
          const pre             = document.createElement('pre');
          pre.style.cssText     = 'white-space: pre-wrap; word-break: break-all; background: #1a0505; padding: 2.5rem; border-radius: 12px; border: 1px solid #333; color: #ff5f56; font-family: "SF Mono", Menlo, monospace; font-size: 15px; line-height: 1.6; box-shadow: 0 30px 60px rgba(0,0,0,0.5); margin: 0;';
          pre.textContent       = msg;
          
          const style           = document.createElement('style');
          style.textContent     = '@keyframes singe-fade { from { opacity: 0; } to { opacity: 1; } }';

          wrapper.appendChild(pre);
          wrapper.appendChild(style);
          overlay.appendChild(wrapper);
      }

      // Intercept Global Errors (Runtime crashes only)
      window.onerror              = (m, s, l, c, e) => showError(m + '\\n\\nat ' + s + ':' + l + ':' + c);
      window.onunhandledrejection = (e) => showError('Unhandled Promise Rejection: ' + String(e.reason));

      if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', ensureMounted);
      } else {
          ensureMounted();
      }
  })();
`;


/**
 * Injects the client script into the HTML
 * @param {string} html - The HTML to inject into
 * @returns {string} The HTML with the client script injected
 */
function injectClient(html) {
    const snippet = `<script>${CLIENT_SCRIPT}</script>`;

    if (html.includes('<head>')) {
        return html.replace('<head>', `<head>${snippet}`);
    }

    if (html.includes('<html>')) {
        return html.replace('<html>', `<html>${snippet}`);
    }

    return snippet + html;
}


/**
 * Sends an error response to the client
 * @param {http.ServerResponse} res - The response object
 * @param {number} code - The HTTP status code
 * @param {string} title - The title of the error
 * @param {string} message - The error message
 */
function sendError(res, code, title, message) {
    res.writeHead(code, { 'Content-Type': 'text/html' });

    res.end(`
        <!DOCTYPE html>
        <html>
            <head>
                <title>${title}</title>
                <style>
                    body { background: #080808; color: #eee; font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
                    .card { background: #111; padding: 4rem; border-radius: 24px; border: 1px solid #222; max-width: 800px; width: 100%; box-shadow: 0 40px 80px rgba(0,0,0,0.6); }
                    h1 { color: #ff5f56; font-size: 6rem; margin: 0; font-weight: 900; }
                    pre { background: #1a1a1a; padding: 2rem; border-radius: 8px; color: #ffbd2e; font-family: monospace; font-size: 1rem; overflow-x: auto; border: 1px solid #333; margin-top: 20px; line-height: 1.5; }
                </style>
            </head>
            <body>
                <div class="card">
                    <h1>${code}</h1>
                    <pre>${message}</pre>
                </div>
                <script>
                    const ws = new WebSocket('ws://' + location.hostname + ':${WS_PORT}');
                    
                    ws.onmessage = () => location.reload();
                    ws.onclose   = () => setTimeout(() => location.reload(), 1000);
                </script>
            </body>
        </html>
    `);
}

/**
 * Handles HTTP requests
 * @param {http.IncomingMessage} req - The request object
 * @param {http.ServerResponse} res - The response object
 */
const server = http.createServer((req, res) => {
    let url = req.url.split('?')[0];
    if (url === '/') {
        url = '/index.html';
    }

    if (url.startsWith('/__modules__/')) {
        try {
            const mod = resolveNodeModule(url);

            res.setHeader('Content-Type', 'application/javascript');
            
            return res.end(rewriteImports(read(mod)));
        } catch (e) {
            return sendError(res, 500, 'Module Resolution Error', url);
        }
    }

    const file = path.join(PUB_DIR, url);
    if (!exists(file)) {
        return sendError(res, 404, 'File Not Found', url);
    }

    const type = contentType(file);
    res.setHeader('Content-Type', type);

    try {
        if (type === 'text/html') {
            let html = read(file);
            // Only rewrite imports if there's no import map present
            const hasImportMap = /<script[^>]*type=["']importmap["']/i.test(html);
            
            if (!hasImportMap) {
                // Rewrite imports in inline <script type="module"> tags
                html = html.replace(
                    /(<script[^>]*type=["']module["'][^>]*>)([\s\S]*?)(<\/script>)/gi,
                    (match, openTag, content, closeTag) => {
                        const rewritten = rewriteImports(content);
                        console.log('=== REWRITING HTML SCRIPT ===');
                        console.log('BEFORE:', content.substring(0, 200));
                        console.log('AFTER:', rewritten.substring(0, 200));
                        return openTag + rewritten + closeTag;
                    }
                );
            }
            
            return res.end(injectClient(html));
        }

        if (type === 'application/javascript') {
            return res.end(rewriteImports(read(file)));
        }

        res.end(fs.readFileSync(file));

    } catch (e) {
        sendError(res, 500, 'Internal Server Error', e.message);
    }
});

server.listen(PORT, () => {
    console.log(`\n🔥 singe → \x1b[32mhttp://localhost:${PORT}\x1b[0m`)
    console.log(`📁 Serving: ${PUB_DIR}`)
    console.log(`🔌 WebSocket: ${WS_PORT}\n`)
});

const wss = new WebSocketServer({ port: WS_PORT });
function reload() {
    wss.clients.forEach(ws => {
        if (ws.readyState === 1) {
            ws.send('reload');
        }
    });
}

fs.watch(PUB_DIR, { recursive: true }, () => reload());