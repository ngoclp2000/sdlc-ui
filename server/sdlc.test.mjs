import { ruleDefaults } from './automation-model.mjs';
import { defaultGate, evaluateGate, gateMetrics, normalizeGate } from './quality-gate.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createSdlcService } from './sdlc-service.mjs';
import { openSdlcDatabase } from './sdlc-database.mjs';
import { defaultStep, nextDaily } from './sdlc-model.mjs';
import { listArtifacts, normalizeWorkspace, readArtifact, scanWorkItems } from './sdlc-workspace.mjs';
import { comparePlaywrightCases } from './sdlc-test-results.mjs';

const key = 'QLTruyenThong/RC5/1301382';
async function fixture(t) {
  const temporary = await mkdtemp(path.join(tmpdir(), 'orbit-sdlc-'));
  const services = [];
  t.after(async () => {
    try { await Promise.all(services.map((service) => service.close())); }
    finally { await rm(temporary, { recursive: true, force: true }); }
  });
  const profile = path.join(temporary, 'profile');
  async function openService(options) {
    const service = await createSdlcService(profile, options);
    services.push(service);
    return service;
  }
  const root = path.join(temporary, 'checkout');
  const items = path.join(root, '.specify', 'specs', key);
  const testData = path.join(root, '.specify', 'tests', 'testdata', 'QLTruyenThong', 'RC5');
  await mkdir(path.join(items, 'report', '2026-12-04T17-02-55', 'playwright-reports'), { recursive: true });
  await mkdir(testData, { recursive: true });
  await writeFile(path.join(items, 'spec.md'), '# Luồng xuất bản');
  await writeFile(path.join(items, 'testcase.md'), '# Testcase');
  await writeFile(path.join(testData, '1301382.json'), '{"case":"publish"}');
  await writeFile(path.join(items, 'report', '2026-12-04T17-02-55', 'results.json'), JSON.stringify({
    stats: { expected: 5, unexpected: 1, flaky: 1, skipped: 2 },
    suites: [{ title: 'Xuất bản', specs: [{ title: 'Phân quyền', tests: [{ status: 'unexpected',
      results: [{ error: { message: 'Denied' } }] }] }] }],
  }));
  return { temporary, profile, root, items, openService };
}

async function finished(service, matches = () => true) {
  for (let count = 0; count < 100; count++) {
    const run = service.state().runs[0];
    if (run && matches(run) && !['queued', 'running'].includes(run.status)) return run;
    await delay(20);
  }
  throw new Error('Workflow did not complete');
}

async function replaceRuns(profile, runs) {
  const database = await openSdlcDatabase(profile);
  try { database.write(database.state, { ...database.state, runs }); }
  finally { database.close(); }
}

test('maps spec and test data by work item and parses the Playwright result without exposing unrelated files', async (t) => {
  const { root, items } = await fixture(t);
  const workspace = await normalizeWorkspace(root, { tfs: 'https://tfs.example/Collection/Project' });
  assert.deepEqual(await scanWorkItems(workspace), [{ key, module: 'QLTruyenThong', release: 'RC5', id: '1301382' }]);
  await writeFile(path.join(items, '.env'), 'IGNORE=fixture');
  if (process.platform !== 'win32') await symlink(path.join(items, '.env'), path.join(items, 'linked.txt'));
  const data = await listArtifacts(workspace, key);
  assert.equal(data.link, 'https://tfs.example/Collection/Project/_workitems/edit/1301382');
  assert.deepEqual(data.documents.map((item) => item.kind).sort(), ['data', 'spec', 'testcase']);
  const file = data.reports.find((entry) => entry.name === 'results.json');
  const result = await readArtifact(workspace, key, file.path);
  assert.deepEqual(result.results.metrics, { passed: 5, failed: 1, flaky: 1, skipped: 2 });
  assert.equal(result.results.failures[0].name, 'Xuất bản › Phân quyền');
  await assert.rejects(() => readArtifact(workspace, key, '../.env'), /Không tìm thấy/);
  await assert.rejects(() => normalizeWorkspace(root, { specs: '../elsewhere' }), /nằm trong/);
});

test('compares individual Playwright cases and opens only their existing, checkout-local trace files', async (t) => {
  const { root, items, temporary, openService } = await fixture(t);
  const service = await openService();
  await service.configure(root);
  const relative = '.specify/specs/' + key + '/report/';
  const before = relative + 'old/results.json';
  const after = relative + 'new/results.json';
  const archived = path.join(items, 'report', 'new', 'playwright-reports', 'test-results', 'publish', 'trace.zip');
  const unrelated = path.join(temporary, 'external.zip');
  await mkdir(path.dirname(archived), { recursive: true });
  await mkdir(path.join(items, 'report', 'old'), { recursive: true });
  await writeFile(archived, 'trace fixture');
  await writeFile(unrelated, 'outside the checkout');
  const result = (projectName, status, results = []) => ({ projectName, status, results });
  const spec = (title, tests) => ({ title, file: 'publishing.spec.ts', tests });
  const report = (specs) => JSON.stringify({ suites: [{ title: 'Xuất bản', specs }] });
  await writeFile(path.join(root, before), report([
    spec('Gửi duyệt', [result('chromium', 'expected'), result('firefox', 'unexpected', [{ error: { message: 'Cần duyệt' } }])]),
    spec('Thông báo', [result('chromium', 'expected')]),
    spec('Bản nháp', [result('chromium', 'unexpected')]),
  ]));
  await writeFile(path.join(root, after), report([
    spec('Gửi duyệt', [
      result('firefox', 'expected'),
      result('chromium', 'unexpected', [{ errors: [{ message: 'Chưa thấy trạng thái Đang duyệt' }], retry: 1,
        attachments: [
          { name: 'trace', path: 'C:/old-checkout/test-results/publish/trace.zip' },
          { name: 'trace', path: unrelated },
        ] }]),
    ]),
    spec('Thông báo', [result('chromium', 'skipped')]),
  ]));
  const selection = { item: key, report: after };
  assert.deepEqual(await service.testSummary(selection), { detailed: true, total: 3, inconsistent: false,
    metrics: { passed: 1, failed: 1, flaky: 0, skipped: 1, interrupted: 0, unknown: 0 } });
  await assert.rejects(service.testSummary({ item: key, report: unrelated }), /Không tìm thấy báo cáo/);
  const rows = comparePlaywrightCases(await service.testReport({ item: key, report: before }), await service.testReport(selection));
  assert.deepEqual(rows.map(({ change }) => change), ['fixed', 'regression', 'skipped', 'missing']);
  const regression = rows.find(({ change }) => change === 'regression').after;
  assert.equal(regression.project, 'chromium');
  assert.deepEqual(regression.errors, ['Chưa thấy trạng thái Đang duyệt']);
  const tracedCase = { ...selection, caseId: regression.id };
  assert.deepEqual(await service.testTraces(tracedCase), [{ index: 0, attempt: 2, name: 'trace.zip' }]);
  assert.equal(await service.testTraceFile({ ...tracedCase, index: 0 }), await realpath(archived));
  await assert.rejects(service.testTraceFile({ ...tracedCase, index: 1 }), /Không tìm thấy trace/);
  await assert.rejects(service.testReport({ item: key, report: unrelated }), /Không tìm thấy báo cáo/);
});

test('cockpit distinguishes inconsistent, incomplete, malformed and stats-only Playwright reports', async (t) => {
  const { root, openService } = await fixture(t);
  const service = await openService();
  await service.configure(root);
  const report = '.specify/specs/' + key + '/report/2026-12-04T17-02-55/results.json';
  const read = () => service.testSummary({ item: key, report });
  const update = (value) => writeFile(path.join(root, report), value);
  const mismatch = await read();
  assert.equal(mismatch.inconsistent, true);
  assert.equal(mismatch.total, 1);
  await update('{"stats":{"expected":4,"unexpected":2,"flaky":1,"skipped":0}}');
  assert.deepEqual(await read(), { total: 7, detailed: false, metrics: { passed: 4, failed: 2, skipped: 0, flaky: 1 } });
  await update('{"stats":{"expected":4}}');
  assert.equal((await read()).total, null);
  await update('{"errors":[{"message":"setup"}]}');
  await assert.rejects(read(), /Playwright báo lỗi/);
  await update('null');
  await assert.rejects(read(), /không có dữ liệu/);
  await update('{');
  await assert.rejects(read(), /chưa ghi xong/);
});

test('station token counts without a gate survive SQLite restart, including cache hits', async (t) => {
  const { root, openService } = await fixture(t);
  const service = await openService({ runner: async ({ sessionId }) => ({ sessionId, text: 'ok',
    usage: { input_tokens: 15, output_tokens: 5, cache_read_input_tokens: 10, cache_creation_input_tokens: 3 } }) });
  await service.configure(root);
  const flow = await service.save({ name: 'Plain', steps: [defaultStep] });
  await service.run({ flowId: flow.id, item: key });
  const run = await finished(service);
  assert.equal(run.steps[0].tokens, 33);
  await service.close();
  const reopened = await openService();
  assert.equal(reopened.state(key).runs[0].steps[0].tokens, 33);
});

