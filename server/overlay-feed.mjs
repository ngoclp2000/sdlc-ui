export function parseOverlayPin(value) {
  if (typeof value?.sessionId !== 'string' || !/^[a-f\d]{20}$/.test(value.sessionId)) return undefined;
  if (value.agentId !== null && (typeof value.agentId !== 'string' || !/^[a-z\d_.:-]{1,160}$/i.test(value.agentId))) return undefined;
  return { sessionId: value.sessionId, agentId: value.agentId };
}

const sessionOrder = { active: 0, error: 1, idle: 2, done: 3 };

export function overlayFeed(agents, pin) {
  const activeAgents = agents.filter((agent) => agent.status === 'active').sort((a, b) => b.lastAt - a.lastAt);
  const session = pin ? agents.filter((agent) => agent.sessionId === pin.sessionId) : [];
  const employee = pin?.agentId && session.find((agent) => agent.id === pin.agentId);
  const pinLabel = pin?.agentId ? employee?.name : session[0]?.sessionTitle;
  const pinnedSession = pin && !pin.agentId && session.length > 0;
  const active = pinnedSession ? session.filter((agent) => agent.status === 'active') : activeAgents;
  const visible = pinnedSession
    ? session.sort((a, b) => sessionOrder[a.status] - sessionOrder[b.status] || b.lastAt - a.lastAt)
    : employee ? [employee, ...active.filter((agent) => agent !== employee)] : active;
  const desks = visible.slice(0, 3);
  return {
    agents: desks, active: active.length,
    sessions: pinnedSession ? 1 : new Set(active.map((agent) => agent.sessionId)).size,
    pinLabel: pinLabel || '', additional: Math.max(0, active.length - desks.filter((agent) => agent.status === 'active').length),
  };
}
