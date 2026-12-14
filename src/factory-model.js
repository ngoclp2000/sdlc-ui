import { defaultFix, phases } from '../server/auto-fix.mjs';
import { defaultGate } from '../server/quality-gate.mjs';
import { defaultStep, runLabels, stepForRun } from '../server/sdlc-model.mjs';

export const stations = {
  specify: ['Đặc tả', 'Đọc {{specPath}} của #{{workItem}}, làm rõ yêu cầu, phạm vi và tiêu chí nghiệm thu. Ghi lại những điểm cần xác nhận.'],
  clarify: ['Làm rõ', 'Rà soát {{specPath}}, liệt kê điểm mơ hồ và câu hỏi cần xác nhận trước khi lập kế hoạch.'],
  plan: ['Lập kế hoạch', 'Lập kế hoạch kỹ thuật cho {{specPath}}. Chỉ rõ thay đổi, ràng buộc và cách kiểm thử.'],
  tasks: ['Chia việc', 'Từ spec và kế hoạch của #{{workItem}}, chia công việc thành các nhiệm vụ có thứ tự, phụ thuộc và tiêu chí hoàn thành.'],
  analyze: ['Phân tích', 'Đối chiếu spec, kế hoạch và danh sách nhiệm vụ của #{{workItem}}. Báo cáo phần thiếu hoặc mâu thuẫn.'],
  implement: ['Triển khai', 'Triển khai các nhiệm vụ đã lập kế hoạch cho #{{workItem}} theo {{specPath}}. Tóm tắt thay đổi và các kiểm tra đã chạy.'],
  test: ['Kiểm thử', 'Đối chiếu {{testcasePath}} với {{specPath}}, dùng dữ liệu {{testDataPath}} nếu có. Chạy các kiểm thử phù hợp và báo cáo ca đạt, lỗi hoặc chưa chạy.'],
  report: ['Bàn giao', 'Đọc báo cáo trong {{reportDir}}. Tổng hợp thay đổi, kết quả kiểm thử và việc còn lại cho #{{workItem}}.'],
  custom: ['Tùy chỉnh', ''],
};

const standard = ['specify', 'plan', 'tasks', 'implement', 'test', 'report'];

function specKitSkill(type, skills) {
  const names = ['speckit.' + type, 'speckit-' + type];
  const direct = names.find((name) => skills.includes(name));
  if (direct) return direct;
  // Never choose arbitrarily between plugins exporting the same station.
  const candidates = skills.filter((name) => name === 'speckit:' + type || name === 'spec-kit:' + type ||
    names.some((suffix) => name.endsWith(':' + suffix)));
  return candidates.length === 1 ? candidates[0] : '';
}

export function makeStation(type, skills, steps = []) {
  const [name, prompt] = stations[type];
  const skill = ['test', 'report', 'custom'].includes(type) ? '' : specKitSkill(type, skills);
  const used = new Set(steps.map(({ output }) => output?.toLowerCase()));
  let output = type === 'custom' ? '' : type + '.report.md';
  for (let n = 2; output && used.has(output); n++) output = type + '-' + n + '.report.md';
  return { ...defaultStep, name, skill, prompt, output, history: steps.length && !['test', 'report'].includes(type) ? 'keep' : 'new' };
}

export function specKitFlow(skills) {
  const steps = [];
  for (const type of standard) steps.push(makeStation(type, skills, steps));
  return { name: 'Spec Kit · SDLC', steps };
}

export const inProgress = (run) => ['queued', 'running', 'waiting'].includes(run?.status);

export function productionLine(run) {
  const live = inProgress(run);
  const line = run.flow.steps.map((_, index) => {
    const record = run.steps[index];
    const status = record?.status || (live ? 'pending' : 'skipped');
    const last = record?.gate?.repair?.rounds.at(-1);
    const phase = last?.phases.at(-1);
    const label = record?.gate?.fixPending && status === 'waiting' ? 'Chờ duyệt sửa' :
      status === 'running' && phase ? phases[phase.key] + ' · ' + last.number : record?.reused ? 'Dùng lại' : runLabels[status] || (live ? 'Đang chờ' : 'Không chạy');
    return { step: stepForRun(run, index), record, status, label };
  });
  const current = line.findIndex(({ status }) => status === 'running' || status === 'waiting');
  const failed = line.findIndex(({ status }) => ['failed', 'interrupted'].includes(status));
  const frontier = live ? run.steps.length : run.steps.length - 1;
  let position = Math.max(0, Math.min(line.length - 1, frontier));
  if (current >= 0) position = current;
  else if (!live && failed >= 0) position = failed;
  return { line, position, completed: line.filter(({ status }) => status === 'passed').length };
}

