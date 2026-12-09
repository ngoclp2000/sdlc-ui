import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createUsageMonitor } from '../desktop/usage-notifications.mjs';
import { createSessionStore } from './sessions.mjs';
import { usageAlertSettings, usageCrossings } from './usage-alerts.mjs';

const settings = usageAlertSettings();
function call(id, time, input, agentId = 'atlas') {
  return { kind: 'usage', id, agentId, time, model: 'fixture', limit: 200_000, input, output: 800 };
}

const observations = [
  call('a', 10, 160_000),
  call('b', 20, 170_000),
  call('b', 21, 170_000),
  { kind: 'compact', agentId: 'atlas', time: 30 },
  call('c', 40, 180_000),
  call('d', 50, 30_000),
  call('e', 60, 160_000),
];

test('finds each actual context crossing through compaction and intervening declines, and one cumulative token crossing', () => {
  const alerts = usageCrossings(observations, settings, 9, 60);
  assert.deepEqual(alerts.map((alert) => [alert.eventId, alert.warnings.map((warning) => warning.kind)]), [
    ['a', ['context']], ['b', ['tokens']], ['c', ['context']], ['e', ['context']],
  ]);
  assert.deepEqual(usageCrossings(observations, settings, 20, 45).map((alert) => alert.eventId), ['c']);
  const atOnce = usageCrossings([call('big', 20, 300_000)], settings, 0, 30);
  assert.deepEqual(atOnce.map((item) => item.warnings.map((warning) => warning.kind)), [['context', 'tokens']]);
});

test('emits each new crossing once across overlapping scans while retaining the exact target', async () => {
  let now = 15;
  const notices = [];
  const monitor = createUsageMonitor({
    clock: () => now,
    scan: ({ since, through }) => usageCrossings(observations, settings, since, through)
      .map((entry) => ({ ...entry, sessionId: 'session', agentName: 'Atlas' })),
    deliver: (notice) => notices.push(notice),
  });
  monitor.useSettings(settings);
  now = 21;
  await monitor.poll();
  await monitor.poll();
  now = 50;
  await monitor.poll();
  now = 60;
  await monitor.poll();
  assert.deepEqual(notices.map(({ sessionId, agentId, eventId }) => [sessionId, agentId, eventId]), [
    ['session', 'atlas', 'b'], ['session', 'atlas', 'c'], ['session', 'atlas', 'e'],
  ]);
});

test('invalidates a scan from the previous source or threshold and skips earlier crossings on the new baseline', async () => {
  let now = 10;
  let finish;
  const notices = [];
  let scanCount = 0;
  const monitor = createUsageMonitor({
    clock: () => now,
    scan: (options) => {
      scanCount++;
      if (scanCount === 1) return new Promise((resolve) => { finish = resolve; });
      return usageCrossings(observations, options.settings, options.since, options.through);
    },
    deliver: (notice) => notices.push(notice),
  });
  monitor.useSettings(settings);
  now = 20;
  const waiting = monitor.poll();
  await Promise.resolve();
  assert.equal(monitor.poll(), waiting);
  monitor.useSettings({ ...settings, contextPercent: 90 });
  finish(usageCrossings(observations, settings, 10, 20));
  await waiting;
  assert.deepEqual(notices, []);
  now = 50;
  await monitor.poll();
  assert.deepEqual(notices.map((notice) => notice.eventId), ['c']);
});

test('scans a recent subagent in an older session and returns its original session route', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'orbit-native-usage-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const id = '00000000-0000-4000-8000-000000000033';
  const project = join(dir, 'projects', '-example');
  const subagents = join(project, id, 'subagents');
  const root = join(project, id + '.jsonl');
  const base = Date.now() - 5_000;
  const old = new Date(base - 200_000);
  await mkdir(subagents, { recursive: true });
  await writeFile(root, JSON.stringify({ type: 'user', uuid: 'root', timestamp: old.toISOString(), message: { content: 'Review the project' } }) + '\n');
  await utimes(root, old, old);
  await writeFile(join(subagents, 'agent-atlas.meta.json'), JSON.stringify({ name: 'Atlas' }));
  await writeFile(join(subagents, 'agent-atlas.jsonl'), JSON.stringify({
    type: 'assistant', timestamp: new Date(base + 500).toISOString(),
    message: { id: 'request', model: 'fixture', content: [], usage: { input_tokens: 180_000, context_window_size: 200_000 } },
  }) + '\n');
  const store = createSessionStore(dir);
  const [session] = await store.list();
  const [alert] = await store.usageCrossings({ since: base, through: base + 1_000, settings });
  assert.deepEqual([alert.sessionId, alert.agentName, alert.agentId, alert.warnings[0].label], [session.id, 'Atlas', 'atlas', 'Context 90%']);
});
