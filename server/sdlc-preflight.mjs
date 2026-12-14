import { constants } from 'node:fs';
import { access, open, stat } from 'node:fs/promises';
import path from 'node:path';
import { homedir } from 'node:os';
import { catalog } from './catalog.mjs';
import { checkedPath, getWorkItem } from './sdlc-workspace.mjs';
import { stepForRun } from './sdlc-model.mjs';
import { checkResult, checksFor, preflightReport } from './preflight.mjs';

const dataLimit = 4 * 1024 * 1024;
async function document(workspace, relative, json) {
  const file = await checkedPath(workspace.root, relative);
  const missing = { detail: relative, fix: 'Bổ sung tệp vào đúng thư mục hoặc cập nhật đường dẫn checkout.' };
  if (!file) return missing;
  const info = await stat(file);
  if (!info.isFile() || !info.size) return { ...missing, fix: 'Cần tệp có nội dung tại đường dẫn này.' };
  if (json && info.size > dataLimit) return { detail: relative, fix: 'Tệp vượt 4 MiB. Tách dữ liệu hoặc đổi mức kiểm tra nếu đã tự xác minh.' };
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(json ? info.size : Math.min(info.size, 16384));
    let size = 0;
    while (size < buffer.length) {
      const { bytesRead } = await handle.read(buffer, size, buffer.length - size, size);
      if (!bytesRead) break;
      size += bytesRead;
    }
    const text = buffer.toString('utf8', 0, size).trim();
    if (!text) return { ...missing, fix: 'Kiểm tra lại nội dung tệp trống.' };
    if (json) {
      try { JSON.parse(text); } catch {
        return { detail: relative, fix: 'JSON không hợp lệ. Sửa cú pháp test data rồi kiểm tra lại.' };
      }
    }
    return { ok: true, detail: relative };
  } finally { await handle.close(); }
}

async function playwright(workspace) {
  const folders = new Set([path.posix.dirname(workspace.testData), '.specify/tests', 'tests', '.']);
  for (const folder of folders) {
    for (const extension of ['ts', 'js', 'mts', 'mjs', 'cts', 'cjs']) {
      const relative = path.posix.join(folder, 'playwright.config.' + extension);
      const result = await document(workspace, relative, false);
      if (result.ok) return result;
    }
  }
  return { detail: 'Chưa tìm thấy playwright.config.*',
    fix: 'Kiểm tra cấu hình trong thư mục gốc, tests, .specify/tests hoặc thư mục cha của test data. Nếu dùng --config riêng, có thể đặt mức Cảnh báo.' };
}

async function reportAccess(workspace, item, runPath, step) {
  const relative = runPath || item.relative + '/report';
  const label = 'Thư mục báo cáo';
  try {
    const folder = await checkedPath(workspace.root, relative);
    if (!folder && runPath) throw new Error();
    const parent = folder || item.folder;
    const info = await stat(parent);
    if (!info.isDirectory() || (process.platform !== 'win32' && !(info.mode & 0o222))) throw new Error();
    await access(parent, constants.W_OK | constants.X_OK);
    if (runPath) {
      for (const name of [step.output, step.gate?.report, 'orbit-run.md'].filter(Boolean)) {
        if (await checkedPath(workspace.root, relative + '/' + name)) {
          return { key: 'reports', label, status: 'block', detail: 'Đã có tệp ' + name,
            fix: 'Kiểm tra tệp trùng tên trong thư mục lần chạy. Orbit không ghi đè báo cáo.' };
        }
      }
    }
    return { key: 'reports', label, status: 'pass', detail: relative + (folder ? ' · Có quyền ghi' : ' · Có quyền tạo') };
  } catch {
    return { key: 'reports', label, status: 'block', detail: relative,
      fix: 'Kiểm tra quyền tạo và ghi thư mục. Không dùng liên kết hoặc tệp thay cho thư mục.' };
  }
}

