import { memoryCheck } from './project-memory.mjs';
import { destination, outcomes } from './factory-routes.mjs';

export const rules = {
  spec: 'Đặc tả · spec.md', testcase: 'Testcase · testcase.md', testData: 'Dữ liệu kiểm thử · JSON',
  playwright: 'Cấu hình Playwright', skill: 'Skill hoặc lệnh Claude', agent: 'Agent chính',
};
export const policies = {
  auto: 'Tự động', required: 'Bắt buộc từ đầu', entry: 'Bắt buộc khi tới bước', warn: 'Cảnh báo', off: 'Bỏ qua',
};

export function normalizePreflight(value) {
  if (value == null) return;
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('Cấu hình Preflight không hợp lệ.');
  const result = {};
  for (const [key, policy] of Object.entries(value)) {
    if (!Object.hasOwn(rules, key) || !Object.hasOwn(policies, policy) || typeof policy !== 'string') {
      throw new Error('Điều kiện hoặc mức kiểm tra Preflight không hợp lệ.');
    }
    if (policy !== 'auto') result[key] = policy;
  }
  if (Object.keys(result).length) return result;
}

function applies(step, key) {
  if (key === 'skill' || key === 'agent') return Boolean(step[key]);
  if (key === 'playwright') return step.gate?.report || /playwright/i.test([step.name, step.skill, step.prompt, step.role].join(' '));
  return true;
}

// For a retry, start at the failed station. Failure-only branches are inspected
// but their requirements only become blocking when that branch is taken.
export function checksFor(steps, from = 0, single = false, memories = [], item) {
  const reachable = new Set([from]);
  let main = from;
  const checks = [];
  for (let i = from; i < steps.length; i++) {
    if (!reachable.has(i)) continue;
    const step = steps[i];
    if (step.memory?.length) checks.push(memoryCheck(memories, step, item, i, i === main));
    const repair = step.gate?.autoFix;
    if (repair) checks.push({ key: 'autoFix', steps: [i], status: repair.approval ? 'pass' : 'warn',
      label: 'Auto Fix & Verify · ' + (repair.approval ? 'Chờ duyệt từng vòng' : 'Tự động sửa mã'),
      detail: (repair.approval ? '' : 'Claude có thể sửa trực tiếp checkout mà không chờ duyệt vòng, kể cả khi chạy theo lịch. ') +
        repair.rounds + ' vòng · ' + repair.minutes + ' phút · ' + repair.tokens + ' token · ' +
        (repair.scope === 'all' ? 'Toàn bộ testcase' : 'Chỉ các ca lỗi'),
      ...(!repair.approval && { fix: 'Bật Duyệt trước mỗi vòng sửa nếu cần kiểm soát từng lần thay đổi mã.' }) });
    for (const key of Object.keys(rules)) {
      const policy = step.preflight?.[key] || 'auto';
      if (policy === 'off') continue;
      const names = new Set();
      if (policy !== 'auto' || applies(step, key)) names.add(key === 'skill' || key === 'agent' ? step[key] || '' : '');
      if (key === 'skill' && repair) {
        for (const skill of [repair.analyze, repair.fix, repair.verify]) if (skill) names.add(skill);
      }
      const strict = policy === 'required' || policy === 'entry';
      const failure = !strict ? 'warn' : i === from || (i === main && policy === 'required') ? 'block' : 'later';
      for (const name of names) {
        const existing = checks.find((row) => row.key === key && row.name === name && row.failure === failure);
        if (existing) existing.steps.push(i);
        else checks.push({ key, name, failure, steps: [i] });
      }
    }
    if (single) break;
    for (const key of outcomes) {
      const target = destination(step[key] ?? (key === 'onSuccess' ? 'next' : 'stop'), i, steps.length);
      if (target !== null) reachable.add(target);
      if (key === 'onSuccess' && main === i) main = target;
    }
  }
  return checks;
}

export function checkResult(rule, ok, detail, fix) {
  const { key, steps, name, failure } = rule;
  const label = key === 'skill' && name ? '/' + name : key === 'agent' && name ? 'Agent · ' + name : rules[key];
  return { key, label, steps, status: ok ? 'pass' : failure, detail, ...(!ok && { fix }) };
}

export function conflictFor(runs, task) {
  return runs.find((run) => run.workspace === task.workspace && run.item === task.item && run.id !== task.id &&
    (['running', 'queued'].includes(run.status) || (run.status === 'waiting' && run.steps.at(-1)?.gate?.fixPending)));
}

export function occupancy(runs, task, scheduling = false) {
  const conflict = conflictFor(runs, task);
  const waiting = runs.find((run) => run.workspace === task.workspace && run.item === task.item &&
    run.id !== task.id && run.status === 'waiting');
  const busy = conflict || waiting;
  if (!busy) return { key: 'occupancy', label: 'Work item', status: 'pass', detail: 'Không có luồng khác đang chạy hoặc chờ duyệt.' };
  const what = { queued: 'đang xếp hàng', running: 'đang chạy', waiting: 'đang chờ duyệt' }[busy.status];
  return { key: 'occupancy', label: 'Work item', status: conflict && !scheduling ? 'block' : 'warn',
    detail: busy.flow.name + ' ' + what + ' trên cùng work item.',
    fix: scheduling ? 'Orbit kiểm tra lại khi đến giờ. Lượt trùng sẽ bị chặn.' :
      conflict ? 'Chờ luồng hiện tại kết thúc rồi kiểm tra lại.' : 'Kiểm tra trạm chờ duyệt để tránh thay đổi cùng một tệp.' };
}

export function preflightReport(task, checkout, checks, at, from) {
  return { item: task.item, checkout, flowName: task.flow.name, from, at, checks,
    blocked: checks.some((check) => check.status === 'block') };
}

export function blockReason(report) {
  const problem = report.checks.find((check) => check.status === 'block');
  const location = problem.steps ? 'Bước ' + (problem.steps[0] + 1) + ' · ' : '';
  return 'Preflight đã chặn · ' + location + problem.label + ' · ' + problem.detail;
}
