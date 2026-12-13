import { createHash } from 'node:crypto';
import { open, stat } from 'node:fs/promises';
import { checkedPath, getWorkItem, listArtifacts, scanWorkItems } from './sdlc-workspace.mjs';
import { mapLimited } from './sdlc-release.mjs';
import { automationReport } from './sdlc-playwright.mjs';
import { detect, matchesScope } from './automation-model.mjs';

export const scanInterval = 15000;
const stableMs = 5000;
const digest = (text) => createHash('sha256').update(text).digest('hex');
const absent = { signature: '', at: 0 };

async function inspectFile(workspace, item, trigger, cache) {
  const { relative, folder } = await getWorkItem(workspace, item.key);
  if (trigger === 'created') return { signature: 'present', at: (await stat(folder)).birthtimeMs, detail: 'Đã xuất hiện thư mục work item' };
  let path, filename, info;
  if (trigger === 'spec') {
    path = relative + '/spec.md';
    filename = await checkedPath(workspace.root, path);
    if (!filename) return absent;
    info = await stat(filename);
    if (!info.isFile() || info.size > 4 * 1024 * 1024) throw new Error('Spec không hợp lệ hoặc vượt 4 MiB.');
  } else {
    // Orbit-owned reports are handled at the final gate, never on an
    // intermediate failure that Auto Fix may still resolve.
    const { reports } = await listArtifacts(workspace, item.key);
    for (const file of reports) {
      if (file.name !== 'results.json' || /-orbit-[0-9a-f]{8}$/i.test(file.group || '')) continue;
      const candidate = await checkedPath(workspace.root, file.path);
      if (!candidate) continue;
      const meta = await stat(candidate);
      if (meta.isFile() && (!info || meta.mtimeMs > info.mtimeMs)) {
        info = meta; path = file.path; filename = candidate;
      }
    }
    if (!info) return absent;
  }
  const key = workspace.root + '\0' + path;
  const fingerprint = [info.mtimeMs, info.ctimeMs, info.ino, info.size].join('/');
  if (cache.get(key)?.fingerprint === fingerprint) return cache.get(key).value;
  let value;
  if (trigger === 'spec') {
    const handle = await open(filename, 'r');
    try {
      const bytes = Buffer.alloc(info.size);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) throw new Error('Đang ghi spec.');
        offset += bytesRead;
      }
      if (!bytes.toString('utf8').trim()) throw new Error('Spec trống.');
      value = { signature: digest(bytes), at: info.mtimeMs, detail: 'Nội dung spec.md đã thay đổi' };
    } finally { await handle.close(); }
  } else {
    const summary = await automationReport(filename);
    if (!summary.total || summary.inconsistent || summary.metrics.interrupted || summary.metrics.unknown) {
      throw new Error('Báo cáo chưa đầy đủ hoặc thống kê không khớp.');
    }
    const failed = summary.metrics.failed;
    value = { signature: digest(path + summary.digest), at: info.mtimeMs, failed,
      detail: failed + ' ca lỗi · ' + path.slice(relative.length + 1) };
  }
  const final = await stat(filename);
  if ([final.mtimeMs, final.ctimeMs, final.ino, final.size].join('/') !== fingerprint) throw new Error('Tệp đang thay đổi.');
  if (cache.size >= 4000) cache.delete(cache.keys().next().value);
  cache.set(key, { fingerprint, value });
  return value;
}

export async function scanRules(workspace, rules, cache) {
  if (!await checkedPath(workspace.root, workspace.specs)) throw new Error('Không tìm thấy thư mục spec. Orbit giữ nguyên mốc cũ.');
  const items = await scanWorkItems(workspace);
  const observations = new Map(rules.map((r) => [r.id, {}]));
  await mapLimited(items, async (item) => {
    const seen = new Map();
    for (const rule of rules) {
      if (!matchesScope(rule, item)) continue;
      if (!seen.has(rule.trigger)) {
        try { seen.set(rule.trigger, await inspectFile(workspace, item, rule.trigger, cache)); }
        catch (err) { seen.set(rule.trigger, { error: err.code ? 'Không đọc được tệp.' : err.message }); }
      }
      observations.get(rule.id)[item.key] = seen.get(rule.trigger);
    }
  });
  return observations;
}

export function initializeScan(rule, snapshot) {
  rule.baseline = {};
  rule.candidates = {};
  for (const [key, row] of Object.entries(snapshot)) {
    rule.baseline[key] = row.error ? null : { signature: row.signature, at: row.at };
  }
  rule.error = scanProblem(snapshot);
}

function scanProblem(snapshot) {
  const invalid = Object.entries(snapshot).filter(([, row]) => row.error);
  if (!invalid.length) return '';
  const [key, row] = invalid[0];
  return invalid.length + ' mục chưa đọc được · ' + key + ' · ' + row.error;
}

// Idle scans should not clone the run history or rewrite large SQLite baselines.
export function unchangedScan(rule, snapshot) {
  if (rule.error !== scanProblem(snapshot) || Object.keys(rule.candidates).length) return false;
  return Object.entries(snapshot).every(([item, row]) => row.error || rule.baseline[item]?.signature === row.signature);
}

export function processScan(data, rule, snapshot, now, makeId, enqueue) {
  rule.error = scanProblem(snapshot);
  const candidates = {};
  for (const [item, row] of Object.entries(snapshot)) {
    if (row.error) continue;
    const old = rule.baseline[item];
    const changed = old?.signature !== row.signature;
    if (!changed) continue;
    const firstSeen = old === undefined;
    const isEvent = rule.trigger === 'created' ? firstSeen :
      rule.trigger === 'spec' ? !!old && !!row.signature :
      row.failed >= rule.minFailed && (!old || row.at >= old.at);
    const pending = data.automationEvents.find((e) => e.ruleId === rule.id && e.item === item && e.signature && e.status === 'pending');
    if (pending && pending.signature !== row.signature) Object.assign(pending, { status: 'expired', reason: 'Tệp đã thay đổi.' });
    if (isEvent) {
      const prior = rule.candidates[item];
      const candidate = prior?.signature === row.signature ? prior : { signature: row.signature, since: now };
      if (now - candidate.since < stableMs) { candidates[item] = candidate; continue; }
      const generated = data.runs.some((r) => r.workspace === rule.workspace && r.item === item && r.automation && r.start != null &&
        row.at >= r.start && row.at <= (r.end ?? now));
      detect(data, rule, { item, signature: row.signature, detail: row.detail,
        ...(generated && { reason: 'Thay đổi trong lúc Automation chạy. Bỏ qua để tránh tự kích hoạt.' }) }, now, makeId, enqueue);
    }
    // Keep the high-water mark for reports, so deleting the newest report
    // never replays a previous failure.
    if (rule.trigger !== 'tests' || !old || row.at >= old.at) {
      rule.baseline[item] = { signature: row.signature, at: row.at };
    }
  }
  rule.candidates = candidates;
}

export async function checkEvidence(workspace, event) {
  await getWorkItem(workspace, event.item);
  if (!event.signature) return;
  const row = await inspectFile(workspace, { key: event.item }, event.trigger, new Map());
  if (row.signature !== event.signature) throw new Error('Sự kiện đã cũ. Quét lại trước khi chạy.');
}
