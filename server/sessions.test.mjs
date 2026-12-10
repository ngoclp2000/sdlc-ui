import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createSessionStore } from './sessions.mjs';
import { buildSession } from './transcript.mjs';

const sessionId = '00000000-0000-4000-8000-000000000001';
const secondId = '00000000-0000-4000-8000-000000000002';
const now = Date.now();
const timestamp = (offset) => new Date(now + offset).toISOString();
const user = (content, offset, fields = {}) =>
  ({ type: 'user', cwd: '/projects/auth-service', timestamp: timestamp(offset), message: { content }, ...fields });
const assistant = (content, offset, stopReason = null) =>
  ({ type: 'assistant', timestamp: timestamp(offset), message: { model: 'claude-sonnet', content, stop_reason: stopReason } });
const tool = (id, name, input) => ({ type: 'tool_use', id, name, input });
const result = (id, text) => ({ type: 'tool_result', tool_use_id: id, content: text });
const lines = (...items) => items.map((item) => JSON.stringify(item)).join('\n') + '\n';

test('discovers only a selected Claude session and adds a child as its log appears', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'orbit-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createSessionStore(root);
  const project = join(root, 'projects', '-projects-auth-service');
  const other = join(project, secondId, 'subagents');
  const subagents = join(project, sessionId, 'subagents');
  await Promise.all([mkdir(other, { recursive: true }), mkdir(subagents, { recursive: true })]);
  await Promise.all([
    writeFile(join(project, sessionId + '.jsonl'), lines(user('Implement login', -5_000))),
    writeFile(join(project, secondId + '.jsonl'), lines(user('Unrelated session', -4_000))),
    writeFile(join(other, 'agent-unrelated.jsonl'), lines(user('Unrelated agent', -3_900))),
  ]);

  const sessions = await store.list();
  assert.equal(sessions.length, 2);
  const { id } = sessions.find((session) => session.sessionId === sessionId);
  const heading = sessions.find((session) => session.id === id);
  assert.equal(heading.project, 'auth-service');
  assert.equal(heading.title, 'Implement login');
  assert.equal(heading.preview, 'Implement login');
  assert.equal(heading.projectKey, '-projects-auth-service');
  assert.deepEqual((await store.get(id)).agents.map((agent) => agent.id), ['claude']);

  const launch = assistant([tool('use_1', 'Agent', {
    name: 'Scout', subagent_type: 'Explore', description: 'Review route', prompt: 'Read auth route',
  })], -2_000, 'tool_use');
  await appendFile(join(project, sessionId + '.jsonl'), lines(launch));
  const pending = await store.get(id);
  assert.deepEqual(pending.agents.map((agent) => agent.id), ['claude', 'use_1']);
  assert.equal(pending.agents[0].current.name, 'Agent');

  const child = join(subagents, 'agent-a42.jsonl');
  const read = JSON.stringify(assistant([tool('read', 'Read', { file_path: 'src/auth.ts' })], -1_000, 'tool_use'));
  await writeFile(child, lines(user('Read auth route', -1_800)) + read.slice(0, 31));
  assert.deepEqual((await store.get(id)).agents.map((agent) => agent.id), ['claude', 'a42']);

  await appendFile(child, read.slice(31));
  const [first, concurrent] = await Promise.all([store.get(id), store.get(id)]);
  assert.equal(first.agents[1].name, 'Scout');
  assert.equal(first.agents[1].current.detail, 'src/auth.ts');
  assert.equal(concurrent.agents[1].events.length, 2);

  await appendFile(child, '\n' + lines(assistant([{ type: 'text', text: 'Review finished' }], -500, 'end_turn')));
  await appendFile(join(project, sessionId + '.jsonl'), lines(user([result('use_1', 'agentId: a42')], -400, {
    toolUseResult: { status: 'completed', agentId: 'a42' },
  })));
  const final = await store.get(id);
  assert.equal(final.agents.length, 2);
  assert.equal(final.agents[1].status, 'done');
  assert.equal(final.agents[1].events.length, 3);
  assert.equal(final.project, 'auth-service');
});

test('keeps a background agent active until a completion notification and expires stale tool activity', () => {
  const main = [
    assistant([tool('call', 'Task', { subagent_type: 'Explore', run_in_background: true, prompt: 'Inspect repository' })], -4_000, 'tool_use'),
    user([result('call', 'Async agent launched')], -3_000, { toolUseResult: { status: 'async_launched', agentId: 'child' } }),
  ];
  const children = [{ id: 'child', meta: {}, createdAt: now - 4_000, records: [
    user('Inspect repository', -2_000),
    assistant([tool('inspect', 'Grep', { pattern: 'login' })], -1_000, 'tool_use'),
  ] }];
  assert.equal(buildSession({}, main, children, now).agents[1].status, 'active');
  assert.equal(buildSession({}, main, children, now + 120_000).agents[1].status, 'idle');
  main.push(user('<task-notification><task-id>child</task-id><status>completed</status></task-notification>', 0));
  assert.equal(buildSession({}, main, children, now).agents[1].status, 'done');
});

test('floating office finds recent child activity in an older session and limits its visible desks', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'orbit-overlay-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createSessionStore(root);
  const project = join(root, 'projects', 'auth');
  const subagents = join(project, sessionId, 'subagents');
  const main = join(project, sessionId + '.jsonl');
  await mkdir(subagents, { recursive: true });
  await writeFile(main, lines(user('Older session', -180_000)));
  await utimes(main, new Date(now - 180_000), new Date(now - 180_000));
  await writeFile(join(project, secondId + '.jsonl'), lines(user('New session', -4_000)));
  for (const index of [1, 2, 3]) {
    await writeFile(join(subagents, 'agent-worker-' + index + '.jsonl'),
      lines(assistant([tool('read-' + index, 'Read', { file_path: 'file-' + index })], -index * 100, 'tool_use')));
  }
  const office = await store.overlay(now);
  assert.deepEqual([office.active, office.sessions], [4, 2]);
  assert.deepEqual(office.agents.map((agent) => agent.current.detail), ['file-1', 'file-2', 'file-3']);
  assert.equal(office.agents[0].sessionId, (await store.list()).find((item) => item.sessionId === sessionId).id);
  assert.deepEqual(await store.overlay(now + 100_000), { agents: [], active: 0, sessions: 0, pinLabel: '', additional: 0 });

  const pinnedId = office.agents[0].sessionId;
  const pinnedAgent = await store.overlay(now, { sessionId: pinnedId, agentId: 'claude' });
  assert.equal(pinnedAgent.agents[0].id, 'claude');
  assert.equal(pinnedAgent.agents[0].status, 'idle');
  assert.equal(pinnedAgent.active, 4);
  assert.equal(pinnedAgent.additional, 2);

  const pinnedSession = await store.overlay(now + 100_000, { sessionId: pinnedId, agentId: null });
  assert.equal(pinnedSession.pinLabel, 'Older session');
  assert.equal(pinnedSession.active, 0);
  assert.equal(pinnedSession.sessions, 1);
  assert.equal(pinnedSession.agents.length, 3);
  assert.ok(pinnedSession.agents.every((agent) => agent.sessionId === pinnedId));
});
