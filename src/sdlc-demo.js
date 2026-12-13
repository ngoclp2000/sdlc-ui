import { automationBoard, automationSummary, detect, dispatch, finishTriggers, invalidate, normalizeRule,
  ruleDefaults, syncEvents, triggers } from '../server/automation-model.mjs';
import { changeMemory, resolveMemory } from '../server/project-memory.mjs';
import { releaseRuns, busyItem } from '../server/release-model.mjs';
import { fixReview, needsFix, phases, fixDelta } from '../server/auto-fix.mjs';
import { blockReason, checkResult, checksFor, occupancy, preflightReport } from '../server/preflight.mjs';
import { decideGate, evaluateGate } from '../server/quality-gate.mjs';
import { editPreset, visiblePresets } from '../server/factory-presets.mjs';
import { routeAfter } from '../server/factory-routes.mjs';
import { checkoutOverview, defaultStep, normalizeFlow, promoteRetryInput, retryOverride, stepForRun } from '../server/sdlc-model.mjs';
import { readPlaywrightCases, summarizeCases } from '../server/sdlc-test-results.mjs';
import { recordEditorChanges, recordStepInput, restoreStepInput, stepInputHistory } from '../server/sdlc-history.mjs';
import { qualityFlow, repairFlow, specKitFlow } from './factory-model.js';

export const initialFlow = {
  name: 'Review spec và testcase',
  steps: [
    { ...defaultStep, name: 'Rà soát spec', skill: 'review-spec' },
    { ...defaultStep, name: 'Đối chiếu testcase', skill: 'review-testcase', history: 'keep',
      prompt: 'Đối chiếu tiêu chí trong {{specPath}} với {{testcasePath}}. Chỉ ra kịch bản còn thiếu.', output: 'testcase-review.md' },
    { ...defaultStep, name: 'Tổng hợp báo cáo', skill: '', history: 'new', onSuccess: 'stop',
      prompt: 'Đọc các file trong {{reportDir}}. Viết bản bàn giao và liệt kê việc tiếp theo.', output: 'handoff.md' },
  ],
};

const items = [
  ['QLTruyenThong', 'RC5', '1301382', 'Rà soát luồng xuất bản'],
  ['QLTruyenThong', 'RC5', '1301409', 'Cập nhật thông báo'],
  ['QLTruyenThong', 'RC5', '1301417', 'Kiểm tra phân quyền'],
  ['QLTruyenThong', 'RC4', '1270124', 'Quản lý bản nháp'],
  ['CongViec', 'RC5', '1301655', 'Điều chỉnh bộ lọc'],
  ['Dashboard', 'RC5', '1301671', 'Cập nhật biểu đồ'],
  ['QLTruyenThong', 'RC5', '1301712', 'Sửa lỗi gửi duyệt bài viết'],
  ['CongViec', 'RC5', '1301750', 'Tìm kiếm theo người nhận'],
  ['Dashboard', 'RC5', '1301810', 'Thống kê tiến độ xử lý'],
  ['QLTruyenThong', 'RC5', '1301853', 'Lưu lịch sử biên tập'],
].map(([module, release, id, title]) => ({ module, release, id, title, key: [module, release, id].join('/') }));
const specs = {
  'spec.md': '# Luồng xuất bản\n\nNgười dùng có quyền biên tập có thể lưu bản nháp và gửi nội dung đi duyệt.\n\n## Tiêu chí nghiệm thu\n\n- AC-01. Lưu bản nháp khi đủ trường bắt buộc.\n- AC-02. Hiển thị nhóm duyệt hiện tại.\n- AC-03. Giữ bản nháp khi thao tác gửi thất bại.',
  'testcase.md': '# Testcase\n\n| ID | Kịch bản | Kết quả mong đợi |\n| --- | --- | --- |\n| TC-01 | Lưu bản nháp hợp lệ | Hiện thông báo thành công |\n| TC-02 | Bỏ trống tiêu đề | Hiện lỗi ngay tại trường |\n| TC-03 | Gửi nội dung đi duyệt | Trạng thái chuyển sang Đang duyệt |',
  'plan.md': '# Kế hoạch\n\n1. Rà soát nhóm quyền.\n2. Hoàn thiện quy tắc hiển thị.\n3. Chạy bộ testcase xuất bản.',
  'tasks.md': '# Công việc\n\n- [x] Bổ sung kiểm thử lưu nháp\n- [ ] Kiểm thử gửi lại sau lỗi',
  'research.md': '# Nghiên cứu\n\nĐối chiếu luồng biên tập và trạng thái sau khi gửi.',
  'implement.report.md': '# Báo cáo triển khai\n\nĐã đối chiếu tiêu chí nghiệm thu với các testcase. Còn một kịch bản gửi lại cần chạy.',
};
const makeId = () => crypto.randomUUID();
const initial = { id: 'demo-review', workspace: 'demo', ...initialFlow,
  steps: initialFlow.steps.map((step, index) => ({ ...step, id: 'demo-step-' + index })) };