test('runs custom skills and preserves or clears Claude history between steps; expands report and next action', async (t) => {
  const { root, openService } = await fixture(t);
  const calls = [];
  const service = await openService({ runner: async (request) => {
    calls.push(request);
    return { text: 'Kết quả ' + calls.length, sessionId: request.sessionId };
  } });
  await service.configure(root);
  const flow = await service.save({ name: 'Rà soát', steps: [
    { ...defaultStep, skill: 'speckit.plan', handoff: 'Kiểm tra {{result}} cho #{{workItem}}' },
    { ...defaultStep, history: 'keep', output: 'testcase.md', prompt: 'Đọc {{testcasePath}}' },
    { ...defaultStep, history: 'new', output: 'release-notes.md' },
  ] });
  await service.run({ flowId: flow.id, item: key });
  const run = await finished(service);
  assert.equal(run.status, 'passed');
  assert.deepEqual(calls.map((call) => call.resume), [false, true, false]);
  assert.equal(calls[0].skill, 'speckit.plan');
  assert.equal(calls[0].sessionId, calls[1].sessionId);
  assert.notEqual(calls[1].sessionId, calls[2].sessionId);
  assert.match(calls[1].prompt, /Việc cần làm tiếp: Kiểm tra Kết quả 1 cho #1301382/);
  assert.match(await readFile(path.join(root, run.steps[1].reportFile), 'utf8'), /Kết quả 2/);
  assert.match(await readFile(path.join(root, run.reportPath, 'orbit-run.md'), 'utf8'), /Rà soát/);
});

test('schedules run once, persist a snapshot, and apply the failure transition', async (t) => {
  const { root, openService } = await fixture(t);
  let now = Date.parse('2026-12-11T03:00:00Z');
  let calls = 0;
  const options = { clock: () => now, runner: async (request) => {
    calls++;
    if (calls === 1) throw new Error('Test failed');
    return { text: 'Follow-up', sessionId: request.sessionId };
  } };
  let service = await openService(options);
  await service.configure(root);
  const flow = await service.save({ name: 'Bản đã đặt lịch', steps: [
    { ...defaultStep, onFailure: 'next' }, { ...defaultStep, output: 'follow-up.md' },
  ] });
  await service.schedule({ flowId: flow.id, item: key, schedule: { zone: 'Asia/Ho_Chi_Minh', frequency: 'once', at: now + 2000 } });
  await service.save({ ...flow, name: 'Đã chỉnh sửa' });
  await service.close();
  now += 2001;
  service = await openService(options);
  const run = await finished(service);
  assert.equal(run.flow.name, 'Bản đã đặt lịch');
  assert.equal(run.status, 'failed');
  assert.deepEqual(run.steps.map((step) => step.status), ['failed', 'passed']);
  await service.tick();
  assert.equal(service.state().runs.length, 1);
});

test('daily scheduling follows local clock time after a daylight saving change', () => {
  const job = { zone: 'America/New_York', hour: 9, minute: 30 };
  assert.equal(new Date(nextDaily(job, Date.parse('2026-03-07T14:30:00Z'))).toISOString(), '2026-03-08T13:30:00.000Z');
});

test('the overview shows activity from every checkout even when the work item key is shared', async (t) => {
  const { profile, openService } = await fixture(t);
  const now = Date.parse('2026-12-11T03:00:00Z');
  const alpha = { id: 'review', name: 'Review spec', steps: [defaultStep] };
  const beta = { ...alpha, id: 'test', name: 'Testcase' };
  const run = (id, workspace, flow, status, createdAt, steps = []) =>
    ({ id, item: key, workspace, flow, status, createdAt, steps });
  const job = (id, workspace, nextAt, enabled) =>
    ({ id, item: key, workspace, flow: beta, frequency: 'once', zone: 'Asia/Ho_Chi_Minh', nextAt, enabled });
  await mkdir(profile);
  await writeFile(path.join(profile, 'sdlc.json'), JSON.stringify({
    active: 'first', workspaces: { first: { root: '/checkout-first' }, second: { root: '/checkout-second' } },
    runs: [
      run('pass', 'first', alpha, 'passed', now - 1000),
      run('failure-other-flow', 'first', beta, 'failed', now - 2000),
      run('failure-other-checkout', 'second', alpha, 'failed', now - 3000, [{ name: 'Chuẩn bị spec', status: 'failed' }]),
      run('old-failure', 'first', alpha, 'failed', now - 4000),
      run('older-checkout-failure', 'second', alpha, 'failed', now - 5000),
    ],
    jobs: [job('later', 'first', now + 3000, true), job('soon', 'second', now + 2000, true), job('done', 'second', null, false)],
  }));
  const service = await openService({ clock: () => now });
  const first = service.state(key);
  assert.equal(first.active, 'first');
  assert.ok(first.runs.every(({ workspace }) => workspace === 'first'));
  assert.deepEqual(first.overview.issues.map(({ id }) => id), ['failure-other-flow', 'failure-other-checkout']);
  assert.equal(first.overview.issues[1].step, 'Chuẩn bị spec');
  assert.deepEqual(first.overview.upcoming.map(({ id }) => id), ['soon', 'later']);
  const second = await service.select('second');
  assert.deepEqual(second.overview, first.overview);
  assert.ok(second.runs.every(({ workspace }) => workspace === 'second'));
});

test('retries a failed work item in its own checkout with the saved flow, using a separate report and session', async (t) => {
  const { temporary, root, openService } = await fixture(t);
  const calls = [];
  const service = await openService({ runner: async (request) => {
    calls.push(request);
    if ([2, 4].includes(calls.length)) throw new Error('Fixture step failed');
    return { text: 'Kết quả ' + calls.length, sessionId: request.sessionId };
  } });
  const first = await service.configure(root);
  const flow = await service.save({ name: 'Rà soát', steps: [
    { ...defaultStep, handoff: 'Đối chiếu {{result}}' },
    { ...defaultStep, name: 'Kiểm thử', history: 'keep', skill: 'review-original', output: 'tests.md', prompt: 'Đọc {{previousResult}}' },
    { ...defaultStep, name: 'Tổng hợp', history: 'keep', skill: 'report-original', output: 'summary.md' },
  ] });
  await service.run({ flowId: flow.id, item: key });
  const original = await finished(service);
  assert.equal(original.status, 'failed');
  assert.deepEqual(service.state().overview.issues[0].retryStep, { index: 1, name: 'Kiểm thử' });
  await service.save({ ...flow, name: 'Đã thay cấu hình', steps: [defaultStep] });
  const secondPath = path.join(temporary, 'checkout thứ hai');
  await mkdir(path.join(secondPath, '.specify/specs', key), { recursive: true });
  const second = await service.configure(secondPath);
  const skillPath = path.join(root, '.claude', 'skills', 'retry-review');
  await mkdir(skillPath, { recursive: true });
  await writeFile(path.join(skillPath, 'SKILL.md'), '---\nname: retry-review\n---\nReview the retry.');
  const options = await service.retryOptions(original.id);
  assert.equal(options.prompt, 'Đọc {{previousResult}}');
  assert.equal(options.skill, 'review-original');
  assert.ok(options.skills.includes('retry-review'));
  await assert.rejects(service.retry({ runId: original.id, mode: 'step', edit: { prompt: ' ' } }), /Kiểm tra tên, prompt/);
  await assert.rejects(service.retry({ runId: original.id, mode: 'step', edit: { skill: 'two words' } }), /tên skill hợp lệ/);

  const prompt = 'Kiểm tra lại {{previousResult}} cho #{{workItem}}';
  const retry = { runId: original.id, mode: 'step', edit: { prompt, skill: '/retry-review', history: 'new' } };
  const attempts = await Promise.allSettled([
    service.retry(retry),
    service.retry(retry),
  ]);
  assert.equal(attempts.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(service.state().active, second.active);
  assert.deepEqual(service.state().runs, []);
  await service.select(first.active);
  const partial = await finished(service);
  assert.deepEqual(partial.retry, { of: original.id, mode: 'step', from: 1, override: { index: 1, prompt, skill: 'retry-review' } });
  assert.deepEqual(partial.flow.steps, original.flow.steps);
  assert.equal(partial.status, 'failed');
  assert.deepEqual(partial.steps.map(({ status }) => status), ['passed', 'passed', 'failed']);
  assert.equal(partial.steps[0].reused, true);
  assert.equal(calls[2].forkFrom, original.steps[0].sessionId);
  assert.notEqual(calls[2].sessionId, original.steps[0].sessionId);
  assert.equal(calls[2].skill, 'retry-review');
  assert.match(calls[2].prompt, /Kiểm tra lại Kết quả 1 cho #1301382[\s\S]*Đối chiếu Kết quả 1/);
  assert.equal(calls[3].sessionId, calls[2].sessionId);
  assert.equal(calls[3].resume, true);
  assert.equal(calls[3].skill, 'report-original');
  assert.notEqual(partial.steps[0].reportFile, original.steps[0].reportFile);
  assert.match(await readFile(path.join(root, partial.steps[0].reportFile), 'utf8'), /Kết quả 1/);
  assert.match(await readFile(path.join(root, original.steps[0].reportFile), 'utf8'), /Kết quả 1/);

  await service.retry({ runId: partial.id, mode: 'full', edit: { skill: '', prompt: 'Tổng hợp đầu ra mới' } });
  const full = await finished(service);
  assert.equal(full.flow.name, 'Rà soát');
  assert.equal(full.status, 'passed');
  assert.equal(full.steps.length, 3);
  assert.ok(full.steps.every((step) => !step.reused));
  assert.notEqual(calls[4].sessionId, calls[0].sessionId);
  assert.equal(calls[4].resume, false);
  assert.equal(calls[5].skill, 'review-original');
  assert.match(calls[5].prompt, /^Đọc Kết quả 5/);
  assert.equal(calls[6].skill, '');
  assert.match(calls[6].prompt, /^Tổng hợp đầu ra mới/);
  assert.deepEqual(full.flow.steps, original.flow.steps);
  assert.equal(service.state().flows[0].name, 'Đã thay cấu hình');
  assert.deepEqual(service.state().overview.issues, []);
  await assert.rejects(service.retry({ runId: partial.id, mode: 'full' }), /kết quả mới hơn/);
});

test('keeps a retry’s original failure available when older run history is pruned', async (t) => {
  const { root, profile, openService } = await fixture(t);
  const service = await openService();
  const { active: workspace } = await service.configure(root);
  const flow = await service.save({ name: 'Rà soát', steps: [defaultStep] });
  await service.close();

  const run = (id, status) => ({ id, status, workspace, item: key, flow, createdAt: 1, steps: [] });
  await replaceRuns(profile, [
    { ...run('recent-retry', 'passed'), retry: { of: 'original-failure', mode: 'full', from: 0 } },
    ...Array.from({ length: 39 }, (_, index) => run('completed-' + index, 'passed')),
    { ...run('original-failure', 'failed'), error: 'Kết quả lỗi trước đó' },
    run('unrelated-old-run', 'passed'),
  ]);

  const reopened = await openService({
    runner: async ({ sessionId }) => ({ text: 'OK', sessionId }),
  });
  await reopened.run({ flowId: flow.id, item: key });
  const runs = reopened.state(key).runs;
  assert.equal(runs.find(({ id }) => id === 'recent-retry').retry.of, 'original-failure');
  assert.equal(runs.find(({ id }) => id === 'original-failure').error, 'Kết quả lỗi trước đó');
  assert.ok(!runs.some(({ id }) => id === 'unrelated-old-run'));
  await finished(reopened);
});

test('promotes individual retry fields to the saved step without modifying run or schedule snapshots', async (t) => {
  const { root, openService } = await fixture(t);
  const calls = [];
  const service = await openService({ runner: async (request) => {
    calls.push(request);
    if (calls.length === 2) throw new Error('Fixture failure');
    return { text: 'OK', sessionId: request.sessionId };
  } });
  await service.configure(root);
  const flow = await service.save({ name: 'Thử nghiệm', steps: [
    { ...defaultStep },
    { ...defaultStep, name: 'Kiểm thử', skill: 'review-base', prompt: 'Prompt gốc', output: 'tests.md' },
  ] });
  const { id: oldSchedule } = await service.schedule({ flowId: flow.id, item: key, schedule: {
    at: Date.now() + 600_000, zone: 'Asia/Ho_Chi_Minh', frequency: 'once',
  } });
  await service.run({ flowId: flow.id, item: key });
  const original = await finished(service);
  await service.retry({ runId: original.id, mode: 'step', edit: { prompt: 'Prompt mới {{workItem}}', skill: '' } });
  const retry = await finished(service);
  assert.equal(retry.status, 'passed');
  assert.deepEqual(service.state().flows[0], flow);
  await assert.rejects(service.promoteRetry({ runId: retry.id, field: 'history', expected: 'new' }), /prompt hoặc skill/);

  const reordered = await service.save({ ...flow, steps: [
    { ...flow.steps[1], name: 'Kiểm thử RC5', prompt: 'Prompt đã cập nhật ở Điều phối' }, flow.steps[0],
  ] });
  assert.equal(reordered.steps[0].id, flow.steps[1].id);
  await assert.rejects(service.promoteRetry({ runId: retry.id, field: 'prompt', expected: 'Prompt gốc' }), /đã thay đổi/);
  const prompt = await service.promoteRetry({ runId: retry.id, field: 'prompt', expected: reordered.steps[0].prompt });
  assert.equal(prompt.index, 0);
  assert.deepEqual(prompt.flow.steps[0], { ...reordered.steps[0], prompt: 'Prompt mới {{workItem}}' });
  assert.deepEqual(prompt.flow.steps[1], reordered.steps[1]);
  const skill = await service.promoteRetry({ runId: retry.id, field: 'skill', expected: 'review-base' });
  assert.deepEqual(skill.flow.steps[0], { ...prompt.flow.steps[0], skill: '' });
  const { id: newSchedule } = await service.schedule({ flowId: flow.id, item: key, schedule: {
    at: Date.now() + 900_000, zone: 'Asia/Ho_Chi_Minh', frequency: 'once',
  } });

  await service.run({ flowId: flow.id, item: key });
  const future = await finished(service);
  assert.equal(future.status, 'passed');
  assert.match(calls[3].prompt, /^Prompt mới 1301382/);
  const state = service.state();
  assert.deepEqual(state.jobs.find(({ id }) => id === oldSchedule).flow, flow);
  assert.deepEqual(state.jobs.find(({ id }) => id === newSchedule).flow, skill.flow);
  assert.deepEqual(state.runs.find(({ id }) => id === retry.id), retry);
  assert.deepEqual(state.runs.find(({ id }) => id === original.id), original);

  await service.save({ ...skill.flow, steps: [skill.flow.steps[1]] });
  await assert.rejects(service.promoteRetry({ runId: retry.id, field: 'prompt' }), /Không xác định được bước/);
});

test('records step edits and retry provenance, and restores a single field even after the retry leaves history', async (t) => {
  const { temporary, root, profile, openService } = await fixture(t);
  let calls = 0;
  const service = await openService({ runner: async ({ sessionId }) => {
    if (++calls === 1) throw new Error('Fixture error');
    return { text: 'OK', sessionId };
  } });
  const { active: workspace } = await service.configure(root);
  const flow = await service.save({ name: 'Rà soát', steps: [{ ...defaultStep, prompt: 'Bản gốc', skill: 'review-base' }] });
  const stepId = flow.steps[0].id;
  const query = { flowId: flow.id, stepId };
  await service.run({ flowId: flow.id, item: key });
  const failed = await finished(service);
  await service.retry({ runId: failed.id, mode: 'step', edit: { prompt: 'Bản chạy thử', skill: 'review-next' } });
  const run = await finished(service);
  assert.deepEqual(await service.stepHistory(query), []);
  await service.promoteRetry({ runId: run.id, field: 'prompt', expected: 'Bản gốc' });
  await service.promoteRetry({ runId: run.id, field: 'skill', expected: 'review-base' });
  const [skillChange, promptChange] = await service.stepHistory(query);
  assert.deepEqual(promptChange.origin, { kind: 'retry', runId: run.id, item: key, at: run.createdAt });
  assert.equal(skillChange.before, 'review-base');
  assert.equal(skillChange.runAvailable, true);

  const latest = service.state().flows[0];
  await service.save({ ...latest, steps: [{ ...latest.steps[0], name: 'Đổi tên bước', prompt: 'Chỉnh trong Điều phối' }] });
  const [manual] = await service.stepHistory(query);
  assert.equal(manual.origin.kind, 'editor');
  assert.equal(manual.before, 'Bản chạy thử');
  assert.equal(manual.after, 'Chỉnh trong Điều phối');
  await service.save(service.state().flows[0]);
  assert.equal((await service.stepHistory(query)).length, 3);
  await assert.rejects(service.restoreStep({ changeId: promptChange.id, expected: 'Bản chạy thử' }), /đã thay đổi/);

  const second = path.join(temporary, 'checkout khác');
  await mkdir(second);
  await service.configure(second);
  assert.deepEqual(await service.stepHistory(query), []);
  await assert.rejects(service.restoreStep({ changeId: promptChange.id }), /Không tìm thấy bước/);
  await service.select(workspace);
  await service.close();

  await replaceRuns(profile, []);
  const reopened = await openService();
  const history = await reopened.stepHistory(query);
  assert.equal(history.find(({ id }) => id === promptChange.id).origin.runId, run.id);
  assert.equal(history.find(({ id }) => id === promptChange.id).runAvailable, false);
  const restored = await reopened.restoreStep({ changeId: promptChange.id, expected: 'Chỉnh trong Điều phối' });
  assert.equal(restored.field, 'prompt');
  assert.equal(restored.flow.steps[0].prompt, 'Bản gốc');
  assert.equal(restored.flow.steps[0].skill, 'review-next');
  assert.equal(restored.flow.steps[0].name, 'Đổi tên bước');
  const [restoration] = await reopened.stepHistory(query);
  assert.equal(restoration.origin.changeId, promptChange.id);
  const undone = await reopened.restoreStep({ changeId: restoration.id, expected: 'Bản gốc' });
  assert.equal(undone.flow.steps[0].prompt, 'Chỉnh trong Điều phối');
});

test('migrates a legacy profile once and resumes its saved schedule after upgrading', async (t) => {
  const { profile, root, openService } = await fixture(t);
  const workspace = 'legacy-checkout';
  let now = Date.parse('2026-12-11T03:00:00Z');
  const flow = { id: 'legacy-flow', workspace, name: 'Kiểm thử', steps: [{ ...defaultStep, id: 'legacy-step', prompt: 'Prompt đã lưu' }] };
  const runs = [
    { id: 'legacy-retry', workspace, item: key, flow, createdAt: now - 2000, status: 'passed', steps: [],
      retry: { of: 'legacy-failure', mode: 'full', from: 0 } },
    { id: 'legacy-failure', workspace, item: key, flow, createdAt: now - 4000, status: 'failed', steps: [], error: 'Lỗi kiểm thử' },
  ];
  const job = { id: 'legacy-schedule', workspace, item: key, enabled: true, nextAt: now + 1000, zone: 'Asia/Ho_Chi_Minh',
    frequency: 'once', flow: { ...flow, steps: [{ ...flow.steps[0], prompt: 'Prompt của lịch cũ' }] } };
  const history = { id: 'legacy-change', workspace, flowId: flow.id, stepId: 'legacy-step', field: 'prompt', at: now - 1000,
    before: 'Prompt gốc', after: 'Prompt đã lưu', origin: { kind: 'retry', item: key, runId: 'legacy-retry', at: now - 2000 } };
  const text = JSON.stringify({ active: workspace, workspaces: { [workspace]: await normalizeWorkspace(root) },
    flows: [flow], jobs: [job], runs, stepHistory: [history] });
  await mkdir(profile);
  const json = path.join(profile, 'sdlc.json');
  await writeFile(json, text);
  const calls = [];
  const options = { clock: () => now, runner: async ({ prompt, sessionId }) => {
    calls.push(prompt);
    return { text: 'OK', sessionId };
  } };
  let service = await openService(options);
  const imported = service.state(key);
  assert.equal(imported.active, workspace);
  assert.deepEqual(imported.flows, [flow]);
  assert.deepEqual(imported.jobs, [job]);
  assert.deepEqual(imported.runs, runs);
  const query = { flowId: flow.id, stepId: 'legacy-step' };
  assert.deepEqual(await service.stepHistory(query), [{ ...history, runAvailable: true }]);
  await service.restoreStep({ changeId: history.id, expected: 'Prompt đã lưu' });
  await service.close();
  assert.equal(await readFile(json, 'utf8'), text);

  now += 1001;
  service = await openService(options);
  const scheduled = await finished(service, (run) => run.source === job.id);
  assert.equal(scheduled.source, job.id);
  assert.match(calls[0], /^Prompt của lịch cũ/);
  assert.equal(service.state().flows[0].steps[0].prompt, 'Prompt gốc');
  assert.equal(service.state().jobs[0].enabled, false);
  assert.deepEqual(service.state(key).runs.slice(1), runs);
  assert.equal((await service.stepHistory(query))[0].origin.kind, 'restore');
  await service.close();

  service = await openService(options);
  await service.tick();
  assert.equal(service.state().runs.length, 3);
  assert.equal(calls.length, 1);
  assert.equal(await readFile(json, 'utf8'), text);
});

test('rolls back a failed import and retries from the repaired JSON on the next launch', async (t) => {
  const { profile } = await fixture(t);
  await mkdir(profile);
  const json = path.join(profile, 'sdlc.json');
  const legacy = { active: 'first', workspaces: { first: { root: '/checkout' } },
    stepHistory: [{ id: 'duplicate' }, { id: 'duplicate' }] };
  const broken = JSON.stringify(legacy);
  await writeFile(json, broken);
  await assert.rejects(openSdlcDatabase(profile), /UNIQUE/);
  assert.equal(await readFile(json, 'utf8'), broken);

  const fixed = { ...legacy, stepHistory: [{ id: 'first-change' }] };
  await writeFile(json, JSON.stringify(fixed));
  const database = await openSdlcDatabase(profile);
  try {
    assert.deepEqual(database.state, { ...fixed, flows: [], jobs: [], runs: [], presets: [], automations: [], automationEvents: [] });
  } finally { database.close(); }
});

test('Factory follows links, passes the role and agent and forks from the last executed station across a skipped step', async (t) => {
  const { root, openService } = await fixture(t);
  const calls = [];
  const service = await openService({ runner: async (input) => {
    calls.push(input);
    if (calls.length === 2) throw new Error('simulated runner error');
    return { text: 'output-' + calls.length, sessionId: input.sessionId };
  } });
  await service.configure(root);
  const flow = await service.save({ name: 'Branches', steps: [
    { ...defaultStep, name: 'Review', agent: 'reviewer', role: 'Check {{workItem}}', onSuccess: 'step:2', position: { x: 12, y: -43 } },
    { ...defaultStep, name: 'Skip', output: '' },
    { ...defaultStep, name: 'Test', prompt: '{{previousResult}}', history: 'keep', output: '', onFailure: 'step:4', onSuccess: 'stop' },
    { ...defaultStep, name: 'Skip again', output: '' },
    { ...defaultStep, name: 'Triage', prompt: '{{previousResult}}', output: 'triage.md' },
  ] });
  assert.deepEqual(flow.steps[0].position, { x: 12, y: -43 });
  await service.run({ flowId: flow.id, item: key });
  const run = await finished(service);
  assert.equal(run.status, 'failed');
  assert.deepEqual(run.steps.map((step) => step.status), ['passed', 'skipped', 'failed', 'skipped', 'passed']);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].agent, 'reviewer');
  assert.match(calls[0].prompt, /^Check 1301382\n\n/);
  assert.equal(calls[1].resume, true);
  assert.match(calls[1].prompt, /^output-1/);
  assert.match(calls[2].prompt, /^simulated runner error/);
  const summary = await readFile(path.join(root, run.reportPath, 'orbit-run.md'), 'utf8');
  assert.match(summary, /Không chạy theo nhánh/);
  assert.doesNotMatch(summary, /undefined/);
  await service.retry({ runId: run.id, mode: 'step' });
  const retry = await finished(service);
  assert.equal(retry.status, 'passed');
  assert.equal(calls.length, 4);
  assert.equal(calls[3].forkFrom, calls[0].sessionId);
  assert.match(calls[3].prompt, /^output-1/);
  assert.equal(retry.steps[1].status, 'skipped');
  assert.ok(!retry.steps[1].reused);
  for (const onSuccess of ['step:0', 'step:9', 'step:-2', 'step:x']) {
    await assert.rejects(service.save({ name: 'Broken', steps: [{ ...defaultStep, onSuccess }] }), /phía sau/);
  }
});

test('SQLite v1 upgrade preserves flows and presets stay scoped, portable and independent', async (t) => {
  const { root, profile, temporary, openService } = await fixture(t);
  const { DatabaseSync } = await import('node:sqlite');
  let service = await openService();
  const { active } = await service.configure(root);
  const original = await service.save({ name: 'Before', steps: [defaultStep] });
  await service.close();
  const db = new DatabaseSync(path.join(profile, 'sdlc.sqlite'));
  try { db.exec('DROP TABLE factory_presets; PRAGMA user_version = 1'); }
  finally { db.close(); }
  service = await openService();
  assert.deepEqual(service.state().flows, [original]);
  const agent = { name: 'Reviewer', kind: 'agent', steps: [{ ...defaultStep, onFailure: 'step:5', role: 'Reviewer' }] };
  const privateId = await service.savePreset(agent);
  const bundleId = await service.savePreset({ name: 'Shared', shared: true, kind: 'bundle', steps: original.steps });
  await service.pinPreset({ id: privateId });
  await service.close();
  service = await openService();
  const [bundle, preset] = service.state().presets;
  assert.equal(bundle.id, bundleId);
  assert.equal(bundle.steps[0].id, undefined);
  assert.equal(preset.pinned, true);
  assert.equal(preset.steps[0].onFailure, 'stop');
  assert.equal(preset.steps[0].role, 'Reviewer');
  const other = path.join(temporary, 'other');
  await mkdir(path.join(other, '.specify/specs'), { recursive: true });
  await service.configure(other);
  assert.deepEqual(service.state().presets, [bundle]);
  await assert.rejects(service.removePreset({ id: privateId }), /không còn/);
  await assert.rejects(service.savePreset({ ...agent, id: privateId }), /không còn/);
  const copy = await service.save(bundle);
  await service.removePreset({ id: bundleId });
  assert.deepEqual(service.state().flows, [copy]);
  await service.select(active);
  assert.deepEqual(service.state().presets, [preset]);
  await service.savePreset({ ...agent, id: privateId, name: 'Updated' });
  assert.equal(service.state().presets[0].name, 'Updated');
  assert.deepEqual(service.state().flows, [original]);
});

test('agent suggestions read project and personal Claude agent names without returning their prompts', async (t) => {
  const { root, temporary, openService } = await fixture(t);
  const config = path.join(temporary, 'config');
  for (const folder of [config, path.join(root, '.claude')]) {
    await mkdir(path.join(folder, 'agents'), { recursive: true });
    await writeFile(path.join(folder, 'agents', 'review.md'), '---\r\nname: "test-reviewer"\r\n---\r\nPrivate prompt');
  }
  await writeFile(path.join(config, 'agents', 'qa.md'), '---\nname: qa-helper\n---\nTest');
  const service = await openService({ config: () => config });
  await service.configure(root);
  assert.deepEqual(await service.agents(), ['qa-helper', 'test-reviewer']);
});

const gateReport = (...statuses) => JSON.stringify({
  suites: [{ title: 'Regression', specs: [{ title: 'Publish', tests: statuses.map((status) => ({ status, results: [] })) }] }],
});
const reportLocation = (root, prompt) => path.join(root, prompt.match(/báo cáo thật tại (.+\.json)\. /)[1]);
const manualGate = { approval: 'always', report: '' };

test('quality gates use exact rates, independent caps, strict evidence and safe file names', async (t) => {
  const metrics = { passed: 19, total: 20, failed: 0, skipped: 1, flaky: 0 };
  const assess = (options, tokens) => evaluateGate({ ...defaultGate, ...options }, { metrics, tokens }, 'id');
  assert.equal(assess({}, 0).status, 'passed');
  assert.equal(assess({ minRate: 96 }).status, 'failed');
  assert.equal(assess({ maxSkipped: 0, approval: 'failed' }).status, 'waiting');
  assert.equal(assess({ maxTokens: 250 }, 250).status, 'passed');
  assert.equal(assess({ maxTokens: 250 }).status, 'waiting');
  assert.equal(assess({ maxTokens: 250 }, 251).status, 'waiting');
  assert.equal(assess({ approval: 'failed' }).status, 'passed');
  assert.equal(normalizeGate({ ...defaultGate, maxFailed: '' }).maxFailed, null);
  for (const change of [{ report: '../report.json' }, { report: 'secret.json' }, { minRate: 101 },
    { minRate: '' }, { maxFailed: -1 }, { maxTokens: 1.5 }, { report: '' }]) {
    assert.throws(() => normalizeGate({ ...defaultGate, ...change }));
  }
  for (const status of ['skipped', 'interrupted', 'unknown']) assert.throws(() => gateMetrics([{ status }], {}));
  assert.throws(() => gateMetrics([{ status: 'passed' }], { stats: { expected: 2 } }));
  assert.throws(() => gateMetrics([{ status: 'passed' }], { errors: ['crash'] }));
  const { root, openService } = await fixture(t);
  const service = await openService();
  await service.configure(root);
  await assert.rejects(service.save({ name: 'Collision', steps: [{ ...defaultStep, gate: defaultGate, output: 'Results.json' }] }), /JSON/);
});

test('a waiting gate releases the queue, persists across restart and resumes its original session once', async (t) => {
  const { root, openService } = await fixture(t);
  const calls = [], alerts = [];
  const options = { notifyGate: (run) => alerts.push(run.id), runner: async (req) => {
    calls.push(req);
    if (req.prompt.includes('báo cáo thật tại')) await writeFile(reportLocation(root, req.prompt), gateReport('expected', 'unexpected', 'flaky'));
    return { sessionId: req.sessionId, text: '{"ok":true}', usage: { input_tokens: 20, output_tokens: 4, cache_read_input_tokens: 10, cache_creation_input_tokens: 2 } };
  } };
  let service = await openService(options);
  await service.configure(root);
  const first = await service.save({ name: 'Gate', steps: [
    { ...defaultStep, output: 'raw.json', template: '{{result}}', handoff: 'Outcome {{status}}',
      gate: { ...defaultGate, approval: 'failed', maxFlaky: 0 } },
    { ...defaultStep, history: 'keep', prompt: 'Continue {{previousResult}}', gate: manualGate },
  ] });
  const { id } = await service.run({ item: key, flowId: first.id });
  const pending = await finished(service);
  assert.equal(pending.status, 'waiting');
  const gate = pending.steps[0].gate;
  assert.equal(gate.tokens, 36);
  assert.equal(gate.reasons.length, 3);
  assert.deepEqual(gate.metrics, { total: 3, passed: 1, failed: 1, skipped: 0, flaky: 1 });
  assert.equal(service.state().overview.active[0].reason, gate.reasons[0]);
  assert.deepEqual(JSON.parse(await readFile(path.join(root, pending.steps[0].reportFile))), { ok: true });
  const other = await service.save({ name: 'Other', steps: [defaultStep] });
  const second = await service.run({ item: key, flowId: other.id });
  assert.equal((await finished(service, (run) => run.id === second.id)).status, 'passed');
  await service.close();
  service = await openService(options);
  assert.deepEqual(alerts, [id]);
  const approve = { runId: id, reviewId: gate.reviewId, approved: true, note: 'Reviewed' };
  await assert.rejects(service.decide({ ...approve, note: 'x'.repeat(1001) }));
  const decisions = await Promise.allSettled([service.decide(approve), service.decide(approve)]);
  assert.deepEqual(decisions.map((row) => row.status), ['fulfilled', 'rejected']);
  const find = () => service.state().runs.find((run) => run.id === id);
  for (let n = 0; n < 150 && find().status !== 'waiting'; n++) await delay(20);
  assert.equal(find().status, 'waiting');
  assert.equal(find().reportPath, pending.reportPath);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].resume, true);
  assert.equal(calls[2].sessionId, calls[0].sessionId);
  assert.match(calls[2].prompt, /Continue {"ok":true}/);
  assert.match(calls[2].prompt, /Reviewed/);
  assert.match(calls[2].prompt, /Outcome passed/);
  assert.deepEqual(alerts, [id, id]);
  await assert.rejects(service.decide(approve), /không còn/);
  await service.decide({ ...approve, reviewId: find().steps[1].gate.reviewId });
  for (let n = 0; n < 150 && find().status !== 'passed'; n++) await delay(20);
  assert.equal(find().status, 'passed');
  assert.equal(calls.length, 3);
  assert.match(await readFile(path.join(root, pending.reportPath, 'orbit-run.md'), 'utf8'), /Reviewed/);
});