async function checkReuse(workspace, run, from) {
  const files = run.steps.slice(0, from).flatMap((step) => [step.reportFile, step.gate?.reportFile]).filter(Boolean);
  if (!files.length) return [];
  const row = { key: 'reuse', label: 'Báo cáo dùng lại' };
  for (const relative of files) {
    try {
      const file = await checkedPath(workspace.root, relative);
      if (!file || !(await stat(file)).isFile()) throw new Error();
      await access(file, constants.R_OK);
    } catch {
      return [{ ...row, status: 'block', detail: relative, fix: 'Khôi phục tệp của lần chạy trước hoặc chọn chạy lại cả luồng.' }];
    }
  }
  return [{ ...row, status: 'pass', detail: files.length + ' tệp từ các bước trước.' }];
}

export async function inspectTask(task, workspace, { from, clock, probe, agents, occupancy, signal, memories = [], single = false, runPath, resumingFix }) {
  const checks = occupancy ? [occupancy] : [];
  const report = () => preflightReport(task, workspace.name, checks, clock(), from);
  const steps = task.flow.steps.map((_, index) => stepForRun(task, index));
  const step = steps[from];
  if (!step) return report();
  let item;
  try { item = await getWorkItem(workspace, task.item); }
  catch {
    checks.push({ key: 'folder', label: 'Thư mục work item', detail: task.item, status: 'block',
      fix: 'Kiểm tra checkout, đường dẫn spec và thư mục work item. Không dùng liên kết.' });
    return report();
  }
  checks.push({ key: 'folder', label: 'Thư mục work item', detail: item.relative, status: 'pass' });
  checks.push(await reportAccess(workspace, item, runPath, resumingFix ? { output: step.output } : step));
  if (!single && task.retry && !runPath) checks.push(...await checkReuse(workspace, task, from));

  const config = task.configDir || path.join(homedir(), '.claude');
  const cache = new Map();
  function once(key, read) {
    if (!cache.has(key)) cache.set(key, read());
    return cache.get(key);
  }
  async function resolve({ key, name }) {
    if (key === 'playwright') return once(key, () => playwright(workspace));
    if (key === 'agent') {
      const names = await once(key, () => agents(workspace, config));
      return { ok: names.includes(name), detail: name && names.includes(name) ? 'Đã tìm thấy định nghĩa.' : 'Chưa xác minh được agent chính.',
        fix: 'Kiểm tra tên agent trong .claude/agents của dự án hoặc thư mục Claude cá nhân. Agent tích hợp có thể không có tệp.' };
    }
    if (key === 'skill') {
      const list = await once(key, () => catalog(config, { cwd: workspace.root, main: [], children: [] }));
      const skill = list.skills.find((row) => row.name === name && row.scope !== 'observed');
      if (!skill) return { detail: 'Chưa tìm thấy skill hoặc lệnh cục bộ.', fix: 'Kiểm tra skills, commands hoặc bật plugin trong /plugin và dùng đúng tên plugin:skill.' };
      if ((skill.projectMode || skill.mode) === 'off') return { detail: 'Skill đang tắt.', fix: 'Kiểm tra quy tắc ở Skills & Tools và cấu hình dự án.' };
      if (skill.scope === 'plugin') return { ok: true, detail: 'Đã tìm thấy trong plugin ' + skill.plugin + '.' };
      return { ok: true, detail: skill.scope === 'project' ? 'Đã tìm thấy trong dự án.' : 'Đã tìm thấy trong cấu hình cá nhân.' };
    }
    return once(key, () => document(workspace, key === 'testData' ? item.dataPath : item.relative + '/' + key + '.md', key === 'testData'));
  }
  const rules = checksFor(steps, from, single, memories, task.item);
  const [cli, ...results] = await Promise.all([
    probe?.(workspace, task.configDir, signal),
    ...rules.map(async (rule) => {
      if (rule.key === 'autoFix' || rule.key === 'memory') return rule;
      try {
        const result = await resolve(rule);
        return checkResult(rule, result.ok, result.detail, result.fix);
      } catch {
        return checkResult(rule, false, 'Không đọc được tài nguyên.', 'Kiểm tra quyền đọc và đường dẫn. Orbit không kiểm tra tài liệu qua liên kết.');
      }
    }),
  ]);
  signal?.throwIfAborted();
  if (cli) checks.push(cli);
  checks.push(...results);
  return report();
}
