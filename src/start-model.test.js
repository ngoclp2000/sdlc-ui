import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFlow } from '../server/sdlc-model.mjs';
import { activityFor, firstReview, searchItems, quickFlow, promptPreview } from './start-model.js';

const items = ['RC1','RC2'].map((release) => ({
  id: '1234', title: 'Điều chỉnh bộ lọc', module: 'CongViec', release, key: 'CongViec/' + release + '/1234',
}));

test('Start search combines accents, work item number, module and release without mutating the list', () => {
  assert.deepEqual(searchItems(items, '  #1234 dieu CHINH  rc1'), [items[0]]);
  assert.deepEqual(searchItems(items, 'congviec/rc2/1234'), [items[1]]);
  assert.deepEqual(searchItems(items, 'khong co'), []);
  const original = [...items];
  assert.deepEqual(searchItems(items, '', new Map([[items[0].key, {}]])), [items[1],items[0]]);
  assert.deepEqual(items, original);
});

test('Start isolates checkout activity and only marks the occupied item path busy', () => {
  const run = { id:'run-1', item:items[0].key, workspace:'a', status:'running' };
  const other = { ...run, id:'run-2', workspace:'b', item:items[1].key };
  const failed = { ...run, id:'old', status:'failed' };
  const schedule = { id:'schedule', item:items[1].key, workspace:'a' };
  const activity = activityFor({ active:'a', overview:{
    active:[other, run], issues:[failed, { ...failed, retryPending:true }, other], upcoming:[schedule, other],
  }, automationSummary:[{ workspace:'b', pending:10 }] });
  assert.deepEqual(activity.actions, [failed]);
  assert.deepEqual(activity.upcoming, [schedule]);
  assert.deepEqual(activity.running, [run]);
  assert.equal(activity.occupied.get(items[0].key), run);
  assert.equal(activity.occupied.has(items[1].key), false);
});

test('Approval, Automation and failed items take precedence over progress', () => {
  const row = { workspace:'a', item:items[0].key };
  const { actions, running } = activityFor({ active:'a', overview:{
    active:[{ ...row, status:'waiting' }], issues:[{ ...row, status:'failed' }], upcoming:[],
  }, automationSummary:[{ workspace:'a', pending:3, errors:1 }] });
  assert.deepEqual(actions.map((r) => r.status), ['waiting','pending','scan','failed']);
  assert.equal(actions[1].count, 3);
  assert.equal(running.length, 0);
});

test('Starter is a fresh, valid one-step flow with a required spec and no custom skill', () => {
  const draft = firstReview();
  draft.steps[0].prompt = '';
  const flow = normalizeFlow(firstReview());
  assert.equal(flow.steps.length, 1);
  assert.equal(flow.steps[0].skill, '');
  assert.equal(flow.steps[0].preflight.spec, 'required');
  assert.match(flow.steps[0].prompt, /{{specPath}}/);
  assert.equal(flow.steps[0].output, 'spec-review.md');
});

test('quick flow validates a plugin command and previews only inputs known for this checkout', () => {
  const input = { name: 'Kiểm thử', skill:'/qa:review', prompt:'{{module}} #{{workItem}} {{specPath}} {{testDataPath}} {{reportDir}}', output:'check.md' };
  const step = quickFlow(input).steps[0];
  assert.equal(step.skill, 'qa:review');
  assert.equal(step.preflight.skill, 'required');
  assert.equal(promptPreview({ specs:'docs', testData:'test' }, items[1], step),
    'CongViec #1234 docs/CongViec/RC2/1234/spec.md test/CongViec/RC2/1234.json {{reportDir}}');
  assert.equal(step.prompt, input.prompt);
  assert.throws(() => quickFlow({ ...input, prompt:'  ' }), /yêu cầu/);
  assert.throws(() => quickFlow({ ...input, output:'../out.md' }), /Đầu ra/);
  assert.equal(quickFlow({ ...input, skill:'' }).steps[0].preflight, undefined);
});