test('budget review rejection routes to recovery, while stopping a pending review runs nothing else', async (t) => {
  const { root, openService } = await fixture(t);
  const service = await openService({ runner: async ({ sessionId }) => ({ sessionId, text: 'ok', usage: { input_tokens: 5, output_tokens: 9 } }) });
  await service.configure(root);
  const flow = await service.save({ name: 'Review', steps: [
    { ...defaultStep, gate: { approval: 'none', report: '', maxTokens: 10 }, onFailure: 'step:2' },
    { ...defaultStep, output: 'unused.md' }, { ...defaultStep, output: 'recovery.md' },
  ] });
  const launch = async () => {
    await service.run({ item: key, flowId: flow.id });
    const run = await finished(service);
    assert.equal(run.status, 'waiting');
    assert.match(run.steps[0].gate.reasons[0], /10 token/);
    return { runId: run.id, reviewId: run.steps[0].gate.reviewId, approved: false, note: 'Budget' };
  };
  await service.decide(await launch());
  const failed = await finished(service);
  assert.equal(failed.status, 'failed');
  assert.deepEqual(failed.steps.map((s) => s.status), ['failed', 'skipped', 'passed']);
  const again = await launch();
  await service.stop(again.runId);
  await assert.rejects(service.decide(again), /không còn/);
  assert.equal(service.state().runs[0].steps[0].status, 'stopped');
});