export const dailyPresets = [
  {
    kind: 'agent', name: 'Reviewer', description: 'Rà soát thay đổi trước khi check-in TFS.',
    steps: [{ ...defaultStep, name: 'Review code', output: 'review.md',
      role: 'Bạn là người review code. Chỉ đọc, ưu tiên lỗi có thể tái hiện và dẫn nguồn tệp, dòng nếu có.',
      prompt: 'Đối chiếu thay đổi của #{{workItem}} với {{specPath}}. Nêu rủi ro hồi quy, testcase còn thiếu và câu hỏi cho tác giả.' }],
  },
  {
    kind: 'agent', name: 'QA Analyst', description: 'Tìm khoảng trống giữa tiêu chí nghiệm thu và testcase.',
    steps: [{ ...makeStation('test', []), name: 'Đối chiếu testcase', role: 'Bạn là QA phân tích yêu cầu. Không thay đổi source hoặc test data.',
      prompt: 'Lập bảng đối chiếu từng tiêu chí trong {{specPath}} với {{testcasePath}}. Đề xuất ca biên và ca lỗi chưa được bao phủ.' }],
  },
  {
    kind: 'agent', name: 'Thư ký bàn giao', description: 'Tổng hợp báo cáo và việc cần làm tiếp.',
    steps: [{ ...makeStation('report', []), role: 'Tóm tắt bằng tiếng Việt, nêu rõ đâu là dữ kiện đã kiểm chứng. Không tự cập nhật TFS.' }],
  },
];

dailyPresets.push({
  kind: 'bundle', name: 'Rà soát trước check-in', description: 'Review → kiểm thử → bàn giao. Chuyển sang phân tích khi trạm kiểm thử gặp lỗi.',
  steps: [
    { ...dailyPresets[0].steps[0], position: { x: 0, y: 80 } },
    { ...makeStation('test', []), onFailure: 'step:3', position: { x: 295, y: 80 } },
    { ...dailyPresets[2].steps[0], onSuccess: 'stop', position: { x: 590, y: 0 } },
    { ...defaultStep, name: 'Phân tích lỗi', output: 'failure.md', position: { x: 590, y: 165 },
      prompt: 'Phân tích lỗi của trạm kiểm thử từ kết quả dưới đây. Nêu cách tái hiện và bước xử lý, không sửa tệp.\n{{previousResult}}' },
  ],
});

export const qualityFlow = {
  kind: 'bundle', name: 'Kiểm thử trước bàn giao', description: 'Chạy Playwright và chờ duyệt khi dưới ngưỡng. Từ chối để phân tích lỗi.',
  steps: [
    { ...makeStation('test', []), gate: { ...defaultGate, approval: 'failed' }, onFailure: 'step:2', position: { x: 0, y: 80 } },
    { ...dailyPresets[2].steps[0], onSuccess: 'stop', position: { x: 300, y: 0 } },
    { ...dailyPresets[3].steps[3], position: { x: 300, y: 165 } },
  ],
};
export const repairFlow = {
  ...qualityFlow, name: 'Auto Fix & Verify', description: 'Chạy Playwright, duyệt từng vòng sửa rồi kiểm thử lại trước khi bàn giao.',
  steps: [{ ...qualityFlow.steps[0], gate: { ...defaultGate, autoFix: { ...defaultFix } } }, ...qualityFlow.steps.slice(1)],
};
dailyPresets.push(qualityFlow, repairFlow);

export function appendAgent(steps, preset) {
  const [step] = preset.steps;
  const entry = { ...step, name: preset.name };
  const used = new Set(steps.map(({ output }) => output?.toLowerCase()));
  for (let n = 2; entry.output && used.has(entry.output.toLowerCase()); n++) {
    entry.output = step.output.replace(/(\.[^.]+)$/, '-' + n + '$1');
  }
  return [...steps, entry];
}

// Claude's UUID identifies the transcript. Orbit's route ID also includes the project.
// Never guess from recency, the checkout name or a skill name.
export function stationSession(catalog, run, record) {
  if (!record?.sessionId || !catalog.ready) return {};
  if (run.configDir && run.configDir !== catalog.source?.configDir) {
    return { error: 'Trạm dùng thư mục Claude khác. Đổi nguồn dữ liệu về ' + run.configDir + ' để xem session.' };
  }
  const matches = catalog.sessions.filter((entry) => entry.sessionId.toLowerCase() === record.sessionId.toLowerCase());
  if (matches.length > 1) return { error: 'Có nhiều transcript trùng ID. Orbit chưa xác định được session của trạm.' };
  return { id: matches[0]?.id };
}

export function phaseSessions(record) {
  const repair = record?.gate?.repair;
  if (!repair?.initialSession) return [];
  const initial = { label: 'Kiểm thử ban đầu', sessionId: repair.initialSession,
    start: record.start, end: repair.initialEnd, status: 'failed' };
  return [initial, ...repair.rounds.flatMap((round) => round.phases.map((phase) => ({
    ...phase, label: 'Vòng ' + round.number + ' · ' + phases[phase.key],
  })))];
}
