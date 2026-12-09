import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexReplay, projectReplay } from '../src/replay.js';
import { buildReplay } from './replay.mjs';
import { summarizeUsage, usageTimeline } from './usage.mjs';
import { agentUsageWarnings, usageAlertSettings } from './usage-alerts.mjs';

const start = Date.parse('2026-01-01T08:00:00Z');

function response(id, offset, usage, model = 'claude-sonnet') {
  return {
    type: 'assistant', uuid: id + '-' + offset, timestamp: new Date(start + offset).toISOString(),
    message: { id, model, usage, content: [{ type: 'text', text: 'Response' }] },
  };
}

test('counts streamed snapshots once and keeps each agent’s latest input context', () => {
  const main = [
    response('main', 1, { input_tokens: 80, output_tokens: 1, cache_read_input_tokens: 600, cache_creation_input_tokens: 20, context_window_size: 200_000 }),
    { ...response('child', 2, { input_tokens: 42 }), isSidechain: true },
    response('next', 3, { input_tokens: 90, cache_read_input_tokens: 900, output_tokens: 2 }),
    response('main', 4, { input_tokens: 80, output_tokens: 10, cache_read_input_tokens: 600, cache_creation_input_tokens: 20 }),
  ];
  const children = [{ id: 'worker', records: [main[0], response('child', 2, { input_tokens: 42, output_tokens: 8 })] }];
  const timeline = usageTimeline(main, children);
  const halfway = summarizeUsage(timeline, start + 2);
  assert.deepEqual(halfway.total, { input: 122, output: 9, cacheRead: 600, cacheWrite: 20, requests: 2 });
  assert.equal(halfway.context.claude.tokens, 700);
  assert.equal(halfway.context.worker.tokens, 42);
  const result = summarizeUsage(timeline);
  assert.deepEqual(result.total, { input: 212, output: 20, cacheRead: 1_500, cacheWrite: 20, requests: 3 });
  assert.equal(result.context.claude.tokens, 990);
  assert.equal(result.context.claude.limit, 200_000);
  assert.equal(result.context.worker.limit, undefined);
});

test('clears only the compacted agent’s context at the replay mark until another prompt is recorded', () => {
  const main = [
    response('one', 1, { input_tokens: 100, cache_read_input_tokens: 400, output_tokens: 5 }),
    { type: 'system', subtype: 'compact_boundary', timestamp: new Date(start + 5).toISOString(), compactMetadata: { preTokens: 500 } },
    response('one', 6, { output_tokens: 10 }),
    response('two', 7, { output_tokens: 2 }),
    response('two', 8, { input_tokens: 120, output_tokens: 4 }),
  ];
  const children = [{ id: 'worker', meta: {}, records: [response('worker-one', 2, { input_tokens: 20 })] }];
  const replay = indexReplay(buildReplay({ id: 'session' }, main, children));
  assert.ok(replay.times.includes(start + 5));
  assert.equal(projectReplay(replay, start).usage.total.requests, 0);
  assert.equal(projectReplay(replay, start + 4).usage.context.claude.tokens, 500);
  assert.equal(projectReplay(replay, start + 5).usage.context.claude.compactedAt, start + 5);
  const during = projectReplay(replay, start + 7).usage;
  assert.equal(during.context.claude.tokens, undefined);
  assert.equal(during.context.worker.tokens, 20);
  assert.equal(during.total.output, 12);
  assert.equal(projectReplay(replay, start + 8).usage.context.claude.tokens, 120);
});

test('alerts at the exact usage threshold and clears context after compact while keeping cumulative tokens', () => {
  const records = [
    response('high', 1, { input_tokens: 159_999, output_tokens: 100_000, context_window_size: 200_000 }),
    response('near', 2, { input_tokens: 160_000, output_tokens: 10 }),
    { type: 'system', subtype: 'compact_boundary', timestamp: new Date(start + 3).toISOString() },
  ];
  const replay = indexReplay(buildReplay({ id: 'warnings' }, records, []));
  const settings = usageAlertSettings({ limits: { 'claude-sonnet': 32_000 } });
  const kinds = (time) => agentUsageWarnings(projectReplay(replay, start + time).usage, settings).get('claude').map((alert) => alert.kind);
  assert.deepEqual(kinds(1), ['tokens']); // The recorded capacity takes precedence over the reference.
  assert.deepEqual(kinds(2), ['context', 'tokens']);
  assert.deepEqual(kinds(3), ['tokens']);
});
