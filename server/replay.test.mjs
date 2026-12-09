import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildReplay } from './replay.mjs';
import { buildSession } from './transcript.mjs';
import { indexReplay, projectReplay, replayNeighbor } from '../src/replay.js';
import { officeActivityDetail, workspaceActivity } from '../src/workspace.js';

const start = Date.parse('2026-01-01T08:00:00.000Z');

function turn(type, uuid, offset, content, message = {}) {
  return { type, uuid, timestamp: new Date(start + offset).toISOString(), message: { content, ...message } };
}

test('reconstructs tool state, subagent appearance, completion and historical reply revisions', () => {
  const main = [
    turn('user', 'prompt', 0, 'Review app'),
    turn('assistant', 'launch', 2_000, [
      { type: 'tool_use', id: 'run', name: 'Agent', input: { name: 'Scout', prompt: 'Check app', run_in_background: true } },
    ], { stop_reason: 'tool_use' }),
    {
      ...turn('user', 'agent-id', 3_500, [{ type: 'tool_result', tool_use_id: 'run', content: 'agentId: scout' }]),
      toolUseResult: { status: 'async_launched' },
    },
    turn('assistant', 'draft', 5_500, [{ type: 'text', text: 'Draft response.' }], { id: 'reply' }),
    turn('user', 'notice', 7_000, '<task-notification><task-id>scout</task-id><tool-use-id>run</tool-use-id><status>completed</status><summary>Checked</summary></task-notification>'),
    turn('assistant', 'revised', 8_000, [{ type: 'text', text: 'Draft response. Extra details now.' }], { id: 'reply', stop_reason: 'end_turn' }),
  ];
  const children = [{ id: 'scout', meta: {}, records: [
    turn('user', 'task-prompt', 2_100, 'Check app'),
    turn('assistant', 'read', 2_500, [
      { type: 'tool_use', id: 'read', name: 'Read', input: { file_path: 'app.ts' } },
    ]),
    turn('user', 'read-result', 4_000, [{ type: 'tool_result', tool_use_id: 'read', content: 'Relevant code' }]),
    turn('assistant', 'edit', 4_500, [
      { type: 'tool_use', id: 'edit', name: 'Edit', input: { file_path: 'app.ts' } },
    ]),
    turn('user', 'edit-result', 6_000, [{ type: 'tool_result', tool_use_id: 'edit', content: 'Updated' }]),
  ] }];
  const recording = indexReplay(buildReplay({ id: 'session', createdAt: start + 20_000 }, main, children));
  assert.equal(recording.start, start);
  assert.equal(recording.end, start + 8_000);

  const first = projectReplay(recording, start + 1_000);
  assert.deepEqual(first.agents.map((agent) => agent.id), ['claude']);
  assert.deepEqual(first.messages.map((message) => message.role), ['user']);
  const reading = projectReplay(recording, start + 3_700);
  const scout = reading.agents.find((agent) => agent.id === 'scout');
  assert.equal(scout.name, 'Scout');
  assert.equal(scout.current.name, 'Read');
  assert.equal(workspaceActivity(scout, start + 3_700).zone, 'read');

  const editing = projectReplay(recording, start + 5_700);
  assert.equal(editing.agents.find((agent) => agent.id === 'scout').current.name, 'Edit');
  assert.equal(editing.messages.at(-1).text, 'Draft response.');
  assert.ok(editing.events.every((event) => event.time <= start + 5_700));

  const complete = projectReplay(recording, start + 8_000);
  assert.equal(complete.agents.find((agent) => agent.id === 'scout').status, 'done');
  assert.equal(complete.agents[0].status, 'idle');
  assert.equal(complete.messages.at(-1).text, 'Draft response. Extra details now.');
  assert.equal(replayNeighbor(recording.times, start + 5_700, -1), start + 5_500);
  assert.equal(replayNeighbor(recording.times, start + 5_500, -1), start + 4_500);
  assert.equal(replayNeighbor(recording.times, start + 5_500, 1), start + 6_000);
});

test('retains early activity beyond the live limit and bases idle on the selected time', () => {
  const filler = Array.from({ length: 170 }, (_, index) =>
    turn('user', 'question-' + index, index * 1_000, 'Prompt ' + index));
  const main = [
    ...filler,
    turn('assistant', 'tool', 172_000, [
      { type: 'tool_use', id: 'long', name: 'Grep', input: { pattern: 'auth' } },
    ]),
    turn('user', 'result', 300_000, [{ type: 'tool_result', tool_use_id: 'long', content: 'Search finished' }]),
    turn('assistant', 'last', 500_000, 'Found the answer.', { stop_reason: 'end_turn' }),
  ];
  const replay = indexReplay(buildReplay({ id: 'long' }, main, []));
  assert.equal(replay.events[0].id, 'claude:question-0');
  assert.equal(projectReplay(replay, start + 200_000).agents[0].current.name, 'Grep');
  assert.equal(projectReplay(replay, start + 270_000).agents[0].current.name, 'Grep');
  assert.equal(projectReplay(replay, start + 410_000).agents[0].status, 'idle');
  assert.equal(projectReplay(replay, start + 100).messages[0].text, 'Prompt 0');
});

test('keeps the command and original tool start in the live and historical agent activity', () => {
  const shell = [{ type: 'tool_use', id: 'job', name: 'Bash', input: { command: 'npm run typecheck', description: 'Check types' } }];
  const main = [
    turn('user', 'work', 0, 'Check app'),
    turn('assistant', 'first', 1_000, shell),
    turn('assistant', 'stream', 2_000, shell),
  ];
  const session = { id: 'work', createdAt: start };
  const now = start + 3_000;
  const replay = indexReplay(buildReplay(session, main, []));
  for (const projection of [buildSession(session, main, [], now), projectReplay(replay, now)]) {
    const agent = projection.agents[0];
    assert.deepEqual(agent.current, { name: 'Bash', detail: 'npm run typecheck', startedAt: start + 1_000 });
    assert.equal(officeActivityDetail({ ...agent, work: workspaceActivity(agent, now) }), 'npm run typecheck');
  }
  const reader = { status: 'active', current: { name: 'Read', detail: 'C:\\project\\index.ts' }, events: [] };
  assert.equal(officeActivityDetail({ ...reader, work: workspaceActivity(reader, now) }), 'index.ts');
});
