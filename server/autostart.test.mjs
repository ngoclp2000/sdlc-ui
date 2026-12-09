import assert from 'node:assert/strict';
import { appendFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createAutostart, loginArgument } from '../desktop/autostart.mjs';

async function temporaryHome(t) {
  const dir = await mkdtemp(join(tmpdir(), 'orbit-autostart-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('Linux registers the permanent AppImage for the user and detects a disabled desktop entry', async (t) => {
  const home = await temporaryHome(t);
  const config = join(home, 'user config');
  const appImage = join(home, 'Orbit App 50%.AppImage');
  const file = join(config, 'autostart', 'com.ngoclp2000.orbit-sdlc.desktop');
  const autostart = createAutostart({ app: { getPath: () => home }, platform: 'linux',
    executable: join(home, 'mounted', 'orbit'), env: { XDG_CONFIG_HOME: config, APPIMAGE: appImage } });
  assert.equal(await autostart.isEnabled(), false);
  await autostart.setEnabled(true);
  assert.equal(await autostart.isEnabled(), true);
  const escaped = appImage.replaceAll('\\', '\\\\\\\\').replaceAll('%', '%%');
  assert.match(await readFile(file, 'utf8'), /\[Desktop Entry\]/);
  assert.ok((await readFile(file, 'utf8')).includes(`orbit "${escaped}" ${loginArgument}`));
  await appendFile(file, 'Hidden=true\n');
  assert.equal(await autostart.isEnabled(), false);
  await autostart.setEnabled(false);
  await autostart.setEnabled(false);
  await assert.rejects(() => readFile(file, 'utf8'), { code: 'ENOENT' });
});

test('macOS registers Orbit with the background argument in the graphical login session', async (t) => {
  const home = await temporaryHome(t);
  const executable = join(home, 'Apps & Tools', 'Orbit SDLC.app', 'Contents', 'MacOS', 'Orbit SDLC');
  const autostart = createAutostart({ app: { getPath: () => home }, platform: 'darwin', executable, env: {} });
  await autostart.setEnabled(true);
  const file = join(home, 'Library', 'LaunchAgents', 'com.ngoclp2000.orbit-sdlc.plist');
  const content = await readFile(file, 'utf8');
  assert.ok(content.includes(`<array><string>${executable.replace('&', '&amp;')}</string><string>${loginArgument}</string></array>`));
  assert.match(content, /<key>LimitLoadToSessionType<\/key>\s*<string>Aqua<\/string>/);
  assert.match(content, /<key>RunAtLoad<\/key>\s*<true\/>/);
  assert.equal(await autostart.isEnabled(), true);
  await autostart.setEnabled(false);
  assert.equal(await autostart.isEnabled(), false);
});

test('Windows registers the hidden launch argument and respects disabled startup apps', async () => {
  const executable = 'C:\\Program Files\\Orbit SDLC\\Orbit SDLC.exe';
  const options = { path: executable, args: [loginArgument] };
  let entry;
  const app = {
    setLoginItemSettings(value) { entry = value; },
    getLoginItemSettings(value) {
      assert.deepEqual(value, options);
      return { openAtLogin: !!entry?.openAtLogin, launchItems: entry ? [{ ...entry, scope: 'user' }] : [] };
    },
  };
  const autostart = createAutostart({ app, platform: 'win32', executable });
  assert.equal(await autostart.isEnabled(), false);
  await autostart.setEnabled(true);
  assert.deepEqual(entry, { ...options, name: 'Orbit SDLC', openAtLogin: true, enabled: true });
  assert.equal(await autostart.isEnabled(), true);
  entry.enabled = false;
  assert.equal(await autostart.isEnabled(), false);
  await autostart.setEnabled(false);
  assert.equal(await autostart.isEnabled(), false);
});
