import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, session, shell } from 'electron';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { localJsonHeaders } from '../server/api.mjs';
import { createSourceSettings } from './source-settings.mjs';

const scheme = 'orbit';
const appHost = 'app';
const entryUrl = scheme + '://' + appHost + '/';
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};
const contentPolicy = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

protocol.registerSchemesAsPrivileged([{
  scheme,
  privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true },
}]);

function isAppUrl(value) {
  const url = new URL(value);
  return url.protocol === scheme + ':' && url.host === appHost && !url.username && !url.password;
}

function startProtocol(sourceSettings) {
  const assets = join(app.getAppPath(), 'dist');
  protocol.handle(scheme, async (request) => {
    if (!isAppUrl(request.url)) return new Response(null, { status: 404 });
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const { status, body } = await sourceSettings.handle(url, request.method);
      return new Response(JSON.stringify(body), { status, headers: localJsonHeaders });
    }
    if (request.method !== 'GET') return new Response(null, { status: 405 });
    const filename = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!/^(?:index\.html|orbit\.svg|assets\/[\w.-]+)$/.test(filename)) return new Response(null, { status: 404 });
    try {
      const bytes = await readFile(join(assets, filename));
      return new Response(bytes, {
        headers: {
          'Content-Type': types[extname(filename)] || 'application/octet-stream',
          'Content-Security-Policy': contentPolicy,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch (error) {
      if (error.code !== 'ENOENT') console.error('Orbit assets:', error.code || error.message);
      return new Response(null, { status: 404 });
    }
  });
}

function registerSourceControls(settings) {
  const handle = (name, action) => ipcMain.handle(name, async (event, value) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const frame = event.senderFrame;
    if (!window || !frame || frame !== event.sender.mainFrame || !isAppUrl(frame.url)) {
      return { error: 'Chỉ có thể thay đổi cấu hình từ cửa sổ Orbit.' };
    }
    try {
      return await action(window, value);
    } catch (error) {
      return { error: error.message };
    }
  });
  handle('orbit-source:choose', async (window) => {
    const folder = settings.current.configDir;
    const selection = await dialog.showOpenDialog(window, {
      title: 'Chọn thư mục Claude Code',
      defaultPath: folder.startsWith('\\\\') ? undefined : folder,
      properties: ['openDirectory'],
    });
    return { folder: selection.canceled ? null : selection.filePaths[0] };
  });
  handle('orbit-source:apply', async (_window, folder) => ({ source: await settings.apply(folder) }));
  handle('orbit-source:reset', async () => ({ source: await settings.reset() }));
  handle('orbit-catalog:save', async (_window, request) => {
    await settings.configure(request?.folder, request?.change);
    return { ok: true };
  });
}

function openWindow() {
  const window = new BrowserWindow({
    title: 'Orbit SDLC',
    width: 1420,
    height: 920,
    minWidth: 640,
    minHeight: 480,
    backgroundColor: '#101217',
    icon: join(app.getAppPath(), 'build', 'icon.png'),
    webPreferences: {
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      preload: join(app.getAppPath(), 'desktop', 'preload.cjs'),
    },
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url).catch(console.error);
    return { action: 'deny' };
  });
  void window.loadURL(entryUrl);
  return window;
}

app.setName('Orbit SDLC');
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });

  app.whenReady().then(async () => {
    nativeTheme.themeSource = 'dark';
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
      callback(permission === 'clipboard-sanitized-write');
    });
    const sourceSettings = await createSourceSettings(app.getPath('userData'));
    startProtocol(sourceSettings);
    registerSourceControls(sourceSettings);
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
      { role: 'editMenu' },
      { role: 'viewMenu', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
      { role: 'windowMenu' },
    ]));
    openWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) openWindow();
    });
  }).catch((error) => {
    console.error(error);
    app.exit(1);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
