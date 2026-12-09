import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { conversationPage } from './conversation.mjs';
import { createSessionStore } from './sessions.mjs';
import { createDemo } from '../src/model.js';
import { officeRoute, workspaceRoster, zones } from '../src/workspace.js';

const now = Date.now();
function turn(type, id, content, fields = {}) {
  return {
    type, uuid: id, timestamp: new Date(now).toISOString(),
    message: { id, content }, ...fields,
  };
}

test('keeps complete chat formatting and combines successive assistant records by message ID', () => {
  const code = 'Here is the code:\n\n```js\nconst answer = 42;\n```';
  const assistant = (text) => turn('assistant', 'answer', [{ type: 'text', text }]);
  const records = [
    turn('user', 'prompt', [{ type: 'text', text: '<system-reminder>private context</system-reminder>\nPlease explain' }]),
    assistant('Here is the code:'),
    assistant(code),
    assistant(code),
    turn('user', 'tool', [{ type: 'tool_result', text: 'Secret command output' }]),
    turn('user', 'notification', '<task-notification>task completed</task-notification>'),
    turn('assistant', 'hidden-agent', 'Sidechain details', { isSidechain: true }),
    turn('assistant', 'answer', [{ type: 'thinking', thinking: 'Private reasoning' }, { type: 'text', text: 'The result is 42.' }]),
  ];
  const page = conversationPage(records);
  assert.deepEqual(page.messages.map(({ role, text }) => [role, text]), [
    ['user', '\nPlease explain'], ['assistant', code + '\n\nThe result is 42.'],
  ]);
  assert.equal(page.hasOlder, false);
});

test('paginates earlier messages and sends new snapshots of the last live answer', () => {
  const long = Array.from({ length: 80 }, (_, index) => turn('user', 'input-' + index, 'Prompt ' + index));
  long.push(turn('assistant', 'answer', 'Start'));
  const latest = conversationPage(long);
  assert.equal(latest.messages.length, 32);
  assert.equal(latest.hasOlder, true);
  const older = conversationPage(long, { before: latest.messages[0].id });
  assert.equal(older.messages.at(-1).text, 'Prompt 48');
  long.push(turn('assistant', 'answer', 'Starting now'), turn('user', 'next', 'New prompt'));
  const delta = conversationPage(long, { after: latest.messages.at(-1).id });
  assert.deepEqual(delta.messages.map(({ text }) => text), ['Starting now', 'New prompt']);
  assert.equal(conversationPage(long, { after: 'missing' }).reset, true);
});

test('reads Windows CWDs and UTF-8 updates in a native config path containing spaces', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'orbit config '));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = join(root, 'projects', 'C--Work-auth portal');
  await mkdir(project, { recursive: true });
  const transcript = join(project, '00000000-0000-4000-8000-000000000010.jsonl');
  const first = turn('user', 'first', 'Cấu hình Windows', { cwd: 'C:\\Work\\auth portal' });
  await writeFile(transcript, JSON.stringify(first) + '\r\n');
  const store = createSessionStore(root);
  const [{ id }] = await store.list();
  assert.equal((await store.get(id)).project, 'auth portal');

  const next = Buffer.from(JSON.stringify(turn('assistant', 'answer', 'Đã đọc xong')) + '\r\n');
  const split = next.indexOf(Buffer.from('Đ')) + 1;
  await appendFile(transcript, next.subarray(0, split));
  assert.equal((await store.conversation(id)).messages.length, 1);
  await appendFile(transcript, next.subarray(split));
  assert.equal((await store.conversation(id, { after: 'user:first' })).messages.at(-1).text, 'Đã đọc xong');
});

test('fits employees to available office seats and promotes a selected agent from a busy room', () => {
  const { agents } = createDemo(180);
  const selected = agents.at(-1).id;
  const roster = workspaceRoster(agents, selected);
  assert.equal(Object.values(roster.counts).reduce((sum, count) => sum + count, 0), agents.length);
  assert.ok(roster.visible.some((item) => item.id === selected));
  assert.ok(roster.visible.some((item) => item.id === 'claude'));
  for (const [id, zone] of Object.entries(zones)) {
    assert.equal(roster.visible.filter((agent) => agent.work.zone === id).length, Math.min(roster.counts[id], zone.seats.length));
  }
  const warned = [...agents].reverse().find((agent) => agent.status === 'active');
  const alerts = workspaceRoster(agents, 'claude', Date.now(), new Map([[warned.id, [{ kind: 'tokens' }]]]));
  assert.ok(alerts.visible.some((agent) => agent.id === warned.id));
  assert.equal(Object.values(alerts.warned).reduce((sum, count) => sum + count, 0), 1);
});

test('routes employees through the central corridor between office rooms', () => {
  const origin = zones.read.seats[0];
  const destination = zones.sync.seats[2];
  const route = officeRoute(origin, destination, 'read', 'sync');
  assert.deepEqual(route.slice(1, 4), [{ x: 112, y: 168 }, { x: 112, y: 200 }, { x: 315, y: 200 }]);
  assert.deepEqual(route.at(-1), destination);
});

test('serves the dashboard API on a native loopback connection in demo mode', async () => {
  const { createServer } = await import('vite');
  const server = await createServer({
    mode: 'orbit-demo',
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, strictPort: true, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    await server.listen();
    const address = server.httpServer.address();
    const reply = await fetch('http://127.0.0.1:' + address.port + '/api/sessions');
    assert.equal(reply.status, 200);
    assert.deepEqual(await reply.json(), { demoOnly: true, sessions: [] });
  } finally {
    await server.close();
  }
});
