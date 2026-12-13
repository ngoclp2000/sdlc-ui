import { promptTokens } from '../server/usage.mjs';

export function cockpitRuns(runs, workspace, item) {
  return runs.filter((run) => run.workspace === workspace && run.item === item);
}

// A historical selection stays put when polling brings in a new run.
export function cockpitRun(runs, id) {
  return (id && runs.find((run) => run.id === id)) ||
    ['running', 'waiting', 'queued'].map((status) => runs.find((run) => run.status === status)).find(Boolean) || runs[0];
}

export function runUsage(run, liveUsage) {
  let tokens = 0, measured = 0, missing = 0, live = false;
  for (const step of run.steps) {
    if (step.reused || step.status === 'skipped' || step.preflight?.blocked) continue;
    let value = step.tokens ?? step.gate?.tokens;
    if (step.status === 'running' && liveUsage?.total?.requests) {
      value = promptTokens(liveUsage.total) + liveUsage.total.output + (step.gate?.repair ? step.tokens ?? 0 : 0);
      live = true;
    }
    if (Number.isSafeInteger(value) && value >= 0) {
      tokens += value;
      measured++;
    } else missing++;
  }
  return { tokens: measured ? tokens : null, live, missing };
}

export function elapsed(run, now) {
  if (!Number.isFinite(run.start)) return '—';
  const seconds = Math.floor(Math.max(0, (run.end ?? now) - run.start) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours ? hours : null, minutes, seconds % 60].filter((n) => n !== null)
    .map((value) => String(value).padStart(2, '0')).join(':');
}

export function runReports(reports, run) {
  const paths = new Set(run?.steps.flatMap((row) => [row.gate?.reportFile, row.reportFile]).filter(Boolean));
  return reports.filter(({ path }) => paths.has(path) || (run?.reportPath && path.startsWith(run.reportPath + '/')));
}

export function testSelection(reports, run, index) {
  const choices = reports.filter((row) => row.kind === 'report' && /\.json$/i.test(row.name));
  const related = runReports(choices, run);
  const gate = run?.steps[index]?.gate?.reportFile || run?.steps.findLast((step) => step.gate?.reportFile)?.gate.reportFile;
  const standard = (row) => /^results\.json$/i.test(row.name);
  const selected = related.find((row) => row.path === gate) || related.find(standard) || related[0] || choices.find(standard) || choices[0];
  return { choices, related, selected };
}