const checks = { ...initial, id: 'demo-checks', workspace: 'demo-release', name: 'Kiểm thử hồi quy' };
const build = { ...initial, id: 'demo-build', workspace: 'demo-release', name: 'Chuẩn bị bàn giao RC4' };
const readers = { specs: '.specify/specs', testData: '.specify/tests/testdata', tfs: '' };
const demoSkills = ['review-spec', 'review-testcase', 'specify.plan', 'speckit.specify', 'speckit.plan', 'speckit.tasks', 'speckit.implement'];
const factory = { ...specKitFlow(demoSkills), id: 'demo-factory', workspace: 'demo' };
factory.steps = factory.steps.map((step, index) => ({ ...step, id: 'demo-factory-' + index }));
const testGroups = ['2026-12-04T17-02-55', '2026-12-04T16-50-51'];
const now = Date.now();
const testedPrompt = 'Đối chiếu lại {{testcasePath}} theo tiêu chí AC-02 và giữ bản nháp khi mất quyền.';
const savedReview = { ...initial, steps: initial.steps.map((step, index) => index === 1 ? { ...step, prompt: testedPrompt } : step) };
const reviewFlow = { ...qualityFlow, id: 'demo-qa', workspace: 'demo',
  steps: qualityFlow.steps.map((row, i) => ({ ...row, id: 'demo-qa-' + i })) };
const metrics = { passed: 2, failed: 2, skipped: 1, flaky: 0, total: 5 };
const reportFile = '.specify/specs/' + items[2].key + '/report/' + testGroups[0] + '/results.json';
const fixFlow = { id: 'demo-repair', workspace: 'demo', name: 'Auto Fix & Verify',
  steps: factory.steps.map((step, i) => i === 4 ? { ...step, gate: { ...repairFlow.steps[0].gate, minRate: 80 } } : step) };
