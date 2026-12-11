export const defaultStep = {
  name: 'Chuẩn bị spec', skill: '', prompt: 'Đọc spec của work item {{workItem}} và tóm tắt các tiêu chí nghiệm thu.',
  history: 'new', output: 'spec-review.md', template: '# {{step}} · #{{workItem}}\n\n{{result}}\n',
  onSuccess: 'next', onFailure: 'stop', handoff: '',
};

export const variables = ['module', 'release', 'workItem', 'specPath', 'testcasePath', 'testDataPath', 'reportDir',
  'step', 'status', 'result', 'previousResult', 'nextAction'];

export function expand(source, values) {
  return source.replace(/{{\s*(\w+)\s*}}/g, (match, key) => Object.hasOwn(values, key) ? String(values[key]) : match);
}

function field(value, limit, required = false) {
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) throw new Error('Kiểm tra tên, prompt và mẫu đầu ra của từng bước.');
  return value.trim();
}

function stepInput({ prompt, skill = '' }) {
  const name = field(skill, 120).replace(/^\//, '');
  if (name && !/^[\w-]+(?:[.:][\w-]+)*$/.test(name)) throw new Error('Nhập tên skill hợp lệ, ví dụ speckit.plan.');
  return { prompt: field(prompt, 30000, true), skill: name };
}

export function retryOverride(step, index, edit) {
  if (edit === undefined) return;
  if (!step || !edit || typeof edit !== 'object' || Array.isArray(edit)) throw new Error('Chỉ có thể sửa prompt và skill của bước lỗi.');
  const fields = stepInput({
    prompt: Object.hasOwn(edit, 'prompt') ? edit.prompt : step.prompt,
    skill: Object.hasOwn(edit, 'skill') ? edit.skill : step.skill,
  });
  if (fields.prompt !== step.prompt || fields.skill !== (step.skill || '')) return { index, ...fields };
}

export function stepForRun(run, index) {
  const step = run.flow.steps[index];
  const override = run.retry?.override;
  return override?.index === index ? { ...step, prompt: override.prompt, skill: override.skill } : step;
}

export function normalizeFlow(flow) {
  if (!Array.isArray(flow?.steps) || !flow.steps.length || flow.steps.length > 25) throw new Error('Luồng cần từ 1 đến 25 bước.');
  return { name: field(flow.name, 100, true), steps: flow.steps.map((step) => {
    const input = stepInput({ prompt: step.prompt, skill: step.skill || '' });
    const output = field(step.output || '', 120);
    if (output && !/^[\p{L}\d_-][\p{L}\d_. -]*\.(md|json|txt|csv)$/iu.test(output)) {
      throw new Error('Đầu ra cần là tên file .md, .json, .txt hoặc .csv, ví dụ review.md.');
    }
    return {
      name: field(step.name, 100, true), ...input, output,
      template: field(step.template || '', 12000), handoff: field(step.handoff || '', 8000),
      history: step.history === 'keep' ? 'keep' : 'new',
      onSuccess: step.onSuccess === 'stop' ? 'stop' : 'next',
      onFailure: step.onFailure === 'next' ? 'next' : 'stop',
    };
  }) };
}

export const runLabels = { queued: 'Đang xếp hàng', running: 'Đang chạy', passed: 'Hoàn tất', failed: 'Có lỗi', stopped: 'Đã dừng', interrupted: 'Bị gián đoạn' };

export function workItemParts(key) {
  const [module, release, id] = key.split('/');
  return { module, release: id ? release : '', id: id || release };
}

export function checkoutOverview(runs, jobs) {
  const active = [];
  const issues = [];
  const decided = new Set();
  const keyOf = ({ workspace, item, flow }) => JSON.stringify([workspace, item, flow.id || flow.name]);
  const pending = new Set(runs.filter(({ status }) => status === 'running' || status === 'queued').map(keyOf));
  // The run history is newest first. A successful retry resolves the same flow's older failure.
  for (const { id, workspace, item, flow, status, createdAt, start, end, steps } of runs) {
    const row = { id, workspace, item, flowName: flow.name, status, at: end ?? start ?? createdAt,
      step: steps.find((step) => step.status === status)?.name };
    if (status === 'running' || status === 'queued') {
      active.push(row);
      continue;
    }
    if (!['passed', 'failed', 'interrupted'].includes(status)) continue;
    const key = keyOf({ workspace, item, flow });
    if (decided.has(key)) continue;
    decided.add(key);
    if (status !== 'passed') {
      const failedStep = steps.findIndex((step) => step.status === 'failed' || step.status === 'interrupted');
      issues.push({ ...row, retryPending: pending.has(key),
        retryStep: failedStep >= 0 && flow.steps[failedStep] ? { index: failedStep, name: flow.steps[failedStep].name } : null });
    }
  }
  const upcoming = jobs.filter((job) => job.enabled && Number.isFinite(job.nextAt))
    .map(({ id, workspace, item, flow, nextAt, zone, frequency }) =>
      ({ id, workspace, item, flowName: flow.name, at: nextAt, zone, frequency }));
  active.sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running') || a.at - b.at);
  issues.sort((a, b) => b.at - a.at);
  upcoming.sort((a, b) => a.at - b.at);
  return { active, issues, upcoming };
}

function formatZone(zone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

function localFields(format, time) {
  return Object.fromEntries(format.formatToParts(time).filter((entry) => entry.type !== 'literal').map(({ type, value }) => [type, Number(value)]));
}

export function normalizeSchedule(input, now) {
  const zone = field(input?.zone, 80, true);
  const format = formatZone(zone);
  const at = input?.at;
  if (!Number.isSafeInteger(at) || at <= now || at - now > 366 * 86_400_000) throw new Error('Chọn thời điểm tương lai trong vòng một năm.');
  const { hour, minute } = localFields(format, at);
  return { frequency: input.frequency === 'daily' ? 'daily' : 'once', zone, nextAt: at, hour, minute };
}

export function nextDaily(job, now) {
  const format = formatZone(job.zone);
  const today = localFields(format, now);
  const nextDate = new Date(Date.UTC(today.year, today.month - 1, today.day + 1));
  const desired = Date.UTC(nextDate.getUTCFullYear(), nextDate.getUTCMonth(), nextDate.getUTCDate(), job.hour, job.minute);
  const utcView = localFields(format, desired);
  const guess = desired - (Date.UTC(utcView.year, utcView.month - 1, utcView.day, utcView.hour, utcView.minute) - desired);
  // On a clock change choose the first corresponding minute, or the next valid minute.
  for (let time = guess - 3 * 3_600_000; time <= guess + 3 * 3_600_000; time += 60_000) {
    const date = localFields(format, time);
    if (date.year !== nextDate.getUTCFullYear() || date.month !== nextDate.getUTCMonth() + 1 || date.day !== nextDate.getUTCDate()) continue;
    if (date.hour * 60 + date.minute >= job.hour * 60 + job.minute) return time;
  }
  return guess;
}
