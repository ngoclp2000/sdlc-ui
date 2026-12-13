import { memoryRefs } from './project-memory.mjs';
import { normalizePreflight } from './preflight.mjs';
import { normalizeGate } from './quality-gate.mjs';
import { destination, outcomes } from './factory-routes.mjs';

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

export function matchingStepIndex(steps, reference, index) {
  const step = reference[index];
  if (!step) return -1;
  const matches = (row) => step.id ? row.id === step.id : row.name === step.name && row.output === step.output;
  if (reference.filter(matches).length !== 1 || steps.filter(matches).length !== 1) return -1;
  return steps.findIndex(matches);
}

export function retryPromotion(run, flow) {
  const override = run?.retry?.override;
  const executed = run?.steps[override?.index];
  const original = run?.flow.steps[override?.index];
  if (!original || !['passed', 'failed'].includes(executed?.status) || executed.reused || executed.preflight?.blocked) return null;
  const steps = run.flow.steps;
  const fields = ['prompt', 'skill'].filter((key) => (original[key] ?? '') !== override[key]);
  const index = flow?.id && flow.id === run.flow.id && flow.workspace === run.workspace
    ? matchingStepIndex(flow.steps, steps, override.index) : -1;
  return { fields, index, override };
}

export function promoteRetryInput(run, flow, fieldName, expected) {
  const target = retryPromotion(run, flow);
  if (!target?.fields.includes(fieldName)) throw new Error('Chọn prompt hoặc skill đã được dùng trong lần chạy lại.');
  if (target.index < 0) throw new Error('Không xác định được bước tương ứng trong luồng đã lưu.');
  const current = flow.steps[target.index][fieldName] ?? '';
  const value = target.override[fieldName];
  if (current !== value && current !== expected) throw new Error('Cấu hình bước đã thay đổi. Xem lại giá trị đang lưu rồi thử lại.');
  const steps = flow.steps.map((step, index) => index === target.index ? { ...step, [fieldName]: value } : step);
  return { flow: { ...flow, steps }, index: target.index };
}

export function normalizeFlow(flow) {
  if (!Array.isArray(flow?.steps) || !flow.steps.length || flow.steps.length > 25) throw new Error('Luồng cần từ 1 đến 25 bước.');
  const files = new Set(['orbit-run.md']);
  return { name: field(flow.name, 100, true), steps: flow.steps.map((step, index) => {
    const input = stepInput({ prompt: step.prompt, skill: step.skill || '' });
    const output = field(step.output || '', 120);
    if (output && !/^[\p{L}\d_-][\p{L}\d_. -]*\.(md|json|txt|csv)$/iu.test(output)) {
      throw new Error('Đầu ra cần là tên file .md, .json, .txt hoặc .csv, ví dụ review.md.');
    }
    if (output && files.has(output.toLowerCase())) throw new Error('Tên đầu ra mỗi bước cần khác nhau. orbit-run.md dành cho nhật ký chung.');
    if (output) files.add(output.toLowerCase());
    const memory = memoryRefs(step.memory);
    const preflight = normalizePreflight(step.preflight);
    const gate = normalizeGate(step.gate);
    if (gate?.report) {
      const name = gate.report.toLowerCase();
      if (files.has(name)) throw new Error('Mỗi Quality Gate cần tệp JSON riêng, khác tên tệp đầu ra của Orbit.');
      files.add(name);
    }
    const agent = field(step.agent ?? '', 100);
    const role = field(step.role ?? '', 8000);
    if (agent && !/^[a-zA-Z0-9_][a-zA-Z0-9_.:-]*$/.test(agent)) throw new Error('Tên agent Claude Code không hợp lệ.');
    const routes = {};
    for (const key of outcomes) {
      const action = step[key] ?? defaultStep[key];
      if (typeof action !== 'string') throw new Error('Liên kết trạm không hợp lệ.');
      destination(action, index, flow.steps.length);
      routes[key] = action;
    }
    const { x, y } = step.position || {};
    const positioned = [x, y].every((n) => Number.isFinite(n) && Math.abs(n) <= 100000);
    return {
      ...routes, ...(memory && { memory }), ...(preflight && { preflight }), ...(gate && { gate }), ...(agent && { agent }), ...(role && { role }),
      ...(positioned && { position: { x: Math.round(x), y: Math.round(y) } }),
      name: field(step.name, 100, true), ...input, output,
      template: field(step.template || '', 12000), handoff: field(step.handoff || '', 8000),
      history: step.history === 'keep' ? 'keep' : 'new',
    };
  }) };
}

export const runLabels = { waiting: 'Chờ duyệt', skipped: 'Không chạy', queued: 'Đang xếp hàng', running: 'Đang chạy', passed: 'Hoàn tất', failed: 'Có lỗi', stopped: 'Đã dừng', interrupted: 'Bị gián đoạn' };

export function workItemParts(key) {
  const [module, release, id] = key.split('/');
  return { module, release: id ? release : '', id: id || release };
}

export function checkoutOverview(runs, jobs) {
  const active = [];
  const issues = [];
  const decided = new Set();
  const keyOf = ({ workspace, item, flow }) => JSON.stringify([workspace, item, flow.id || flow.name]);
  const pending = new Set(runs.filter(({ status }) => ['running', 'queued', 'waiting'].includes(status)).map(keyOf));
  // The run history is newest first. A successful retry resolves the same flow's older failure.
  for (const { id, workspace, item, flow, status, createdAt, start, end, steps, preflight, error } of runs) {
    const row = { id, workspace, item, flowName: flow.name, status, at: end ?? start ?? createdAt,
      step: steps.find((step) => step.status === status)?.name };
    if (['running', 'queued', 'waiting'].includes(status)) {
      if (status === 'waiting') {
        const gate = steps.at(-1)?.gate;
        row.reason = gate?.reasons[0] || 'Cần bạn xác nhận trước khi đi tiếp.';
        row.at = steps.at(-1)?.end ?? row.at;
      }
      active.push(row);
      continue;
    }
    if (!['passed', 'failed', 'interrupted'].includes(status)) continue;
    const key = keyOf({ workspace, item, flow });
    if (decided.has(key)) continue;
    decided.add(key);
    if (status !== 'passed') {
      const failedStep = steps.findIndex((step) => step.status === 'failed' || step.status === 'interrupted');
      const repair = steps[failedStep]?.gate?.repair;
      if (repair) row.reason = repair.stop || steps[failedStep].gate.reasons[0];
      if (preflight?.blocked || steps.some((step) => step.preflight?.blocked)) row.reason = error;
      issues.push({ ...row, retryPending: pending.has(key),
        retryStep: failedStep >= 0 && flow.steps[failedStep] ? { index: failedStep, name: flow.steps[failedStep].name } : null });
    }
  }
  const upcoming = jobs.filter((job) => job.enabled && Number.isFinite(job.nextAt))
    .map(({ id, workspace, item, flow, nextAt, zone, frequency }) =>
      ({ id, workspace, item, flowName: flow.name, at: nextAt, zone, frequency }));
  active.sort((a, b) => Number(b.status === 'waiting') - Number(a.status === 'waiting') || Number(b.status === 'running') - Number(a.status === 'running') || a.at - b.at);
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