const demoReports = new Map();
const exampleNotes = [
  ['publish', 'business', 'QLTruyenThong', 'Quyền duyệt bài và trạng thái bản nháp',
    'Khi người gửi mất quyền duyệt, giữ nguyên nội dung bản nháp và thông báo cho người dùng.\n\nChỉ chuyển sang “Đang duyệt” sau khi máy chủ xác nhận. Kiểm tra lại quyền trước mỗi lần gửi, kể cả khi màn hình đã mở từ trước.'],
  ['layout', 'architecture', '', 'Cấu trúc thư mục theo work item',
    'Mỗi work item có thư mục riêng theo module và phiên bản trong .specify/specs. Dữ liệu kiểm thử nằm ở .specify/tests/testdata theo cùng cấu trúc.'],
  ['trace', 'incident', 'QLTruyenThong', 'TC-04 · Nội dung bị xóa sau lỗi gửi',
    'Khi API trả về lỗi, biểu mẫu từng bị khởi tạo lại. So sánh nội dung trước và sau lần gửi thất bại, kể cả trường hợp gửi lại.'],
  ['checks', 'convention', '', 'Quy ước liên kết testcase với spec',
    'Mỗi testcase ghi rõ mã tiêu chí nghiệm thu tương ứng. Ghi cả dữ liệu đầu vào và kết quả mong đợi.'],
  ['filter', 'lesson', 'CongViec', 'Kiểm thử bộ lọc sau khi quay lại',
    'Kiểm tra cả bộ lọc, trang hiện tại và thứ tự sắp xếp khi người dùng trở lại danh sách từ trang chi tiết.'],
].map(([id, kind, module, title, body], i) => ({
  id, workspace: 'demo', version: i ? 1 : 2, archived: false, updated: now - (i + 1) * 7200000,
  ...(!i && { source: { runId: 'retry-publish', item: items[0].key, index: 1, step: 'Đối chiếu testcase' } }),
  versions: [...(!i ? [{ title, body: 'Giữ nội dung khi gửi duyệt bị lỗi.', kind, module, revision: 1, at: now - 86400000 }] : []),
    { title, body, kind, module, revision: i ? 1 : 2, at: now - (i + 1) * 7200000 }],
}));
savedReview.steps[1].memory = [{ id: 'publish', revision: 1 }];
let data = {
  memories: exampleNotes, memoryVersion: 0, automations: [], automationEvents: [], automationVersion: 0,
  presets: [],
  active: 'demo', workspaces: [
    { id: 'demo', name: 'MISA.TaskGov.AI', root: 'D:\\SourceCode\\MISA.TaskGov.AI', ...readers },
    { id: 'demo-release', name: 'MISA.TaskGov.AI.Release', root: 'D:\\SourceCode\\MISA.TaskGov.AI.Release', ...readers },
  ],
  flows: [savedReview, factory, reviewFlow, fixFlow, checks, build],
  stepHistory: [{
    id: 'demo-prompt-saved', workspace: 'demo', flowId: initial.id, stepId: initial.steps[1].id, field: 'prompt',
    before: initial.steps[1].prompt, after: testedPrompt, at: now - 900_000,
    origin: { kind: 'retry', runId: 'retry-publish', item: items[0].key, at: now - 1_200_000 },
  }],
  jobs: [
    { id: 'release-review', workspace: 'demo-release', item: items[3].key, flow: build, enabled: true,
      nextAt: now + 3_600_000, frequency: 'once', zone: 'Asia/Ho_Chi_Minh' },
    { id: 'daily-review', workspace: 'demo', item: items[4].key, flow: initial, enabled: true,
      nextAt: now + 10_800_000, frequency: 'daily', zone: 'Asia/Ho_Chi_Minh' },
  ],
  runs: [
    { id: 'demo-gate', workspace: 'demo', item: items[2].key, flow: reviewFlow, status: 'waiting',
      createdAt: now - 180000, start: now - 180000, source: 'manual', steps: [
        { name: 'Kiểm thử', status: 'waiting', start: now - 180000, end: now - 35000,
          result: 'TC-02 chưa chuyển sang Đang duyệt. TC-04 bị mất nội dung khi gửi lại. Cần kiểm tra trước khi bàn giao.',
          gate: evaluateGate(reviewFlow.steps[0].gate, { metrics, tokens: 12840, reportFile }, 'demo-review-qa') },
      ] },
    { id: 'queued-review', workspace: 'demo', item: items[1].key, flow: initial, status: 'queued',
      createdAt: now - 120_000, source: 'manual', steps: [] },
    { id: 'current-review', workspace: 'demo', item: items[0].key, flow: factory, status: 'running',
      createdAt: now - 300_000, start: now - 300_000, source: 'manual', steps: [
        { ...factory.steps[0], tokens: 8400, status: 'passed', result: 'Đã xác định ba tiêu chí nghiệm thu cho luồng xuất bản.' },
        { ...factory.steps[1], tokens: 12840, status: 'passed', result: 'Đã lập kế hoạch xử lý quyền biên tập và lưu bản nháp.' },
        { ...factory.steps[2], tokens: 6320, status: 'passed', result: 'Đã chia thành 5 nhiệm vụ, gồm 2 nhiệm vụ kiểm thử.' },
        { ...factory.steps[3], sessionId: '8f2c9a41-demo', start: now - 54000, status: 'running' },
      ] },
    { id: 'retry-publish', workspace: 'demo', item: items[0].key, flow: initial, status: 'passed',
      createdAt: now - 1_200_000, end: now - 1_050_000, source: 'manual',
      retry: { of: 'failed-publish', mode: 'step', from: 1, override: {
        index: 1, prompt: testedPrompt, skill: 'specify.plan',
      } },
      steps: [
        { ...initial.steps[0], status: 'passed', result: 'Đã rà soát ba tiêu chí nghiệm thu.', reused: true },
        { ...initial.steps[1], skill: 'specify.plan', status: 'passed', result: 'TC-03 đạt. Khi mất quyền, yêu cầu gửi bị từ chối và nội dung vẫn ở bản nháp.' },
        { ...initial.steps[2], status: 'passed', result: 'Đã tổng hợp kết quả kiểm thử và cập nhật hồ sơ bàn giao.' },
      ] },
    { id: 'failed-publish', workspace: 'demo', item: items[0].key, flow: initial, status: 'failed',
      createdAt: now - 1_500_000, end: now - 1_380_000, source: 'manual', steps: [
        { ...initial.steps[0], status: 'passed', result: 'Đã rà soát ba tiêu chí nghiệm thu.' },
        { ...initial.steps[1], status: 'failed', result: 'TC-03 lỗi. Sau khi quyền bị thu hồi, bản nháp vẫn chuyển sang Đang duyệt.' },
      ] },
    { id: 'failed-checks', workspace: 'demo-release', item: items[0].key, flow: checks, status: 'failed',
      createdAt: now - 3_000_000, end: now - 2_520_000, source: 'manual', steps: [
        { ...checks.steps[0], status: 'passed', result: 'Đã rà soát spec.' },
        { ...checks.steps[1], status: 'failed', result: 'TC-03 không chuyển sang trạng thái Đang duyệt.' },
      ] },
  ],
};
const checkoutItems = () => data.active === 'demo-release' ? [items[3], items[0], items[2]] : items;

function state(item) {
  syncEvents(data);
  const automationSummaryRows = automationSummary({ ...data, workspaces: Object.fromEntries(data.workspaces.map((w) => [w.id, w])) });
  return structuredClone({ automationSummary: automationSummaryRows, automationVersion: data.automationVersion, memoryVersion: data.memoryVersion, releaseRuns: releaseRuns(data.runs, data.active), presets: visiblePresets(data), active: data.active, workspaces: data.workspaces,
    flows: data.flows.filter((row) => row.workspace === data.active),
    jobs: data.jobs.filter((row) => row.workspace === data.active),
    runs: data.runs.filter((row) => row.workspace === data.active && (!item || row.item === item)),
    otherSchedules: data.jobs.filter((row) => row.workspace !== data.active && row.enabled).length,
    historyVersion: data.stepHistory[0]?.id || '',
    overview: checkoutOverview(data.runs, data.jobs) });
}

