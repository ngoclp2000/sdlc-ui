import { normalizeFlow } from './sdlc-model.mjs';

export function visiblePresets(data) {
  return data.presets.filter((row) => !row.workspace || row.workspace === data.active);
}

export function editPreset(data, action, input, makeId) {
  if (!data.active || !input) throw new Error('Chọn checkout trước.');
  const old = input.id && visiblePresets(data).find((entry) => entry.id === input.id);
  if (input.id && !old) throw new Error('Mẫu không còn trong thư viện.');
  if (action === 'removePreset' && old) {
    data.presets = data.presets.filter((row) => row !== old);
    return true;
  }
  if (action === 'pinPreset' && old) {
    old.pinned = !old.pinned;
    return true;
  }
  if (action !== 'savePreset' || !['agent', 'bundle'].includes(input.kind) || (old && old.kind !== input.kind)) {
    throw new Error('Loại mẫu không hợp lệ.');
  }
  const single = input.kind === 'agent';
  if (single && input.steps?.length !== 1) throw new Error('Mẫu agent cần đúng một trạm.');
  const flow = normalizeFlow({ name: input.name, steps: single ?
    [{ ...input.steps[0], onSuccess: 'next', onFailure: 'stop', position: null }] : input.steps });
  // Shared templates must never carry references into another checkout.
  if (input.shared === true) for (const step of flow.steps) delete step.memory;
  const preset = { ...flow, kind: input.kind, id: old?.id || makeId(), pinned: old?.pinned || false,
    workspace: input.shared === true ? '' : data.active,
    description: String(input.description ?? '').trim().slice(0, 500) };
  if (old) Object.assign(old, preset);
  else data.presets.unshift(preset);
  return preset.id;
}
