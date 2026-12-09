import { advanceDemo, createDemo, demoLength, demoUsageEvents } from './model.js';
import { summarizeUsage } from '../server/usage.mjs';

export function upperBound(items, cursor, timeOf = (item) => item.time) {
  let start = 0;
  let end = items.length;
  while (start < end) {
    const middle = Math.floor((start + end) / 2);
    if (timeOf(items[middle]) <= cursor) start = middle + 1;
    else end = middle;
  }
  return start;
}

export function indexReplay(recording) {
  const byAgent = new Map();
  for (const event of recording.events) {
    if (!byAgent.has(event.agentId)) byAgent.set(event.agentId, []);
    byAgent.get(event.agentId).push(event);
  }
  return { ...recording, byAgent };
}

export function projectReplay(recording, cursor) {
  const agents = recording.agents.flatMap((agent, colorIndex) => {
    const state = agent.states[upperBound(agent.states, cursor) - 1];
    if (!state && agent.id !== 'claude' && (agent.startedAt == null || agent.startedAt > cursor)) return [];
    const stale = state?.status === 'active' && !state.current && cursor - state.time >= recording.idleAfter;
    const status = stale ? 'idle' : state?.status || 'idle';
    const history = recording.byAgent.get(agent.id) || [];
    const end = upperBound(history, cursor);
    return [{
      id: agent.id, name: agent.name, role: agent.role, description: agent.description, colorIndex,
      startedAt: agent.startedAt ?? recording.start, lastAt: state?.time ?? recording.start, model: state?.model,
      status, current: status === 'active' ? state.current : null,
      events: history.slice(Math.max(0, end - 120), end).reverse(),
    }];
  });
  const end = upperBound(recording.events, cursor);
  return {
    agents, messages: replayMessagesAt(recording.messages, cursor), updatedAt: cursor, events: recording.events.slice(Math.max(0, end - 120), end).reverse(),
    usage: summarizeUsage(recording.usage || [], cursor),
  };
}

export function replayMessagesAt(messages, cursor) {
  return messages.slice(0, upperBound(messages, cursor)).flatMap((message) => {
    const version = message.versions[upperBound(message.versions, cursor) - 1];
    if (!version) return [];
    return [{ id: message.id, role: message.role, time: message.time, text: version.text }];
  });
}

const numberTime = (time) => time;

export function replayNeighbor(times, cursor, direction) {
  const next = upperBound(times, cursor, numberTime);
  if (direction > 0) return times[next] ?? null;
  return times[times[next - 1] === cursor ? next - 2 : next - 1] ?? null;
}

export function createDemoRecording(size, origin = Date.now()) {
  let demo = createDemo(size);
  const start = origin - 40_000;
  const frame = (agent, time) => ({
    time, status: agent.status, model: agent.model, current: agent.current && { ...agent.current, startedAt: time },
  });
  const agents = demo.agents.map((agent, index) => {
    const connectedAt = start + (index === 0 ? 0 : 800 + index % 5 * 650);
    return {
      id: agent.id, name: agent.name, role: agent.role, description: agent.description, startedAt: connectedAt,
      states: [frame(agent, connectedAt)],
    };
  });
  const intro = demo.messages.map((message, index) => ({ ...message, time: start + index * 3_800 }));
  demo = { ...demo, messages: intro };
  const events = demo.agents.map((agent, index) => ({ ...agent.events[0], time: agents[index].startedAt }));
  const times = new Set([...events.map((item) => item.time), ...intro.map((item) => item.time)]);
  for (let step = 0; step < demoLength; step++) {
    const time = start + 5_800 + step * 6_200;
    demo = advanceDemo(demo, step, time);
    for (const [index, agent] of demo.agents.entries()) {
      if (agent.lastAt === time) {
        agents[index].states.push(frame(agent, time));
        events.push(agent.events[0]);
      }
    }
    times.add(time);
  }
  const marks = [...times].sort((a, b) => a - b);
  return {
    id: 'demo', start, end: marks.at(-1), times: marks, idleAfter: 90_000, agents,
    events: events.sort((a, b) => a.time - b.time),
    usage: demoUsageEvents({ messages: demo.messages, events }),
    messages: demo.messages.map(({ id, role, time, text }) => ({ id, role, time, versions: [{ time, text }] })),
  };
}
