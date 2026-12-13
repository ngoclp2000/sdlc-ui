// Ordinary "next" follows the list. A fixed link keeps its destination on reorder.
export const outcomes = ['onSuccess', 'onFailure'];
export const linkTo = (index) => 'step:' + index;

export function destination(action, index, count) {
  if (action === 'stop') return null;
  if (action === 'next') return index + 1 < count ? index + 1 : null;
  const target = Number(/^step:(\d+)$/.exec(action)?.[1]);
  if (!Number.isInteger(target) || target <= index || target >= count) {
    throw new Error('Trạm ' + (index + 1) + ' chỉ được nối tới trạm phía sau trong danh sách.');
  }
  return target;
}

export function routeAfter(steps, index, status) {
  const step = steps[index];
  const action = status === 'failed' ? step.onFailure : step.onSuccess;
  const target = destination(action, index, steps.length);
  const skipped = target === null ? [] : steps.slice(index + 1, target).map(({ name }) => ({ name, status: 'skipped' }));
  return { target, skipped };
}

export function unreachable(steps) {
  const seen = new Set([0]);
  const missing = [];
  steps.forEach((step, index) => {
    if (!seen.has(index)) missing.push(index + 1);
    else for (const key of outcomes) {
      const target = destination(step[key], index, steps.length);
      if (target !== null) seen.add(target);
    }
  });
  return missing;
}

export function resequence(steps, from, to) {
  const ordered = steps.slice();
  const [moved] = ordered.splice(from, 1);
  if (to !== null) ordered.splice(to, 0, moved);
  let disconnected = false;
  const next = ordered.map((step, index) => {
    const copy = { ...step };
    for (const key of outcomes) {
      if (!step[key]?.startsWith('step:')) continue;
      const target = ordered.indexOf(steps[Number(step[key].slice(5))]);
      if (target <= index) {
        disconnected = true;
        copy[key] = 'stop';
      } else copy[key] = linkTo(target);
    }
    return copy;
  });
  return { steps: next, disconnected };
}

// Dry runs evaluate the same decisions without invoking Claude or writing reports.
export function previewRoute(steps, failAt) {
  const path = [];
  for (let index = 0; index !== null;) {
    const status = index === failAt ? 'failed' : 'passed';
    path.push({ index, status });
    index = routeAfter(steps, index, status).target;
  }
  return path;
}
