import { conversationId, latestClaudeReply } from './conversation.mjs';

const launchTools = new Set(['Agent', 'Task']);
export const activityWindow = 90_000;
const maximumEvents = 120;
const inspected = new WeakMap();
const replayInspected = new WeakMap();

export function excerpt(value, length = 180) {
  if (typeof value !== 'string') return '';
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > length ? clean.slice(0, length - 1) + '…' : clean;
}

function textContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((part) => part?.type === 'text').map((part) => part.text).join(' ');
}

function toolDetail(name, input = {}) {
  if (launchTools.has(name)) return excerpt(input.description || input.prompt);
  return excerpt(input.file_path || input.notebook_path || input.path || input.pattern || input.command ||
    input.skill || input.description || input.query || input.url);
}

function findAgentId(result, output) {
  const explicit = result?.agentId || result?.agent_id;
  if (typeof explicit === 'string' && /^[\w-]+$/.test(explicit)) return explicit;
  return /(?:agentId\s*:\s*|<agent[_-]?id>)([\w-]+)/i.exec(output)?.[1];
}

function inspectTranscript(records, replay = false) {
  const cache = replay ? replayInspected : inspected;
  if (cache.has(records)) return cache.get(records);
  const events = [];
  const errors = [];
  const frames = [];
  const launches = new Map();
  const pendingTools = new Map();
  const notifications = new Map();
  const notificationHistory = new Map();
  let firstPrompt = '';
  let lastState = null;
  let lastTime = null;
  let model = '';
  let lastError = null;
  let lastReply = null;
  let completion = null;

  function capture(time, status = lastState) {
    if (!replay) return;
    const current = status === 'active' ? [...pendingTools.values()].at(-1) || null : null;
    frames.push({ time, status, current, model });
  }

  const input = replay ? [...records.entries()].sort((a, b) =>
    (Date.parse(a[1].timestamp) || 0) - (Date.parse(b[1].timestamp) || 0)) : records.entries();
  for (const [index, record] of input) {
    const message = record.message;
    const time = Date.parse(record.timestamp);
    if (record.type === 'system' && record.subtype === 'turn_duration' && Number.isFinite(time) &&
        lastReply && lastReply.time > (lastError?.time ?? 0) && !pendingTools.size) {
      completion = { ...lastReply, time };
      lastReply = null;
      capture(time, 'done');
    }
    if (!message || !Number.isFinite(time)) continue;
    if (record.type !== 'assistant' && record.type !== 'user') continue;
    lastTime = Math.max(lastTime ?? 0, time);
    const content = message.content;
    const parts = Array.isArray(content) ? content : [];
    const body = textContent(content);
    const event = (kind, title, detail, suffix = '') => {
      const entry = { id: (record.uuid || index) + suffix, time, kind, title, detail };
      events.push(entry);
      if (kind === 'error') {
        errors.push(entry);
        if (!lastError || time >= lastError.time) lastError = entry;
      }
      return entry;
    };

    if (record.type === 'assistant') {
      model = message.model || model;
      let turnEnded = false;
      if (record.isApiErrorMessage) event('error', 'Lỗi Claude', excerpt(body) || 'Claude Code trả về lỗi');
      else if (body.trim() && !record.isSidechain && !record.isMeta) {
        event('message', 'Phản hồi của agent', excerpt(body));
        lastReply = { time, messageId: conversationId(record, index), detail: excerpt(body, 120) };
      }
      if (message.stop_reason === 'end_turn' && !record.isApiErrorMessage && !record.isSidechain && !record.isMeta) {
        completion = { ...(lastReply || {}), time };
        lastReply = null;
        turnEnded = true;
      }
      for (const [partIndex, part] of parts.entries()) {
        if (part?.type !== 'tool_use' || typeof part.name !== 'string') continue;
        const detail = toolDetail(part.name, part.input || {});
        event('tool', part.name, detail, '-' + partIndex);
        pendingTools.set(part.id, { name: part.name, detail, startedAt: pendingTools.get(part.id)?.startedAt ?? time });
        if (launchTools.has(part.name)) {
          const input = part.input || {};
          launches.set(part.id, {
            toolId: part.id, time, type: input.subagent_type || 'general-purpose',
            name: input.name, description: excerpt(input.description || input.prompt),
            prompt: excerpt(input.prompt), background: input.run_in_background === true, ...(replay ? { reports: [] } : {}),
          });
        }
      }
      if (body || parts.length) {
        lastState = message.stop_reason && message.stop_reason !== 'tool_use' ? 'idle' : 'active';
      }
      if (body || parts.length || turnEnded || record.isApiErrorMessage) {
        capture(time, record.isApiErrorMessage ? 'error' : turnEnded ? 'done' : lastState);
      }
      continue;
    }

    for (const [partIndex, part] of parts.entries()) {
      if (part?.type !== 'tool_result') continue;
      const tool = pendingTools.get(part.tool_use_id);
      const output = textContent(part.content);
      const launch = launches.get(part.tool_use_id);
      pendingTools.delete(part.tool_use_id);
      const entry = event(part.is_error ? 'error' : 'result', tool?.name || 'Công cụ',
        part.is_error ? excerpt(output) || 'Công cụ trả về lỗi' : tool?.detail || 'Đã trả kết quả', '-' + partIndex);
      if (launch) {
        const result = record.toolUseResult;
        launch.agentId = findAgentId(result, output) || launch.agentId;
        const running = launch.background || /async_launched|running|in_progress/.test(result?.status || '') ||
          /(?:running in background|launched asynchronously)/i.test(output);
        const reported = result?.status;
        launch.status = part.is_error || reported === 'failed' ? 'error' : reported === 'completed' || !running ? 'done' : 'active';
        if (launch.status !== 'active') {
          launch.outcome = { kind: launch.status, time, detail: launch.status === 'error' ? excerpt(output) || entry.detail : entry.detail };
        }
        if (replay) launch.reports.push({ time, status: launch.status });
      }
      lastState = 'active';
      capture(time, part.is_error ? 'error' : 'active');
    }

    if (body.includes('<task-notification>')) {
      const toolId = /<tool-use-id>([^<]+)<\/tool-use-id>/.exec(body)?.[1];
      const taskId = /<task-id>([^<]+)<\/task-id>/.exec(body)?.[1];
      const status = /<status>([^<]+)<\/status>/.exec(body)?.[1];
      const outcome = status === 'completed' ? 'done' : ['failed', 'error', 'killed', 'cancelled', 'canceled', 'stopped'].includes(status) ? 'error' : null;
      if (outcome) {
        const detail = excerpt(/<summary>([^<]+)<\/summary>/.exec(body)?.[1]) || status;
        const report = { kind: outcome, time, detail };
        const launch = launches.get(toolId);
        if (launch) {
          launch.status = outcome;
          launch.outcome = report;
          launch.agentId ||= taskId;
          if (replay) launch.reports.push({ time, status: outcome });
        }
        if (taskId) {
          notifications.set(taskId, report);
          if (replay) {
            const list = notificationHistory.get(taskId) || [];
            list.push({ time, status: outcome });
            notificationHistory.set(taskId, list);
          }
        }
        const entry = event(outcome === 'error' ? 'error' : 'result', 'Thông báo tác vụ', detail);
        if (taskId) entry.taskAgentId = taskId;
      }
    } else if (body && !record.isMeta && !/^<(?:local-command|command-|system-reminder)/.test(body.trim())) {
      firstPrompt ||= excerpt(body);
      event('prompt', 'Yêu cầu trong session', excerpt(body));
      lastReply = null;
      lastState = 'active';
      capture(time);
    }
  }

  for (const launch of launches.values()) {
    const report = notifications.get(launch.agentId);
    if (report && (!launch.outcome || report.time >= launch.outcome.time)) {
      launch.status = report.kind;
      launch.outcome = report;
    }
  }
  const snapshot = {
    firstPrompt, lastState, lastTime, model, launches: [...launches.values()], notifications, lastError, errors, completion,
    events: replay ? events : events.sort((a, b) => b.time - a.time).slice(0, maximumEvents),
    pending: [...pendingTools.values()].at(-1),
    ...(replay ? { frames, notificationHistory } : {}),
  };
  if (Object.isFrozen(records)) cache.set(records, snapshot);
  return snapshot;
}

