import assert from 'node:assert/strict';
import test from 'node:test';
import { cockpitRun, cockpitRuns, elapsed, runReports, runUsage, testSelection } from './cockpit-model.js';

test('cockpit scopes by checkout and full item path, follows live runs, and preserves an explicit selection', () => {
  const row = { workspace: 'A', item: 'M/RC5/42', id: 'history', status: 'passed' };
  const runs = cockpitRuns([
    { ...row, id: 'wrong checkout', workspace: 'B' }, { ...row, item: 'M/RC4/42' },
    { ...row, id: 'pending', status: 'queued' }, { ...row, id: 'review', status: 'waiting' },
    { ...row, id: 'live', status: 'running' }, row,
  ], 'A', row.item);
  assert.equal(runs.length, 4);
  assert.equal(cockpitRun(runs).id, 'live');
  assert.equal(cockpitRun(runs, row.id), row);
  assert.equal(cockpitRun(runs.slice(0, 2), 'expired').id, 'review');
  assert.equal(cockpitRun([]), undefined);
});

test('live transcript replaces the running estimate, legacy gates count once, and reused or blocked steps cost nothing', () => {
  const partial = { steps: [{ tokens: 12, gate: { tokens: 12 } }, { gate: { tokens: 8 } }, { reused: true, tokens: 50 },
    { status: 'skipped' }, { preflight: { blocked: true } }, { status: 'running' }] };
  assert.deepEqual(runUsage(partial), { tokens: 20, missing: 1, live: false });
  const usage = { total: { requests: 1, input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } };
  assert.deepEqual(runUsage(partial, usage), { tokens: 30, missing: 0, live: true });
  partial.steps[5] = { status: 'passed', tokens: 11 };
  assert.deepEqual(runUsage(partial, usage), { tokens: 31, missing: 0, live: false });
  assert.equal(runUsage({ steps: [{ status: 'passed' }] }).tokens, null);
  assert.equal(runUsage({ steps: [{ tokens: 0 }] }).tokens, 0);
});

test('elapsed time uses the stored end even after days and never counts queue time', () => {
  assert.equal(elapsed({ createdAt: 0 }, 100), '—');
  assert.equal(elapsed({ start: 2000 }, 1000), '00:00');
  assert.equal(elapsed({ start: 100, end: 90001100 }, 1e12), '25:00:01');
});

test('report path boundaries, gate precedence, and the distinction between linked and item-level evidence', () => {
  const file = (path) => ({ path, name: path.split('/').at(-1), kind: 'report' });
  const other = file('report/123/results.json');
  const gate = file('report/12/qa.json');
  const result = file('report/12/results.json');
  const previous = file('report/11/reused.json');
  const notes = file('report/12/notes.md');
  const files = [other, gate, result, notes, previous];
  const run = { reportPath: 'report/12', steps: [{ gate: { reportFile: gate.path } }, { gate: { reportFile: previous.path } }] };
  assert.deepEqual(runReports(files, run), [gate, result, notes, previous]);
  assert.equal(testSelection(files, run, 0).selected, gate);
  assert.equal(testSelection(files, run, 1).selected, previous);
  assert.equal(testSelection(files, { ...run, steps: [] }, 0).selected, result);
  assert.equal(testSelection([other, gate], { ...run, steps: [] }, 0).selected, gate);
  const fallback = testSelection([other], run, 0);
  assert.equal(fallback.selected, other);
  assert.equal(fallback.related.length, 0);
  assert.equal(testSelection([], undefined).selected, undefined);
});