const demoAgents = ['code-reviewer', 'qa-analyst'];
function demoRetry(payload) {
  const issue = checkoutOverview(data.runs, []).issues.find(({ id }) => id === payload.runId);
  if (!issue || issue.retryPending) throw new Error('Luồng đã có lần chạy mới.');
  const original = data.runs.find(({ id }) => id === issue.id);
  const index = issue.retryStep?.index;
  const from = payload.mode === 'step' ? index : 0;
  const override = retryOverride(original.flow.steps[index], index, payload.edit);
  return { ...original, retry: { of: issue.id, mode: payload.mode, from, ...(override && { override }) } };
}

function demoCheck(task, schedule = false, from = task.retry?.from ?? 0, single = false) {
  const checkout = data.workspaces.find((row) => row.id === task.workspace);
  const steps = task.flow.steps.map((_, i) => stepForRun(task, i));
  const paths = { spec: checkout.specs + '/' + task.item + '/spec.md', testcase: checkout.specs + '/' + task.item + '/testcase.md',
    testData: checkout.testData + '/' + task.item + '.json', playwright: '.specify/tests/playwright.config.ts' };
  const checks = [
    occupancy(data.runs, task, schedule),
    { key: 'folder', label: 'Thư mục work item', status: 'pass', detail: checkout.specs + '/' + task.item },
    { key: 'reports', label: 'Thư mục báo cáo', status: 'pass', detail: 'report/ · Có quyền ghi' },
    { key: 'cli', label: 'Claude Code CLI', status: 'pass', detail: 'Kết nối mô phỏng' },
  ];
  for (const rule of checksFor(steps, from, single, data.memories.filter((n) => n.workspace === task.workspace), task.item)) {
    if (rule.key === 'autoFix' || rule.key === 'memory') checks.push(rule);
    else if (rule.key === 'skill' || rule.key === 'agent') {
      const found = (rule.key === 'skill' ? demoSkills : demoAgents).includes(rule.name);
      checks.push(checkResult(rule, found, found ? 'Đã tìm thấy trong dự án mẫu.' : 'Không có trong danh mục mẫu.',
        'Chọn tên có sẵn hoặc đổi mức kiểm tra của bước.'));
    } else {
      const found = !(rule.key === 'testcase' && task.item === items[8].key) && !(rule.key === 'playwright' && task.workspace === 'demo-release');
      checks.push(checkResult(rule, found, paths[rule.key], rule.key === 'testcase' ? 'Bổ sung testcase.md.' : 'Bổ sung cấu hình Playwright của checkout.'));
    }
  }
  return preflightReport(task, checkout.name, checks, Date.now(), from);
}

function simulate(record, previous = [], retry) {
  const run = { ...record, retry, status: 'running', createdAt: Date.now(), start: Date.now(), source: 'manual', steps: previous };
  data.runs.unshift(run);
  advance(run);
  return { id: run.id };
}

function advance(run, index = run.steps.length) {
  if (index == null || index >= run.flow.steps.length) {
    run.end = Date.now();
    run.status = run.steps.some((row) => row.status === 'failed') ? 'failed' : 'passed';
    finishTriggers(data, run, Date.now(), makeId, demoEnqueue);
    data.automationVersion++;
    return;
  }
  run.status = 'running';
  const step = stepForRun(run, index);
  const current = { name: step.name, skill: step.skill, history: step.history, status: 'running', start: Date.now() };
  const check = demoCheck(run, false, index, Boolean(run.preflight));
  if (!run.preflight) run.preflight = check;
  else current.preflight = check;
  run.steps.push(current);
  if (check.blocked) {
    run.error = blockReason(check);
    run.status = 'failed';
    run.end = Date.now();
    Object.assign(current, { status: 'failed', result: run.error, preflight: check, end: run.end });
    return;
  }
  const resolved = resolveMemory(data.memories.filter((n) => n.workspace === run.workspace), step, run.item);
  if (resolved.entries.length) current.memory = resolved.entries;
  setTimeout(() => {
    if (run.status !== 'running') return;
    Object.assign(current, { status: 'passed', tokens: 12840, result: 'Kết quả mẫu của bước ' + step.name + '.', end: Date.now() });
    if (step.gate) {
      current.gate = evaluateGate(step.gate, { metrics: step.gate.report ? metrics : undefined, tokens: 12840 }, makeId());
      if (needsFix(step.gate, current.gate)) {
        beginDemoFix(run, current, step);
        return;
      }
      current.status = current.gate.status;
      if (current.status === 'waiting') { run.status = 'waiting'; return; }
    }
    const { target, skipped } = routeAfter(run.flow.steps, run.steps.length - 1, current.status);
    run.steps.push(...skipped);
    advance(run, target);
  }, 2100);
}

