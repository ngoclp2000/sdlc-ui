import { gateMetrics } from './quality-gate.mjs';
import { open, stat } from 'node:fs/promises';
import path from 'node:path';
import { checkedPath, listArtifacts } from './sdlc-workspace.mjs';
import { readPlaywrightCases } from './sdlc-test-results.mjs';

const maxReportBytes = 32 * 1024 * 1024;

async function readReport(workspace, key, report) {
  const { reports } = await listArtifacts(workspace, key);
  const entry = reports.find((row) => row.path === report && row.kind === 'report' && /\.json$/i.test(row.name));
  if (!entry) throw new Error('Không tìm thấy báo cáo JSON của work item này.');
  const filename = await checkedPath(workspace.root, entry.path);
  if (!filename) throw new Error('Báo cáo đã di chuyển hoặc bị xóa.');
  return readJson(filename, false);
}

export async function readGateMetrics(workspace, report) {
  const filename = await checkedPath(workspace.root, report);
  if (!filename || !(await stat(filename)).isFile()) throw new Error('Không tìm thấy báo cáo mới ' + path.basename(report) + ' của trạm.');
  return readJson(filename, true);
}

async function readJson(filename, gate) {
  const handle = await open(filename, 'r');
  try {
    const size = (await handle.stat()).size;
    if (size > maxReportBytes) throw new Error('Báo cáo vượt quá 32 MB.');
    const buffer = Buffer.alloc(size);
    let offset = 0;
    while (offset < size) {
      const { bytesRead } = await handle.read(buffer, offset, size - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    let json;
    try { json = JSON.parse(buffer.subarray(0, offset).toString('utf8').replace(/^\uFEFF/, '')); }
    catch { throw new Error('Báo cáo JSON chưa ghi xong hoặc có nội dung không hợp lệ.'); }
    const cases = readPlaywrightCases(json);
    return gate ? gateMetrics(cases, json) : cases;
  } finally { await handle.close(); }
}

export async function testReport(workspace, { item, report } = {}) {
  const cases = await readReport(workspace, item, report);
  return cases.map(({ traces, ...entry }) => ({ ...entry, hasTrace: traces.length > 0 }));
}

async function resolveZip(workspace, report, attachment) {
  const root = workspace.root;
  const run = path.dirname(path.join(root, report));
  const name = attachment.replaceAll('\\', '/');
  if (/^[\w+.-]+:\/\//.test(name) || name.startsWith('//') || name.includes('\0')) return null;
  const absolute = path.isAbsolute(name) || /^[A-Z]:\//i.test(name);
  const archive = name.match(/(?:^|\/)((?:test-results|playwright-reports?)\/.+)$/i)?.[1];
  const options = [
    ...(archive ? [path.resolve(run, archive)] : []),
    ...(archive?.startsWith('test-results/') ? [path.resolve(run, 'playwright-reports', archive)] : []),
    ...(absolute ? (path.isAbsolute(name) ? [path.normalize(name)] : []) : [path.resolve(run, name), path.resolve(root, name)]),
  ];
  for (const filename of new Set(options)) {
    const relative = path.relative(root, filename);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) continue;
    const safe = await checkedPath(root, relative).catch(() => null);
    if (safe && await stat(safe).then((entry) => entry.isFile(), () => false)) return safe;
  }
  return null;
}

async function caseTraces(workspace, { item, report, caseId }) {
  return (await readReport(workspace, item, report)).find((entry) => entry.id === caseId)?.traces || [];
}

export async function testTraces(workspace, selection) {
  const traces = await caseTraces(workspace, selection);
  const resolved = await Promise.all(traces.map(async (trace, index) => ({
    index, attempt: trace.attempt, file: await resolveZip(workspace, selection.report, trace.path),
  })));
  return resolved.filter(({ file }) => file).map(({ index, attempt, file }) => ({ index, attempt, name: path.basename(file) }));
}

export async function testTraceFile(workspace, selection) {
  const traces = await caseTraces(workspace, selection);
  const trace = Number.isInteger(selection.index) && traces[selection.index];
  const file = trace && await resolveZip(workspace, selection.report, trace.path);
  if (!file) throw new Error('Không tìm thấy trace Playwright của testcase này.');
  return file;
}