test('automatic gates require a fresh valid JSON from this station and route on actual test outcomes', async (t) => {
  const { root, openService } = await fixture(t);
  let evidence;
  const service = await openService({ runner: async ({ prompt, sessionId }) => {
    if (evidence && prompt.includes('báo cáo thật tại')) await writeFile(reportLocation(root, prompt), evidence);
    return { sessionId, text: 'Everything passed' };
  } });
  await service.configure(root);
  const flow = await service.save({ name: 'QA', steps: [{ ...defaultStep, gate: defaultGate }, { ...defaultStep, output: 'handoff.md' }] });
  for (const source of [null, '{', '{"suites":[]}', gateReport('unexpected'), gateReport('expected')]) {
    evidence = source;
    await service.run({ item: key, flowId: flow.id });
    const run = await finished(service);
    assert.equal(run.status, source === gateReport('expected') ? 'passed' : 'failed');
    assert.equal(run.steps.length, run.status === 'passed' ? 2 : 1);
    if (source !== gateReport('expected') && source !== gateReport('unexpected')) assert.equal(run.steps[0].gate.invalid, true);
  }
});

test('daily schedules skip overlapping reviews and keep their saved gate configuration', async (t) => {
  const { root, openService } = await fixture(t);
  let now = Date.parse('2026-12-12T02:00:00Z');
  const service = await openService({ clock: () => now, runner: async ({ sessionId }) => ({ sessionId, text: 'Ready' }) });
  await service.configure(root);
  const flow = await service.save({ name: 'Daily', steps: [{ ...defaultStep, gate: manualGate }] });
  await service.schedule({ item: key, flowId: flow.id, schedule: { frequency: 'daily', at: now + 60000, zone: 'UTC', hour: 2, minute: 1 } });
  await service.save({ ...flow, steps: [defaultStep] });
  now += 60001;
  await service.tick();
  const pending = await finished(service);
  assert.equal(pending.status, 'waiting');
  now += 86400000;
  await service.tick();
  assert.equal(service.state().runs.length, 1);
  await service.stop(pending.id);
  now += 86400000;
  await service.tick();
  assert.equal((await finished(service)).status, 'waiting');
  assert.equal(service.state().runs.length, 2);
});

test('preflight inspects unsaved drafts without saving, running, creating report folders or returning file contents', async (t) => {
  const { root, items, temporary, openService } = await fixture(t);
  const configDir = path.join(temporary, 'user');
  await mkdir(path.join(configDir, 'commands'), { recursive: true });
  await mkdir(path.join(root, '.claude', 'agents'), { recursive: true });
  await writeFile(path.join(configDir, 'commands', 'spec.review.md'), 'Private skill content');
  await writeFile(path.join(root, '.claude', 'agents', 'test.md'), '---\nname: tester\n---\nPrivate prompt');
  await writeFile(path.join(root, '.specify', 'tests', 'playwright.config.ts'), 'throw new Error("never execute")');
  await rm(path.join(items, 'report'), { recursive: true });
  let calls = 0;
  const service = await openService({ config: () => configDir, runner: () => { calls++; } });
  await service.configure(root);
  const before = service.state();
  const step = { ...defaultStep, skill: '/spec.review', agent: 'tester', prompt: 'Private argument',
    preflight: { playwright: 'required', skill: 'required', agent: 'required', testData: 'required' } };
  const inspect = () => service.preflight({ item: key, flow: { name: 'Draft', steps: [step] } });
  const report = await inspect();
  assert.ok(report.checks.every((row) => row.status === 'pass'));
  assert.doesNotMatch(JSON.stringify(report), /Private|never execute|Luồng xuất bản|publish/);
  await assert.rejects(readFile(path.join(items, 'report')), { code: 'ENOENT' });
  await writeFile(path.join(root, '.claude', 'settings.json'), JSON.stringify({ skillOverrides: { 'spec.review': 'off' } }));
  assert.equal((await inspect()).checks.find((row) => row.key === 'skill').status, 'block');
  await writeFile(path.join(root, '.specify', 'tests/testdata', key + '.json'), '{"secret": "Private value"');
  const invalid = await inspect();
  assert.equal(invalid.blocked, true);
  assert.match(invalid.checks.find((row) => row.key === 'testData').fix, /JSON/);
  assert.doesNotMatch(JSON.stringify(invalid), /Private/);
  assert.equal(calls, 0);
  assert.deepEqual(service.state(), before);
  for (const preflight of [{ spec: 'bypass' }, { cli: 'off' }, [], { spec: false }]) {
    await assert.rejects(service.save({ name: 'Bad', steps: [{ ...step, preflight }] }), /Preflight/);
  }
});

test('mandatory preflight cannot be bypassed by calling run directly, and records the blocking cause', async (t) => {
  const { root, items, openService } = await fixture(t);
  let calls = 0;
  let connected = false;
  const service = await openService({ runner: async ({ sessionId }) => { calls++; return { sessionId, text: 'OK' }; },
    probe: async () => ({ key: 'cli', label: 'CLI', status: connected ? 'pass' : 'block', detail: 'Login' }) });
  await service.configure(root);
  const flow = await service.save({ name: 'Read', steps: [{ ...defaultStep, preflight: { spec: 'required', testcase: 'warn' } }] });
  const payload = { flowId: flow.id, item: key };
  await service.run(payload);
  const first = await finished(service);
  assert.equal(first.status, 'failed');
  assert.equal(first.steps.length, 0);
  assert.match(service.state().overview.issues[0].reason, /CLI/);
  connected = true;
  assert.equal((await service.preflight(payload)).blocked, false);
  await writeFile(path.join(items, 'spec.md'), '  ');
  await service.run(payload);
  const second = await finished(service);
  assert.equal(second.preflight.blocked, true);
  assert.equal(second.reportPath, undefined);
  assert.equal(calls, 0);
  await writeFile(path.join(items, 'spec.md'), 'Fixed');
  await rm(path.join(items, 'testcase.md'));
  await service.retry({ runId: second.id, mode: 'step' });
  const last = await finished(service);
  assert.equal(last.status, 'passed');
  assert.equal(last.preflight.checks.find(({ key }) => key === 'testcase').status, 'warn');
  assert.equal(calls, 1);
});

test('entry requirements allow generated input, check again after a station and ignore unreachable steps', async (t) => {
  const { root, items, openService } = await fixture(t);
  const input = path.join(items, 'testcase.md');
  await rm(input);
  const calls = [];
  let produce = true;
  const service = await openService({ runner: async ({ prompt, sessionId }) => {
    calls.push(prompt);
    if (produce) await writeFile(input, 'generated');
    return { sessionId, text: 'OK' };
  } });
  await service.configure(root);
  const flow = await service.save({ name: 'Generate', steps: [
    { ...defaultStep, preflight: { testcase: 'off' }, onSuccess: 'step:2' },
    { ...defaultStep, output: '', skill: 'unused', preflight: { skill: 'required' } },
    { ...defaultStep, output: '', preflight: { testcase: 'entry' } },
  ] });
  const task = { item: key, flowId: flow.id };
  const report = await service.preflight(task);
  assert.equal(report.blocked, false);
  assert.equal(report.checks.find((r) => r.key === 'testcase').status, 'later');
  assert.ok(!report.checks.some((r) => r.key === 'skill'));
  await service.run(task);
  assert.equal((await finished(service)).status, 'passed');
  assert.equal(calls.length, 2);
  produce = false;
  await rm(input);
  await service.run(task);
  const failed = await finished(service);
  assert.equal(failed.steps[2].preflight.blocked, true);
  assert.equal(calls.length, 3);
  assert.equal(service.state().overview.issues[0].retryStep.index, 2);
  await writeFile(input, 'fixed');
  await service.retry({ runId: failed.id, mode: 'step' });
  assert.equal((await finished(service)).status, 'passed');
  assert.equal(calls.length, 4);
});

