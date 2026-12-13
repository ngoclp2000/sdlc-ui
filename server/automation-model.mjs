export const triggers = {
  created: 'Work item mới', spec: 'Spec thay đổi', tests: 'Testcase lỗi', completed: 'Luồng hoàn tất',
};
export const eventLabels = {
  pending: 'Chờ duyệt', skipped: 'Bỏ qua', rejected: 'Đã từ chối', expired: 'Hết hiệu lực',
  queued: 'Xếp hàng', running: 'Đang chạy', waiting: 'Chờ tại trạm', passed: 'Hoàn tất',
  failed: 'Có lỗi', stopped: 'Đã dừng', interrupted: 'Gián đoạn',
};
export const ruleDefaults = { name: '', trigger: 'created', module: '', release: '', mode: 'review',
  sourceId: '', flowId: '', minFailed: 1, cooldown: 15, hourly: 5 };
export const fileTrigger = (rule) => rule.trigger === 'created' || rule.trigger === 'spec' ||
  (rule.trigger === 'tests' && !rule.sourceId);
export const matchesScope = (rule, item) => (!rule.module || item.module === rule.module) &&
  (!rule.release || item.release === rule.release);
export const activeRun = (run) => ['running', 'queued', 'waiting'].includes(run.status);

export function normalizeRule(input, flows) {
  const str = (val, max) => {
    if (typeof val !== 'string' || val.length > max || /[\r\n\0]/.test(val)) throw new Error('Kiểm tra tên và phạm vi quy tắc.');
    return val.trim();
  };
  const number = (val, min, max) => {
    if (!Number.isSafeInteger(val) || val < min || val > max) throw new Error('Kiểm tra ngưỡng lỗi, thời gian nghỉ và giới hạn mỗi giờ.');
    return val;
  };
  const name = str(input.name, 100);
  const { trigger, mode, flowId } = input;
  if (!name || typeof trigger !== 'string' || !Object.hasOwn(triggers, trigger) || !['auto','review'].includes(mode)) {
    throw new Error('Nhập tên, sự kiện và chế độ chạy.');
  }
  const flow = flows.find((f) => f.id === flowId);
  if (!flow) throw new Error('Chọn luồng đã lưu trong checkout này.');
  const sourceId = ['completed','tests'].includes(trigger) ? input.sourceId || '' : '';
  const source = flows.find((f) => f.id === sourceId);
  if (!source && (sourceId || trigger === 'completed')) throw new Error('Chọn luồng nguồn trong checkout này.');
  if (sourceId === flowId) throw new Error('Luồng nguồn và luồng đích phải khác nhau.');
  return { name, trigger, mode, flowId, sourceId, sourceName: source?.name || '',
    module: str(input.module ?? '', 160), release: str(input.release ?? '', 160),
    cooldown: number(input.cooldown, 0, 1440), hourly: number(input.hourly, 1, 25),
    minFailed: trigger === 'tests' ? number(input.minFailed, 1, 10000) : 1 };
}

export function automationBoard(data, workspace) {
  const rules = data.automations.filter((r) => r.workspace === workspace).map((rule) => {
    const { baseline, candidates, flow, configDir, starts, ...row } = rule;
    const current = data.flows.find((f) => f.workspace === workspace && f.id === rule.flowId);
    return { ...row, flowName: flow.name, changed: JSON.stringify(current) !== JSON.stringify(flow),
      steps: flow.steps.map((s) => ({ name: s.name, skill: s.skill, prompt: s.prompt,
        autoFix: Boolean(s.gate?.autoFix), memory: s.memory?.length || 0 })),
      watching: Object.keys(baseline || {}).length, settling: Object.keys(candidates || {}).length };
  });
  const available = new Set(data.runs.filter((run) => run.workspace === workspace).map((run) => run.id));
  const events = data.automationEvents.filter((e) => e.workspace === workspace).map((e) => ({
    ...e, sourceAvailable: available.has(e.sourceRun), runAvailable: available.has(e.runId),
  }));
  return { rules, events };
}

export function automationSummary(data) {
  return Object.keys(data.workspaces).map((workspace) => {
    const rules = data.automations.filter((r) => r.workspace === workspace && r.enabled);
    return { workspace, latestItem: data.automationEvents.find((e) => e.workspace === workspace && e.signature)?.id,
      enabled: rules.length, errors: rules.filter((r) => r.error).length,
      pending: data.automationEvents.filter((e) => e.workspace === workspace && e.status === 'pending').length };
  });
}

export function invalidate(data, rule, reason) {
  for (const e of data.automationEvents) if (e.ruleId === rule.id && e.status === 'pending') {
    Object.assign(e, { status: 'expired', reason });
  }
}

