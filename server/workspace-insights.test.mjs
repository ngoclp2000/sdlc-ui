import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildReplay } from './replay.mjs';
import { findTranscriptMatches, sessionRecap } from './workspace-insights.mjs';
import { projectUsageReport, reportPeriod, usagePeriods } from './usage-report.mjs';
import { replayMessagesAt } from '../src/replay.js';

const start = Date.parse('2026-12-08T16:59:50Z');
const session = { id: 'auth', project: 'Auth', projectKey: 'one', createdAt: start + 90_000 };
const turn = (type, uuid, offset, content, message = {}) => ({
  type, uuid, timestamp: new Date(start + offset).toISOString(), message: { content, ...message },
});
const tool = (name, id, input) => ({ type: 'tool_use', name, id, input });
const result = (tool_use_id, is_error = false) => ({ type: 'tool_result', tool_use_id, is_error, content: is_error ? 'permission denied' : 'ok' });

test('search finds the original command, file and the exact subagent response in replay', () => {
  const main = [turn('user', 'prompt', 0, 'Check auth')];
  const children = [{ id: 'scout', meta: { name: 'Scout' }, records: [
    turn('assistant', 'bash', 10, [tool('Bash', 'bash', { command: 'npm run test -- auth', description: 'Run checks' })]),
    turn('assistant', 'read', 30, [tool('Read', 'read', { file_path: '/work/src/auth.ts' })]),
    { ...turn('assistant', 'reply', 50, 'Đã tìm thấy cấu hình.', { id: 'child-answer' }), isSidechain: true },
    { ...turn('assistant', 'revised', 80, 'Đã tìm thấy cấu hình. Bước tiếp theo.', { id: 'child-answer' }), isSidechain: true },
  ] }];
  const [command] = findTranscriptMatches(session, main, children, { query: 'npm run', kind: 'tool' });
  assert.deepEqual([command.agentId, command.agentName, command.time, command.detail], ['scout', 'Scout', start + 10, 'npm run test -- auth']);
  const [file] = findTranscriptMatches(session, main, children, { query: 'src/auth.ts', kind: 'file' });
  assert.equal(file.time, start + 30);
  const [chat] = findTranscriptMatches(session, main, children, { query: 'cau hinh', kind: 'conversation' });
  const replay = buildReplay(session, main, children);
  const messages = replay.subagentMessages[0].messages;
  assert.equal(chat.time, start + 80);
  assert.ok(replay.times.includes(chat.time));
  assert.equal(replayMessagesAt(messages, chat.time)[0].id, chat.messageId);
  assert.equal(replayMessagesAt(messages, start + 50)[0].text, 'Đã tìm thấy cấu hình.');
});

test('recap counts successful edits and links errors to the responsible agent', () => {
  const main = [
    turn('user', 'prompt', 0, 'Check auth'),
    turn('assistant', 'tools', 200, [
      tool('Edit', 'ok', { file_path: '/work/ok.ts' }),
      tool('Write', 'failed', { file_path: '/work/failed.ts' }),
    ]),
    turn('user', 'results', 300, [result('ok'), result('failed', true)]),
    turn('assistant', 'launch', 400, [tool('Agent', 'run', { name: 'Scout', run_in_background: true })]),
    { ...turn('user', 'launched', 500, [result('run')]), toolUseResult: { status: 'async_launched', agentId: 'scout' } },
    turn('user', 'failed-task', 600, '<task-notification><task-id>scout</task-id><tool-use-id>run</tool-use-id><status>failed</status><summary>Timeout</summary></task-notification>'),
    turn('assistant', 'reply', 700, 'Đã xử lý.', { id: 'answer', stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 11 } }),
  ];
  const recap = sessionRecap(session, main, [], start + 800);
  assert.equal(recap.finished, true);
  assert.equal(recap.duration, 700);
  assert.equal(recap.completedAt, start + 700);
  assert.deepEqual(recap.files.map(({ path, time }) => [path, time]), [['/work/ok.ts', start + 300]]);
  assert.deepEqual(recap.errors.map(({ agentId, detail }) => [agentId, detail]), [['scout', 'Timeout'], ['claude', 'permission denied']]);
  assert.equal(recap.usage.output, 11);
});

test('daily and weekly reports respect timezone, project boundaries and streaming maxima', () => {
  const events = [
    { kind: 'usage', id: 'response', agentId: 'claude', time: start, input: 12, output: 1, cacheRead: 4, cacheWrite: 3 },
    { kind: 'usage', id: 'response', agentId: 'claude', time: start + 12_000, input: 12, output: 8, cacheRead: 4 },
    { kind: 'usage', id: 'response', agentId: 'claude', time: start + 15_000, output: 5 },
  ];
  const daily = reportPeriod(7, 'day', 'Asia/Ho_Chi_Minh', start + 20_000);
  const rows = [
    { session, buckets: usagePeriods(events, daily) },
    { session: { id: 'other', project: 'Auth', projectKey: 'two' }, buckets: usagePeriods(events.slice(0, 1), daily) },
  ];
  const report = projectUsageReport(rows, daily);
  assert.equal(report.today, '2026-12-09');
  assert.deepEqual(report.timeline, [
    { period: '2026-12-08', input: 24, output: 2, cacheRead: 8, cacheWrite: 6, requests: 2 },
    { period: '2026-12-09', input: 0, output: 7, cacheRead: 0, cacheWrite: 0, requests: 0 },
  ]);
  assert.deepEqual(report.projects.map((item) => [item.key, item.sessions[0].id]), [['one', 'auth'], ['two', 'other']]);
  const weekly = reportPeriod(7, 'week', 'Asia/Ho_Chi_Minh', start + 20_000);
  assert.deepEqual([...usagePeriods(events, weekly)], [['2026-12-07', { input: 12, output: 8, cacheRead: 4, cacheWrite: 3, requests: 1 }]]);
});