test('a conditional recovery station blocks on entry only and retry uses the temporary skill in the original checkout', async (t) => {
  const { root, temporary, openService } = await fixture(t);
  const calls = [];
  const service = await openService({ runner: async ({ skill, workspace, sessionId }) => {
    calls.push([skill, workspace.name]);
    if (calls.length === 1) throw new Error('fail');
    return { sessionId, text: 'ok' };
  } });
  await service.configure(root);
  const flow = await service.save({ name: 'Route', steps: [
    { ...defaultStep, onSuccess: 'stop', onFailure: 'next' },
    { ...defaultStep, output: '', skill: 'missing', preflight: { skill: 'required' } },
  ] });
  const task = { item: key, flowId: flow.id };
  assert.equal((await service.preflight(task)).checks.find((row) => row.key === 'skill').status, 'later');
  await service.run(task);
  const run = await finished(service);
  assert.equal(run.steps[1].preflight.blocked, true);
  assert.equal(calls.length, 1);
  const next = await service.save({ name: 'One', steps: [{ ...defaultStep, skill: 'missing', preflight: { skill: 'required' } }] });
  await service.run({ ...task, flowId: next.id });
  const blocked = await finished(service);
  await mkdir(path.join(root, '.claude', 'commands'), { recursive: true });
  await writeFile(path.join(root, '.claude', 'commands', 'fixed.md'), '# Retry');
  await service.configure(temporary);
  const retry = { runId: blocked.id, mode: 'step', edit: { skill: '/fixed' } };
  assert.equal((await service.preflight(retry)).blocked, false);
  assert.equal((await service.preflight({ ...retry, edit: undefined })).blocked, true);
  await service.retry(retry);
  await service.select(blocked.workspace);
  const done = await finished(service);
  assert.equal(done.status, 'passed');
  assert.deepEqual(calls.at(-1), ['fixed', 'checkout']);
  assert.equal(done.flow.steps[0].skill, 'missing');
});

test('daily jobs keep preflight rules in SQLite and recheck on each occurrence', async (t) => {
  const { root, items, openService } = await fixture(t);
  let now = Date.now(), calls = 0;
  const alerts = [];
  const options = { clock: () => now, notifyBlocked: (run) => alerts.push(run.id),
    runner: async ({ sessionId }) => { calls++; return { sessionId, text: 'OK' }; } };
  let service = await openService(options);
  await service.configure(root);
  const flow = await service.save({ name: 'Nightly', steps: [{ ...defaultStep, preflight: { spec: 'required' } }] });
  const job = await service.schedule({ item: key, flowId: flow.id, schedule: { frequency: 'daily', zone: 'UTC', at: now + 1000 } });
  await service.save({ ...flow, steps: [{ ...flow.steps[0], preflight: { spec: 'off' } }] });
  await service.close();
  await rm(path.join(items, 'spec.md'));
  service = await openService(options);
  assert.equal((await service.preflight({ jobId: job.id })).blocked, true);
  assert.equal((await service.preflight({ item: key, flowId: flow.id })).blocked, false);
  now += 2000;
  await service.tick();
  const failed = await finished(service);
  assert.equal(failed.source, job.id);
  assert.deepEqual(alerts, [failed.id]);
  assert.equal(failed.preflight.blocked, true);
  assert.equal(calls, 0);
  await writeFile(path.join(items, 'spec.md'), 'Restored');
  now = service.state().jobs[0].nextAt;
  await service.tick();
  assert.equal((await finished(service)).status, 'passed');
  assert.equal(calls, 1);
  assert.equal(service.state().overview.issues.length, 0);
});

test('approval rechecks inputs, collisions are serialized, report path must be a directory', async (t) => {
  const { root, items, openService } = await fixture(t);
  let calls = 0;
  const service = await openService({ runner: async ({ sessionId }) => { calls++; return { sessionId, text: 'Ready' }; } });
  await service.configure(root);
  const flow = await service.save({ name: 'Human', steps: [
    { ...defaultStep, gate: manualGate }, { ...defaultStep, output: '', preflight: { spec: 'required' } },
  ] });
  const task = { item: key, flowId: flow.id };
  const outcomes = await Promise.allSettled([service.run(task), service.run(task)]);
  assert.equal(outcomes.filter((row) => row.status === 'fulfilled').length, 1);
  const run = await finished(service);
  assert.equal(run.status, 'waiting');
  await rm(path.join(items, 'spec.md'));
  await service.decide({ runId: run.id, reviewId: run.steps[0].gate.reviewId, approved: true, note: '' });
  const failed = await finished(service);
  assert.equal(failed.steps[1].preflight.blocked, true);
  assert.equal(calls, 1);
  await rm(path.join(items, 'report'), { recursive: true });
  await writeFile(path.join(items, 'report'), 'wrong');
  assert.equal((await service.preflight(task)).checks.find((row) => row.key === 'reports').status, 'block');
  assert.equal((await service.preflight({ runId: run.id, mode: 'step' })).checks.find((row) => row.key === 'reuse').status, 'block');
});

test('only one scheduled occurrence reserves an item, even across flows, with one alert for the blocked job', async (t) => {
  const { root, openService } = await fixture(t);
  const alerts = [], calls = [];
  let now = Date.now();
  const service = await openService({ clock: () => now, notifyBlocked: (run) => alerts.push(run.id),
    runner: async ({ sessionId }) => { calls.push(sessionId); return { sessionId, text: 'Done' }; } });
  await service.configure(root);
  for (const name of ['One', 'Two']) {
    const flow = await service.save({ name, steps: [defaultStep] });
    await service.schedule({ item: key, flowId: flow.id, schedule: { frequency: 'once', zone: 'UTC', at: now + 1500 } });
  }
  now += 2000;
  await service.tick();
  await service.tick();
  for (let i = 0; i < 100 && service.state().overview.active.length; i++) await delay(20);
  const { runs, jobs } = service.state();
  assert.equal(runs.length, 2);
  assert.equal(calls.length, 1);
  assert.equal(runs.find((run) => run.status === 'passed').steps.length, 1);
  const blocked = runs.find((run) => run.status === 'failed');
  assert.equal(blocked.preflight.checks[0].key, 'occupancy');
  assert.deepEqual(alerts, [blocked.id]);
  assert.ok(jobs.every((job) => !job.enabled && job.lastRun));
});

test('preflight honors custom roots and rejects linked test data without returning the target contents', async (t) => {
  const { root, temporary, openService } = await fixture(t);
  const service = await openService({ runner: () => assert.fail("Preview must not run Claude") });
  await mkdir(path.join(root, 'specs', key), { recursive: true });
  const custom = path.join(root, 'inputs', key + '.json');
  await mkdir(path.dirname(custom), { recursive: true });
  await service.configure(root, { specs: 'specs', testData: 'inputs' });
  await writeFile(custom, '{"token":"private"}');
  const flow = { name: 'Custom', steps: [{ ...defaultStep, preflight: { testData: 'required', spec: 'off', testcase: 'off' } }] };
  const probe = () => service.preflight({ item: key, flow });
  const report = await probe();
  assert.equal(report.checks.find((row) => row.key === 'testData').detail, 'inputs/' + key + '.json');
  assert.ok(!report.blocked);
  assert.doesNotMatch(JSON.stringify(report), /private/);
  if (process.platform === 'win32') return;
  await rm(custom);
  const outside = path.join(temporary, 'private.json');
  await writeFile(outside, '{"secret":"private"}');
  await symlink(outside, custom);
  const blocked = await probe();
  assert.ok(blocked.blocked);
  assert.doesNotMatch(JSON.stringify(blocked), /private/);
});

const fixConfig = { rounds: 2, minutes: 10, tokens: 500, scope: 'all', history: 'new', approval: false,
  analyze: 'qa-analyze', fix: 'patch-code', verify: 'test-again' };
const makeCases = (rows) => JSON.stringify({ suites: [{ title: 'App', specs: Object.entries(rows).map(([title, status]) => ({
  title, file: 'app.spec.ts', tests: [{ projectName: 'chromium', status, results: [] }],
})) }] });
async function repairFixture(t, results, overrides = {}, options = {}) {
  const { root, openService } = await fixture(t);
  const calls = [];
  const runner = async (request) => {
    calls.push(request);
    const output = request.prompt.match(/báo cáo thật tại (.+?\.json)\./);
    if (output) {
      const value = results.shift();
      if (value) await writeFile(path.join(root, output[1]), typeof value === 'string' ? value : makeCases(value));
    }
    if (options.visit) await options.visit(request, calls);
    return { sessionId: request.sessionId, text: 'OK ' + calls.length,
      usage: options.missing && calls.length > 1 ? null : { input_tokens: 8, output_tokens: 2 } };
  };
  const open = () => openService({ runner, ...(options.clock && { clock: options.clock }) });
  const service = await open();
  await service.configure(root);
  const gate = { ...defaultGate, autoFix: { ...fixConfig, ...overrides }, ...options.gate };
  const flow = await service.save({ name: 'Auto Fix', steps: [
    { ...defaultStep, gate }, { ...defaultStep, history: 'keep', output: 'done.md', prompt: 'Ship {{previousResult}}' },
  ] });
  const { id } = await service.run({ flowId: flow.id, item: key });
  return { root, calls, service, open, id, flow };
}

test('Auto Fix validates limits, skills and Playwright before saving', () => {
  for (const patch of [{ minutes: 0 }, { rounds: 11 }, { tokens: '1e6' }, { approval: 'no' }, { fix: '../bad' },
    { history: 'invalid' }, { scope: 'some' }]) {
    assert.throws(() => normalizeGate({ ...defaultGate, autoFix: { ...fixConfig, ...patch } }), /Auto Fix/);
  }
  assert.throws(() => normalizeGate({ ...manualGate, autoFix: fixConfig }), /Playwright/);
});

test('Auto Fix checks real full reports, runs the three selected skills and hands off only after a pass', async (t) => {
  const { calls, service, root, flow } = await repairFixture(t, [
    { A: 'unexpected', B: 'unexpected' }, { A: 'expected', B: 'unexpected' }, { A: 'expected', B: 'expected' },
  ]);
  const run = await finished(service);
  assert.equal(run.status, 'passed', JSON.stringify(run.steps[0]?.gate));
  assert.equal(run.steps[0].tokens, 70);
  assert.deepEqual(calls.map((call) => call.skill), ['', 'qa-analyze', 'patch-code', 'test-again', 'qa-analyze', 'patch-code', 'test-again', '']);
  assert.equal(new Set(calls.map((call) => call.sessionId)).size, 7);
  assert.equal(calls[7].resume, true);
  assert.match(calls[7].prompt, /Auto Fix & Verify/);
  const { repair } = run.steps[0].gate;
  assert.equal(repair.tokens, 60);
  assert.deepEqual(repair.rounds.map((row) => row.fixed), [1, 1]);
  assert.equal(new Set(repair.rounds.map((row) => row.reportFile)).size, 2);
  assert.match(await readFile(path.join(root, run.steps[0].reportFile), 'utf8'), /2 → 1/);
  const preflight = await service.preflight({ item: key, flow });
  assert.ok(preflight.checks.some((row) => row.key === 'autoFix' && row.status === 'warn'));
  assert.ok(preflight.checks.some((row) => row.label === '/patch-code' && row.status === 'warn'));
});

test('per-round approvals survive restart, release the runner and never bypass final gate approval', async (t) => {
  const { calls, service, open, id, flow } = await repairFixture(t, [
    { A: 'unexpected', B: 'unexpected' }, { A: 'expected', B: 'unexpected' }, { A: 'expected', B: 'expected' },
  ], { approval: true, history: 'keep' }, { gate: { approval: 'always' } });
  const initial = await finished(service);
  assert.equal(initial.status, 'waiting');
  assert.ok(initial.steps[0].gate.fixPending);
  assert.equal(calls.length, 1);
  await assert.rejects(service.run({ item: key, flowId: flow.id }), /chờ duyệt/);
  await service.close();
  const resumed = await open();
  const decision = (run) => ({ runId: id, reviewId: run.steps[0].gate.reviewId, approved: true, note: 'Small patch only' });
  await resumed.decide(decision(initial));
  const second = await finished(resumed);
  assert.ok(second.steps[0].gate.fixPending, JSON.stringify(second));
  assert.equal(calls.length, 4);
  assert.equal(second.steps[0].gate.repair.rounds[0].decision.note, 'Small patch only');
  await assert.rejects(resumed.decide(decision(initial)), /không còn/);
  await resumed.decide(decision(second));
  const review = await finished(resumed);
  assert.equal(review.status, 'waiting');
  assert.ok(!review.steps[0].gate.fixPending);
  assert.equal(calls.length, 7);
  await resumed.decide(decision(review));
  assert.equal((await finished(resumed)).status, 'passed');
  assert.equal(new Set(calls.map((call) => call.sessionId)).size, 1);
});

