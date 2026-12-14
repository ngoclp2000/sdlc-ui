// Read-only fixtures for the opt-in guided tours. The workspace uses the desktop bridge.
import { automationBoard, automationSummary, detect, ruleDefaults, syncEvents } from '../server/automation-model.mjs';
import { releaseRuns } from '../server/release-model.mjs';
import { fixReview } from '../server/auto-fix.mjs';
import { checkResult, checksFor, occupancy, preflightReport } from '../server/preflight.mjs';
import { evaluateGate } from '../server/quality-gate.mjs';
import { visiblePresets } from '../server/factory-presets.mjs';
import { checkoutOverview, defaultStep, stepForRun } from '../server/sdlc-model.mjs';
import { readPlaywrightCases, summarizeCases } from '../server/sdlc-test-results.mjs';
import { qualityFlow, repairFlow, specKitFlow } from './factory-model.js';

const initialFlow = {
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
const data = {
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
  record.gate = fixReview(record.gate, makeId());
}

const fixExample = { id: 'demo-fix', workspace: 'demo', item: items[6].key, flow: fixFlow, status: 'waiting',
  createdAt: now - 150000, start: now - 150000, source: 'manual', steps: fixFlow.steps.slice(0, 4).map((step, index) =>
    ({ ...step, status: 'passed', start: now - 150000 + index * 30000, end: now - 120000 + index * 30000, tokens: 3200 })) };
const fixStep = { name: 'Kiểm thử', status: 'waiting', start: now - 30000, end: now - 10000, tokens: 12840,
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
  detect(data, data.automations[index], { item: items[item].key, detail }, now - (index + 1) * 90000, makeId);
}

const files = artifacts(items[0].key);
export const tourExample = {
  ...state(), items, automation: automationBoard(data, 'demo'), memories: structuredClone(exampleNotes), releaseFiles: items.map((r) => releaseFile(r.key)), skills: demoSkills, files,
  cases: files.reports.filter((file) => file.group).map(({ path }) => demoTestCases({ item: items[0].key, report: path })),
};
