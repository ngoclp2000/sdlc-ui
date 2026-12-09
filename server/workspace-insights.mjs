import { agentObservations, excerpt } from './transcript.mjs';
import { conversationId, visibleBlocks } from './conversation.mjs';
import { summarizeUsage, usageTimeline } from './usage.mjs';

const edits = new Set(['write', 'edit', 'multiedit', 'notebookedit', 'applypatch']);
const pathFields = ['file_path', 'notebook_path', 'path', 'workdir', 'directory', 'target_file'];
const strings = (values) => values.filter((value) => typeof value === 'string' && value.trim());
const normalize = (value) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');

function pathsFor(input) {
  const patch = typeof input.patch === 'string' ? input.patch : '';
  const patchPaths = Array.from(patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm), (match) => match[1]);
  return strings([...pathFields.map((field) => input[field]), ...patchPaths]);
}

function logs(session, main, children, now, replay = false) {
  const overview = agentObservations(session, main, children, now, replay);
  const names = new Map(overview.map((agent) => [agent.id, agent.name]));
  return { overview, transcripts: [{ id: 'claude', records: main }, ...children].map((item) => ({ ...item, name: names.get(item.id) || item.id })) };
}

function queryExcerpt(text, needle) {
  const index = normalize(text).indexOf(needle);
  const start = Math.max(0, index - 50);
  return (start ? '…' : '') + excerpt(text.slice(start), 190);
}

export function findTranscriptMatches(session, main, children, { query, kind, limit = 60 }) {
  const needle = normalize(query);
  const { transcripts } = logs(session, main, children, Date.now());
  const matches = new Map();
  for (const agent of transcripts) {
    for (let index = agent.records.length - 1; index >= 0; index--) {
      const record = agent.records[index];
      const { message } = record;
      const time = Date.parse(record.timestamp);
      if (!message || !Number.isFinite(time) || record.isMeta || (agent.id === 'claude' && record.isSidechain)) continue;
      if (record.type !== 'assistant' && record.type !== 'user') continue;
      function add(id, type, label, values, messageId) {
        if (kind !== 'all' && kind !== type) return;
        const detail = values.find((value) => normalize(value).includes(needle));
        const key = `${agent.id}:${type}:${id}`;
        if (detail && !matches.has(key)) matches.set(key, {
          id: key, kind: type, label, detail: queryExcerpt(detail, needle), time,
          sessionId: session.id, sessionTitle: session.title || session.project, project: session.project,
          agentId: agent.id, agentName: agent.name, messageId,
        });
      }
      const parts = Array.isArray(message.content) ? message.content : [];
      const messageId = conversationId(record, index);
      add(messageId, 'conversation', record.type === 'user' ? 'Tin nhắn trong transcript' : 'Phản hồi',
        visibleBlocks(record, agent.id !== 'claude'), messageId);
      for (const [partIndex, part] of parts.entries()) {
        if (part?.type !== 'tool_use' || typeof part.name !== 'string') continue;
        const id = part.id || `${record.uuid || index}:${partIndex}`;
        const input = part.input || {};
        const paths = pathsFor(input);
        if (kind !== 'all' || !paths.some((path) => normalize(path).includes(needle))) {
          add(id, 'tool', part.name, strings([input.command, part.name, input.pattern, input.skill, input.description, input.query]));
        }
        add(id, 'file', part.name, paths);
      }
    }
  }
  return [...matches.values()].sort((a, b) => b.time - a.time).slice(0, limit);
}

export function sessionRecap(session, main, children, now = Date.now()) {
  const { overview, transcripts } = logs(session, main, children, now, true);
  const files = new Map();
  let start = Infinity;
  for (const agent of transcripts) {
    const changes = new Map();
    for (const record of agent.records) {
      const time = Date.parse(record.timestamp);
      const content = record.message?.content;
      if (!Number.isFinite(time) || (agent.id === 'claude' && record.isSidechain)) continue;
      if (record.message && !record.isMeta) start = Math.min(start, time);
      if (!Array.isArray(content)) continue;
      for (const part of content) {
        const tool = typeof part?.name === 'string' ? part.name.toLowerCase().replaceAll('_', '') : '';
        if (part?.type === 'tool_use' && part.id && edits.has(tool)) changes.set(part.id, pathsFor(part.input || {}));
        if (part?.type !== 'tool_result') continue;
        const paths = changes.get(part.tool_use_id) || [];
        changes.delete(part.tool_use_id);
        if (part.is_error) continue;
        for (const path of paths) {
          if (!files.has(path) || files.get(path).time <= time) files.set(path, { path, time, agentId: agent.id, agentName: agent.name });
        }
      }
    }
  }
  const lead = overview[0];
  const last = Math.max(0, ...overview.map((agent) => Math.max(agent.log.lastTime || 0, agent.outcome?.time || 0, agent.log.completion?.time || 0)));
  const finished = Boolean(lead?.log.completion && lead.log.completion.time >= (lead.log.lastTime || 0) && !overview.slice(1).some((agent) => agent.status === 'active'));
  const errors = transcriptErrors(overview).sort((a, b) => b.time - a.time);
  return {
    duration: Number.isFinite(start) ? Math.max(0, last - start) : 0, finished, agents: overview.length,
    completedAt: finished ? lead.log.completion.time : null, reply: lead.log.completion?.detail || '',
    usage: summarizeUsage(usageTimeline(main, children)).total,
    fileCount: files.size, files: [...files.values()].sort((a, b) => b.time - a.time).slice(0, 100),
    errorCount: errors.length, errors: errors.slice(0, 30),
  };
}

export function transcriptErrors(agents) {
  const names = new Map(agents.map((agent) => [agent.id, agent.name]));
  return agents.flatMap((agent) => (agent.log.errors || []).map((event) => {
    const agentId = names.has(event.taskAgentId) ? event.taskAgentId : agent.id;
    return { ...event, id: agent.id + ':' + event.id, agentId, agentName: names.get(agentId) };
  }));
}
