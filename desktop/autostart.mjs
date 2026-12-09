import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

export const loginArgument = '--orbit-login';
const appId = 'com.ngoclp2000.orbit-sdlc';

function desktopArgument(value) {
  // Desktop entries unescape the value before parsing the quoted command line.
  const command = value.replace(/[\\"`$]/g, '\\$&').replaceAll('%', '%%');
  return '"' + command.replaceAll('\\', '\\\\') + '"';
}

function xml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function unixEntry(platform, executable) {
  if (!isAbsolute(executable) || /[\0\r\n]/.test(executable)) throw new Error('Đường dẫn Orbit không hợp lệ.');
  if (platform === 'linux') {
    // Some launchers validate the first argument before expanding %% in the path.
    const command = `/bin/sh -c ${desktopArgument('exec "$@"')} orbit ${desktopArgument(executable)} ${loginArgument}`;
    return `[Desktop Entry]\nType=Application\nName=Orbit SDLC\nExec=${command}\nTerminal=false\n`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${appId}</string>
  <key>AssociatedBundleIdentifiers</key>
  <array><string>${appId}</string></array>
  <key>ProgramArguments</key>
  <array><string>${xml(executable)}</string><string>${loginArgument}</string></array>
  <key>LimitLoadToSessionType</key>
  <string>Aqua</string>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
`;
}

export function createAutostart({ app, platform = process.platform, executable = process.execPath, env = process.env }) {
  if (platform === 'win32') {
    const options = { path: executable, args: [loginArgument] };
    const name = 'Orbit SDLC';
    return {
      async isEnabled() {
        const status = app.getLoginItemSettings(options);
        return status.openAtLogin && status.launchItems.some((item) =>
          item.name === name && item.scope === 'user' && item.enabled && item.args.includes(loginArgument));
      },
      async setEnabled(enabled) {
        app.setLoginItemSettings({ ...options, name, openAtLogin: enabled, enabled });
      },
    };
  }
  const home = app.getPath('home');
  const linux = platform === 'linux';
  const config = env.XDG_CONFIG_HOME && isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : join(home, '.config');
  const directory = linux ? join(config, 'autostart') : join(home, 'Library', 'LaunchAgents');
  const file = join(directory, appId + (linux ? '.desktop' : '.plist'));
  const launchPath = linux && env.APPIMAGE ? env.APPIMAGE : executable;

  return {
    async isEnabled() {
      const content = await readFile(file, 'utf8').catch((error) => {
        if (error.code !== 'ENOENT') throw error;
        return '';
      });
      return content.includes(loginArgument) && (!linux || !/^\s*(?:Hidden\s*=\s*true|X-GNOME-Autostart-enabled\s*=\s*false)\s*$/mi.test(content));
    },
    async setEnabled(enabled) {
      if (!enabled) {
        await rm(file, { force: true });
        return;
      }
      const content = unixEntry(platform, launchPath);
      await mkdir(directory, { recursive: true });
      const temporary = file + '.' + randomUUID() + '.tmp';
      try {
        await writeFile(temporary, content, { mode: 0o600, flag: 'wx' });
        await rename(temporary, file);
      } finally {
        await rm(temporary, { force: true });
      }
    },
  };
}
