// Linux integration check. Use a temporary checkout and CLI, never a user's credentials.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright-core';

assert.equal(process.platform, 'linux');
const root = await mkdtemp(join(tmpdir(), 'orbit-preflight-'));
const item = 'QLTruyenThong/RC5/1301382';
const checkout = join(root, 'project');
const folder = join(checkout, '.specify/specs', item);
const config = join(root, 'config');
const calls = join(config, 'calls');
let app;
try {
  await mkdir(folder, { recursive: true });
  await mkdir(join(config, 'projects'), { recursive: true });
  await writeFile(join(folder, 'spec.md'), '# Spec');
  await writeFile(join(root, 'claude'), `#!${process.execPath}
const fs = require('node:fs');
const config = process.env.CLAUDE_CONFIG_DIR;
const args = process.argv.slice(2);
if (args.join(' ') === 'auth status') {
  fs.appendFileSync(config + '/calls', 'auth\\n');
  console.log(JSON.stringify({loggedIn:fs.existsSync(config + '/logged-in'), email:'private@example.test'}));
} else if (args.includes('--print')) {
  fs.readFileSync(0);
  fs.appendFileSync(config + '/calls', 'prompt\\n');
  console.log(JSON.stringify({result:'Test successful', session_id:args[args.indexOf('--session-id') + 1]}));
} else process.exit(1);
`, { mode: 0o755 });
  app = await _electron.launch({ executablePath: resolve(process.argv[2]),
    args: ['--ozone-platform=headless', '--ozone-override-screen-size=1440,1000', '--user-data-dir=' + join(root, 'profile')],
    env: { ...process.env, HOME: root, CLAUDE_CONFIG_DIR: config, PATH: root + ':/usr/bin:/bin',
      ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' } });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(12000);
  const ipc = (action, payload) => page.evaluate(({ action, payload }) => window.orbitSdlc(action, payload), { action, payload });
  const button = (name) => page.getByRole('button', { name, exact: true }).click();
  await page.waitForSelector('.tour-trigger');
  await ipc('configure', { root: checkout });
  await ipc('save', { name: 'Local test', steps: [{
    name: 'Review', skill: '', prompt: 'Review the spec', output: 'review.md', preflight: { spec: 'required', testcase: 'required' },
  }] });
  await button('Luồng SDLC');
  await button('Work items');
  await button('Preflight');
  const dialog = page.locator('.pf-dialog');
  await dialog.locator('.pf-verdict').waitFor();
  assert.match(await dialog.innerText(), /Chưa đăng nhập/);
  assert.doesNotMatch(await dialog.innerText(), /private@example/);
  await writeFile(join(config, 'logged-in'), '');
  await button('Kiểm tra lại');
  await dialog.getByText(/Đã đăng nhập/).waitFor();
  assert.equal(await dialog.locator('.pf-row[data-check=block]').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal((await ipc('state')).runs.length, 0);
  await button('Chạy luồng');
  await dialog.locator('.pf-verdict').waitFor();
  assert.ok(await dialog.locator('.primary').isDisabled());
  await writeFile(join(folder, 'testcase.md'), '# Testcase');
  await button('Kiểm tra lại');
  await dialog.locator('.primary:enabled').waitFor();
  assert.doesNotMatch(await readFile(calls, 'utf8'), /prompt/);
  await dialog.locator('.primary').click();
  await page.locator('.sdlc-runs [data-status=passed]').first().waitFor();
  const run = (await ipc('state')).runs[0];
  assert.equal(run.status, 'passed');
  assert.ok(!run.preflight.blocked);
  assert.doesNotMatch(JSON.stringify(run.preflight), /private@example/);
  assert.equal((await readFile(calls, 'utf8')).split('prompt').length - 1, 1);
  assert.deepEqual(errors, []);
  console.log('Packaged Preflight passed. Logged out, missing input, recheck, explicit run, one prompt, verified history.');
} finally {
  await app?.close();
  await rm(root, { recursive: true, force: true });
}
