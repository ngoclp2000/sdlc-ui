import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, Notification, protocol, session, shell, Tray } from 'electron';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { localJsonHeaders } from '../server/api.mjs';
import { createSourceSettings } from './source-settings.mjs';
import { startUsageNotifications } from './usage-notifications.mjs';

const scheme = 'orbit';
const appHost = 'app';
const entryUrl = scheme + '://' + appHost + '/';
const deliveredNotifications = new Set();
let tray;
let quitting = false;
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

function registerControls(settings, notifications) {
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
  async function changeSource(change) {
    const previous = settings.current.configDir;
    const source = await change();
    if (previous !== source.configDir) {
      closeNotifications();
      notifications.reset();
    }
    return { source };
  }
  handle('orbit-source:apply', (_window, folder) => changeSource(() => settings.apply(folder)));
  handle('orbit-source:reset', () => changeSource(() => settings.reset()));
  handle('orbit-catalog:save', async (_window, request) => {
    await settings.configure(request?.folder, request?.change);
    return { ok: true };
  });
  handle('orbit-notifications:configure', async (_window, value) => {
    await notifications.configure(value);
    return { ok: true };
  });
}

function navigate(window, url) {
  void window.loadURL(url).catch((error) => {
    if (error.code !== 'ERR_ABORTED') console.error('Orbit navigation:', error.message);
  });
}

function openWindow(url = entryUrl) {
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
  window.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    window.hide();
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url).catch(console.error);
    return { action: 'deny' };
  });
  navigate(window, url);
  return window;
}

function revealWindow(url) {
  if (quitting) return;
  const window = BrowserWindow.getAllWindows()[0];
  if (!window) {
    openWindow(url);
    return;
  }
  if (window.isMinimized()) window.restore();
  if (!window.isVisible()) window.show();
  window.focus();
  if (url) navigate(window, url);
}

function createTray(quitItem) {
  // Electron's Linux status icon fallback requires a graphical session.
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return;
  const build = join(app.getAppPath(), 'build');
  const icon = process.platform === 'darwin'
    ? nativeImage.createFromPath(join(build, 'trayTemplate.png'))
    : nativeImage.createFromPath(join(build, 'icon.png')).resize({ width: 32, height: 32 });
  if (process.platform === 'darwin') icon.setTemplateImage(true);
  const item = new Tray(icon);
  item.setToolTip('Orbit SDLC · Đang theo dõi');
  item.setContextMenu(Menu.buildFromTemplate([
    { label: 'Mở Orbit', click: () => revealWindow() },
    { type: 'separator' },
    quitItem,
  ]));
  item.on('click', () => revealWindow());
  return item;
}

function closeNotifications() {
  for (const notification of deliveredNotifications) notification.close();
  deliveredNotifications.clear();
}

function showUsageNotification(alert, sources) {
  if (!Notification.isSupported()) return;
  const notification = new Notification({
    title: `Orbit · ${alert.sessionTitle}`,
    body: `${alert.agentName}\n${alert.warnings.map((warning) => `${warning.label} · ${warning.detail}`).join('\n')}`,
    icon: join(app.getAppPath(), 'build', 'icon.png'),
  });
  const sourceFolder = sources.current.configDir;
  deliveredNotifications.add(notification);
  const forget = () => deliveredNotifications.delete(notification);
  notification.once('close', forget);
  notification.once('failed', forget);
  notification.once('click', () => {
    forget();
    if (sources.current.configDir !== sourceFolder) return;
    const url = new URL(entryUrl);
    url.searchParams.set('session', alert.sessionId);
    url.searchParams.set('agent', alert.agentId);
    url.searchParams.set('warning', '1');
    revealWindow(url.href);
  });
  notification.show();
}

app.setName('Orbit SDLC');
if (process.platform === 'win32') app.setAppUserModelId('com.ngoclp2000.orbit-sdlc');
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(async () => {
    nativeTheme.themeSource = 'dark';
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
      callback(permission === 'clipboard-sanitized-write');
    });
    const profile = app.getPath('userData');
    const sourceSettings = await createSourceSettings(profile);
    const notifications = await startUsageNotifications({ profile, sources: sourceSettings,
      deliver: (alert) => showUsageNotification(alert, sourceSettings) });
    app.once('before-quit', () => {
      quitting = true;
      notifications.stop();
      closeNotifications();
      tray?.destroy();
    });
    startProtocol(sourceSettings);
    registerControls(sourceSettings, notifications);
    const quitItem = { label: 'Thoát hẳn', role: 'quit' };
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      process.platform === 'darwin' ? { role: 'appMenu', submenu: [
        { role: 'about' }, { type: 'separator' }, { role: 'services' }, { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, quitItem,
      ] } : { label: 'Orbit', submenu: [quitItem] },
      { role: 'editMenu' },
      { role: 'viewMenu', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
      { role: 'windowMenu' },
    ]));
    try {
      tray = createTray(quitItem);
    } catch (error) {
      console.error('Orbit tray:', error.message);
    }
    openWindow();
    app.on('activate', () => revealWindow());
    app.on('second-instance', () => revealWindow());
  }).catch((error) => {
    console.error(error);
    app.exit(1);
  });

  app.on('window-all-closed', () => { /* The tray and notification monitor remain active. */ });
}