test('failed-only verification retains original passes and merges successive subsets into a complete report', async (t) => {
  const { service, calls } = await repairFixture(t, [
    { A: 'expected', B: 'unexpected', C: 'unexpected' }, { B: 'expected', C: 'unexpected' }, { C: 'expected' },
  ], { scope: 'failed' });
  const run = await finished(service);
  const gate = run.steps[0].gate;
  assert.equal(run.status, 'passed', JSON.stringify(gate));
  assert.equal(gate.metrics.passed, 3);
  assert.match(calls[3].prompt, /chỉ cho đúng các ca lỗi/);
  const rows = await service.testReport({ item: key, report: gate.reportFile });
  assert.equal(rows.length, 3);
  assert.ok(rows.every((row) => row.status === 'passed'));
  assert.equal(gate.repair.rounds[0].after.failed, 1);
});

test('Auto Fix stops on missing, stale, skipped, incomplete or non-improving evidence, limits and missing usage', async (t) => {
  const failed = { A: 'unexpected', B: 'expected' };
  for (const [next, config, options, reason, count] of [
    [null, {}, {}, /báo cáo mới/, 4], ['{', {}, {}, /JSON/, 4],
    [{ B: 'expected' }, {}, {}, /thiếu hoặc sai/, 4], [{ A: 'skipped', B: 'expected' }, {}, {}, /bỏ qua/, 4],
    [failed, {}, {}, /Không giảm/, 4], [{ A: 'expected', B: 'unexpected' }, {}, {}, /Không giảm/, 4],
    [failed, { tokens: 10 }, {}, /ngân sách/, 2], [failed, {}, { missing: true }, /Thiếu số liệu/, 2],
  ]) {
    const { service, calls } = await repairFixture(t, [failed, next], config, options);
    const run = await finished(service);
    assert.equal(run.status, 'failed');
    assert.match(run.steps[0].gate.repair.stop, reason);
    assert.equal(calls.length, count);
  }
  const { service } = await repairFixture(t, [{ A: 'unexpected', B: 'unexpected' }, failed], { rounds: 1 });
  assert.match((await finished(service)).steps[0].gate.repair.stop, /giới hạn/);
  let time = Date.now();
  const timed = await repairFixture(t, [failed], { minutes: 1 }, { clock: () => time, visit: (_, calls) => { if (calls.length > 1) time += 62000; } });
  assert.match((await finished(timed.service)).steps[0].gate.repair.stop, /thời gian/);
  assert.equal(timed.calls.length, 2);
});

test('declining a fix or changing the baseline after approval was requested sends no repair prompts', async (t) => {
  for (const approved of [false, true]) {
    const { service, calls, root, id } = await repairFixture(t, [{ A: 'unexpected' }], { approval: true });
    const run = await finished(service);
    const gate = run.steps[0].gate;
    if (approved) await writeFile(path.join(root, gate.reportFile), makeCases({ A: 'expected' }));
    await service.decide({ runId: id, reviewId: gate.reviewId, approved, note: '' });
    const ended = await finished(service);
    assert.equal(ended.status, 'failed');
    assert.match(ended.steps[0].gate.repair.stop, approved ? /thay đổi/ : /từ chối/);
    assert.equal(calls.length, 1);
  }
});

test('Auto Fix stays idle for passing reports, non-failure gate violations and invalid evidence', async (t) => {
  for (const [source, status, gate] of [
    [{ A: 'expected' }, 'passed', {}],
    [{ A: 'expected', B: 'skipped' }, 'failed', {}],
    [{ A: 'unexpected' }, 'waiting', { maxTokens: 5 }],
    ['{}', 'failed', {}],
  ]) {
    const { service, calls } = await repairFixture(t, [source], {}, { gate });
    const run = await finished(service);
    assert.equal(run.status, status);
    assert.ok(!run.steps[0].gate.repair);
    assert.equal(calls.length, status === 'passed' ? 2 : 1);
  }
});

test('stopping an active Auto Fix aborts the outstanding CLI and prevents further phases', async (t) => {
  const { service, calls, id } = await repairFixture(t, [{ A: 'unexpected' }], {}, {
    visit: async (request) => {
      if (request.skill === 'patch-code') await delay(5000, null, { signal: request.signal });
    },
  });
  for (let i = 0; i < 100 && calls.length < 3; i++) await delay(20);
  assert.equal(calls.at(-1).skill, 'patch-code');
  await service.stop(id);
  const stopped = await finished(service);
  assert.equal(stopped.status, 'stopped');
  assert.equal(stopped.steps[0].gate.repair.rounds[0].phases.at(-1).status, 'stopped');
  assert.equal(calls.length, 3);
});

test('scheduled Auto Fix respects the approved snapshot, and Preflight rechecks the inputs after review', async (t) => {
  const { root, items, openService } = await fixture(t);
  let now = Date.now(), prompts = 0;
  const service = await openService({ clock: () => now, runner: async ({ prompt, sessionId }) => {
    prompts++;
    await writeFile(reportLocation(root, prompt), makeCases({ A: 'unexpected' }));
    return { sessionId, text: 'QA', usage: { input_tokens: 6, output_tokens: 4 } };
  } });
  await service.configure(root);
  const flow = await service.save({ name: 'Scheduled QA', steps: [
    { ...defaultStep, preflight: { spec: 'required' }, gate: { ...defaultGate, autoFix: { ...fixConfig, approval: true } } },
  ] });
  await service.schedule({ item: key, flowId: flow.id, schedule: { frequency: 'once', zone: 'UTC', at: now + 60000 } });
  await service.save({ ...flow, steps: [{ ...flow.steps[0], gate: { ...defaultGate, autoFix: fixConfig } }] });
  now += 61000;
  await service.tick();
  const pending = await finished(service);
  assert.equal(pending.status, 'waiting');
  const gate = pending.steps[0].gate;
  assert.ok(gate.fixPending);
  await writeFile(path.join(items, 'spec.md'), '');
  await service.decide({ runId: pending.id, reviewId: gate.reviewId, approved: true, note: '' });
  const ended = await finished(service);
  assert.equal(ended.status, 'failed');
  assert.equal(ended.steps[0].preflight.blocked, true);
  assert.equal(ended.steps[0].gate.metrics.failed, 1);
  assert.equal(prompts, 1);
});

test('Release scans only scoped evidence, ignores empty code, isolates broken data and never borrows a previous green report', async (t) => {
  const { root, items, openService } = await fixture(t);
  const service = await openService({ runner: async () => { throw new Error('failed'); } });
  const { active: workspace } = await service.configure(root);
  const read = async () => (await service.release({ workspace, items: [key, 'Missing/19'] }));
  const [inconsistent, missing] = await read();
  assert.equal(inconsistent.summary.inconsistent, true);
  assert.ok(missing.error);
  assert.equal(inconsistent.title, 'Luồng xuất bản');
  await writeFile(path.join(items, 'report/implement.report.md'), '   ');
  assert.ok(!(await read())[0].code);
  await writeFile(path.join(items, 'report/implement.report.md'), 'Changes');
  const result = path.join(items, 'report/2026-12-04T17-02-55/results.json');
  await writeFile(result, '{');
  assert.match((await read())[0].error, /JSON/);
  await writeFile(result, JSON.stringify({ stats: { expected: 10, unexpected: 0, skipped: 0, flaky: 0 } }));
  const [green] = await read();
  assert.match(green.code, /implement.report.md/);
  assert.equal(green.summary.total, 10);
  await assert.rejects(service.release({ workspace: 'elsewhere', items: [key] }), /Checkout/);
  const flow = await service.save({ name: 'Broken', steps: [{ ...defaultStep }] });
  await service.run({ workspace, flowId: flow.id, item: key });
  assert.equal((await finished(service)).status, 'failed');
  assert.equal((await read())[0].summary, undefined);
});

test('Release batch checks once per preview, excludes blocked items, executes serially, and persists across reopen', async (t) => {
  const { root, openService } = await fixture(t);
  const second = 'Dashboard/RC5/1301382';
  const broken = 'Other/22';
  for (const item of [second, broken]) await mkdir(path.join(root, '.specify/specs', item), { recursive: true });
  await writeFile(path.join(root, '.specify/specs', second, 'spec.md'), '# Dashboard');
  const prompts = [];
  let probes = 0, active = 0, peak = 0;
  const service = await openService({
    probe: async () => { probes++; return { key: 'cli', status: 'pass' }; },
    runner: async ({ prompt, sessionId }) => {
      prompts.push(prompt);
      peak = Math.max(peak, ++active);
      await delay(20);
      active--;
      return { text: 'ok', sessionId };
    },
  });
  const { active: workspace } = await service.configure(root);
  const flow = await service.save({ name: 'Check', steps: [{ ...defaultStep, preflight: { spec: 'required' } }] });
  const input = { workspace, flowId: flow.id, items: [key, second, broken] };
  const { token, reports } = await service.previewBatch(input);
  assert.equal(probes, 1);
  assert.equal(prompts.length, 0);
  assert.equal(service.state().runs.length, 0);
  assert.deepEqual(reports.map((r) => r.blocked), [false, false, true]);
  await assert.rejects(service.runBatch({ token, items: input.items }), /Preflight/);
  const send = () => service.runBatch({ token, items: [second, key] });
  const first = send();
  await assert.rejects(send(), /Preflight/);
  const ids = await first;
  assert.equal(ids.length, 2);
  assert.ok(ids.every((r) => r.id));
  await finished(service, (run) => run.id === ids[1].id);
  assert.equal(prompts.length, 2);
  assert.match(prompts[0], /Dashboard/);
  assert.equal(peak, 1);
  await service.close();
  const reopened = await openService({});
  assert.deepEqual(reopened.state().releaseRuns.map((r) => r.status), ['passed', 'passed']);
});

test('Release invalidates stale or duplicate selections and rechecks files before enqueue', async (t) => {
  const { root, items, openService } = await fixture(t);
  let now = Date.now();
  const service = await openService({ runner: async () => assert.fail('did not expect a prompt'), clock: () => now });
  const { active: workspace } = await service.configure(root);
  const flow = await service.save({ name: 'Check', steps: [{ ...defaultStep, preflight: { spec: 'required' } }] });
  const payload = { workspace, flowId: flow.id, items: [key] };
  for (const items of [[], [key, key], [key.replaceAll('/', '\\')], ['wrong/1'], Array.from({ length: 26 }, (_, i) => 'A/' + i)]) {
    await assert.rejects(service.previewBatch({ ...payload, items }));
  }
  const submit = ({ token }) => service.runBatch({ token, items: [key] });
  const expired = await service.previewBatch(payload);
  now += 301000;
  await assert.rejects(submit(expired), /hết hạn/);
  const outdated = await service.previewBatch(payload);
  await service.save({ ...flow, name: 'Changed' });
  await assert.rejects(submit(outdated), /cấu hình/);
  const current = await service.previewBatch(payload);
  await rm(path.join(items, 'spec.md'));
  const skipped = await submit(current);
  assert.match(skipped[0].reason, /Preflight/);
  assert.equal(service.state().runs.length, 0);
});

test('Release retains a failed head after history pruning without preserving the full run', async (t) => {
  const { profile, root, openService } = await fixture(t);
  const db = await openSdlcDatabase(profile);
  const workspace = 'checkout';
  const run = { id: 'removed', item: key, workspace, status: 'failed', flow: { name: 'Old', steps: [] },
    steps: [{ name: 'Test', status: 'failed', result: 'private output' }] };
  const next = { ...db.state, active: workspace, workspaces: { [workspace]: await normalizeWorkspace(root) }, runs: [run] };
  db.write(db.state, next);
  db.write(next, { ...next, runs: [] });
  db.close();
  const service = await openService({});
  assert.equal(service.state().runs.length, 0);
  const [row] = await service.release({ workspace, items: [key] });
  assert.equal(row.archived.status, 'failed');
  assert.equal(row.summary, undefined);
  assert.doesNotMatch(JSON.stringify(row), /private output/);
});