function artifacts(key) {
  const folder = '.specify/specs/' + key;
  const item = checkoutItems().find((row) => row.key === key);
  const documents = ['spec.md', 'testcase.md', 'plan.md', 'tasks.md', 'research.md'].map((name) => ({
    name, path: folder + '/' + name, kind: name === 'spec.md' ? 'spec' : name === 'testcase.md' ? 'testcase' : name === 'research.md' ? 'document' : 'plan',
  }));
  if (key === items[8].key) return { documents: documents.filter((d) => d.kind !== 'testcase'), reports: [] };
  documents.push({ name: item.id + '.json', path: '.specify/tests/testdata/' + key + '.json', kind: 'data' });
  return { documents, reports: [
    ...[...demoReports.values()].filter((row) => row.workspace === data.active && row.item === key).reverse().map((row) => row.file),
    ...testGroups.map((group) => ({ name: 'results.json', kind: 'report', group, path: folder + '/report/' + group + '/results.json' })),
    { name: 'implement.report.md', kind: 'report', path: folder + '/report/implement.report.md' },
  ] };
}

function demoTestCases({ item, report }) {
  const entry = artifacts(item).reports.find(({ path, group }) => path === report && group);
  if (!entry) throw new Error('Không tìm thấy báo cáo JSON của work item này.');
  if (demoReports.has(report)) return demoReports.get(report).cases;
  const newer = entry.group === testGroups[0];
  const specs = [
    ['TC-01 · Lưu bản nháp', 'unexpected', 'expected', 'Bản nháp chưa xuất hiện trong danh sách.'],
    ['TC-02 · Gửi duyệt khi đủ quyền', 'expected', 'unexpected', 'Mong đợi “Đang duyệt”, nhận được “Bản nháp”.'],
    ['TC-03 · Gửi khi tài khoản mất quyền', 'expected', 'skipped', ''],
    ['TC-04 · Giữ nội dung khi gửi lỗi', 'unexpected', 'unexpected', 'Trường nội dung bị xóa sau khi gửi lại.'],
    ['TC-05 · Đổi nhóm duyệt', 'expected', null, ''],
    ['TC-06 · Hiện số phiên bản', 'expected', 'expected', ''],
  ].flatMap(([title, before, after, error]) => {
    const passed = [items[3], items[4], items[9]].some((row) => row.key === item);
    const status = newer ? passed ? 'expected' : after : before;
    return status ? [{ title, file: 'publishing.spec.ts', tests: [{ projectName: 'chromium', status,
      results: status === 'unexpected' ? [{ error: { message: error },
        attachments: [{ name: 'trace', path: 'test-results/publishing/trace.zip' }] }] : [] }] }] : [];
  });
  return readPlaywrightCases({ suites: [{ title: 'Xuất bản', specs }] });
}

function demoReport(run, name, cases) {
  const group = 'orbit-' + run.id.slice(0, 10);
  run.reportPath = '.specify/specs/' + run.item + '/report/' + group;
  const path = run.reportPath + '/' + name;
  demoReports.set(path, { workspace: run.workspace, item: run.item, cases, file: { name, group, path, kind: 'report' } });
  return path;
}

function beginDemoFix(run, record, step) {
  const path = '.specify/specs/' + run.item + '/report/' + testGroups[0] + '/results.json';
  const initialFile = demoReport(run, step.gate.report, demoTestCases({ item: run.item, report: path }));
  record.gate.reportFile = initialFile;
  record.gate.repair = { rounds: [], tokens: 0, elapsed: 0, baseline: metrics, initialFile, initialTokens: record.tokens };
  nextDemoRound(run, record, step);
}

