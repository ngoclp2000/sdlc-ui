const list = (value) => Array.isArray(value) ? value : [];
const statuses = {
  expected: 'passed', unexpected: 'failed', flaky: 'flaky', skipped: 'skipped',
  passed: 'passed', failed: 'failed', timedOut: 'failed', interrupted: 'interrupted',
};

function testErrors(results) {
  const problems = new Set();
  for (const result of [...results].reverse()) {
    const errors = list(result.errors);
    for (const error of errors.length ? errors : [result.error]) {
      const message = error?.message || error?.stack || error?.value || error;
      if (typeof message === 'string' && message.trim()) problems.add(message.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').slice(0, 12_000));
      if (problems.size >= 5) return [...problems];
    }
  }
  return [...problems];
}

export function readPlaywrightCases(json, visitTest) {
  if (!Array.isArray(json?.suites)) throw new Error('Báo cáo cần có danh sách testcase từ Playwright JSON reporter.');
  const occurrences = new Map();
  const cases = [];
  const visit = (suites, parents = [], inheritedFile = '') => {
    for (const suite of suites) {
      const titles = suite.title ? [...parents, suite.title] : parents;
      const suiteFile = suite.file || inheritedFile;
      for (const spec of list(suite.specs)) {
        const file = String(spec.file || suiteFile).replaceAll('\\', '/').replace(/^\.\//, '');
        const title = [...titles, spec.title].filter(Boolean).join(' › ');
        for (const test of list(spec.tests)) {
          const project = String(test.projectName || test.projectId || '');
          const results = list(test.results);
          const status = statuses[test.status] || statuses[results.at(-1)?.status] || 'unknown';
          const match = JSON.stringify([file, [...titles, spec.title], project]);
          const occurrence = (occurrences.get(match) || 0) + 1;
          occurrences.set(match, occurrence);
          const traces = results.flatMap((result, index) => list(result.attachments)
            .filter((attachment) => typeof attachment.path === 'string' && /\.zip$/i.test(attachment.path) &&
              (attachment.name === 'trace' || /(?:^|[/\\])trace\.zip$/i.test(attachment.path)))
            .map((attachment) => ({ path: attachment.path, attempt: (result.retry ?? index) + 1 })));
          visitTest?.(test);
          cases.push({ id: JSON.stringify([match, occurrence]), title: title || file, file, project, occurrence,
            status, errors: testErrors(results), traces });
        }
      }
      visit(list(suite.suites), titles, suiteFile);
    }
  };
  visit(json.suites);
  return cases;
}

export function summarizeCases(cases) {
  const metrics = { passed: 0, failed: 0, skipped: 0, flaky: 0, interrupted: 0, unknown: 0 };
  for (const row of cases) metrics[Object.hasOwn(metrics, row.status) ? row.status : 'unknown']++;
  return { metrics, total: cases.length };
}

export const caseChanges = {
  fixed: 'Hết lỗi', regression: 'Mới lỗi', skipped: 'Bỏ qua', failed: 'Vẫn lỗi',
  missing: 'Vắng ở lần mới', flaky: 'Flaky', other: 'Khác',
};
export const caseStatuses = {
  passed: 'Đạt', failed: 'Lỗi', skipped: 'Bỏ qua', flaky: 'Flaky', interrupted: 'Gián đoạn',
  unknown: 'Chưa rõ', absent: 'Không có trong báo cáo',
};

export function comparePlaywrightCases(before, after) {
  const old = new Map(before.map((entry) => [entry.id, entry]));
  const rows = after.map((entry) => {
    const previous = old.get(entry.id);
    old.delete(entry.id);
    const previousFailure = previous?.status === 'failed';
    let change = 'other';
    if (entry.status === 'failed') change = previousFailure ? 'failed' : 'regression';
    if (entry.status === 'passed' && previousFailure) change = 'fixed';
    if (entry.status === 'skipped' || entry.status === 'flaky') change = entry.status;
    return { case: entry, before: previous, after: entry, change };
  });
  for (const entry of old.values()) rows.push({ case: entry, before: entry, change: 'missing' });
  return rows;
}