function observedStatus(log, now) {
  if (log.lastState === 'active' && log.lastTime && now - log.lastTime < activityWindow) return 'active';
  return 'idle';
}

function describeAgent({ id, name, role, description, log, status, startedAt, outcome }) {
  const lastAt = log.lastTime || startedAt;
  return {
    id, name, role, description, status, startedAt, lastAt: outcome?.time > (lastAt ?? -Infinity) ? outcome.time : lastAt,
    model: log.model, current: status === 'active' ? log.pending || null : null,
    events: log.events.map((event) => ({ ...event, id: id + ':' + event.id, agentId: id })),
  };
}

export function agentObservations(session, main, children, now, replay = false) {
  const parent = inspectTranscript(main, replay);
  const launches = [...parent.launches];
  const agents = [{
    id: 'claude', name: 'Claude', role: 'Agent chính', description: parent.firstPrompt,
    log: parent, status: observedStatus(parent, now), startedAt: session.createdAt,
  }];

  for (const child of children) {
    const log = inspectTranscript(child.records, replay);
    const explicit = launches.filter((item) => item.agentId === child.id);
    const plausible = launches.filter((item) => !item.agentId &&
      ((child.meta.description && item.description === child.meta.description) ||
        (log.firstPrompt && log.firstPrompt === item.prompt)));
    const launch = explicit.at(-1) || (plausible.length === 1 ? plausible[0] : undefined);
    for (const match of explicit.length ? explicit : launch ? [launch] : []) {
      launches.splice(launches.indexOf(match), 1);
    }
    const role = child.meta.agentType || launch?.type || 'Subagent';
    const report = parent.notifications.get(child.id);
    const outcome = report && (!launch?.outcome || report.time >= launch.outcome.time) ? report : launch?.outcome;
    const status = outcome?.kind || observedStatus(log, now);
    agents.push({
      id: child.id,
      name: launch?.name || child.meta.name || (role === 'Subagent' ? 'Agent ' + child.id.slice(0, 7) : role),
      role, description: child.meta.description || launch?.description || log.firstPrompt,
      log, status, outcome, startedAt: launch?.time || child.createdAt,
      ...(replay ? {
        launches: explicit.length ? explicit : launch ? [launch] : [],
        reports: parent.notificationHistory.get(child.id) || [],
      } : {}),
    });
  }

  const grouped = new Map();
  for (const launch of launches) {
    const id = launch.agentId || launch.toolId;
    const group = grouped.get(id) || [];
    group.push(launch);
    grouped.set(id, group);
  }
  for (const group of grouped.values()) {
    const launch = group.at(-1);
    const recent = now - launch.time < activityWindow;
    const status = launch.outcome?.kind || (recent ? 'active' : 'idle');
    agents.push({
      id: launch.agentId || launch.toolId, name: launch.name || launch.type, role: launch.type,
      description: launch.description, log: { model: '', events: [] }, status,
      outcome: launch.outcome, startedAt: launch.time,
      ...(replay ? { launches: group, reports: parent.notificationHistory.get(launch.agentId) || [] } : {}),
    });
  }
  return agents;
}

