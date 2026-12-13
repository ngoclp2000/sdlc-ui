import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeFlow } from '../server/sdlc-model.mjs';
import { makeStation, moveStation, productionLine, specKitFlow } from './factory-model.js';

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
  const moved = moveStation(steps, 0, 4);
  assert.deepEqual(moved.map(({ id }) => id), [1, 2, 3, 4, 0, 5]);
  assert.deepEqual(moveStation(moved, 4, 0), steps);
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
