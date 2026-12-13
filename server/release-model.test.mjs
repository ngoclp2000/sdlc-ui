import assert from 'node:assert/strict';
import test from 'node:test';
import { assess, releaseCsv, releaseRuns } from './release-model.mjs';

const evidence = { spec: 1, code: 'Implement', testcase: 1,
  summary: { total: 20, metrics: { passed: 19, failed: 0, flaky: 0, skipped: 1 } } };

test('Release requires complete current evidence, exact pass threshold and zero failures', () => {
  assert.equal(assess(evidence).status, 'ready');
  assert.equal(assess(evidence, 96).status, 'blocked');
  for (const key of Object.keys(evidence)) assert.equal(assess({ ...evidence, [key]: null }).status, 'missing');
  for (const bad of [
    { outdated: true }, { error: 'broken' }, { summary: { ...evidence.summary, inconsistent: true } },
    { summary: { total: 1, metrics: { passed: 1 } } },
    { summary: { total: 20, metrics: { passed: 19, failed: 1, skipped: 0, flaky: 0 } } },
    { summary: { total: 999, metrics: { passed: 949, failed: 0, skipped: 50, flaky: 0 } } },
    { summary: { total: 0, metrics: { passed: 0, failed: 0, skipped: 0, flaky: 0 } } },
    { summary: { total: 20, metrics: { ...evidence.summary.metrics, unknown: 1 } } },
    { run: { status: 'failed' } }, { run: { status: 'stopped' } }, { run: { status: 'interrupted' } },
  ]) assert.equal(assess({ ...evidence, ...bad }).status, 'blocked');
});

test('Release selects active approval in the right checkout, uses the last Verify and keeps prompts private', () => {
  const run = { item: 'A/RC5/23', workspace: 'A', flow: { name: 'Review', prompt: 'hidden' }, steps: [] };
  const rows = releaseRuns([
    { ...run, workspace: 'B', status: 'running' },
    { ...run, status: 'failed' },
    { ...run, id: 'wait', status: 'waiting', steps: [{ name: 'Triển khai', status: 'passed' },
      { name: 'QA', status: 'waiting', gate: { repair: {}, reportFile: 'verify.json' } }] },
    { ...run, status: 'passed' },
  ], 'A');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 'wait');
  assert.equal(rows[0].code, true);
  assert.equal(rows[0].reportFile, 'verify.json');
  assert.equal(assess({ run: rows[0] }).status, 'waiting');
  assert.equal(assess({ run: { ...rows[0], status: 'running' } }).status, 'fixing');
  assert.doesNotMatch(JSON.stringify(rows), /hidden/);
});

test('Release export encodes quoted cells, neutralizes spreadsheet formulas and only includes visible fields', () => {
  const csv = releaseCsv([assess({ ...evidence, module: '@project', title: '  =SUM(2,3)\n"abc"', secret: 'hidden' })], '+X', 95, 'today');
  assert.ok(csv.startsWith('\ufeff"Checkout"'));
  assert.ok(csv.includes(`"'+X"`));
  assert.ok(csv.includes(`"'@project"`));
  assert.ok(csv.includes(`"'  =SUM(2,3) ""abc"""`));
  assert.equal(csv.trim().split('\n').length, 2);
  assert.doesNotMatch(csv, /hidden/);
});