export const attentionWindow = 24 * 60 * 60 * 1_000;

export function sessionAttention(session, main, children, now = Date.now(), agents = agentObservations(session, main, children, now)) {
  const notices = new Map();
  function add(kind, event, agent, messageId, revision) {
    if (!event || event.time < now - attentionWindow || event.time > now + 60_000) return;
    if (notices.get(kind)?.time > event.time) return;
    notices.set(kind, {
      kind, time: event.time, detail: excerpt(event.detail, 120),
      agentId: agent.id, agentName: agent.name, messageId, revision,
    });
  }

  const lead = agents[0];
  const reply = latestClaudeReply(main);
  if (reply) add('reply', { time: reply.updatedAt, detail: reply.text }, lead, reply.id, reply.revision);
  for (const agent of agents) {
    add('error', agent.log.lastError, agent);
    if (agent.outcome) add(agent.outcome.kind, agent.outcome, agent);
    // Claude Code may also log a final text containing no tool calls for a subagent.
    if (agent.log.completion && agent.outcome?.kind !== 'error') {
      add('done', agent.log.completion, agent, agent.id === 'claude' ? agent.log.completion.messageId : undefined);
    }
  }
  return [...notices.values()].sort((a, b) => b.time - a.time);
}

export function buildSession(session, main, children, now = Date.now()) {
  const agents = agentObservations(session, main, children, now).map(describeAgent);
  return {
    ...session,
    agents,
    events: agents.flatMap((agent) => agent.events).sort((a, b) => b.time - a.time).slice(0, maximumEvents),
  };
}
