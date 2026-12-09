export const zones = {
  read: { label: 'Đọc mã', color: '#78d8f4', x: -5, z: -3, dx: .70, dz: .60, yaw: -1.40 },
  edit: { label: 'Chỉnh sửa', color: '#b8a0ff', x: 0, z: -3, dx: .72, dz: .59, yaw: -1.40 },
  terminal: { label: 'Terminal', color: '#ffbd78', x: 5, z: -3, dx: .72, dz: .59, yaw: -1.40 },
  sync: { label: 'Điều phối', color: '#cef986', x: 3.75, z: 2.3, dx: 1.20, dz: .52, yaw: -1.55 },
  standby: { label: 'Chờ / nghỉ', color: '#91a5bb', x: -3.85, z: 2.3, dx: .22, dz: .55, yaw: .23 },
};

const toolZones = {
  read: new Set(['read', 'glob', 'grep', 'websearch', 'webfetch', 'lsp', 'notebookread', 'search']),
  edit: new Set(['edit', 'multiedit', 'write', 'notebookedit', 'applypatch']),
  terminal: new Set(['bash', 'powershell', 'shell', 'terminal', 'bashoutput']),
};

export function workspaceActivity(agent, now = Date.now()) {
  if (agent.status !== 'active') return { zone: 'standby', working: false };
  const last = agent.events[0];
  const recentResult = last?.kind === 'result' && now - last.time < 7_000;
  const tool = agent.current?.name || (recentResult ? last.title : '');
  const normalized = tool.toLowerCase().replaceAll('_', '');
  const zone = Object.keys(toolZones).find((key) => toolZones[key].has(normalized)) || 'sync';
  const label = agent.current ? tool : recentResult ? 'Vừa dùng ' + tool : 'Đang xử lý';
  return { zone, label, working: Boolean(agent.current) };
}

export function workspaceRoster(agents, selected, now = Date.now(), compact = false) {
  const groups = Object.fromEntries(Object.keys(zones).map((zone) => [zone, []]));
  const counts = {};
  const limit = agents.length > 12 ? (compact ? 1 : 2) : 3;
  const priority = { error: 0, active: 1, idle: 2, done: 3 };
  agents.forEach((agent, index) => {
    const work = workspaceActivity(agent, now);
    groups[work.zone].push({ ...agent, index: agent.colorIndex ?? index, work });
  });
  const visible = [];
  for (const [zone, members] of Object.entries(groups)) {
    counts[zone] = members.length;
    const promoted = [...members].sort((a, b) =>
      Number(b.id === selected) - Number(a.id === selected) ||
      Number(b.id === 'claude') - Number(a.id === 'claude') ||
      priority[a.status] - priority[b.status] ||
      a.index - b.index);
    const keepLead = limit === 1 && promoted[0]?.id === selected && selected !== 'claude' && promoted[1]?.id === 'claude';
    visible.push(...promoted.slice(0, keepLead ? 2 : limit));
  }
  return { visible: visible.sort((a, b) => a.index - b.index), counts };
}

export function workSpot(zone, slot) {
  const { x, z, dx, dz, yaw } = zones[zone];
  if (slot === 0) return { x: x + dx, z: z + dz, yaw };
  if (zone === 'standby' && slot <= 5) {
    const [offsetX, offsetZ] = [[-1.4, 1.02], [1.54, 1.00], [-.1, 1.67], [-1.14, 1.75], [1.14, 1.79]][slot - 1];
    return { x: x + offsetX, z: z + offsetZ, yaw };
  }
  const row = Math.floor((slot - 1) / 3);
  const column = (slot - 1) % 3;
  return { x: x + (column - 1) * 1.22, z: z + dz + 1.06 + row * 1.14, yaw: zone === 'standby' ? .18 : -2.65 };
}

export function walkingRoute(from, to, fromZone, toZone) {
  const aisle = .26;
  const exit = zones[fromZone];
  const entrance = zones[toZone];
  const leaveAround = exit.z > 0 && from.z > exit.z + .15 && Math.abs(from.x - exit.x) < 2.35;
  const enterAround = entrance.z > 0 && to.z > entrance.z + .15;
  const exitX = leaveAround ? exit.x + 2.06 : from.x;
  const entranceX = enterAround ? entrance.x + 2.06 : to.x;
  return [
    { x: exitX, z: from.z },
    { x: exitX, z: aisle },
    { x: entranceX, z: aisle },
    { x: entranceX, z: to.z },
    to,
  ].filter((point, index, route) => {
    const previous = route[index - 1] || from;
    return Math.hypot(point.x - previous.x, point.z - previous.z) > .13 || index === route.length - 1;
  });
}
