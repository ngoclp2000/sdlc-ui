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

export function makeStation(type, skills, steps = []) {
  const [name, prompt] = stations[type];
  const skill = ['test', 'report', 'custom'].includes(type) ? '' :
    ['speckit.' + type, 'speckit-' + type].find((key) => skills.includes(key)) || '';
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

export function moveStation(steps, from, to) {
  const next = steps.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export const inProgress = (run) => ['queued', 'running'].includes(run?.status);

export function productionLine(run) {
  const live = inProgress(run);
  const line = run.flow.steps.map((_, index) => {
    const record = run.steps[index];
    const status = record?.status || (live ? 'pending' : 'skipped');
    const label = record?.reused ? 'Dùng lại' : runLabels[status] || (live ? 'Đang chờ' : 'Không chạy');
    return { step: stepForRun(run, index), record, status, label };
  });
  const current = line.findIndex(({ status }) => status === 'running');
  const failed = line.findIndex(({ status }) => ['failed', 'interrupted'].includes(status));
  const frontier = live ? run.steps.length : run.steps.length - 1;
  let position = Math.max(0, Math.min(line.length - 1, frontier));
  if (current >= 0) position = current;
  else if (!live && failed >= 0) position = failed;
  return { line, position, completed: line.filter(({ status }) => status === 'passed').length };
}