export function startReason(data, rule, event, now) {
  if (!rule.enabled || event.revision !== rule.revision) return 'Quy tắc đã đổi hoặc tạm dừng.';
  if (event.lineage.includes(rule.flowId) || event.lineage.length >= 5) return 'Đã chặn vòng lặp hoặc chuỗi vượt 5 luồng.';
  if (data.runs.some((r) => r.workspace === rule.workspace && r.item === event.item && activeRun(r))) {
    return 'Work item đang bận hoặc chờ duyệt.';
  }
  const starts = rule.starts || [];
  if (starts.some((s) => s.item === event.item && now - s.at < rule.cooldown * 60000)) return 'Work item đang trong thời gian nghỉ.';
  if (starts.filter((s) => now - s.at < 3600000).length >= rule.hourly) return 'Đã đạt giới hạn trong 60 phút.';
  return '';
}

// Called from the same transaction that consumes the event and creates the run.
export function dispatch(data, rule, event, now, enqueue) {
  const reason = startReason(data, rule, event, now);
  if (reason) return Object.assign(event, { status: 'skipped', reason });
  const automation = { id: rule.id, name: rule.name, eventId: event.id, trigger: rule.trigger,
    lineage: [...event.lineage, rule.flowId] };
  const id = enqueue({ workspace: rule.workspace, item: event.item, configDir: rule.configDir, flow: rule.flow, automation });
  event.runId = id;
  event.status = 'queued';
  event.started = now;
  rule.starts = [...(rule.starts || []).filter((s) => now - s.at < 86400000), { item: event.item, at: now }];
  return event;
}

export function detect(data, rule, cause, now, makeId, enqueue) {
  const event = { id: makeId(), ruleId: rule.id, revision: rule.revision, workspace: rule.workspace,
    name: rule.name, trigger: rule.trigger, mode: rule.mode, flowName: rule.flow.name,
    at: now, status: 'pending', lineage: [], ...cause };
  const same = (e) => e.workspace === rule.workspace && e.item === event.item;
  for (const older of data.automationEvents) {
    if (same(older) && older.ruleId === rule.id && older.status === 'pending') {
      Object.assign(older, { status: 'expired', reason: 'Đã có sự kiện mới hơn.' });
    }
  }
  data.automationEvents.unshift(event);
  rule.lastAt = now;
  const reason = cause.reason || startReason(data, rule, event, now);
  if (reason) return Object.assign(event, { status: 'skipped', reason });
  if (rule.mode === 'auto') return dispatch(data, rule, event, now, enqueue);
  if (data.automationEvents.filter((e) => e.status === 'pending' && e.workspace === rule.workspace).length > 100) {
    return Object.assign(event, { status: 'skipped', reason: 'Đã có 100 yêu cầu chưa xử lý.' });
  }
  return event;
}

export function finishTriggers(data, run, now, makeId, enqueue) {
  if (!['passed', 'failed'].includes(run.status)) return;
  const [module, mid, id] = run.item.split('/');
  const gate = run.steps.findLast((step) => !step.reused && (step.gate?.metrics || step.gate?.invalid))?.gate;
  for (const rule of data.automations) {
    if (!rule.enabled || rule.workspace !== run.workspace || !matchesScope(rule, { module, release: id ? mid : '' })) continue;
    if (rule.sourceId && run.flow.id !== rule.sourceId) continue;
    const success = rule.trigger === 'completed' && run.status === 'passed';
    const tests = rule.trigger === 'tests' && gate?.metrics && !gate.invalid;
    const failed = tests && gate.metrics.failed >= rule.minFailed;
    const replaced = rule.trigger === 'completed' && !success;
    if ((tests && !failed) || replaced) {
      for (const event of data.automationEvents) {
        if (event.status === 'pending' && event.ruleId === rule.id && event.item === run.item && event.sourceRun) {
          Object.assign(event, { status: 'expired', reason: replaced ? 'Luồng nguồn vừa chạy lại và có lỗi.' :
            'Kết quả kiểm thử mới không còn vượt ngưỡng lỗi.' });
        }
      }
    }
    if (!success && !failed) continue;
    detect(data, rule, { item: run.item, sourceRun: run.id, lineage: run.automation?.lineage || [run.flow.id],
      detail: run.flow.name + (success ? ' đã hoàn tất' : ' · ' + gate.metrics.failed + ' ca lỗi sau kiểm thử') }, now, makeId, enqueue);
  }
}

export function syncEvents(data) {
  const runs = new Map(data.runs.map((r) => [r.id, r]));
  const counts = new Map();
  data.automationEvents = data.automationEvents.filter((e) => {
    const run = runs.get(e.runId);
    if (run) {
      e.status = run.status;
      if (run.status === 'failed') e.reason = run.preflight?.blocked || run.steps.some((step) => step.preflight?.blocked)
        ? 'Preflight đã chặn. Mở Cockpit để kiểm tra.' : 'Luồng có lỗi. Mở Cockpit để kiểm tra.';
    }
    if (e.status === 'pending' || activeRun(e)) return true;
    const count = (counts.get(e.workspace) || 0) + 1;
    counts.set(e.workspace, count);
    return count <= 200;
  });
}
