import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { createClaudeInteractions } from './claude-interactions.mjs';
import { createSessionApi } from './api.mjs';

const first = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';

async function waitFor(read) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const value = read();
    if (value) return value;
    await delay(10);
  }
  throw new Error('Waiting request was never received.');
}

async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'orbit-claude-hook-'));
  const folder = join(root, 'claude');
  const project = join(folder, 'projects', 'work');
  const existing = { theme: 'system', hooks: { PermissionRequest: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'existing' }] }] } };
  await mkdir(project, { recursive: true });
  await writeFile(join(folder, 'settings.json'), JSON.stringify(existing));
  await writeFile(join(project, first + '.jsonl'), JSON.stringify({ type: 'user', uuid: 'prompt-1', timestamp: new Date().toISOString(),
    message: { content: 'Orbit integration project' } }) + '\n');
  const service = await createClaudeInteractions(join(root, 'profile'), { port: 0, ...options });
  t.after(async () => { service.close(); await rm(root, { recursive: true, force: true }); });
  await service.useSource(folder);
  assert.equal(service.setup().enabled, false);
  await service.configure(folder, true);
  const settings = async () => JSON.parse(await readFile(join(folder, 'settings.json'), 'utf8'));
  const hook = (await settings()).hooks.PermissionRequest.at(-1).hooks[0];
  const api = createSessionApi({ configDir: folder, interactions: service });
  function post(event, data = {}, fields = {}, headers = hook.headers) {
    return fetch(hook.url, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ hook_event_name: event, session_id: first, transcript_path: join(project, first + '.jsonl'), ...data, ...fields }),
    });
  }
  return { service, settings, post, hook, existing, folder, project, api };
}

test('a user can approve exactly one authenticated live permission request, and setup preserves other hooks', async (t) => {
  const { service, settings, post, hook, existing, folder, api } = await fixture(t);
  assert.equal((await post('PermissionRequest', {}, {}, {})).status, 403);
  assert.equal((await post('PermissionRequest', {}, {}, { ...hook.headers, Origin: 'https://other.example' })).status, 403);
  assert.deepEqual((await settings()).hooks.PermissionRequest[0], existing.hooks.PermissionRequest[0]);
  const tool = { tool_name: 'Bash', tool_input: { command: 'npm test', timeout: 5000 }, permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] };
  const awaiting = post('PermissionRequest', tool, { agent_id: 'atlas', agent_type: 'Atlas' });
  const entry = await waitFor(() => service.waiting()[0]);
  assert.equal(entry.agentId, 'atlas');
  assert.equal(entry.detail, 'npm test');

  const list = await api(new URL('http://localhost/api/sessions?attention=1'), 'GET');
  const session = list.body.sessions[0];
  assert.equal(session.attention[0].requestId, entry.id);
  const overlay = await api(new URL('http://localhost/api/overlay'), 'GET');
  assert.equal(overlay.body.requests[0].sessionId, session.id);
  const request = await api(new URL('http://localhost/api/interaction/' + entry.id), 'GET');
  assert.deepEqual(request.body.input, tool.tool_input);

  assert.equal(service.respond(entry.id, { type: 'allow' }).state, 'answered');
  const result = await (await awaiting).json();
  assert.deepEqual(result, { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } });
  assert.throws(() => service.respond(entry.id, { type: 'allow' }), /đã hết hạn/);
  assert.deepEqual(service.waiting(), []);
  await service.configure(folder, false);
  assert.deepEqual(await settings(), existing);
});

test('question answers go back to the right Claude session and user can deny another request independently', async (t) => {
  const { service, post } = await fixture(t);
  const questions = [{ question: 'Framework?', options: [{ label: 'React' }, { label: 'Vue' }] },
    { question: 'Kiểm thử?', multiSelect: true, options: [{ label: 'CLI' }, { label: 'Desktop' }] }];
  const asking = post('PreToolUse', { tool_name: 'AskUserQuestion', tool_input: { questions } }, { session_id: second });
  const Bash = post('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'npm test' } });
  const list = await waitFor(() => service.waiting().length === 2 && service.waiting());
  const question = list.find((item) => item.nativeSession === second);
  const permission = list.find((item) => item.nativeSession === first);
  assert.throws(() => service.respond(question.id, { type: 'answer', values: ['React'] }), /trả lời đủ/);
  service.respond(permission.id, { type: 'deny' });
  service.respond(question.id, { type: 'answer', values: ['Tuỳ chọn khác', ['CLI', 'Desktop']] });
  assert.equal((await (await Bash).json()).hookSpecificOutput.decision.behavior, 'deny');
  assert.deepEqual((await (await asking).json()).hookSpecificOutput, {
    hookEventName: 'PreToolUse', permissionDecision: 'allow',
    updatedInput: { questions, answers: { 'Framework?': 'Tuỳ chọn khác', 'Kiểm thử?': 'CLI, Desktop' } },
  });
});

test('plans and MCP forms retain their native payload and terminal handoff returns no decision', async (t) => {
  const { service, post } = await fixture(t);
  const input = { plan: 'Add a test', planFilePath: '/tmp/plan.md' };
  const plan = post('PermissionRequest', { tool_name: 'ExitPlanMode', tool_input: input });
  const planEntry = await waitFor(() => service.waiting()[0]);
  service.respond(planEntry.id, { type: 'allow' });
  assert.deepEqual((await (await plan).json()).hookSpecificOutput.decision, { behavior: 'allow', updatedInput: input });
  const form = post('Elicitation', { mode: 'form', mcp_server_name: 'fixture', requested_schema: {
    type: 'object', required: ['port'], properties: { port: { type: 'integer', minimum: 1 }, notify: { type: 'boolean' } },
  } });
  const formEntry = await waitFor(() => service.waiting()[0]);
  assert.throws(() => service.respond(formEntry.id, { type: 'answer', values: { port: -1 } }), /không hợp lệ/);
  service.respond(formEntry.id, { type: 'answer', values: { port: 42, notify: false, ignored: 'x' } });
  assert.deepEqual((await (await form).json()).hookSpecificOutput, { hookEventName: 'Elicitation', action: 'accept', content: { port: 42, notify: false } });
  const terminal = post('PermissionRequest', { tool_name: 'Read', tool_input: { file_path: '/tmp/text' } });
  const pending = await waitFor(() => service.waiting()[0]);
  assert.equal(service.respond(pending.id, { type: 'terminal' }).state, 'terminal');
  assert.equal((await terminal).status, 204);
});

test('timeout and transcript progress clear the matching request while idle notifications stay separate', async (t) => {
  const { service, post } = await fixture(t, { timeout: 250 });
  assert.equal((await post('Notification', { notification_type: 'idle_prompt' })).status, 204);
  assert.deepEqual(service.waiting(), []);
  const slow = post('PermissionRequest', { tool_name: 'Read', tool_input: {} }, { agent_id: 'atlas' });
  const waiting = await waitFor(() => service.waiting()[0]);
  await post('Stop');
  assert.equal(service.waiting()[0].id, waiting.id);
  assert.equal((await slow).status, 204);
  assert.equal(service.get(waiting.id).state, 'terminal');
  await post('Notification', { notification_type: 'permission_prompt', message: 'Approve a network request' });
  const terminal = service.waiting()[0];
  assert.equal(terminal.waitKind, 'terminal');
  assert.throws(() => service.respond(terminal.id, { type: 'allow' }), /đã hết hạn/);
  await post('UserPromptSubmit');
  assert.deepEqual(service.waiting(), []);
});
