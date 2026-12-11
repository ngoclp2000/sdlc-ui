import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { BrowserWindow, session } from 'electron';

const require = createRequire(import.meta.url);
const assets = join(dirname(require.resolve('playwright-core/package.json')), 'lib', 'vite', 'traceViewer');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
};

async function sendZip(request, response, filename) {
  const { size } = await stat(filename);
  response.setHeader('Content-Type', 'application/zip');
  response.setHeader('Accept-Ranges', 'bytes');
  const range = request.headers.range;
  const match = /^bytes=(\d*)-(\d*)$/.exec(range || '');
  const start = match ? (match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))) : 0;
  const end = Math.min(size - 1, match?.[1] && match[2] ? Number(match[2]) : size - 1);
  if (range && (!match || (!match[1] && !match[2]) || start > end || start >= size)) {
    response.writeHead(416, { 'Content-Range': 'bytes */' + size }).end();
    return;
  }
  response.setHeader('Content-Length', range ? end - start + 1 : size);
  if (range) response.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${size}` });
  if (request.method === 'HEAD' || !size) response.end();
  else await pipeline(createReadStream(filename, range ? { start, end } : undefined), response);
}

export async function openPlaywrightTrace(filename) {
  const token = randomUUID();
  const prefix = '/' + token + '/';
  let host;
  const server = createServer(async (request, response) => {
    if (request.headers.host !== host || !['GET', 'HEAD'].includes(request.method) || !request.url.startsWith(prefix)) {
      response.writeHead(404).end();
      return;
    }
    const target = request.url.slice(prefix.length).split('?')[0] || 'index.html';
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cache-Control', 'no-store');
    try {
      if (target === 'trace.zip') await sendZip(request, response, filename);
      else if (target === 'ping') response.writeHead(204).end();
      else if (/^(?:assets\/)?[\w.-]+$/.test(target) && types[extname(target)]) {
        const bytes = await readFile(join(assets, target));
        response.writeHead(200, { 'Content-Type': types[extname(target)], 'Content-Length': bytes.length });
        response.end(request.method === 'HEAD' ? undefined : bytes);
      } else response.writeHead(404).end();
    } catch {
      if (!response.headersSent) response.writeHead(404).end();
      else response.destroy();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  host = '127.0.0.1:' + server.address().port;
  const origin = 'http://' + host;
  const base = origin + prefix;
  const traceSession = session.fromPartition('orbit-trace-' + token);
  traceSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  traceSession.setPermissionCheckHandler(() => false);
  traceSession.webRequest.onBeforeRequest({ urls: ['*://*/*', 'file:///*'] },
    ({ url }, callback) => callback({ cancel: !url.startsWith(base) }));
  const window = new BrowserWindow({
    width: 1200, height: 800, title: 'Playwright Trace Viewer', autoHideMenuBar: true,
    webPreferences: { session: traceSession, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(base)) event.preventDefault(); });
  window.once('closed', () => {
    server.close();
    server.closeAllConnections();
    void traceSession.clearStorageData({ storages: ['serviceworkers'] }).catch(() => {});
  });
  const view = new URL('index.html', base);
  view.searchParams.set('trace', base + 'trace.zip');
  try { await window.loadURL(view.href); }
  catch (error) {
    if (!window.isDestroyed()) window.destroy();
    throw error;
  }
}
