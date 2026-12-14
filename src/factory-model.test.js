import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeFlow } from '../server/sdlc-model.mjs';
import { previewRoute, resequence, unreachable } from '../server/factory-routes.mjs';
import { appendAgent, dailyPresets, makeStation, productionLine, specKitFlow, stationSession } from './factory-model.js';

test('Spec Kit uses only available checkout commands and generates distinct report files', () => {
  const flow = specKitFlow(['speckit.plan', 'speckit-tasks', 'other']);
  assert.deepEqual(flow.steps.map((step) => step.skill), ['', 'speckit.plan', 'speckit-tasks', '', '', '']);
  flow.steps.push(makeStation('test', [], flow.steps));
  flow.steps.push(makeStation('test', [], flow.steps));
  const { steps } = normalizeFlow(flow);
  assert.equal(new Set(steps.map((step) => step.output)).size, 8);
  assert.equal(steps[0].history, 'new');
  assert.equal(steps[1].history, 'keep');
  assert.equal(steps[4].history, 'new');
});

test('reordering keeps the original snapshot and stable step IDs', () => {
  const steps = specKitFlow([]).steps.map((step, id) => ({ ...step, id }));
  const moved = resequence(steps, 0, 4).steps;
  assert.deepEqual(moved.map(({ id }) => id), [1, 2, 3, 4, 0, 5]);
  assert.deepEqual(resequence(moved, 4, 0).steps, steps);
  assert.equal(steps[0].id, 0);
});

test('Factory follows the active retry station and its temporary prompt, distinguishing pending and skipped work', () => {
  const flow = specKitFlow([]);
  const run = { flow, status: 'queued', steps: [{ status: 'passed', reused: true }],
    retry: { from: 1, override: { index: 1, prompt: 'try again', skill: 'my-skill' } } };
  const queued = productionLine(run);
  assert.equal(queued.position, 1);
  assert.equal(queued.line[0].label, 'Dùng lại');
  assert.equal(queued.line[1].step.prompt, 'try again');
  assert.equal(queued.line[1].step.skill, 'my-skill');
  assert.equal(queued.line[2].status, 'pending');
  run.status = 'running';
  run.steps.push({ status: 'failed' }, { status: 'running' });
  assert.equal(productionLine(run).position, 2);
  run.steps[2].status = 'passed';
  run.status = 'failed';
  const failed = productionLine(run);
  assert.equal(failed.position, 1);
  assert.equal(failed.completed, 2);
  assert.equal(failed.line[3].status, 'skipped');
  assert.notEqual(flow.steps[1].prompt, 'try again');
  run.status = 'stopped';
  run.steps = [];
  assert.equal(productionLine(run).position, 0);
});

test('daily templates are runnable and explicit links track their destination through edits', () => {
  for (const preset of dailyPresets) normalizeFlow(preset);
  const steps = dailyPresets.find(({ kind }) => kind === 'bundle').steps;
  assert.deepEqual(previewRoute(steps, -1).map(({ index }) => index), [0, 1, 2]);
  assert.deepEqual(previewRoute(steps, 1).map(({ index }) => index), [0, 1, 3]);
  assert.deepEqual(unreachable(steps), []);
  const changed = resequence(steps, 2, null);
  assert.equal(changed.steps[1].onFailure, 'step:2');
  assert.equal(changed.disconnected, false);
  assert.equal(steps[1].onFailure, 'step:3');
  const removed = resequence(steps, 3, 0);
  assert.equal(removed.disconnected, true);
  assert.equal(removed.steps[2].onFailure, 'stop');
  assert.deepEqual(unreachable([{ ...steps[0], onSuccess: 'stop' }, steps[2]]), [2]);
  const newSteps = appendAgent(steps, dailyPresets[0]);
  assert.equal(newSteps.at(-1).output, 'review-2.md');
  assert.equal(steps.length, 4);
});

test('Factory resolves the exact Claude UUID in the correct source and does not guess on conflicting IDs', () => {
  const session = { sessionId: 'abcd', id: 'orbit-id' };
  const catalog = { ready: true, source: { configDir: 'source' }, sessions: [{ id: 'recent', sessionId: 'other' }, session] };
  const run = { configDir: 'source' };
  const record = { sessionId: 'ABCD' };
  assert.equal(stationSession(catalog, run, record).id, session.id);
  assert.equal(stationSession(catalog, run, { sessionId: 'missing' }).id, undefined);
  assert.equal(stationSession(catalog, run, null).id, undefined);
  assert.ok(stationSession(catalog, { configDir: 'another' }, record).error);
  catalog.sessions.push({ id: 'copy', sessionId: 'abcd' });
  assert.ok(stationSession(catalog, run, record).error);
});

test('Spec Kit keeps plugin namespaces and does not guess between competing plugins', () => {
  const flow = specKitFlow(['tools:speckit.specify', 'speckit:plan', 'one:speckit.tasks', 'two:speckit.tasks',
    'speckit.implement', 'tools:speckit.implement']);
  assert.deepEqual(flow.steps.map((s) => s.skill), ['tools:speckit.specify', 'speckit:plan', '', 'speckit.implement', '', '']);
});
