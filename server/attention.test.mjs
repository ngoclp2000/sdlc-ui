import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { conversationPage } from './conversation.mjs';
import { sessionAttention } from './transcript.mjs';
import { prioritizeSessions } from '../src/attention.js';
import { createSessionApi } from './api.mjs';

const now = Date.now();
const session = { id: 'session', createdAt: now - 10_000 };

function turn(type, uuid, content, offset, message = {}, record = {}) {
  return {
    type, uuid, timestamp: new Date(now + offset).toISOString(),
    message: { content, ...message }, ...record,
  };
}

test('directs a reported task completion and a child tool error to their agents', () => {
  const main = [
    turn('assistant', 'launch', [
      { type: 'tool_use', id: 'plan', name: 'Agent', input: { name: 'Atlas', prompt: 'Make plan', run_in_background: true } },
      { type: 'tool_use', id: 'review', name: 'Task', input: { name: 'Scout', prompt: 'Review change', run_in_background: true } },
    ], -9000),
    turn('user', 'planned', [{ type: 'tool_result', tool_use_id: 'plan', content: 'agentId: atlas' }], -8000, {}, { toolUseResult: { status: 'async_launched' } }),
    turn('user', 'reviewing', [{ type: 'tool_result', tool_use_id: 'review', content: 'agentId: scout' }], -7000, {}, { toolUseResult: { status: 'async_launched' } }),
    turn('user', 'finished', '<task-notification><task-id>atlas</task-id><tool-use-id>plan</tool-use-id><status>completed</status><summary>Plan ready</summary></task-notification>', -2000),
    turn('assistant', 'reply', [{ type: 'text', text: 'Received the plan.' }], -1000, { id: 'response' }),
  ];
  const children = [{ id: 'scout', meta: {}, records: [
    turn('user', 'prompt', 'Review change', -3500),
    turn('assistant', 'scan', [{ type: 'tool_use', id: 'read', name: 'Read', input: { file_path: 'report.md' } }], -3400),
    turn('user', 'error', [{ type: 'tool_result', tool_use_id: 'read', content: 'File unavailable', is_error: true }], -3300),
  ] }];
  const notices = Object.fromEntries(sessionAttention(session, main, children, now).map((item) => [item.kind, item]));
  assert.equal(notices.error.agentId, 'scout');
  assert.equal(notices.error.agentName, 'Scout');
  assert.equal(notices.done.agentId, 'atlas');
  assert.equal(notices.done.time, now - 2000);
  assert.equal(notices.reply.messageId, 'assistant:response');
  assert.ok(notices.reply.revision);
});

test('uses the exact completed reply and pages around it even after other messages arrive', () => {
  const records = [
    turn('assistant', 'old', 'The first turn finished.', -5000, { id: 'older', stop_reason: 'end_turn' }),
    ...Array.from({ length: 41 }, (_, index) => turn('user', 'prompt-' + index, 'Prompt ' + index, -4000 + index)),
    turn('assistant', 'new', 'This is a newer response.', -1000, { id: 'newer' }),
  ];
  const attention = sessionAttention(session, records, [], now);
  assert.equal(attention.find((item) => item.kind === 'done').messageId, 'assistant:older');
  const page = conversationPage(records, { around: 'assistant:older' });
  assert.equal(page.messages[0].id, 'assistant:older');
  assert.equal(page.hasNewer, true);
  assert.equal(page.messages.some((item) => item.id === 'assistant:newer'), false);
});

test('keeps pins first, prioritizes recent notices and hides only the already-read reply version', () => {
  const sessions = [
    { id: 'new-write', updatedAt: now },
    { id: 'pin', updatedAt: now - 100_000 },
    { id: 'reply', updatedAt: now - 200, attention: [{ kind: 'reply', messageId: 'm', revision: 'v2', time: now - 200 }] },
    { id: 'read', updatedAt: now - 100, attention: [{ kind: 'reply', messageId: 'm', revision: 'v1', time: now - 100 }] },
  ];
  const preferences = {
    pinned: ['pin'],
    seen: { read: { id: 'm', revision: 'v1', time: now - 100 }, reply: { id: 'm', revision: 'v1', time: now - 200 } },
  };
  const ordered = prioritizeSessions(sessions, preferences);
  assert.deepEqual(ordered.map(({ session }) => session.id), ['pin', 'reply', 'new-write', 'read']);
  assert.deepEqual(ordered.at(-1).notices, []);
});

test('adds a named subagent’s usage warnings to overview and applies preferences without rescanning', async (t) => {
  const config = await mkdtemp(join(tmpdir(), 'orbit-usage-attention-'));
  t.after(() => rm(config, { recursive: true, force: true }));
  const folder = join(config, 'projects', '-review');
  const id = '00000000-0000-4000-8000-000000000032';
  const children = join(folder, id, 'subagents');
  await mkdir(children, { recursive: true });
  const write = (file, records) => writeFile(file, records.map((record) => JSON.stringify(record)).join('\n') + '\n');
  await write(join(folder, id + '.jsonl'), [turn('user', 'request', 'Review the feature', -2000)]);
  await writeFile(join(children, 'agent-atlas.meta.json'), JSON.stringify({ name: 'Atlas' }));
  await write(join(children, 'agent-atlas.jsonl'), [
    turn('assistant', 'a', [], -1500, { id: 'a', model: 'fixture', usage: { input_tokens: 140_000, output_tokens: 15_000 } }),
    turn('assistant', 'b', [], -1000, { id: 'b', model: 'fixture', usage: { input_tokens: 170_000, output_tokens: 5_000 } }),
  ]);
  const api = createSessionApi({ configDir: config });
  async function read(settings) {
    const url = new URL('orbit://app/api/sessions?attention=1');
    if (settings) url.searchParams.set('usageAlerts', JSON.stringify(settings));
    const result = await api(url, 'GET');
    assert.equal(result.status, 200);
    return result.body.sessions[0].attention;
  }
  assert.deepEqual((await read()).map((item) => [item.kind, item.agentName, item.value]), [['tokens', 'Atlas', 330_000]]);
  const alerts = await read({ limits: { fixture: 200_000 } });
  assert.equal(alerts.find((item) => item.kind === 'context').label, 'Context 85%');
  assert.ok(alerts.every((item) => item.agentId === 'atlas'));
  assert.deepEqual(await read({ limits: { fixture: 200_000 }, contextPercent: 90, tokens: 500_000 }), []);
});
