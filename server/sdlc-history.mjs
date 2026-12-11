export function recordStepInput(data, flow, step, field, before, origin, id, at) {
  const after = step[field] ?? '';
  if (before === after) return;
  data.stepHistory.unshift({ id, workspace: flow.workspace, flowId: flow.id, stepId: step.id, field, before, after, origin, at });
}

export function recordEditorChanges(data, previous, flow, makeId, at) {
  if (!previous) return;
  const oldSteps = new Map(previous.steps.map((step) => [step.id, step]));
  for (const step of flow.steps) {
    const old = oldSteps.get(step.id);
    if (!old) continue;
    for (const field of ['prompt', 'skill']) {
      recordStepInput(data, flow, step, field, old[field] ?? '', { kind: 'editor' }, makeId(), at);
    }
  }
}

export function stepInputHistory(data, { flowId, stepId } = {}) {
  const availableRuns = new Set(data.runs.filter((run) => run.workspace === data.active).map(({ id }) => id));
  return data.stepHistory.filter((entry) => entry.workspace === data.active && entry.flowId === flowId && entry.stepId === stepId)
    .map((entry) => ({ ...entry, runAvailable: availableRuns.has(entry.origin.runId) }));
}

export function restoreStepInput(data, { changeId, expected } = {}, id, at) {
  const change = data.stepHistory.find((entry) => entry.id === changeId && entry.workspace === data.active);
  const flow = data.flows.find((row) => row.id === change?.flowId && row.workspace === data.active);
  const index = flow?.steps.findIndex((step) => step.id === change?.stepId) ?? -1;
  if (index < 0) throw new Error('Không tìm thấy bước tương ứng trong luồng đã lưu.');
  const { field } = change;
  const current = flow.steps[index][field] ?? '';
  if (change.before !== current && current !== expected) throw new Error('Cấu hình bước đã thay đổi. Xem lại lịch sử trước khi khôi phục.');
  const step = { ...flow.steps[index], [field]: change.before };
  const steps = flow.steps.map((entry, position) => position === index ? step : entry);
  const restored = { ...flow, steps };
  recordStepInput(data, restored, step, field, current, { kind: 'restore', changeId: change.id, at: change.at }, id, at);
  data.flows = data.flows.map((entry) => entry === flow ? restored : entry);
  return { flow: restored, index, field };
}
