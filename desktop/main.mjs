import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, Notification, protocol, session, shell, Tray } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { localJsonHeaders } from '../server/api.mjs';
import { createSourceSettings } from './source-settings.mjs';
import { startUsageNotifications } from './usage-notifications.mjs';
import { createAutostart, loginArgument } from './autostart.mjs';
import { createInbox } from './inbox.mjs';
import { createUpdater } from './updates.mjs';
import { createOverlay } from './overlay.mjs';
import { parseOverlayPin } from '../server/overlay-feed.mjs';
import { createClaudeInteractions } from '../server/claude-interactions.mjs';
import { uuid } from '../server/interaction-protocol.mjs';
import { createSdlcService } from '../server/sdlc-service.mjs';
import { openPlaywrightTrace } from './playwright-trace.mjs';

const scheme = 'orbit';
const appHost = 'app';
const entryUrl = scheme + '://' + appHost + '/';
const deliveredNotifications = new Set();
let tray;
let mainWindow;
let quitting = false;
let accessory = false;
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

function registerControls(settings, notifications, inbox, updater, overlay, interactions, sdlc, sdlcError) {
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
  handle('orbit-sdlc', async (window, value) => {
    if (!sdlc) throw new Error(sdlcError || 'Không mở được hồ sơ Luồng SDLC.');
    const { action, payload } = value || {};
    if (action === 'chooseFolder') {
      const result = await dialog.showOpenDialog(window, { title: 'Chọn checkout TFS', properties: ['openDirectory'] });
      return result.filePaths[0] || '';
    }
    if (action === 'configure') return sdlc.configure(payload?.root, payload);
    if (action === 'read') return sdlc.read(payload?.item, payload?.path);
    if (action === 'openTestTrace') {
      await openPlaywrightTrace(await sdlc.testTraceFile(payload));
      return { ok: true };
    }
    if (action === 'openFolder') {
      const folder = await sdlc.folder(payload?.item, payload?.path);
      const error = folder ? await shell.openPath(folder) : 'Thư mục đã di chuyển hoặc bị xóa.';
      if (error) throw new Error(error);
      return { ok: true };
    }
    if (action === 'exportRelease') {
      if (typeof payload !== 'string' || !payload.startsWith('\ufeff"Checkout",')) throw new Error('Báo cáo không hợp lệ.');
      const result = await dialog.showSaveDialog(window, {
        title: 'Xuất báo cáo release', defaultPath: 'Orbit-release-' + new Date().toISOString().slice(0, 10) + '.csv',
        filters: [{ name: 'CSV UTF-8', extensions: ['csv'] }],
      });
      if (result.canceled) return { saved: false };
      if (extname(result.filePath).toLowerCase() !== '.csv') throw new Error('Chọn tên tệp có đuôi .csv.');
      await writeFile(result.filePath, payload, 'utf8');
      return { saved: true };
    }
    if (['state', 'automationBoard', 'saveAutomation', 'setAutomation', 'decideAutomation', 'scanAutomation',
      'memories', 'saveMemory', 'archiveMemory', 'release', 'previewBatch', 'runBatch', 'select', 'items', 'artifacts', 'testSummary', 'testReport', 'testTraces', 'skills', 'agents', 'savePreset', 'pinPreset', 'removePreset', 'save', 'preflight', 'run', 'promoteRetry', 'stepHistory', 'restoreStep',
      'retryOptions', 'retry', 'schedule', 'removeSchedule', 'stop', 'decide'].includes(action)) {
      return sdlc[action](payload);
    }
    throw new Error('Thao tác Luồng SDLC không hợp lệ.');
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
  handle('orbit-claude:setup', () => interactions?.setup() || { ready: false, enabled: false, error: 'Không khởi tạo được kết nối Claude Code.' });
  handle('orbit-claude:configure', (_window, value) => settings.configureInteractions(value?.folder, value?.enabled));
  handle('orbit-claude:respond', (_window, value) => {
    if (!interactions || typeof value?.id !== 'string' || !uuid.test(value.id)) throw new Error('Yêu cầu không hợp lệ.');
    return interactions.respond(value.id, value.action);
  });
  handle('orbit-notifications:configure', async (_window, value) => {
    await notifications.configure(value);
    return { ok: true };
  });
  handle('orbit-inbox:list', () => ({ entries: inbox.list(settings.current.configDir) }));
  handle('orbit-inbox:read', async (_window, id) => {
    if (typeof id !== 'string' || !/^[a-f\d]{24}$/.test(id)) throw new Error('Cảnh báo không hợp lệ.');
    await inbox.markRead(settings.current.configDir, id);
    return { ok: true };
  });
  handle('orbit-inbox:mute', async (_window, request) => {
    if (typeof request?.id !== 'string' || !/^[a-f\d]{20}$/.test(request.id) || typeof request.muted !== 'boolean') {
      throw new Error('Session không hợp lệ.');
    }
    await inbox.mute(settings.current.configDir, request.id, request.muted);
    return { ok: true };
  });
  handle('orbit-updates:state', () => updater.getState());
  for (const action of ['check', 'download', 'install']) {
    handle(`orbit-updates:${action}`, () => {
      if (app.isPackaged) void updater[action]();
      return updater.getState();
    });
  }
  handle('orbit-overlay:show', () => overlay.setEnabled(true));
  handle('orbit-overlay:state', () => overlay.state());
  handle('orbit-overlay:pin', (_window, value) => {
    const pin = value === null ? null : parseOverlayPin(value);
    if (pin === undefined) throw new Error('Ghim văn phòng không hợp lệ.');
    return overlay.setPin(pin);
  });
  handle('orbit-overlay:click-through', (window) => {
    if (overlay.controls(window)) return overlay.toggleClickThrough();
  });
  handle('orbit-overlay:hide', (window) => {
    if (overlay.controls(window)) return overlay.setEnabled(false);
  });
  handle('orbit-overlay:resize', (window, compact) => {
    if (overlay.controls(window) && typeof compact === 'boolean') overlay.resize(compact);
  });
  handle('orbit-overlay:open', (window, target) => {
    if (!overlay.controls(window)) return;
    const url = new URL(entryUrl);
    if (target !== null) {
      const pin = parseOverlayPin(target);
      if (!pin) throw new Error('Agent không hợp lệ.');
      url.searchParams.set('session', pin.sessionId);
      if (pin.agentId) {
        url.searchParams.set('agent', pin.agentId);
        url.searchParams.set('warning', '1');
      }
      if (typeof target.requestId === 'string' && uuid.test(target.requestId)) url.searchParams.set('request', target.requestId);
    }
    revealWindow(url.href);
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
  mainWindow = window;
  window.once('closed', () => { if (mainWindow === window) mainWindow = undefined; });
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
  if (accessory) {
    accessory = false;
    app.setActivationPolicy('regular');
  }
  const window = mainWindow;
  if (!window) {
    openWindow(url);
    return;
  }
  if (window.isMinimized()) window.restore();
  if (!window.isVisible()) window.show();
  window.focus();
  if (url) navigate(window, url);
}

function createTray() {
  // Electron's Linux status icon fallback requires a graphical session.
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return;
  const build = join(app.getAppPath(), 'build');
  const icon = process.platform === 'darwin'
    ? nativeImage.createFromPath(join(build, 'trayTemplate.png'))
    : nativeImage.createFromPath(join(build, 'icon.png')).resize({ width: 32, height: 32 });
  if (process.platform === 'darwin') icon.setTemplateImage(true);
  const item = new Tray(icon);
  item.setToolTip('Orbit SDLC · Đang theo dõi');
  item.on('click', () => revealWindow());
  return item;
}

async function configureMenus(autostart, overlay) {
  let enabled = app.isPackaged && await autostart.isEnabled().catch((error) => {
    console.error('Orbit autostart:', error.message);
    return false;
  });
  let saving = false;

  async function toggleAutostart() {
    if (!app.isPackaged || saving) return;
    const requested = !enabled;
    saving = true;
    renderMenus();
    try {
      await autostart.setEnabled(requested);
      enabled = await autostart.isEnabled();
      if (enabled !== requested) throw new Error('Hệ điều hành chưa áp dụng thay đổi.');
    } catch (error) {
      dialog.showErrorBox('Khởi động cùng hệ thống', error.message);
    } finally {
      saving = false;
      if (!quitting) renderMenus();
    }
  }

  function renderMenus() {
    const startup = { label: 'Tự khởi động ẩn khi đăng nhập', type: 'checkbox', checked: enabled,
      enabled: app.isPackaged && !saving, click: () => { void toggleAutostart(); } };
    const quit = { label: 'Thoát hẳn', role: 'quit' };
    const separator = { type: 'separator' };
    const floating = { label: 'Văn phòng nổi', type: 'checkbox', checked: overlay.enabled, click: () => {
      void overlay.setEnabled(!overlay.enabled).catch((error) => dialog.showErrorBox('Văn phòng nổi', error.message));
    } };
    const { clickThrough, shortcut } = overlay.state();
    const mouse = { label: 'Bấm xuyên cửa sổ nổi', sublabel: shortcut, type: 'checkbox', checked: clickThrough, enabled: overlay.enabled, click: () => {
      try { overlay.toggleClickThrough(); }
      catch (error) { dialog.showErrorBox('Bấm xuyên cửa sổ nổi', error.message); }
    } };
    appMenu(startup, [floating, mouse], quit, separator);
    tray?.setContextMenu(Menu.buildFromTemplate([
      { label: 'Mở Orbit', click: () => revealWindow() }, floating, mouse, startup, separator, quit,
    ]));
  }

  renderMenus();
  overlay.onChange(() => { if (!quitting) renderMenus(); });
}

function appMenu(startup, floating, quit, separator) {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    process.platform === 'darwin' ? { role: 'appMenu', submenu: [
      { role: 'about' }, separator, ...floating, startup, separator, { role: 'services' }, separator,
      { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, separator, quit,
    ] } : { label: 'Orbit', submenu: [...floating, startup, separator, quit] },
    { role: 'editMenu' },
    { role: 'viewMenu', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
  ]));
}

function closeNotifications() {
  for (const notification of deliveredNotifications) notification.close();
  deliveredNotifications.clear();
}

function showAutomationNotification(events) {
  if (!Notification.isSupported()) return;
  const event = events[0];
  const notification = new Notification({
    title: 'Orbit · Automation chờ duyệt',
    body: events.length > 1 ? events.length + ' yêu cầu mới · ' + event.name : event.name + ' · ' + event.item,
    icon: join(app.getAppPath(), 'build', 'icon.png'),
  });
  deliveredNotifications.add(notification);
  const forget = () => deliveredNotifications.delete(notification);
  notification.once('close', forget);
  notification.once('failed', forget);
  notification.once('click', () => {
    forget();
    const url = new URL(entryUrl);
    url.searchParams.set('workspace', 'sdlc');
    url.searchParams.set('view', 'automation');
    url.searchParams.set('automation', event.workspace);
    url.searchParams.set('event', event.id);
    revealWindow(url.href);
  });
  notification.show();
}

function showRunNotification(run) {
  if (!Notification.isSupported()) return;
  const step = run.steps.at(-1);
  const blocked = run.status === 'failed';
  const notification = new Notification({
    title: 'Orbit · #' + run.item.split('/').at(-1) + (blocked ? ' bị chặn trước khi chạy' : ' chờ duyệt'),
    body: blocked ? run.flow.name + ' · ' + run.error : step.name + ' · ' + (step.gate.reasons[0] || 'Xem kết quả trước khi tiếp tục.'),
    icon: join(app.getAppPath(), 'build', 'icon.png'),
  });
  deliveredNotifications.add(notification);
  const forget = () => deliveredNotifications.delete(notification);
  notification.once('close', forget);
  notification.once('failed', forget);
  notification.once('click', () => {
    forget();
    const url = new URL(entryUrl);
    url.searchParams.set('workspace', 'sdlc');
    url.searchParams.set(blocked ? 'blocked' : 'review', run.id);
    revealWindow(url.href);
  });
  notification.show();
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
    url.searchParams.set('at', String(alert.time));
    revealWindow(url.href);
  });
  notification.show();
}

app.setName('Orbit SDLC');
if (process.platform === 'linux' && process.env.XDG_SESSION_TYPE === 'wayland') {
  const features = app.commandLine.getSwitchValue('enable-features').split(',').filter(Boolean);
  if (!features.includes('GlobalShortcutsPortal')) app.commandLine.appendSwitch('enable-features', [...features, 'GlobalShortcutsPortal'].join(','));
}
if (process.platform === 'win32') app.setAppUserModelId('com.ngoclp2000.orbit-sdlc');
const loginLaunch = process.argv.includes(loginArgument);
if (!app.requestSingleInstanceLock({ loginLaunch })) {
  app.quit();
} else {
  let ready = false;
  let showOnReady = !loginLaunch;
  app.on('second-instance', (_event, commandLine, _directory, data) => {
    if (data?.loginLaunch || commandLine.includes(loginArgument)) return;
    if (ready) revealWindow();
    else showOnReady = true;
  });
  app.whenReady().then(async () => {
    if (loginLaunch && process.platform === 'darwin') {
      accessory = true;
      app.setActivationPolicy('accessory');
    }
    nativeTheme.themeSource = 'dark';
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
      callback(permission === 'clipboard-sanitized-write');
    });
    const profile = app.getPath('userData');
    const interactions = await createClaudeInteractions(profile).catch((error) => {
      console.error('Orbit Claude hooks:', error.code || error.message);
      return null;
    });
    const sourceSettings = await createSourceSettings(profile, undefined, interactions);
    let sdlcError;
    const sdlc = await createSdlcService(profile, { notifyAutomation: showAutomationNotification, notifyGate: showRunNotification, notifyBlocked: showRunNotification, config: () => sourceSettings.current.configDir }).catch((error) => {
      sdlcError = error.message;
      console.error('Orbit SDLC:', error.message);
      return null;
    });
    const overlay = await createOverlay({ profile, url: entryUrl + '?overlay=1', preload: join(app.getAppPath(), 'desktop', 'preload.cjs') });
    const inbox = await createInbox(profile);
    const updater = createUpdater({ profile, version: app.getVersion(), platform: process.platform, arch: process.arch,
      openInstaller: async (file) => {
        if (process.platform === 'linux') {
          shell.showItemInFolder(file);
          return;
        }
        const error = await shell.openPath(file);
        if (error) throw new Error(error);
        if (process.platform === 'win32') app.quit();
      },
    });
    if (app.isPackaged) {
      void updater.check();
      setInterval(() => { void updater.check(); }, 6 * 60 * 60 * 1_000).unref();
    }
    const notifications = await startUsageNotifications({ profile, sources: sourceSettings,
      saveHistory: inbox.record,
      deliver: async (alert) => {
        await inbox.record(alert.folder, [alert]);
        const warnings = alert.warnings.filter((warning) => warning.kind !== 'error');
        if (alert.folder === sourceSettings.current.configDir && warnings.length && !inbox.isMuted(alert.folder, alert.sessionId)) {
          showUsageNotification({ ...alert, warnings }, sourceSettings);
        }
      },
    });
    app.once('before-quit', () => {
      quitting = true;
      overlay.dispose();
      void sdlc?.close();
      interactions?.close();
      notifications.stop();
      closeNotifications();
      tray?.destroy();
    });
    startProtocol(sourceSettings);
    registerControls(sourceSettings, notifications, inbox, updater, overlay, interactions, sdlc, sdlcError);
    try {
      tray = createTray();
    } catch (error) {
      console.error('Orbit tray:', error.message);
    }
    await configureMenus(createAutostart({ app }), overlay);
    ready = true;
    if (showOnReady) revealWindow();
    if (overlay.enabled) overlay.show();
    app.on('activate', () => { if (!overlay.controls(BrowserWindow.getFocusedWindow())) revealWindow(); });
  }).catch((error) => {
    console.error(error);
    app.exit(1);
  });

  app.on('window-all-closed', () => { /* The tray and notification monitor remain active. */ });
}
