// Shared by the desktop runner, editor and read-only examples.
export const phases = { analyze: 'Phân tích', fix: 'Sửa code', verify: 'Kiểm thử lại' };
export const defaultFix = {
  rounds: 2, minutes: 15, tokens: 500000, scope: 'all', history: 'new', approval: true,
  analyze: '', fix: '', verify: '',
};

export function normalizeFix(value) {
  const invalid = () => { throw new Error('Kiểm tra cấu hình Auto Fix & Verify.'); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const { scope, history, approval } = value;
  if (!['all', 'failed'].includes(scope) || !['new', 'keep'].includes(history) || typeof approval !== 'boolean') invalid();
  function positive(key, cap) {
    const raw = value[key];
    const n = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
    if (!Number.isSafeInteger(n) || n < 1 || n > cap) invalid();
    return n;
  }
  const config = { scope, history, approval, rounds: positive('rounds', 10), minutes: positive('minutes', 1440),
    tokens: positive('tokens', Number.MAX_SAFE_INTEGER) };
  for (const key of Object.keys(phases)) {
    const name = value[key] ?? '';
    if (typeof name !== 'string' || name.length > 120) invalid();
    const skill = name.trim().replace(/^\//, '');
    if (skill && !/^[\w-]+(?:[.:][\w-]+)*$/.test(skill)) invalid();
    config[key] = skill;
  }
  return config;
}

export function needsFix(config, gate) {
  return Boolean(config?.autoFix && gate?.metrics?.failed && gate.reasons.length && !gate.invalid &&
    (config.maxTokens == null || (gate.tokens != null && gate.tokens <= config.maxTokens)));
}

export function fixReview(gate, id) {
  const number = gate.repair.rounds.length + 1;
  return { ...gate, status: 'waiting', fixPending: true, reviewId: id,
    reasons: ['Auto Fix · Chờ duyệt vòng ' + number + ' trước khi sửa code.', ...gate.reasons] };
}

export function fixDelta(before, after) {
  const was = new Map(before.map((row) => [row.id, row.status]));
  let fixed = 0, regression = 0;
  const changes = [];
  for (const row of after) {
    const from = was.get(row.id);
    if (row.status === from) continue;
    if (from === 'failed' && row.status === 'passed') fixed++;
    if (row.status === 'failed') regression++;
    if (changes.length < 50) changes.push({ name: [row.project, row.title].filter(Boolean).join(' · ').slice(0, 250),
      from, to: row.status });
  }
  return { fixed, regression, changes };
}
