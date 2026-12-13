import { lstat, open, readdir, realpath, stat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { workItemParts } from './sdlc-model.mjs';

export const defaultSpecRoot = '.specify/specs';
export const defaultDataRoot = '.specify/tests/testdata';

const textTypes = /\.(md|txt|json|ya?ml|xml|csv|log)$/i;
const workId = /^\d+$/;
const privateName = /^(?:\.(?!specify$)|auth$|node_modules$|dist$)|(?:credentials?|secrets?|passwords?)(?:\.|$)/i;

export function relativePath(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 360) throw new Error('Nhập đường dẫn tương đối trong thư mục dự án.');
  const segments = value.trim().replaceAll('\\', '/').split('/');
  if (segments.some((part) => !part || part === '..' || part === '.' || /[:\u0000-\u001f<>|"*?]/.test(part) || privateName.test(part))) {
    throw new Error('Đường dẫn phải nằm trong thư mục dự án và dùng tên hợp lệ.');
  }
  return segments.join('/');
}

function inside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

export async function checkedPath(root, relative, allowMissing = false) {
  const parts = relativePath(relative).split('/');
  let current = root;
  for (const part of parts) {
    current = path.join(current, part);
    const entry = await lstat(current).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (!entry && allowMissing) return path.join(root, ...parts);
    if (!entry) return null;
    if (entry.isSymbolicLink()) throw new Error('Orbit không mở đường dẫn liên kết trong dự án.');
  }
  const canonical = await realpath(current);
  if (!inside(root, canonical)) throw new Error('Đường dẫn nằm ngoài dự án.');
  return canonical;
}

async function entries(directory) {
  if (!directory) return [];
  return readdir(directory, { withFileTypes: true }).catch((error) => {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return [];
    throw error;
  });
}

const directories = async (folder) => (await entries(folder)).filter((item) => item.isDirectory() && !privateName.test(item.name));
const sort = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const encoded = (...parts) => parts.join('/');

export async function normalizeWorkspace(root, settings = {}) {
  if (typeof root !== 'string' || !path.isAbsolute(root)) throw new Error('Chọn thư mục checkout trên máy.');
  const canonical = await realpath(root);
  if (!(await stat(canonical)).isDirectory()) throw new Error('Thư mục checkout không hợp lệ.');
  const specs = relativePath(settings.specs || defaultSpecRoot);
  const testData = relativePath(settings.testData || defaultDataRoot);
  await checkedPath(canonical, specs, true);
  await checkedPath(canonical, testData, true);
  let tfs = '';
  if (settings.tfs?.trim()) {
    const url = new URL(settings.tfs.trim());
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('Nhập đường dẫn dự án TFS hoặc Azure DevOps hợp lệ.');
    }
    tfs = url.href.replace(/\/$/, '');
  }
  return { root: canonical, name: path.basename(canonical) || canonical, specs, testData, tfs };
}

export async function scanWorkItems(workspace) {
  const root = await checkedPath(workspace.root, workspace.specs);
  const items = [];
  for (const { name: module } of await directories(root)) {
    const folder = path.join(root, module);
    for (const { name: release } of await directories(folder)) {
      if (workId.test(release)) {
        items.push({ key: encoded(module, release), module, release: '', id: release });
        continue;
      }
      for (const { name: id } of await directories(path.join(folder, release))) {
        if (workId.test(id)) items.push({ key: encoded(module, release, id), module, release, id });
      }
    }
  }
  return items.sort((a, b) => sort(a.module, b.module) || sort(b.release, a.release) || sort(b.id, a.id));
}

export async function getWorkItem(workspace, key) {
  const normalized = relativePath(key);
  const parts = normalized.split('/');
  if (parts.length < 2 || parts.length > 3 || !workId.test(parts.at(-1))) throw new Error('Work item không hợp lệ.');
  const { module, release, id } = workItemParts(normalized);
  const relative = encoded(workspace.specs, ...parts);
  const folder = await checkedPath(workspace.root, relative);
  if (!folder || !(await stat(folder)).isDirectory()) throw new Error('Không tìm thấy thư mục work item.');
  return { key, module, release, id, relative, folder, dataPath: encoded(workspace.testData, ...parts) + '.json',
    link: workspace.tfs ? workspace.tfs.replace(/\/_workitems\/edit$/i, '') + '/_workitems/edit/' + id : '' };
}

function documentKind(name) {
  if (name === 'testcase.md') return 'testcase';
  if (name === 'spec.md') return 'spec';
  if (['plan.md', 'tasks.md'].includes(name)) return 'plan';
  return 'document';
}

// Read a short heading only for the chosen work item, never every spec during a tree scan.
async function specTitle(workspace, spec) {
  if (!spec) return '';
  const file = await checkedPath(workspace.root, spec.path);
  if (!file) return '';
  const handle = await open(file, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(4096), 0, 4096, 0);
    const text = buffer.toString('utf8', 0, bytesRead).replace(/^\uFEFF/, '');
    return text.match(/^#\s+([^\r\n]+)/m)?.[1].trim().slice(0, 140) || '';
  } finally { await handle.close(); }
}

export async function listArtifacts(workspace, key, withTitle = false) {
  const { folder, relative, dataPath, link } = await getWorkItem(workspace, key);
  const documents = (await entries(folder)).filter((entry) => entry.isFile() && textTypes.test(entry.name) && !privateName.test(entry.name))
    .map(({ name }) => ({ name, path: encoded(relative, name), kind: documentKind(name) }));
  for (const entry of await entries(await checkedPath(workspace.root, encoded(relative, 'contracts')))) {
    if (entry.isFile() && textTypes.test(entry.name) && !privateName.test(entry.name)) documents.push({
      name: 'contracts/' + entry.name, path: encoded(relative, 'contracts', entry.name), kind: 'document',
    });
  }
  if (await checkedPath(workspace.root, dataPath)) documents.push({ name: key.split('/').at(-1) + '.json', path: dataPath, kind: 'data' });
  const reports = [];
  const reportDir = await checkedPath(workspace.root, encoded(relative, 'report'));
  for (const entry of (await entries(reportDir)).sort((a, b) => sort(b.name, a.name))) {
    if (privateName.test(entry.name)) continue;
    if (entry.isFile() && textTypes.test(entry.name)) reports.push({ name: entry.name, path: encoded(relative, 'report', entry.name), kind: 'report' });
    if (entry.isDirectory()) {
      const files = await entries(path.join(reportDir, entry.name));
      for (const file of files) if (file.isFile() && textTypes.test(file.name) && !privateName.test(file.name)) reports.push({
        name: file.name, group: entry.name, path: encoded(relative, 'report', entry.name, file.name), kind: 'report',
      });
      if (files.some((file) => file.isDirectory() && file.name === 'playwright-reports')) reports.push({
        name: 'playwright-reports', group: entry.name, path: encoded(relative, 'report', entry.name, 'playwright-reports'), kind: 'directory',
      });
    }
  }
  const title = withTitle && await specTitle(workspace, documents.find((row) => row.kind === 'spec')).catch(() => '');
  return { documents, reports, link, ...(title && { title }) };
}

export function reportCounts(json) {
  const stats = json?.stats || json?.summary || json;
  const count = (...keys) => keys.map((key) => stats?.[key]).find((value) => Number.isSafeInteger(value) && value >= 0);
  const metrics = { passed: count('expected', 'passed'), failed: count('unexpected', 'failed'), flaky: count('flaky'), skipped: count('skipped') };
  return Object.values(metrics).some((value) => value !== undefined) ? metrics : null;
}

export function reportMetrics(source) {
  let json;
  try { json = JSON.parse(source.replace(/^\uFEFF/, '')); } catch { return null; }
  const metrics = reportCounts(json);
  if (!metrics) return null;
  const failures = [];
  function inspect(suites, parent = []) {
    if (!Array.isArray(suites) || parent.length >= 12) return;
    for (const suite of suites) {
      if (failures.length >= 15) return;
      const title = [...parent, suite.title].filter(Boolean);
      for (const spec of Array.isArray(suite.specs) ? suite.specs : []) {
        for (const test of Array.isArray(spec.tests) ? spec.tests : []) {
          if (failures.length >= 15) return;
          if (test.status === 'unexpected') failures.push({
            name: [...title, spec.title].filter(Boolean).join(' › '),
            detail: (test.results?.at?.(-1)?.error?.message || '').slice(0, 800),
          });
        }
      }
      inspect(suite.suites, title);
    }
  }
  inspect(json?.suites);
  return { metrics, failures };
}

export async function readArtifact(workspace, key, relative) {
  const listing = await listArtifacts(workspace, key);
  const entry = [...listing.documents, ...listing.reports].find((item) => item.path === relative && item.kind !== 'directory');
  if (!entry) throw new Error('Không tìm thấy tài liệu trong work item đang chọn.');
  const file = await checkedPath(workspace.root, entry.path);
  if (!file) throw new Error('Tài liệu đã di chuyển hoặc bị xóa.');
  const handle = await open(file, 'r');
  try {
    const size = (await handle.stat()).size;
    const cap = Math.min(size, 3_000_000);
    const bytes = Buffer.alloc(cap);
    const { bytesRead } = await handle.read(bytes, 0, cap, 0);
    const text = bytes.subarray(0, bytesRead).toString('utf8').replace(/^\uFEFF/, '');
    return { ...entry, text: text.slice(0, 180_000), truncated: size > cap || text.length > 180_000,
      results: entry.kind === 'report' && entry.name.endsWith('.json') ? reportMetrics(text) : null };
  } finally { await handle.close(); }
}

export async function createRunFolder(workspace, item, runId) {
  const report = encoded(item.relative, 'report');
  const folder = await checkedPath(workspace.root, report, true);
  await mkdir(folder, { recursive: true });
  const name = new Date().toISOString().slice(0, 19).replaceAll(':', '-') + '-orbit-' + runId.slice(0, 8);
  const runPath = encoded(report, name);
  const destination = await checkedPath(workspace.root, runPath, true);
  await mkdir(destination);
  return runPath;
}