test('Release rechecks occupancy after preview and never queues over a pending gate', async (t) => {
  const { root, openService } = await fixture(t);
  const service = await openService({ runner: async ({ sessionId }) => ({ text: 'ok', sessionId }) });
  const { active: workspace } = await service.configure(root);
  const flow = await service.save({ name: 'Gate', steps: [{ ...defaultStep, gate: { ...defaultGate, report: '', approval: 'always' } }] });
  const input = { workspace, flowId: flow.id, items: [key] };
  const { token } = await service.previewBatch(input);
  await service.run({ ...input, item: key });
  assert.equal((await finished(service)).status, 'waiting');
  const [result] = await service.runBatch({ token, items: [key] });
  assert.match(result.reason, /chờ duyệt/);
  assert.equal((await service.previewBatch(input)).reports[0].blocked, true);
  assert.equal(service.state().runs.length, 1);
});

const noteInput = { kind: 'business', title: 'Publishing', module: 'QLTruyenThong', body: 'Preserve {{workItem}} draft' };
test('Project Memory scopes SQLite versions, validates provenance and rejects stale changes', async (t) => {
  const { root, openService, temporary } = await fixture(t);
  const service = await openService({ runner: async ({ sessionId }) => ({ text: 'Result from CLI', sessionId }) });
  const { active: workspace } = await service.configure(root);
  const { id } = service.saveMemory({ ...noteInput, workspace });
  assert.ok(id);
  const flow = await service.save({ name: 'Source', steps: [defaultStep] });
  await service.run({ item: key, flowId: flow.id });
  const run = await finished(service);
  const source = { runId: run.id, index: 0, item: 'forged' };
  service.saveMemory({ ...noteInput, workspace, source });
  const other = path.join(temporary, 'B');
  await mkdir(other);
  const { active } = await service.configure(other);
  assert.deepEqual(service.memories({ workspace: active }), []);
  assert.throws(() => service.memories({ workspace }), /Checkout/);
  assert.throws(() => service.saveMemory({ ...noteInput, workspace: active, source }), /kết quả/);
  assert.throws(() => service.saveMemory({ ...noteInput, workspace: active, id, version: 1 }), /thay đổi/);
  await service.select(workspace);
  const update = { ...noteInput, workspace, id, version: 1, body: 'new content' };
  service.saveMemory(update);
  assert.throws(() => service.saveMemory(update), /thay đổi/);
  assert.throws(() => service.archiveMemory({ workspace, id, version: 1, archived: true }), /thay đổi/);
  await service.close();
  const reopened = await openService({});
  const notes = reopened.memories({ workspace });
  assert.equal(notes.find((n) => n.source).source.item, key);
  assert.deepEqual(notes.find((n) => n.id === id).versions.map((e) => e.body), [noteInput.body, 'new content']);
});

test('Project Memory pins the exact version for schedules and retries, records it only on selected steps', async (t) => {
  const { root, openService } = await fixture(t);
  const prompts = [];
  let now = Date.now();
  const service = await openService({ clock: () => now, runner: async ({ prompt, sessionId }) => {
    prompts.push(prompt);
    if (prompts.length === 1) throw new Error('first attempt');
    return { text: 'ok', sessionId };
  } });
  const { active: workspace } = await service.configure(root);
  const { id } = service.saveMemory({ ...noteInput, workspace });
  const { id: other } = service.saveMemory({ ...noteInput, workspace, module: 'Other', body: 'not here' });
  const flow = await service.save({ name: 'Run', steps: [
    { ...defaultStep, memory: [{ id, revision: 1 }, { id: other, revision: 1 }] },
    { ...defaultStep, output: 'next.md' },
  ] });
  const payload = { workspace, item: key, flowId: flow.id };
  const report = await service.preflight(payload);
  assert.equal(report.checks.find((r) => r.key === 'memory').status, 'warn');
  assert.doesNotMatch(JSON.stringify(report), /Preserve|not here/);
  await service.schedule({ ...payload, schedule: { frequency: 'once', zone: 'UTC', at: now + 60000 } });
  service.saveMemory({ ...noteInput, workspace, id, version: 1, body: 'replacement' });
  await service.save({ ...flow, steps: [{ ...flow.steps[0], memory: [{ id, revision: 2 }] }] });
  now += 61000;
  await service.tick();
  const failed = await finished(service);
  assert.equal(failed.status, 'failed');
  await service.retry({ runId: failed.id, mode: 'step' });
  const retry = await finished(service);
  assert.equal(retry.status, 'passed');
  assert.equal(retry.steps[0].memory[0].body, noteInput.body);
  assert.equal(retry.steps[1].memory, undefined);
  for (const prompt of prompts.slice(0, 2)) {
    assert.ok(prompt.includes(noteInput.body));
    assert.doesNotMatch(prompt, /not here|replacement/);
  }
  assert.doesNotMatch(prompts[2], /Project Memory/);
  await service.run(payload);
  assert.equal((await finished(service)).steps[0].memory[0].revision, 2);
  assert.match(prompts[3], /replacement/);
  assert.equal(service.state().runs[1].steps[0].memory[0].revision, 1);
});

test('Project Memory blocks missing, archived and oversized references before Claude and strips shared preset links', async (t) => {
  const { root, openService } = await fixture(t);
  let calls = 0;
  const service = await openService({ runner: async () => { calls++; } });
  const { active: workspace } = await service.configure(root);
  const create = () => ({ ...service.saveMemory({ ...noteInput, workspace, body: 'A'.repeat(3100) }), revision: 1 });
  const a = create(), b = create();
  const draft = (memory) => ({ name: 'Check', steps: [{ ...defaultStep, memory }] });
  for (const memory of [[a,a], [{ ...a, revision: -1 }], 'bad', Array.from({ length: 6 }, (_, i) => ({ id: 'a'+i, revision: 1 }))]) {
    await assert.rejects(service.save(draft(memory)), /ghi chú/);
  }
  for (const memory of [[a,b], [{ ...a, revision: 99 }], [{ id: 'missing', revision: 1 }]]) {
    assert.ok((await service.preflight({ item: key, flow: draft(memory) })).blocked);
  }
  await service.savePreset({ ...draft([a]), shared: true, kind: 'agent' });
  assert.equal(service.state().presets[0].steps[0].memory, undefined);
  const flow = await service.save(draft([a]));
  const payload = { workspace, flowId: flow.id, items: [key] };
  const preview = await service.previewBatch(payload);
  service.archiveMemory({ workspace, id: a.id, version: 1, archived: true });
  assert.match((await service.runBatch({ token: preview.token, items: [key] }))[0].reason, /Project Memory/);
  await service.run({ ...payload, item: key });
  assert.ok((await finished(service)).preflight.blocked);
  assert.equal(calls, 0);
  service.archiveMemory({ workspace, id: a.id, version: 2, archived: false });
  assert.equal((await service.preflight({ ...payload, item: key })).blocked, false);
});

test('Project Memory reaches the selected QA station and each of its Auto Fix phases', async (t) => {
  const { root, openService } = await fixture(t);
  const prompts = [];
  const service = await openService({ runner: async ({ prompt, sessionId }) => {
    prompts.push(prompt);
    if (prompts.length === 1 || prompts.length === 4) {
      await writeFile(path.join(root, prompt.match(/báo cáo thật tại (.+?\.json)\./)[1]), makeCases({ A: prompts.length === 1 ? 'unexpected' : 'expected' }));
    }
    return { sessionId, text: 'ok', usage: { input_tokens: 5, output_tokens: 7 } };
  } });
  const { active: workspace } = await service.configure(root);
  const ref = { ...service.saveMemory({ workspace, ...noteInput }), revision: 1 };
  const flow = await service.save({ name: 'Repair', steps: [
    { ...defaultStep, memory: [ref], gate: { ...defaultGate, autoFix: fixConfig } },
  ] });
  await service.run({ workspace, item: key, flowId: flow.id });
  assert.equal((await finished(service)).status, 'passed');
  assert.equal(prompts.length, 4);
  assert.ok(prompts.every((prompt) => prompt.includes(noteInput.body)));
});

test('Project Memory follows reachable routes and defers failure-only checks until entry', async (t) => {
  const { root, openService } = await fixture(t);
  let count = 0;
  const service = await openService({ runner: async () => { count++; throw new Error('expected failure'); } });
  await service.configure(root);
  const flow = await service.save({ name: 'Branch', steps: [
    { ...defaultStep, onSuccess: 'stop', onFailure: 'step:2' },
    { ...defaultStep, output: 'unused.md', memory: [{ id: 'unused', revision: 1 }] },
    { ...defaultStep, output: 'failure.md', memory: [{ id: 'missing', revision: 1 }] },
  ] });
  const payload = { item: key, flowId: flow.id };
  const preview = await service.preflight(payload);
  assert.equal(preview.blocked, false);
  const memory = preview.checks.filter((c) => c.key === 'memory');
  assert.equal(memory.length, 1);
  assert.equal(memory[0].status, 'later');
  await service.run(payload);
  const run = await finished(service);
  assert.equal(count, 1);
  assert.ok(run.steps[2].preflight.blocked);
});

async function automationFixture(t, { runner, step = defaultStep } = {}) {
  const files = await fixture(t);
  let now = Date.now() + 60000;
  const prompts = [], notices = [];
  const open = () => files.openService({ clock: () => now, notifyAutomation: (rows) => notices.push(...rows),
    runner: async (request) => {
      prompts.push(request.prompt);
      if (runner) await runner(request, files.root);
      return { text: 'Done', sessionId: request.sessionId, usage: { input_tokens: 5, output_tokens: 3 } };
    } });
  let service = await open();
  const { active: workspace } = await service.configure(files.root);
  const flow = await service.save({ name: 'Review', steps: [step] });
  const board = () => service.automationBoard({ workspace });
  const ref = (id) => ({ workspace, id, revision: board().rules.find((rule) => rule.id === id).revision });
  const toggle = (id, action) => service.setAutomation({ ...ref(id), action });
  const save = (patch) => service.saveAutomation({ ...ruleDefaults, name: 'Review rule', flowId: flow.id, workspace, ...patch });
  const enable = async (patch) => {
    const { id } = await save(patch);
    await toggle(id, 'enable');
    return id;
  };
  const scan = () => service.scanAutomation({ workspace });
  const settle = async () => { await scan(); now += 6000; await scan(); };
  const add = async (item) => mkdir(path.join(files.root, '.specify', 'specs', item), { recursive: true });
  const decide = (event, approved = true) => service.decideAutomation({ workspace, eventId: event.id, approved });
  return { ...files, workspace, flow, board, ref, toggle, save, enable, scan, settle, add, decide, prompts, notices,
    get service() { return service; }, advance(ms) { now += ms; },
    async restart() { await service.close(); service = await open(); } };
}

test('Automation validates rule scope, source, limits and stale edits, and never runs a dry preview', async (t) => {
  const f = await automationFixture(t);
  for (const patch of [{ name: ' ' }, { trigger: 'constructor' }, { mode: 'immediate' }, { trigger: 'completed' },
    { trigger: 'tests', minFailed: 0 }, { trigger: 'completed', sourceId: f.flow.id }, { hourly: 26 }, { cooldown: -1 },
    { cooldown: 1.5 }, { workspace: 'unknown' }, { flowId: 'gone' }]) await assert.rejects(f.save(patch));
  const { id } = await f.save({ release: 'RC5' });
  assert.equal(f.board().rules[0].enabled, false);
  await assert.rejects(f.save({}), /đã có/);
  const draft = f.ref(id);
  await assert.rejects(f.service.preflight({ automation: { ...draft, item: 'Other/RC3/999' } }), /phạm vi/);
  const report = await f.service.preflight({ automation: { ...draft, item: key } });
  assert.equal(report.checks[0].status, 'pass');
  assert.equal(f.service.state().runs.length, 0);
  assert.equal(f.prompts.length, 0);
  await f.toggle(id, 'enable');
  await assert.rejects(f.save(draft), /đã thay đổi/);
  await assert.rejects(f.service.setAutomation({ ...draft, action: 'delete' }), /đã thay đổi/);
});

