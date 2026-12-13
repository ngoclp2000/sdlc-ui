import { randomUUID } from 'node:crypto';
import { automationBoard, dispatch, fileTrigger, invalidate, matchesScope, normalizeRule, startReason } from './automation-model.mjs';
import { checkEvidence, initializeScan, processScan, scanInterval, scanRules, unchangedScan } from './automation-scan.mjs';
import { occupancy } from './preflight.mjs';
import { workItemParts } from './sdlc-model.mjs';

function checkout(data, input) {
  if (!data.active || input?.workspace !== data.active) throw new Error('Checkout đã thay đổi. Mở lại Automation.');
  return data.active;
}

function ruleFor(data, input) {
  const workspace = checkout(data, input);
  const rule = data.automations.find((r) => r.id === input.id && r.workspace === workspace);
  if (!rule || rule.revision !== input.revision) throw new Error('Quy tắc đã thay đổi. Mở lại để kiểm tra.');
  return rule;
}

function pending(data, input) {
  const workspace = checkout(data, input);
  const event = data.automationEvents.find((e) => e.workspace === workspace && e.id === input.eventId);
  if (event?.status !== 'pending') throw new Error('Yêu cầu đã được xử lý hoặc hết hiệu lực.');
  const rule = ruleFor(data, { workspace, id: event.ruleId, revision: event.revision });
  return { event, rule };
}

export function createAutomation({ read, store, enqueue, inspect, clock, config, pump, onScan }) {
  const cache = new Map();
  const lastChecked = new Map();
  let running;
  let lastScan;
  let closing = false;

  function saveAutomation(input) {
    return store((next) => {
      const workspace = checkout(next, input);
      const old = input.id ? ruleFor(next, input) : null;
      const flows = next.flows.filter((f) => f.workspace === workspace);
      const draft = normalizeRule(input, flows);
      if (next.automations.some((r) => r !== old && r.workspace === workspace && r.name === draft.name)) {
        throw new Error('Tên quy tắc đã có trong checkout này.');
      }
      const flow = structuredClone(flows.find((f) => f.id === draft.flowId));
      const rule = { ...draft, id: old?.id || randomUUID(), workspace, flow, configDir: config(),
        revision: randomUUID(), enabled: false, updated: clock(), starts: old?.starts || [] };
      if (old) {
        invalidate(next, old, 'Quy tắc đã được chỉnh sửa.');
        next.automations.splice(next.automations.indexOf(old), 1);
      }
      next.automations.unshift(rule);
      return { id: rule.id };
    });
  }

  async function setAutomation(input) {
    const rule = ruleFor(read(), input);
    if (!['enable','pause','delete'].includes(input.action)) throw new Error('Thao tác không hợp lệ.');
    const enable = input.action === 'enable';
    if (enable && rule.enabled) throw new Error('Quy tắc đã bật.');
    const snapshot = enable && fileTrigger(rule) ?
      (await scanRules(read().workspaces[rule.workspace], [rule], cache)).get(rule.id) : {};
    return store((next) => {
      const current = ruleFor(next, input);
      invalidate(next, current, 'Quy tắc đã tạm dừng hoặc bị xóa.');
      if (input.action === 'delete') next.automations.splice(next.automations.indexOf(current), 1);
      else {
        initializeScan(current, snapshot);
        Object.assign(current, { enabled: enable, revision: randomUUID(), updated: clock(), lastScan: enable ? clock() : null });
      }
      return true;
    });
  }

  async function scanAll(only) {
    const data = read();
    const groups = new Map();
    for (const rule of data.automations) {
      if ((only && rule.workspace !== only) || !rule.enabled || !fileTrigger(rule)) continue;
      if (!groups.has(rule.workspace)) groups.set(rule.workspace, []);
      groups.get(rule.workspace).push(rule);
    }
    for (const [id, rules] of groups) {
      if (closing) return;
      let observed;
      try { observed = await scanRules(data.workspaces[id], rules, cache); }
      catch { /* An unavailable checkout must not reset its baseline. */ }
      if (closing) return;
      const time = clock();
      lastChecked.set(id, time);
      if (observed && rules.every((rule) => unchangedScan(rule, observed.get(rule.id)))) {
        onScan();
        continue;
      }
      await store((next) => {
        let changed = false;
        for (const ref of rules) {
          const rule = next.automations.find((r) => r.id === ref.id && r.enabled && r.revision === ref.revision);
          if (!rule) continue;
          changed = true;
          rule.lastScan = time;
          if (!observed) rule.error = 'Không quét được thư mục spec. Kiểm tra đường dẫn và quyền truy cập.';
          else processScan(next, rule, observed.get(ref.id), clock(), randomUUID, (task) => enqueue(next, task));
        }
        return changed || undefined;
      });
      pump();
    }
  }

  function scan(only) {
    if (closing || running) return running;
    const now = clock();
    if (!only && lastScan != null && now >= lastScan && now - lastScan < scanInterval) return;
    if (!read().automations.some((rule) => rule.enabled && fileTrigger(rule))) return;
    if (!only) lastScan = now;
    running = scanAll(only).finally(() => { running = null; });
    return running;
  }

  async function preflight(input) {
    const data = read();
    const workspace = checkout(data, input);
    let rule, item, event;
    if (input.eventId) {
      ({ event, rule } = pending(data, input));
      item = event.item;
    } else {
      rule = ruleFor(data, input);
      item = input.item;
      if (!item || !matchesScope(rule, workItemParts(item))) throw new Error('Chọn work item thuộc phạm vi quy tắc.');
    }
    const record = { workspace, flow: rule.flow, item, configDir: rule.configDir };
    const report = await inspect(record, { occupancy: occupancy(data.runs, record) });
    let reason = startReason(data, { ...rule, enabled: true }, event || { item, revision: rule.revision, lineage: [] }, clock());
    if (event && !reason) {
      try { await checkEvidence(data.workspaces[workspace], event); }
      catch (error) { reason = error.message; }
    }
    report.checks.unshift({ key: 'automation', label: 'Workflow Automation', status: reason ? 'block' : 'pass',
      detail: reason || event?.detail || 'Sự kiện giả định khớp phạm vi. Chưa tạo lượt chạy.' });
    if (reason) report.blocked = true;
    return report;
  }

  async function decideAutomation(input) {
    if (typeof input.approved !== 'boolean') throw new Error('Chọn duyệt hoặc từ chối.');
    if (input.approved) {
      const report = await preflight(input);
      const issue = report.checks.find((c) => c.status === 'block');
      if (issue) throw new Error(issue.label + ' · ' + issue.detail);
    }
    const result = await store((next) => {
      const { rule, event } = pending(next, input);
      if (!input.approved) {
        Object.assign(event, { status: 'rejected', reason: 'Bạn đã từ chối.' });
        return { rejected: true };
      }
      const reason = startReason(next, rule, event, clock());
      if (reason) throw new Error(reason);
      dispatch(next, rule, event, clock(), (task) => enqueue(next, task));
      return { id: event.runId };
    });
    pump();
    return result;
  }

  return {
    scan, preflight, close() { closing = true; return running?.catch(() => {}); },
    actions: {
      saveAutomation, setAutomation, decideAutomation,
      automationBoard(input) {
        const workspace = checkout(read(), input);
        const board = automationBoard(read(), workspace);
        for (const rule of board.rules) if (rule.enabled && fileTrigger(rule)) {
          rule.lastScan = Math.max(rule.lastScan, lastChecked.get(workspace) || 0);
        }
        return board;
      },
      async scanAutomation(input) {
        while (running) await running;
        await scan(checkout(read(), input));
        return true;
      },
    },
  };
}
