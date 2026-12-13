import { normalizeFix } from './auto-fix.mjs';
import { routeAfter } from './factory-routes.mjs';

export const defaultGate = {
  report: 'results.json', minRate: 95, maxFailed: 0, maxFlaky: null, maxSkipped: null, maxTokens: null, approval: 'none',
};

function limit(value, label, max = Number.MAX_SAFE_INTEGER, optional = true) {
  if (optional && (value == null || value === '')) return null;
  if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw new Error('Kiểm tra ngưỡng ' + label + ' của Quality Gate.');
  return value;
}

export function normalizeGate(input) {
  if (input == null) return null;
  if (typeof input !== 'object' || !['always', 'failed', 'none'].includes(input.approval)) {
    throw new Error('Chọn chế độ duyệt Quality Gate.');
  }
  const { report, approval } = input;
  if (typeof report !== 'string' || (report && (report.length > 120 || !/^[\p{L}\d_-][\p{L}\d_. -]*\.json$/iu.test(report) ||
      /(credentials?|secrets?|passwords?)(\.|$)/i.test(report)))) {
    throw new Error('Nhập tên tệp Playwright JSON trong thư mục lần chạy, ví dụ results.json.');
  }
  const autoFix = input.autoFix == null ? null : normalizeFix(input.autoFix);
  if (autoFix && !report) throw new Error('Auto Fix cần báo cáo Playwright JSON.');
  const maxTokens = limit(input.maxTokens, 'token');
  if (!report && approval !== 'always' && maxTokens === null) throw new Error('Chọn ít nhất một điều kiện cho Quality Gate.');
  return { report, approval, maxTokens, ...(autoFix && { autoFix }), ...(report && {
    minRate: limit(input.minRate, 'tỷ lệ đạt (%)', 100, false),
    maxFailed: limit(input.maxFailed, 'số ca lỗi'),
    maxSkipped: limit(input.maxSkipped, 'số ca bỏ qua'),
    maxFlaky: limit(input.maxFlaky, 'số ca flaky'),
  }) };
}

export function countTokens(usage) {
  const fields = [usage?.input_tokens, usage?.output_tokens, usage?.cache_creation_input_tokens ?? 0, usage?.cache_read_input_tokens ?? 0];
  return fields.every((n) => Number.isSafeInteger(n) && n >= 0) ? fields.reduce((a, b) => a + b, 0) : null;
}

export function gateMetrics(cases, json) {
  if (json.errors?.length) throw new Error('Playwright báo lỗi khi chạy bộ kiểm thử.');
  const counts = { passed: 0, failed: 0, skipped: 0, flaky: 0 };
  for (const entry of cases) {
    if (!Object.hasOwn(counts, entry.status)) throw new Error('Có testcase gián đoạn hoặc chưa xác định kết quả.');
    counts[entry.status]++;
  }
  const total = cases.length;
  if (!total || total === counts.skipped) throw new Error('Báo cáo không có testcase nào đã chạy.');
  for (const [key, status] of [['expected','passed'], ['unexpected','failed'], ['skipped','skipped'], ['flaky','flaky']]) {
    if (json.stats?.[key] !== undefined && json.stats[key] !== counts[status]) {
      throw new Error('Thống kê Playwright không khớp với danh sách testcase.');
    }
  }
  return { ...counts, total };
}

export function evaluateGate(config, { metrics, tokens = null, reportFile, error }, id) {
  const reasons = [];
  if (error) return { status: 'failed', reasons: [error], tokens, reportFile, invalid: true };
  if (config.report) {
    const { passed, total } = metrics;
    if (100 * passed < config.minRate * total) reasons.push('Tỷ lệ đạt dưới ' + config.minRate + '%.');
    for (const [key, cap, name] of [['failed', 'maxFailed', 'lỗi'], ['flaky', 'maxFlaky', 'flaky'], ['skipped', 'maxSkipped', 'bỏ qua']]) {
      if (config[cap] != null && metrics[key] > config[cap]) reasons.push(metrics[key] + ' ca ' + name + ', tối đa ' + config[cap] + '.');
    }
  }
  const budget = config.maxTokens != null && (tokens == null || tokens > config.maxTokens);
  if (budget) reasons.push(tokens == null ? 'Claude chưa trả số token để kiểm tra ngân sách.' : 'Vượt ngân sách ' + config.maxTokens + ' token.');
  const waiting = budget || config.approval === 'always' || (config.approval === 'failed' && reasons.length > 0);
  return { status: waiting ? 'waiting' : reasons.length ? 'failed' : 'passed', reasons, metrics, tokens, reportFile,
    ...(waiting && { reviewId: id }) };
}

export function gateSummary(gate) {
  const m = gate.metrics;
  return [m && (m.passed + '/' + m.total + ' đạt, ' + m.failed + ' lỗi, ' + m.flaky + ' flaky, ' + m.skipped + ' bỏ qua.'),
    gate.repair && 'Auto Fix · ' + gate.repair.rounds.length + ' vòng. ' + (gate.repair.stop || ''),
    gate.repair && gate.reportFile && 'Báo cáo đối chiếu mới nhất ' + gate.reportFile,
    gate.tokens != null && gate.tokens + ' token.', ...gate.reasons,
    gate.decision && (gate.decision.approved ? 'Đã duyệt.' : 'Đã từ chối.'), gate.decision?.note].filter(Boolean).join(' ');
}

export function decideGate(run, input, at) {
  const index = run?.steps.length - 1;
  const record = run?.steps[index];
  if (run?.status !== 'waiting' || record?.status !== 'waiting' || !input.reviewId ||
      record.gate?.reviewId !== input.reviewId) throw new Error('Trạm này không còn chờ duyệt. Kiểm tra lại lần chạy.');
  if (typeof input.approved !== 'boolean' || typeof input.note !== 'string' || input.note.length > 1000) {
    throw new Error('Quyết định không hợp lệ hoặc ghi chú dài quá 1.000 ký tự.');
  }
  const decision = { approved: input.approved, note: input.note.trim(), at };
  if (record.gate.fixPending) {
    delete record.gate.fixPending;
    delete record.gate.reviewId;
    record.gate.reasons.shift();
    if (decision.approved) {
      record.gate.repair.authorization = decision;
      record.status = record.gate.status = 'queued';
      run.continueAt = index;
      run.status = 'queued';
      return true;
    }
    record.gate.repair.stop = 'Đã từ chối vòng sửa.';
  }
  record.gate.decision = decision;
  record.status = decision.approved ? 'passed' : 'failed';
  record.gate.status = record.status;
  record.nextAction = record.gate.handoff?.[record.status] || '';
  delete record.gate.handoff;
  const { target, skipped } = routeAfter(run.flow.steps, index, record.status);
  run.steps.push(...skipped);
  run.continueAt = target ?? run.flow.steps.length;
  run.status = 'queued';
  return true;
}
