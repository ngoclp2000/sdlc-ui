import { activityWindow, agentObservations } from './transcript.mjs';
import { replayConversation } from './conversation.mjs';
import { usageTimeline } from './usage.mjs';

function agentReplay(agent) {
  const lead = agent.id === 'claude';
  const starts = (agent.launches || []).map((launch) => ({ time: launch.time, status: 'active' }));
  const reports = [
    ...(agent.launches || []).flatMap((launch) => launch.reports || []),
    ...(agent.reports || []),
  ].filter((report) => report.status === 'done' || report.status === 'error');
  const recorded = (agent.log.frames || []).map((frame) => ({
    ...frame, status: lead && frame.status === 'done' ? 'idle' : frame.status,
  }));
  const frames = [...starts, ...recorded, ...reports].sort((a, b) => a.time - b.time);
  const states = [];
  let model = '';
  for (const frame of frames) {
    model = frame.model || model;
    const next = { time: frame.time, status: frame.status, model, current: frame.current || null };
    if (states.at(-1)?.time === frame.time) states[states.length - 1] = next;
    else states.push(next);
  }
  const firstObserved = Math.min(states[0]?.time ?? Infinity, agent.log.events[0]?.time ?? Infinity);
  return {
    id: agent.id, name: agent.name, role: agent.role, description: agent.description,
    startedAt: Number.isFinite(firstObserved) ? firstObserved : agent.startedAt, states,
  };
}

export function buildReplay(session, main, children) {
  const observations = agentObservations(session, main, children, Date.now(), true);
  const agents = observations.map(agentReplay);
  const known = new Set(agents.map((agent) => agent.id));
  const events = observations.flatMap((agent) => agent.log.events.map((event) => ({
    ...event, id: agent.id + ':' + event.id, agentId: known.has(event.taskAgentId) ? event.taskAgentId : agent.id,
  }))).sort((a, b) => a.time - b.time);
  const messages = replayConversation(main);
  const subagentMessages = children.flatMap((child) => {
    const messages = replayConversation(child.records, true);
    return messages.length ? [{ id: child.id, messages }] : [];
  });
  const usage = usageTimeline(main, children);
  const marks = new Set();
  for (const agent of agents) {
    for (const state of agent.states) marks.add(state.time);
  }
  for (const event of events) marks.add(event.time);
  for (const message of [...messages, ...subagentMessages.flatMap((agent) => agent.messages)]) {
    for (const version of message.versions) marks.add(version.time);
  }
  for (const item of usage) marks.add(item.time);
  const times = [...marks].sort((a, b) => a - b);
  return {
    id: session.id, agents, events, messages, subagentMessages, usage, times, idleAfter: activityWindow,
    start: times[0] ?? null, end: times.at(-1) ?? null,
  };
}
