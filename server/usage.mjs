// Anthropic usage snapshots in successive JSONL rows share a message ID.
const fields = {
  input: 'input_tokens', output: 'output_tokens',
  cacheRead: 'cache_read_input_tokens', cacheWrite: 'cache_creation_input_tokens',
};
const cache = new WeakMap();
const timelines = new WeakMap();
const summaries = new WeakMap();
const counters = Object.keys(fields);
const blank = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, requests: 0 });
const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : undefined;

function observations(records, lead) {
  let entry = cache.get(records);
  if (entry?.[lead ? 'lead' : 'child']) return entry[lead ? 'lead' : 'child'];
  const events = [];
  for (const [index, record] of records.entries()) {
    if ((lead && record.isSidechain) || record.isApiErrorMessage) continue;
    const time = Date.parse(record.timestamp);
    if (!Number.isFinite(time)) continue;
    if (record.type === 'system' && record.subtype === 'compact_boundary') {
      events.push({ kind: 'compact', time, preTokens: count(record.compactMetadata?.preTokens) });
      continue;
    }
    const message = record.message;
    if (record.type !== 'assistant' || !message?.usage) continue;
    const values = {};
    for (const [name, key] of Object.entries(fields)) {
      const value = count(message.usage[key]);
      if (value !== undefined) values[name] = value;
    }
    if (!Object.keys(values).length) continue;
    const limit = count(record.context_window?.context_window_size ?? message.context_window?.context_window_size ??
      message.usage.context_window_size ?? record.contextWindow ?? message.contextWindow);
    events.push({
      kind: 'usage', time, id: message.id ? 'msg:' + message.id : null, localId: record.uuid || index, model: message.model,
      limit: limit || undefined, ...values,
    });
  }
  if (Object.isFrozen(records)) {
    entry ||= {};
    entry[lead ? 'lead' : 'child'] = events;
    cache.set(records, entry);
  }
  return events;
}

export function usageTimeline(main, children) {
  const previous = timelines.get(main);
  if (previous?.children.length === children.length && children.every((child, index) =>
    child.id === previous.children[index].id && child.records === previous.children[index].records)) return previous.events;
  const lead = observations(main, true);
  const leadIds = new Set(lead.map((item) => item.id).filter(Boolean));
  const owners = new Map();
  const scope = (item, agentId) => ({
    ...item, agentId,
    ...(item.kind === 'usage' ? { id: item.id || agentId + ':' + item.localId } : {}),
  });
  const events = [
    ...lead.map((item) => scope(item, 'claude')),
    ...children.flatMap((child) => observations(child.records, false)
      .filter((item) => item.kind !== 'usage' || !leadIds.has(item.id))
      .map((item) => scope(item, child.id))),
  ].sort((a, b) => a.time - b.time);
  const timeline = events.filter((item) => {
    if (item.kind === 'compact') return true;
    if (!owners.has(item.id)) owners.set(item.id, item.agentId);
    return owners.get(item.id) === item.agentId;
  });
  if (Object.isFrozen(main) && children.every((child) => Object.isFrozen(child.records))) timelines.set(main, { children, events: timeline });
  return timeline;
}

export function promptTokens(usage) {
  return usage.input + usage.cacheRead + usage.cacheWrite;
}

export function transcriptUsage(main, children) {
  const events = usageTimeline(main, children);
  if (!summaries.has(events)) summaries.set(events, summarizeUsage(events));
  return summaries.get(events);
}

export function summarizeUsage(events, through = Infinity, observe) {
  const total = blank();
  const agents = new Map();
  const requests = new Map();
  const latest = new Map();
  const limits = new Map();
  let compactions = 0;
  for (const event of events) {
    if (event.time > through) break;
    const { agentId, time } = event;
    if (event.kind === 'compact') {
      compactions++;
      latest.set(agentId, { compactedAt: time, preTokens: event.preTokens });
      observe?.(event, agents.get(agentId), latest.get(agentId));
      continue;
    }
    const request = requests.get(event.id) || { ...blank(), time };
    if (!agents.has(agentId)) agents.set(agentId, { id: agentId, lastAt: time, ...blank() });
    const agent = agents.get(agentId);
    if (!requests.has(event.id)) {
      requests.set(event.id, request);
      total.requests++;
      agent.requests++;
    }
    for (const key of counters) {
      const increase = Math.max(0, (event[key] ?? 0) - request[key]);
      total[key] += increase;
      agent[key] += increase;
      request[key] += increase;
      if (increase > 0) agent.lastAt = time;
    }
    request.hasInput ||= ['input', 'cacheRead', 'cacheWrite'].some((key) => Object.hasOwn(event, key));
    request.model ||= event.model;
    const context = latest.get(agentId);
    const model = request.model || context?.model;
    const limitKey = JSON.stringify([agentId, model]);
    if (event.limit && model) limits.set(limitKey, event.limit);
    if (request.hasInput && request.time >= (context?.compactedAt ?? context?.requestAt ?? -Infinity)) {
      latest.set(agentId, {
        requestAt: request.time, time, model, limit: event.limit || limits.get(limitKey),
        tokens: promptTokens(request),
      });
    }
    observe?.(event, agent, latest.get(agentId));
  }
  return { total, agents: [...agents.values()], context: Object.fromEntries(latest), compactions };
}