function nextDemoRound(run, record, step) {
  const { gate } = record;
  const { repair } = gate;
  const config = step.gate.autoFix;
  const number = repair.rounds.length + 1;
  if (needsFix(step.gate, gate) && number <= config.rounds) {
    if (config.approval && !repair.authorization) {
      record.gate = fixReview(gate, makeId());
      record.status = run.status = 'waiting';
      return;
    }
    const round = { number, before: gate.metrics, beforeFile: gate.reportFile, decision: repair.authorization, phases: [] };
    delete repair.authorization;
    repair.rounds.push(round);
    record.status = run.status = gate.status = 'running';
    delete record.end;
    const simulatePhase = (i) => {
      const key = Object.keys(phases)[i];
      const phase = { key, skill: config[key], start: Date.now(), status: 'running' };
      round.phases.push(phase);
      setTimeout(() => {
        if (run.status !== 'running') return;
        const tokens = [2150, 3680, 1320][i];
        Object.assign(phase, { status: 'passed', end: Date.now(), tokens, result: [
          'Đã đối chiếu điều kiện gửi duyệt và cách lưu nội dung khi có lỗi.',
          'Đã sửa xử lý trạng thái bài viết và khôi phục dữ liệu bản nháp.',
          'Đã chạy lại Playwright trên dữ liệu mô phỏng.',
        ][i] });
        record.tokens += tokens;
        gate.tokens = record.tokens;
        repair.tokens += tokens;
        repair.elapsed += phase.end - phase.start;
        if (repair.tokens > config.tokens || (step.gate.maxTokens != null && record.tokens > step.gate.maxTokens)) {
          repair.stop = 'Vượt ngân sách token.';
          record.gate = { ...gate, status: 'failed', invalid: true, reasons: [repair.stop] };
        } else if (i < 2) return simulatePhase(i + 1);
        else {
          const before = demoReports.get(round.beforeFile).cases;
          const after = before.map((row) => row.status === 'failed' ?
            { ...row, status: 'passed', errors: [], traces: [] } : row);
          const reportFile = demoReport(run, 'orbit-fix-' + number + '-demo.json', after);
          const next = { ...metrics, passed: 4, failed: 0 };
          Object.assign(round, { after: next, reportFile, ...fixDelta(before, after) });
          record.gate = { ...evaluateGate(step.gate, { metrics: next, reportFile, tokens: record.tokens }, makeId()), repair };
          record.result = 'Đã sửa TC-02 và TC-04. Còn một ca bỏ qua.';
        }
        record.end = Date.now();
        nextDemoRound(run, record, step);
      }, 2300);
    };
    simulatePhase(0);
    return;
  }
  record.status = gate.status;
  if (record.status === 'waiting') { run.status = 'waiting'; return; }
  const { target, skipped } = routeAfter(run.flow.steps, run.steps.length - 1, record.status);
  run.steps.push(...skipped);
  advance(run, target);
}

const fixExample = { id: 'demo-fix', workspace: 'demo', item: items[6].key, flow: fixFlow, status: 'waiting',
  createdAt: now - 150000, start: now - 150000, source: 'manual', steps: fixFlow.steps.slice(0, 4).map((step, index) =>
    ({ ...step, status: 'passed', start: now - 150000 + index * 30000, end: now - 120000 + index * 30000, tokens: 3200 })) };
const fixStep = { name: 'Kiểm thử', start: now - 30000, end: now - 10000, tokens: 12840,
  result: 'TC-02 chưa chuyển sang Đang duyệt. TC-04 mất nội dung khi gửi lại.',
  gate: evaluateGate(fixFlow.steps[4].gate, { metrics, tokens: 12840 }, 'demo-fix') };
fixExample.steps.push(fixStep);
fixExample.preflight = demoCheck(fixExample);
data.runs.unshift(fixExample);
beginDemoFix(fixExample, fixStep, fixFlow.steps[4]);

const liveExample = data.runs.find((run) => run.id === 'current-review');
liveExample.preflight = { ...demoCheck(liveExample), at: liveExample.start };
liveExample.steps[3].preflight = { ...demoCheck(liveExample, false, 3, true), at: liveExample.steps[3].start };

function releaseFile(key) {
  const { documents, reports } = artifacts(key);
  const run = releaseRuns(data.runs, data.active).find((r) => r.item === key);
  const report = run ? run.reportFile : reports.find((file) => file.name === 'results.json')?.path;
  return { key, report, spec: now, testcase: documents.some((d) => d.kind === 'testcase') ? now : null,
    code: reports.find((f) => f.name === 'implement.report.md')?.path, testedAt: report && now - 60000,
    summary: report && { ...summarizeCases(demoTestCases({ item: key, report })), detailed: true } };
}

let preview;
function demoBatch({ token, items }) {
  if (preview?.token !== token || preview.flow.workspace !== data.active) throw new Error('Kiểm tra lại trước khi chạy.');
  const flow = preview.flow;
  preview = null;
  const queue = items.map((item) => ({ item, id: makeId(), workspace: data.active, flow, status: 'queued',
    source: 'manual', createdAt: Date.now(), steps: [] }));
  data.runs.unshift(...queue);
  function next() {
    const run = queue.shift();
    if (!run) return;
    if (run.status === 'queued') advance(run);
    const timer = setInterval(() => {
      if (run.status !== 'running') { clearInterval(timer); next(); }
    }, 300);
  }
  const result = queue.map(({ item, id }) => ({ item, id }));
  next();
  return result;
}

function demoEnqueue(task) {
  const result = simulate({ ...task, id: makeId() });
  data.runs.find((r) => r.id === result.id).source = 'automation';
  return result.id;
}

