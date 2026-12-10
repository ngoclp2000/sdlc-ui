import { BrowserWindow, globalShortcut, screen } from 'electron';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseOverlayPin } from '../server/overlay-feed.mjs';

export const overlayShortcut = 'CommandOrControl+Alt+Shift+O';
const shortcutLabel = process.platform === 'darwin' ? '⌘⌥⇧O' : 'Ctrl+Alt+Shift+O';

const sizes = {
  office: { width: 362, height: 244 },
  compact: { width: 254, height: 52 },
};

export async function createOverlay({ profile, url, preload }) {
  const file = join(profile, 'desktop-overlay.json');
  let preferences = { enabled: false, pin: null };
  let window;
  let queue = Promise.resolve();
  let clickThrough = false;
  let shortcut = false;
  let closing = false;
  let onChange = () => {};
  try {
    const saved = JSON.parse(await readFile(file, 'utf8'));
    preferences = { enabled: saved?.enabled === true, pin: parseOverlayPin(saved?.pin) || null };
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) console.error('Orbit overlay:', error.message);
  }

  function fit(current, size) {
    const bounds = screen.getDisplayMatching(current).workArea;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    return {
      ...size,
      x: clamp(current.x + current.width - size.width, bounds.x, bounds.x + bounds.width - size.width),
      y: clamp(current.y + current.height - size.height, bounds.y, bounds.y + bounds.height - size.height),
    };
  }

  function present(panel) {
    if (process.platform === 'linux' && process.env.XDG_SESSION_TYPE === 'wayland') panel.show();
    else panel.showInactive();
  }

  function state() {
    return { ...preferences, clickThrough, shortcut: shortcut ? shortcutLabel : '' };
  }

  function changed() {
    if (closing) return;
    if (window && !window.isDestroyed()) window.webContents.send('orbit-overlay:state-change', state());
    onChange();
  }

  function toggleClickThrough() {
    if (!window || window.isDestroyed()) return state();
    const next = !clickThrough;
    window.setIgnoreMouseEvents(next);
    clickThrough = next;
    if (next && window.isFocused()) window.blur();
    changed();
    return state();
  }

  function registerShortcut() {
    if (shortcut) return;
    try {
      shortcut = globalShortcut.register(overlayShortcut, () => {
        try { toggleClickThrough(); }
        catch (error) { console.error('Orbit overlay shortcut:', error.message); }
      });
    } catch (error) {
      console.error('Orbit overlay shortcut:', error.message);
    }
  }

  function unregisterShortcut() {
    if (shortcut) globalShortcut.unregister(overlayShortcut);
    shortcut = false;
  }

  function show() {
    if (closing) return;
    registerShortcut();
    if (window) { present(window); return; }
    const size = sizes.office;
    const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
    const panel = new BrowserWindow({
      ...size, x: Math.max(x, x + width - size.width - 18), y: Math.max(y, y + height - size.height - 18),
      title: 'Văn phòng nổi · Orbit', frame: false, show: false, alwaysOnTop: true, skipTaskbar: true, autoHideMenuBar: true,
      resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
      backgroundColor: '#171923',
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, preload },
    });
    window = panel;
    panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    panel.webContents.on('will-navigate', (event) => event.preventDefault());
    panel.once('ready-to-show', () => {
      if (preferences.enabled && !panel.isDestroyed()) present(panel);
      changed();
    });
    panel.on('close', (event) => {
      if (closing) return;
      event.preventDefault();
      void save({ enabled: false }).catch((error) => console.error('Orbit overlay:', error.message));
    });
    panel.once('closed', () => {
      if (window !== panel) return;
      window = undefined;
      clickThrough = false;
      unregisterShortcut();
      changed();
    });
    void panel.loadURL(url).catch((error) => {
      if (!panel.isDestroyed()) panel.destroy();
      if (error.code !== 'ERR_ABORTED') console.error('Orbit overlay:', error.message);
    });
  }

  function save(change) {
    const work = queue.then(async () => {
      const next = { ...preferences, ...change };
      if (JSON.stringify(next) !== JSON.stringify(preferences)) {
        const temporary = file + '.tmp';
        try {
          await writeFile(temporary, JSON.stringify(next), { mode: 0o600 });
          await rename(temporary, file);
          preferences = next;
        } finally {
          await rm(temporary, { force: true });
        }
      }
      if (next.enabled && (!window || change.enabled)) show();
      else if (!next.enabled) window?.destroy();
      changed();
      return state();
    });
    queue = work.catch(() => {});
    return work;
  }

  return {
    get enabled() { return preferences.enabled; },
    state,
    show,
    toggleClickThrough,
    controls(candidate) { return Boolean(window && window === candidate); },
    resize(compact) {
      if (!window) return;
      const size = compact ? sizes.compact : sizes.office;
      window.setBounds(fit(window.getBounds(), size));
    },
    setEnabled: (enabled) => save({ enabled }),
    setPin: (pin) => save(pin ? { pin, enabled: true } : { pin }),
    onChange(update) { onChange = update; },
    dispose() { closing = true; unregisterShortcut(); },
  };
}
