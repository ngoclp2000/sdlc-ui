import { promptTokens } from './usage.mjs';

export const contextThresholds = [60, 70, 80, 90, 95];
export const tokenThresholds = [50_000, 100_000, 250_000, 500_000, 1_000_000, 2_000_000];
export const referenceLimits = [32_000, 128_000, 200_000, 500_000, 1_000_000];
const defaultSettings = { contextPercent: 80, tokens: 250_000, limits: {} };
const formatter = new Intl.NumberFormat('vi-VN');

export function usageAlertSettings(settings) {
  const limits = Object.fromEntries(Object.entries(settings?.limits || {}).filter(([model, limit]) =>
    model.length <= 120 && referenceLimits.includes(limit)).slice(0, 36));
  return {
    contextPercent: contextThresholds.includes(settings?.contextPercent) ? settings.contextPercent : defaultSettings.contextPercent,
    tokens: tokenThresholds.includes(settings?.tokens) ? settings.tokens : defaultSettings.tokens,
    limits,
  };
}

export function readUsageAlertQuery(value) {
  if (!value || value.length > 6_000) return defaultSettings;
  try { return usageAlertSettings(JSON.parse(value)); }
  catch { return defaultSettings; }
}

export function contextCapacity(context, limits) {
  if (!context) return null;
  const model = context.model || 'default';
  return context.limit || (limits && Object.hasOwn(limits, model) ? limits[model] : null);
}

export function agentUsageWarnings(usage, settings = defaultSettings) {
  const warnings = new Map();
  for (const agent of usage?.agents || []) {
    const context = usage.context?.[agent.id];
    const limit = contextCapacity(context, settings.limits);
    const entries = [];
    const tokens = promptTokens(agent) + agent.output;
    if (limit && context.tokens != null && context.tokens * 100 >= limit * settings.contextPercent) {
      const percent = Math.floor(context.tokens * 100 / limit);
      entries.push({
        kind: 'context', time: context.time, value: percent,
        label: `Context ${percent}%`, detail: `${formatter.format(context.tokens)} / ${formatter.format(limit)} token trong context`,
      });
    }
    if (tokens >= settings.tokens) {
      entries.push({
        kind: 'tokens', time: agent.lastAt, value: tokens, label: 'Token cao',
        detail: `${formatter.format(tokens)} token ghi nhận · ngưỡng ${formatter.format(settings.tokens)}`,
      });
    }
    if (entries.length) warnings.set(agent.id, entries);
  }
  return warnings;
}

export function usageAttentionNotices(warnings, names, since, through = Infinity) {
  const byKind = new Map();
  for (const [agentId, entries] of warnings) {
    for (const warning of entries) {
      if (!Number.isFinite(warning.time) || warning.time < since || warning.time > through) continue;
      const current = byKind.get(warning.kind);
      const highest = !current || warning.value > current.value ||
        (warning.value === current.value && warning.time > current.time);
      const count = (current?.count || 0) + 1;
      byKind.set(warning.kind, highest ? { ...warning, agentId, agentName: names.get(agentId) || agentId, count } : { ...current, count });
    }
  }
  return [...byKind.values()];
}
