import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

async function until(read, predicate, label) {
  const end = Date.now() + 16_000;
  do {
    const value = await read();
    if (predicate(value)) return value;
    await delay(125);
  } while (Date.now() < end);
  throw new Error('Timed out waiting for ' + label);
}

async function connect(url) {
  const socket = new WebSocket(url);
  await once(socket, 'open');
  let id = 0;
  const pending = new Map();
  socket.addEventListener('message', ({ data }) => {
    const packet = JSON.parse(data);
    if (!pending.has(packet.id)) return;
    const { resolve, reject } = pending.get(packet.id);
    pending.delete(packet.id);
    if (packet.error) reject(new Error(packet.error.message));
    else resolve(packet.result);
  });
  const command = (method, params) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  async function evaluate(expression) {
    const response = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    return response.result.value;
  }
  return { command, evaluate, close: () => socket.close() };
}

const packagePath = resolve(process.argv[2]);
const root = await mkdtemp(join(tmpdir(), 'orbit-motion-smoke-'));
const profile = join(root, 'profile');
const config = join(root, 'claude');
const project = join(config, 'projects', 'example');
const log = join(project, '00000000-0000-4000-8000-000000000001.jsonl');
const tool = { type: 'tool_use', name: 'Bash', id: 'fixture-tool', input: { command: 'npm test' } };
const record = { type: 'assistant', uuid: 'main-fixture', timestamp: new Date().toISOString(),
  message: { id: 'fixture', content: [tool], stop_reason: 'tool_use' } };
await mkdir(project, { recursive: true });
await writeFile(log, JSON.stringify(record) + '\n');

const headless = process.platform === 'linux' ? ['--no-sandbox', '--ozone-platform=headless', '--ozone-override-screen-size=1920,1080'] : [];
const child = spawn(packagePath, ['--remote-debugging-port=0', '--user-data-dir=' + profile, ...headless],
  { env: { ...process.env, CLAUDE_CONFIG_DIR: config }, stdio: ['ignore', 'ignore', 'pipe'] });
const exited = once(child, 'exit').catch(() => {});
let logs = '';
child.stderr.on('data', (chunk) => { logs = (logs + chunk).slice(-12_000); });
const browsers = [];
try {
  const inspector = await until(async () => {
    const address = /DevTools listening on ws:\/\/([^/]+)/.exec(logs)?.[1];
    if (address) return address;
    const contents = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
    const port = contents.split(/\r?\n/, 1)[0];
    return port && '127.0.0.1:' + port;
  }, Boolean, 'Electron DevTools');
  async function attach(predicate) {
    const target = await until(async () => {
      const response = await fetch('http://' + inspector + '/json/list');
      return (await response.json()).find(({ type, url }) => type === 'page' && predicate(url));
    }, Boolean, 'Orbit window');
    const browser = await connect(target.webSocketDebuggerUrl);
    browsers.push(browser);
    return browser;
  }

  const main = await attach((url) => url === 'orbit://app/');
  await until(() => main.evaluate('Boolean(window.orbitOverlay)'), Boolean, 'preload');
  assert.equal((await main.evaluate('window.orbitOverlay.show()')).enabled, true);

  const overlay = await attach((url) => url.includes('overlay=1'));
  const media = { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] };
  await overlay.command('Emulation.setEmulatedMedia', media);
  const control = 'document.querySelector(".office-motion")';
  const frame = 'document.querySelector("button.floating-desk canvas")?.toDataURL()';
  await until(() => overlay.evaluate(frame), Boolean, 'observed agent');
  const choose = (view, mode) => view.evaluate(`(() => {
    const select = ${control};
    select.value = "${mode}";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await choose(overlay, 'off');
  await choose(overlay, 'system');
  await delay(250);
  const still = await overlay.evaluate(frame);
  await delay(450);
  assert.equal(await overlay.evaluate(frame), still);
  await choose(overlay, 'on');
  await until(() => overlay.evaluate(frame), (value) => value && value !== still, 'first animated frame');
  await delay(800);
  const first = await overlay.evaluate(frame);
  await until(() => overlay.evaluate(frame), (value) => value && value !== first, 'ongoing animation in the overlay');
  assert.equal((await overlay.evaluate('window.orbitOverlay.toggleClickThrough()')).clickThrough, true);
  await until(() => overlay.evaluate('Boolean(document.querySelector(".is-pass-through"))'), Boolean, 'click-through indication');
  assert.equal((await overlay.evaluate('window.orbitOverlay.toggleClickThrough()')).clickThrough, false);
  assert.equal((await main.evaluate(`window.orbitClaude.configure(${JSON.stringify(config)}, true)`)).enabled, true);
  const settings = JSON.parse(await readFile(join(config, 'settings.json'), 'utf8'));
  const hook = settings.hooks.PermissionRequest[0].hooks[0];
  const pending = fetch(hook.url, { method: 'POST', headers: { ...hook.headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: '00000000-0000-4000-8000-000000000001', transcript_path: log,
      hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'npm test' } }) }).catch(() => null);
  const requestControl = 'document.querySelector(".floating-waiting")';
  await until(() => overlay.evaluate(`Boolean(${requestControl})`), Boolean, 'waiting request on overlay');
  await overlay.evaluate(`${requestControl}.click()`);
  const approve = '[...document.querySelectorAll(".waiting-dialog button")].find((button) => button.textContent === "Cho phép lần này")';
  await until(async () => {
    try { return await main.evaluate(`Boolean(${approve})`); } catch { return false; }
  }, Boolean, 'linked permission dialog');
  await main.evaluate(`${approve}.click()`);
  const response = await pending;
  assert.deepEqual((await response.json()).hookSpecificOutput.decision, { behavior: 'allow' });
  const checkout = join(root, 'TFS Workspace');
  const item = 'QLTruyenThong/RC5/1301382';
  const specs = join(checkout, '.specify', 'specs', item);
  const dataset = join(checkout, '.specify', 'tests', 'testdata', 'QLTruyenThong', 'RC5');
  await mkdir(specs, { recursive: true });
  await mkdir(dataset, { recursive: true });
  await writeFile(join(specs, 'spec.md'), '# Fixture');
  await writeFile(join(dataset, '1301382.json'), '{}');
  const sdlc = (action, payload) => main.evaluate(`window.orbitSdlc(${JSON.stringify(action)},${JSON.stringify(payload)})`);
  assert.ok((await sdlc('configure', { root: checkout })).active);
  assert.equal((await sdlc('items'))[0].key, item);
  const artifacts = await sdlc('artifacts', item);
  assert.ok(artifacts.documents.some((entry) => entry.kind === 'data'));
  const flow = await sdlc('save', { name: 'Fixture', steps: [{ name: 'Review', prompt: 'Review {{workItem}}', skill: 'speckit.plan' }] });
  const job = await sdlc('schedule', { item, flowId: flow.id, schedule: { at: Date.now() + 60_000, zone: 'Asia/Ho_Chi_Minh' } });
  assert.equal((await sdlc('state')).jobs[0].id, job.id);
  await sdlc('removeSchedule', job.id);
  console.log('Packaged Orbit verifies local checkout discovery, saved workflows, scheduled jobs and the Claude overlay.');
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  for (const browser of browsers) browser.close();
  child.kill();
  await exited;
  await rm(root, { recursive: true, force: true, maxRetries: 5 });
}
