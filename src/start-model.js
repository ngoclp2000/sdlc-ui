import { defaultStep } from '../server/sdlc-model.mjs';

export function firstReview() {
  return { name: 'Rà soát đặc tả', steps: [{ ...defaultStep, name: 'Rà soát spec',
    prompt: 'Đọc {{specPath}} của work item #{{workItem}}. Tóm tắt tiêu chí nghiệm thu và liệt kê câu hỏi cần làm rõ. Không sửa mã nguồn.',
    preflight: { spec: 'required' } }] };
}

const fold = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd');
export function searchItems(items, query, occupied) {
  const terms = fold(query).split(/[\s/#]+/).filter(Boolean);
  const matches = !terms.length ? items : items.filter(({ id, title, module, release }) => {
    const text = fold([id, title, module, release].join(' '));
    return terms.every((term) => text.includes(term));
  });
  if (!occupied?.size) return matches;
  const ready = [], busy = [];
  for (const row of matches) (occupied.has(row.key) ? busy : ready).push(row);
  return ready.concat(busy);
}

// Match by full item path within the selected checkout. An ID can be reused across releases.
export function activityFor({ active, overview, automationSummary = [] }) {
  const local = (row) => row.workspace === active;
  const queue = overview.active.filter(local);
  const issues = overview.issues.filter((r) => local(r) && !r.retryPending);
  const requests = automationSummary.find(local);
  const actions = queue.filter((row) => row.status === 'waiting');
  if (requests?.pending) actions.push({ id: 'pending', status: 'pending', count: requests.pending });
  if (requests?.errors) actions.push({ id: 'scan', status: 'scan', count: requests.errors });
  actions.push(...issues);
  const running = queue.filter((row) => row.status !== 'waiting');
  return { actions, running, upcoming: overview.upcoming.filter(local),
    occupied: new Map(queue.map((row) => [row.item, row])) };
}