test('Automation observes only new in-scope items, persists approval in SQLite and dispatches a pinned flow once', async (t) => {
  const f = await automationFixture(t);
  await f.enable({ module: 'QLTruyenThong', release: 'RC5' });
  await f.settle();
  assert.equal(f.board().events.length, 0);
  await f.service.save({ ...f.flow, steps: [{ ...f.flow.steps[0], prompt: 'new prompt' }] });
  assert.ok(f.board().rules[0].changed);
  const next = 'QLTruyenThong/RC5/7';
  await Promise.all(['Other/RC5/7', 'QLTruyenThong/RC4/7', next].map(f.add));
  await f.scan();
  await f.scan();
  assert.equal(f.board().rules[0].settling, 1);
  assert.equal(f.notices.length, 0);
  await f.restart();
  await f.settle();
  const [event] = f.board().events;
  assert.equal(event.item, next);
  assert.equal(f.service.state().automationSummary[0].pending, 1);
  assert.equal(f.notices.length, 1);
  await f.restart();
  await f.settle();
  assert.equal(f.notices.length, 1);
  const results = await Promise.allSettled([f.decide(event), f.decide(event)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const run = await finished(f.service);
  assert.equal(run.source, 'automation');
  assert.equal(run.automation.eventId, event.id);
  assert.equal(run.status, 'passed');
  assert.equal(f.prompts.length, 1);
  assert.match(f.prompts[0], /Đọc spec/);
  assert.equal(f.board().events[0].status, 'passed');
  assert.equal(f.board().events[0].runId, run.id);
  await f.restart();
  await f.settle();
  assert.equal(f.board().events.length, 1);
  assert.equal(f.prompts.length, 1);
});

test('Automation hashes spec contents, rejects obsolete approvals and resets the baseline after pause', async (t) => {
  const f = await automationFixture(t);
  const write = (text) => writeFile(path.join(f.items, 'spec.md'), text);
  const id = await f.enable({ trigger: 'spec' });
  await write('# Luồng xuất bản');
  await f.settle();
  assert.equal(f.board().events.length, 0);
  await write('# V2');
  await f.settle();
  const [old] = f.board().events;
  await write('# Version 3');
  await assert.rejects(f.decide(old), /đã cũ/);
  await f.settle();
  assert.deepEqual(f.board().events.map((e) => e.status), ['pending', 'expired']);
  await f.decide(f.board().events[0], false);
  await write('# 4');
  await f.settle();
  const [latest] = f.board().events;
  await f.toggle(id, 'pause');
  await assert.rejects(f.decide(latest), /hết hiệu lực/);
  await write('# Edited while paused');
  await f.toggle(id, 'enable');
  await f.settle();
  assert.deepEqual(f.board().events.map((e) => e.status), ['expired', 'rejected', 'expired']);
  await f.toggle(id, 'delete');
  assert.equal(f.board().rules.length, 0);
  assert.equal(f.prompts.length, 0);
});

test('Automation applies rolling start quotas and cooldown across restarts without replaying skipped events', async (t) => {
  const f = await automationFixture(t);
  await f.enable({ trigger: 'spec', hourly: 1, cooldown: 10, mode: 'auto' });
  const change = async (text) => { await writeFile(path.join(f.items, 'spec.md'), text); await f.settle(); };
  await change('First');
  const run = await finished(f.service);
  assert.equal(run.status, 'passed');
  await f.restart();
  await change('Second');
  assert.match(f.board().events[0].reason, /thời gian nghỉ/);
  f.advance(11 * 60000);
  await change('Third version');
  assert.match(f.board().events[0].reason, /60 phút/);
  f.advance(3600000);
  await f.settle();
  assert.equal(f.prompts.length, 1);
  await change('Fourth');
  await finished(f.service, (r) => r.id !== run.id);
  assert.equal(f.prompts.length, 2);
});

test('Automation runs Preflight on unattended jobs and blocks missing required inputs before Claude', async (t) => {
  const f = await automationFixture(t, { step: { ...defaultStep, preflight: { spec: 'required' } } });
  await f.enable({ mode: 'auto' });
  await f.add('Other/9');
  await f.settle();
  const run = await finished(f.service);
  assert.equal(run.status, 'failed');
  assert.ok(run.preflight.blocked);
  assert.match(f.board().events[0].reason, /Preflight/);
  assert.equal(f.prompts.length, 0);
});

test('Automation ignores incomplete external reports and expires unresolved failures on recovery', async (t) => {
  const f = await automationFixture(t);
  const report = path.join(f.items, 'report', '2026-12-04T17-02-55', 'results.json');
  await f.enable({ trigger: 'tests', minFailed: 2 });
  assert.match(f.board().rules[0].error, /không khớp/);
  await writeFile(report, '{');
  await f.settle();
  assert.equal(f.board().events.length, 0);
  await writeFile(report, makeCases({ A: 'unexpected' }));
  await f.settle();
  assert.equal(f.board().rules[0].error, '');
  assert.equal(f.board().events.length, 0);
  await writeFile(report, makeCases({ A: 'unexpected', B: 'unexpected' }));
  await f.settle();
  assert.match(f.board().events[0].detail, /2 ca lỗi/);
  await writeFile(report, makeCases({ A: 'expected', B: 'expected' }));
  await assert.rejects(f.decide(f.board().events[0]), /đã cũ/);
  await f.settle();
  assert.deepEqual(f.board().events.map((e) => e.status), ['expired']);
});

test('Automation waits for final Auto Fix evidence, never double-counts Orbit reports, expires old Gate failures', async (t) => {
  const results = ['unexpected', 'expected', 'unexpected', 'unexpected', 'expected'];
  const f = await automationFixture(t, { runner: async ({ prompt }, root) => {
    const file = prompt.match(/báo cáo thật tại (.+?\.json)\./);
    if (file) await writeFile(path.join(root, file[1]), makeCases({ A: results.shift() }));
  } });
  const source = await f.service.save({ name: 'QA', steps: [
    { ...defaultStep, gate: { ...defaultGate, autoFix: { ...fixConfig, rounds: 1 } } },
  ] });
  await f.enable({ trigger: 'tests' });
  const run = async () => {
    const { id } = await f.service.run({ item: key, flowId: source.id });
    const ended = await finished(f.service, (r) => r.id === id);
    await f.settle();
    return ended;
  };
  assert.equal((await run()).status, 'passed');
  assert.equal(f.board().events.length, 0);
  const failed = await run();
  assert.equal(failed.status, 'failed');
  assert.equal(f.board().events[0].sourceRun, failed.id);
  assert.equal(f.notices.length, 1);
  assert.equal((await run()).status, 'passed');
  assert.deepEqual(f.board().events.map((e) => e.status), ['expired']);
});

test('Automation chains successful flows and cuts cycles even without cooldown', async (t) => {
  const f = await automationFixture(t);
  const other = await f.service.save({ name: 'Build', steps: [defaultStep] });
  const both = { trigger: 'completed', mode: 'auto', cooldown: 0 };
  await f.enable({ ...both, sourceId: other.id });
  await f.enable({ ...both, name: 'Reverse', sourceId: f.flow.id, flowId: other.id });
  const { id } = await f.service.run({ item: key, flowId: other.id });
  const run = await finished(f.service, (r) => r.id !== id);
  assert.deepEqual(run.automation.lineage, [other.id, f.flow.id]);
  assert.deepEqual(f.board().events.map((e) => e.status), ['skipped', 'passed']);
  assert.match(f.board().events[0].reason, /vòng lặp/);
  assert.equal(f.prompts.length, 2);
});

test('Automation isolates checkout scans and approvals even with identical work item IDs', async (t) => {
  const f = await automationFixture(t);
  await f.enable({});
  const second = path.join(f.temporary, 'second');
  const root = path.join(second, '.specify', 'specs');
  await mkdir(path.join(root, key), { recursive: true });
  const { active: workspace } = await f.service.configure(second);
  const flow = await f.service.save({ name: 'Review', steps: [defaultStep] });
  await assert.rejects(f.service.saveAutomation({ ...ruleDefaults, workspace, name: 'Other', flowId: f.flow.id }), /checkout/);
  const { id } = await f.save({ workspace, flowId: flow.id });
  const checkoutBoard = () => f.service.automationBoard({ workspace });
  await f.service.setAutomation({ workspace, id, action: 'enable', revision: checkoutBoard().rules[0].revision });
  await f.add('M/42');
  await mkdir(path.join(root, 'M/42'), { recursive: true });
  await f.service.scanAutomation({ workspace });
  f.advance(6000);
  await f.service.scanAutomation({ workspace });
  const [event] = checkoutBoard().events;
  assert.equal(event.item, 'M/42');
  await f.service.select(f.workspace);
  assert.equal(f.board().events.length, 0);
  await assert.rejects(f.decide(event), /hết hiệu lực/);
  await f.settle();
  assert.deepEqual(f.service.state().automationSummary.map((r) => r.pending), [1,1]);
  assert.notEqual(f.board().events[0].id, event.id);
});

test('Automation refuses stale queued evidence before running a prompt and logs the conflict', async (t) => {
  const started = Promise.withResolvers();
  const lock = Promise.withResolvers();
  const f = await automationFixture(t, { runner: async () => { started.resolve(); await lock.promise; } });
  t.after(() => lock.resolve());
  const item = 'Other/456';
  await f.add(item);
  await f.enable({ trigger: 'spec', mode: 'auto', module: 'QLTruyenThong' });
  const spec = path.join(f.items, 'spec.md');
  try {
    await f.service.run({ item, flowId: f.flow.id });
    await started.promise;
    await writeFile(spec, 'candidate');
    await f.settle();
    assert.equal(f.board().events[0].status, 'queued');
    await writeFile(spec, 'no longer the candidate');
  } finally { lock.resolve(); }
  const run = await finished(f.service, (r) => r.item === key);
  assert.equal(run.status, 'failed');
  assert.ok(run.preflight.blocked);
  assert.match(run.preflight.checks[0].detail, /đã cũ/);
  assert.equal(f.prompts.length, 1);
});

test('Automation honors manual gates and withdraws pending handoffs if the same source fails later', async (t) => {
  const f = await automationFixture(t);
  const source = await f.service.save({ name: 'Publish', steps: [{ ...defaultStep, gate: manualGate }] });
  await f.enable({ trigger: 'completed', sourceId: source.id });
  const launch = async () => {
    const { id } = await f.service.run({ item: key, flowId: source.id });
    const run = await finished(f.service, (r) => r.id === id);
    assert.equal(run.status, 'waiting');
    return { runId: id, reviewId: run.steps[0].gate.reviewId, note: '' };
  };
  const first = await launch();
  assert.equal(f.board().events.length, 0);
  await f.service.decide({ ...first, approved: true });
  assert.equal((await finished(f.service)).status, 'passed');
  const event = f.board().events[0];
  assert.equal(event.status, 'pending');
  const second = await launch();
  await assert.rejects(f.decide(event), /đang bận/);
  await f.service.decide({ ...second, approved: false });
  assert.equal((await finished(f.service)).status, 'failed');
  assert.equal(f.board().events[0].status, 'expired');
  assert.equal(f.prompts.length, 2);
});

test('plugin picker, retry and mandatory Preflight use only skills enabled in the chosen checkout', async (t) => {
  const { root, temporary, openService } = await fixture(t);
  const config = path.join(temporary, 'claude');
  const installPath = path.join(config, 'plugins', 'cache', 'team', 'qa', '2.1');
  const projectConfig = path.join(root, '.claude');
  // Claude may record an alias, while the SDLC service stores the real path.
  const projectPath = path.join(temporary, 'checkout-alias');
  await symlink(root, projectPath, process.platform === 'win32' ? 'junction' : 'dir');
  await mkdir(path.join(installPath, 'skills', 'review'), { recursive: true });
  await mkdir(projectConfig);
  await writeFile(path.join(installPath, 'skills', 'review', 'SKILL.md'), 'Private instruction');
  await writeFile(path.join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2, plugins: { 'qa@team': [{ scope: 'project', projectPath, installPath }] },
  }));
  const enable = (status) => writeFile(path.join(projectConfig, 'settings.local.json'), JSON.stringify({
    enabledPlugins: { 'qa@team': status }, skillOverrides: { 'qa:review': 'on', 'missing:stale': 'on' },
  }));
  await enable(true);
  const calls = [];
  const service = await openService({ config: () => config, runner: async (request) => {
    calls.push(request.skill);
    throw new Error('Temporary failure');
  } });
  await service.configure(root);
  assert.deepEqual(await service.skills(), ['qa:review']);
  const flow = await service.save({ name: 'Plugin', steps: [{ ...defaultStep, skill: '/qa:review', preflight: { skill: 'required' } }] });
  const inspect = () => service.preflight({ item: key, flow });
  const report = await inspect();
  assert.equal(report.blocked, false);
  assert.match(report.checks.find((row) => row.key === 'skill').detail, /qa@team/);
  assert.doesNotMatch(JSON.stringify(report), /Private instruction/);
  await service.run({ item: key, flowId: flow.id });
  const failed = await finished(service);
  assert.deepEqual(calls, ['qa:review']);
  assert.deepEqual((await service.retryOptions(failed.id)).skills, ['qa:review']);
  await enable(false);
  assert.deepEqual(await service.skills(), []);
  assert.deepEqual((await service.retryOptions(failed.id)).skills, []);
  assert.equal((await inspect()).blocked, true);
});