function demoAutomation(action, payload) {
  if (payload.workspace !== data.active) throw new Error('Checkout đã thay đổi.');
  syncEvents(data);
  if (action === 'automationBoard') return structuredClone(automationBoard(data, data.active));
  const event = data.automationEvents.find((e) => e.workspace === data.active && e.id === payload.eventId && e.status === 'pending');
  const rule = data.automations.find((r) => r.workspace === data.active && r.id === (event?.ruleId || payload.id));
  const flows = data.flows.filter((f) => f.workspace === data.active);
  if (action === 'preflight' && rule) return demoCheck({ workspace: data.active, flow: rule.flow, item: event?.item || payload.item });
  data.automationVersion++;
  if (action === 'saveAutomation') {
    const fields = normalizeRule(payload, flows);
    const saved = { ...fields, workspace: data.active, id: rule?.id || makeId(), revision: makeId(), updated: Date.now(),
      enabled: false, flow: structuredClone(flows.find((f) => f.id === fields.flowId)) };
    if (rule) invalidate(data, rule, 'Quy tắc đã thay đổi.');
    data.automations = [saved, ...data.automations.filter((r) => r !== rule)];
    return { id: saved.id };
  }
  if (action === 'scanAutomation') return true;
  if (!rule) throw new Error('Không tìm thấy quy tắc.');
  if (action === 'setAutomation') {
    invalidate(data, rule, 'Quy tắc đã tạm dừng hoặc bị xóa.');
    if (payload.action === 'delete') data.automations = data.automations.filter((r) => r !== rule);
    else Object.assign(rule, { enabled: payload.action === 'enable', revision: makeId(), lastScan: Date.now() });
  } else if (action === 'simulateAutomation') {
    detect(data, rule, { item: payload.item, detail: triggers[rule.trigger] + ' · Sự kiện mẫu' }, Date.now(), makeId, demoEnqueue);
  } else if (action === 'decideAutomation' && event) {
    if (payload.approved) dispatch(data, rule, event, Date.now(), demoEnqueue);
    else Object.assign(event, { status: 'rejected', reason: 'Bạn đã từ chối.' });
  }
  return true;
}

data.automations = [
  ['spec', 'Rà soát khi đổi đặc tả', savedReview, 'review', 'QLTruyenThong'],
  ['created', 'Khởi tạo hồ sơ công việc', factory, 'review', ''],
  ['tests', 'Phân tích lỗi hồi quy', fixFlow, 'review', ''],
  ['completed', 'Kiểm thử sau triển khai', reviewFlow, 'auto', 'CongViec'],
].map(([trigger, name, flow, mode, module], i) => ({
  ...ruleDefaults, workspace: 'demo', name, flow, flowId: flow.id, module, release: 'RC5', mode, trigger,
  id: 'auto-' + i, revision: 'rev-' + i, enabled: i !== 3, updated: now - 3000000, lastScan: now - 6000,
  ...(i === 3 && { sourceId: factory.id, sourceName: factory.name }),
}));
for (const [index, item, detail] of [[1, 1, 'Đã phát hiện thư mục mới'], [2, 5, '2 ca lỗi · results.json'], [0, 9, 'Nội dung spec.md đã thay đổi']]) {
  detect(data, data.automations[index], { item: items[item].key, detail }, now - (index + 1) * 90000, makeId, demoEnqueue);
}

// Capture examples before the interactive demo can change its active checkout or runs.
const files = artifacts(items[0].key);
export const tourExample = {
  ...state(), items, automation: automationBoard(data, 'demo'), memories: structuredClone(exampleNotes), releaseFiles: items.map((r) => releaseFile(r.key)), skills: demoSkills, files,
  cases: files.reports.filter((file) => file.group).map(({ path }) => demoTestCases({ item: items[0].key, report: path })),
};

