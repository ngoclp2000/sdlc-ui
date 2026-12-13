import { open, stat } from 'node:fs/promises';
import { checkedPath, listArtifacts } from './sdlc-workspace.mjs';
import { testSummary } from './sdlc-playwright.mjs';
import { releaseRuns } from './release-model.mjs';

export async function mapLimited(items, fn) {
  let cursor = 0;
  const results = [];
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, items.length) }, worker));
  return results;
}

async function evidence(workspace, key, run) {
  const row = { key };
  try {
    const { documents, reports, title, link } = await listArtifacts(workspace, key, true);
    Object.assign(row, { title, link });
    async function modified(file, checkText = false) {
      if (!file) return null;
      const path = await checkedPath(workspace.root, file.path);
      if (!path) return null;
      const info = await stat(path);
      if (!info.isFile()) return null;
      if (checkText) {
        const handle = await open(path, 'r');
        try {
          const { buffer, bytesRead } = await handle.read(Buffer.alloc(4096));
          if (!buffer.toString('utf8', 0, bytesRead).trim()) return null;
        } finally { await handle.close(); }
      }
      return info.mtimeMs;
    }
    for (const kind of ['spec', 'testcase']) row[kind] = await modified(documents.find((d) => d.kind === kind), true);
    if (run?.code) row.code = 'Trạm Implement đạt';
    else {
      for (const file of reports.filter((r) => r.name === 'implement.report.md')) {
        if (await modified(file, true)) { row.code = file.path; break; }
      }
    }
    // A failed or unfinished new run cannot inherit a green report from a
    // previous folder. The gate points to the final Verify after Auto Fix.
    if (run?.reportFile) {
      row.report = run.reportFile;
      if (!run.reportPath || !reports.some((r) => r.path === row.report && r.path === run.reportPath + '/' + r.name)) {
        throw new Error('Không tìm thấy báo cáo của Quality Gate trong lần chạy này.');
      }
      row.testedAt = await modified({ path: row.report });
    } else {
      for (const file of reports) {
        if (file.name !== 'results.json' || (run && file.path !== run.reportPath + '/results.json')) continue;
        const time = await modified(file);
        if (time != null && (!row.report || time > row.testedAt)) {
          row.testedAt = time;
          row.report = file.path;
        }
      }
    }
    if (row.report) {
      row.summary = await testSummary(workspace, { item: key, report: row.report });
      row.outdated = Math.max(row.spec, row.testcase) > row.testedAt;
    }
  } catch (error) {
    row.error = error.code ? 'Không đọc được dữ liệu work item.' : error.message;
  }
  return row;
}

export function releaseEvidence(workspace, runs, { workspace: id, items }, archivedRun) {
  if (!Array.isArray(items) || items.length > 32 || items.some((key) => typeof key !== 'string')) throw new Error('Chọn tối đa 32 work item mỗi lượt quét.');
  const heads = new Map(releaseRuns(runs, id).map((run) => [run.item, run]));
  return mapLimited(items, async (key) => {
    const current = heads.get(key);
    const archived = !current && archivedRun(id, key);
    const row = await evidence(workspace, key, current || archived);
    return archived ? { ...row, archived } : row;
  });
}
