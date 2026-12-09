import { BrowserWindow, screen } from 'electron';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const sizes = {
  office: { width: 362, height: 244 },
  compact: { width: 254, height: 52 },
};

export async function createOverlay({ profile, url, preload }) {
  const file = join(profile, 'desktop-overlay.json');
  let enabled = false;
  let window;
  let changing;
  let onChange = () => {};
  try {
    enabled = JSON.parse(await readFile(file, 'utf8'))?.enabled === true;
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

  function show() {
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
    panel.once('ready-to-show', () => { if (enabled && !panel.isDestroyed()) present(panel); });
    panel.once('closed', () => { if (window === panel) window = undefined; });
    void panel.loadURL(url).catch((error) => {
      if (!panel.isDestroyed()) panel.destroy();
      if (error.code !== 'ERR_ABORTED') console.error('Orbit overlay:', error.message);
    });
  }

  function setEnabled(next) {
    if (changing) return changing;
    if (enabled === next) {
      if (enabled) show();
      return Promise.resolve({ enabled });
    }
    const temporary = file + '.tmp';
    changing = (async () => {
      try {
        await writeFile(temporary, JSON.stringify({ enabled: next }), { mode: 0o600 });
        await rename(temporary, file);
        enabled = next;
        if (enabled) show();
        else window?.destroy();
        return { enabled };
      } finally {
        try { await rm(temporary, { force: true }); }
        finally { changing = undefined; onChange(); }
      }
    })();
    return changing;
  }

  return {
    get enabled() { return enabled; },
    show,
    controls(candidate) { return Boolean(window && window === candidate); },
    resize(compact) {
      if (!window) return;
      const size = compact ? sizes.compact : sizes.office;
      window.setBounds(fit(window.getBounds(), size));
    },
    setEnabled,
    onChange(update) { onChange = update; },
  };
}