export async function demoSdlc(action, payload) {
  if (action === 'state') return state(payload);
  if (action === 'automationBoard' || action.endsWith('Automation')) return demoAutomation(action, payload);
  if (action === 'preflight' && payload.automation) return demoAutomation(action, payload.automation);
  if (['memories','saveMemory','archiveMemory'].includes(action)) {
    if (payload.workspace !== data.active) throw new Error('Checkout đã thay đổi.');
    const notes = data.memories.filter((n) => n.workspace === data.active);
    if (action === 'memories') return structuredClone(notes);
    const note = changeMemory(notes, data.runs, action, payload, makeId, Date.now());
    data.memories = [note, ...data.memories.filter((n) => n.id !== note.id)];
    data.memoryVersion++;
    return { id: note.id };
  }
  if (['savePreset', 'pinPreset', 'removePreset'].includes(action)) return editPreset(data, action, payload, makeId);
  if (action === 'select') { data.active = payload; return state(); }
  if (action === 'release') return payload.items.map(releaseFile);
  if (action === 'previewBatch') {
    const flow = data.flows.find((f) => f.id === payload.flowId && f.workspace === data.active);
    const reports = payload.items.map((item) => {
      const report = demoCheck({ item, flow, workspace: data.active });
      if (data.runs.some((r) => r.workspace === data.active && r.item === item && busyItem(r))) report.blocked = true;
      return report;
    });
    preview = { flow, reports, token: makeId() };
    return preview;
  }
  if (action === 'runBatch') return demoBatch(payload);
  if (action === 'items') return checkoutItems();
  if (action === 'artifacts') return artifacts(payload);
  if (action === 'testSummary') return { ...summarizeCases(demoTestCases(payload)), detailed: true };
  if (action === 'testReport') return demoTestCases(payload).map(({ traces, ...entry }) => ({ ...entry, hasTrace: traces.length > 0 }));
  if (action === 'testTraces') {
    const entry = demoTestCases(payload).find(({ id }) => id === payload.caseId);
    return entry?.traces.map(({ attempt }, index) => ({ index, attempt, name: 'trace.zip' })) || [];
  }
  if (action === 'agents') return demoAgents;
  if (action === 'preflight') {
    const task = payload.runId ? demoRetry(payload) : payload.jobId ? data.jobs.find((row) => row.id === payload.jobId) :
      { workspace: data.active, item: payload.item, flow: normalizeFlow(payload.flow) };
    if (!task) throw new Error('Không tìm thấy lịch đã chọn.');
    return demoCheck(task, Boolean(payload.schedule || payload.jobId));
  }
  if (action === 'skills') return demoSkills;
  if (action === 'retryOptions') {
    const issue = checkoutOverview(data.runs, []).issues.find(({ id }) => id === payload);
    if (!issue?.retryStep) return { error: 'Không tìm thấy bước lỗi để sửa.' };
    const original = data.runs.find(({ id }) => id === issue.id);
    const { prompt, skill } = original.flow.steps[issue.retryStep.index];
    return { prompt, skill, skills: demoSkills };
  }
  if (action === 'read') {
    const listing = artifacts(payload.item);
    const file = [...listing.documents, ...listing.reports].find((row) => row.path === payload.path);
    if (!file) throw new Error('Không tìm thấy tệp của work item này.');
    const cases = file.kind === 'report' && file.name.endsWith('.json') ? demoTestCases({ ...payload, report: file.path }) : null;
    const results = cases && { metrics: summarizeCases(cases).metrics,
      failures: cases.filter((row) => row.status === 'failed').map((row) => ({ name: row.title, detail: row.errors[0] })) };
    return { ...file, text: specs[file.name] || JSON.stringify(results?.metrics || { workItem: payload.item.split('/').at(-1), dataset: 'publish-fixture' }, null, 2), results };
  }
  if (action === 'save') {
    const old = data.flows.find((row) => row.id === payload.id && row.workspace === data.active);
    const normalized = normalizeFlow(payload);
    const flow = { ...normalized, workspace: data.active, id: payload.id || makeId(),
      steps: normalized.steps.map((step, i) => ({ ...step, id: payload.steps[i].id || makeId() })) };
    recordEditorChanges(data, old, flow, makeId, Date.now());
    data.flows = old ? data.flows.map((row) => row === old ? flow : row) : [...data.flows, flow];
    return flow;
  }
  if (action === 'promoteRetry') {
    const run = data.runs.find((row) => row.id === payload.runId && row.workspace === data.active);
    const index = data.flows.findIndex((row) => row.id === run?.flow.id && row.workspace === run?.workspace);
    const previous = data.flows[index];
    const updated = promoteRetryInput(run, previous, payload.field, payload.expected);
    const origin = { kind: 'retry', runId: run.id, item: run.item, at: run.createdAt };
    recordStepInput(data, updated.flow, updated.flow.steps[updated.index], payload.field, previous.steps[updated.index][payload.field] ?? '',
      origin, makeId(), Date.now());
    data.flows[index] = updated.flow;
    return updated;
  }
  if (action === 'stepHistory') return structuredClone(stepInputHistory(data, payload));
  if (action === 'restoreStep') return restoreStepInput(data, payload, makeId(), Date.now());
  if (action === 'retry') {
    const { workspace, item, flow, steps, retry } = demoRetry(payload);
    return simulate({ id: crypto.randomUUID(), workspace, item, flow },
      steps.slice(0, retry.from).map((step) => step.status === 'skipped' ? step : { ...step, reused: true }), retry);
  }
  if (action === 'run' || action === 'schedule') {
    const flow = data.flows.find((row) => row.id === payload.flowId);
    const record = { id: crypto.randomUUID(), workspace: data.active, item: payload.item, flow };
    if (action === 'schedule') {
      data.jobs.unshift({ ...record, enabled: true, nextAt: payload.schedule.at, frequency: payload.schedule.frequency, zone: payload.schedule.zone });
    } else return simulate(record);
    return { id: record.id };
  }
  if (action === 'removeSchedule') data.jobs = data.jobs.filter((entry) => entry.id !== payload);
  if (action === 'decide') {
    const run = data.runs.find((row) => row.id === payload.runId && row.workspace === data.active);
    decideGate(run, payload, Date.now());
    if (run.steps[run.continueAt]?.gate?.repair?.authorization) {
      nextDemoRound(run, run.steps[run.continueAt], run.flow.steps[run.continueAt]);
    } else advance(run, run.continueAt);
    return true;
  }
  if (action === 'stop') {
    const run = data.runs.find((entry) => entry.id === payload);
    run.status = 'stopped';
    run.end = Date.now();
    for (const step of run.steps) if (['running', 'waiting'].includes(step.status)) step.status = 'stopped';
  }
  return state();
}
