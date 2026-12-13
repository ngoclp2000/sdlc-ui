export const batchLimit = 25;
export const releaseLabels = {
  ready: 'Sẵn sàng', running: 'Đang chạy', fixing: 'Đang sửa', queued: 'Xếp hàng',
  waiting: 'Chờ duyệt', blocked: 'Bị chặn', missing: 'Thiếu dữ liệu',
};
export const busyItem = (run) => ['running', 'waiting', 'queued'].includes(run?.status);

// Runs are newest first. A pending approval must remain accessible even after
// another attempt (e.g. an overlapping schedule) failed to start.
export function releaseRuns(runs, workspace) {
  const heads = new Map();
  for (const run of runs) {
    if (run.workspace !== workspace) continue;
    const previous = heads.get(run.item);
    if (previous && (busyItem(previous) || !busyItem(run))) continue;
    const current = run.steps.findLast((s) => s?.status && s.status !== 'skipped');
    const gate = run.steps.findLast((s) => s?.gate?.reportFile)?.gate;
    const implement = run.steps.findLast((s) => /^(?:speckit[.-])?implement$/i.test(s?.skill) || /^(triển khai|implement)$/i.test(s?.name));
    heads.set(run.item, {
      item: run.item, id: run.id, status: run.status, flow: run.flow.name, at: run.end || run.start || run.createdAt,
      step: current?.name, fixing: Boolean(current?.gate?.repair || current?.gate?.fixPending),
      reportPath: run.reportPath, reportFile: gate?.reportFile, code: implement?.status === 'passed',
    });
  }
  return [...heads.values()];
}

export function assess(row, minRate = 95) {
  const { run, summary, error } = row;
  const missing = [], blocks = [];
  if (run && !busyItem(run) && run.status !== 'passed') {
    blocks.push(run.status === 'failed' ? 'Lần chạy gần nhất bị lỗi' : 'Lần chạy bị dừng hoặc gián đoạn');
  }
  if (error) blocks.push(error);
  if (!row.spec) missing.push('Thiếu spec.md');
  if (!row.code) missing.push('Chưa có bằng chứng triển khai');
  if (!row.testcase) missing.push('Thiếu testcase.md');
  const { metrics: m, total, inconsistent } = summary || {};
  const valid = Number.isSafeInteger(total) && total > 0 && !inconsistent && m &&
    ['passed','failed','skipped','flaky'].every((k) => Number.isSafeInteger(m[k]) && m[k] >= 0) &&
    !m.unknown && !m.interrupted && total === m.passed + m.failed + m.flaky + m.skipped;
  if (!summary && !error) missing.push(run ? 'Lần chạy này chưa có kết quả kiểm thử' : 'Chưa có báo cáo kiểm thử');
  if (summary && !valid) blocks.push(inconsistent ? 'Số liệu khác danh sách testcase' : 'Kết quả trống hoặc chưa đầy đủ');
  if (valid) {
    if (m.failed) blocks.push(m.failed + ' ca lỗi');
    if (m.passed * 100 < minRate * total) blocks.push('Tỷ lệ đạt dưới ' + minRate + '%');
    if (row.outdated) blocks.push('Spec hoặc testcase mới hơn kết quả');
  }
  const status = busyItem(run) ? (run.status === 'running' && run.fixing ? 'fixing' : run.status) :
    blocks.length ? 'blocked' : missing.length ? 'missing' : 'ready';
  const reasons = [...blocks, ...missing];
  if (busyItem(run)) reasons.unshift(run.status === 'waiting' && run.fixing ? 'Chờ duyệt Auto Fix' : run.step || run.flow);
  return { ...row, status, reasons, rate: valid ? Math.floor(1000 * m.passed / total) / 10 : null };
}

export function releaseCsv(rows, checkout, minRate, at) {
  const quote = (value) => {
    const text = String(value ?? '').replace(/[\r\n\t]+/g, ' ');
    return '"' + (/^\s*[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
  };
  const table = [['Checkout', 'Phiên bản', 'Module', 'Work item', 'Tiêu đề', 'Trạng thái', 'Lý do', 'Spec', 'Code', 'Testcase',
    'Đạt', 'Tổng', 'Lỗi', 'Bỏ qua', 'Flaky', 'Tỷ lệ (%)', 'Ngưỡng (%)', 'Báo cáo', 'Luồng', 'Run ID', 'Xuất lúc (UTC)']];
  for (const row of rows) {
    const { summary, run } = row;
    const m = summary?.metrics;
    table.push([checkout, row.release, row.module, row.id, row.title, releaseLabels[row.status], row.reasons.join(' · '),
      row.spec && 'spec.md', row.code, row.testcase && 'testcase.md', m?.passed, summary?.total, m?.failed, m?.skipped, m?.flaky,
      row.rate, minRate, row.report, run?.flow, run?.id, at]);
  }
  return '\ufeff' + table.map((line) => line.map(quote).join(',')).join('\r\n') + '\r\n';
}
