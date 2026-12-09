export const officeSize = { width: 624, height: 376 };
const deskSeats = (start) => [0, 1, 2].map((column) => ({ x: start + column * 55, y: 143 }));

// Coordinates use the same pixel grid as the floor plan and artwork.
export const zones = {
  read: { label: 'Đọc mã', color: '#a4dbd3', bounds: [18, 23, 184, 156], door: [112, 168], seats: deskSeats(57) },
  edit: { label: 'Chỉnh sửa', color: '#d5bbff', bounds: [220, 23, 184, 156], door: [312, 168], seats: deskSeats(257) },
  terminal: { label: 'Terminal', color: '#ffc78d', bounds: [422, 23, 184, 156], door: [514, 168], seats: deskSeats(459) },
  standby: { label: 'Phòng nghỉ', color: '#f8b4a6', bounds: [18, 220, 246, 138], door: [160, 229], seats: [
    { x: 77, y: 294 }, { x: 119, y: 294 }, { x: 151, y: 335 }, { x: 200, y: 309 },
  ] },
  sync: { label: 'Điều phối', color: '#e5df96', bounds: [282, 220, 324, 138], door: [315, 229], seats: [
    { x: 365, y: 318 }, { x: 419, y: 329 }, { x: 476, y: 329 }, { x: 533, y: 318 },
  ] },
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
  const detail = agent.current?.detail || (recentResult ? last.detail : '');
  return { zone, label, detail, working: Boolean(agent.current) };
}

const fileTools = new Set(['read', 'edit', 'multiedit', 'write', 'notebookread', 'notebookedit']);

export function officeActivityDetail(agent) {
  const { detail, label } = agent.work;
  if (!detail || detail === label) return '';
  const tool = (agent.current?.name || agent.events[0]?.title || '').toLowerCase().replaceAll('_', '');
  return fileTools.has(tool) ? detail.split(/[/\\]/).filter(Boolean).at(-1) || detail : detail;
}

export function workspaceRoster(agents, selected, now = Date.now(), warnings) {
  const groups = Object.fromEntries(Object.keys(zones).map((zone) => [zone, []]));
  const priority = { error: 0, active: 1, idle: 2, done: 3 };
  agents.forEach((agent, index) => {
    const work = workspaceActivity(agent, now);
    groups[work.zone].push({ ...agent, index: agent.colorIndex ?? index, work });
  });
  const counts = {};
  const warned = {};
  const visible = [];
  for (const [zone, members] of Object.entries(groups)) {
    counts[zone] = members.length;
    warned[zone] = members.filter((agent) => warnings?.has(agent.id)).length;
    members.sort((a, b) => Number(b.id === selected) - Number(a.id === selected) ||
      Number(b.id === 'claude') - Number(a.id === 'claude') ||
      Number(warnings?.has(b.id) ?? false) - Number(warnings?.has(a.id) ?? false) ||
      priority[a.status] - priority[b.status] || a.index - b.index);
    visible.push(...members.slice(0, zones[zone].seats.length));
  }
  return { visible, counts, warned };
}

function roomPath(zone, seat) {
  const [doorX, doorY] = zones[zone].door;
  if (zone === 'standby') {
    const aisle = seat.y < 300 ? 303 : seat.y;
    return [{ x: seat.x, y: aisle }, { x: doorX, y: aisle }, { x: doorX, y: doorY }];
  }
  if (zone === 'sync') return [{ x: seat.x, y: 342 }, { x: doorX, y: 342 }, { x: doorX, y: doorY }];
  return [{ x: seat.x, y: doorY }, { x: doorX, y: doorY }];
}

export function officeRoute(from, to, fromZone, toZone) {
  const departure = roomPath(fromZone, from);
  const arrival = roomPath(toZone, to);
  return [
    ...departure,
    { x: zones[fromZone].door[0], y: 200 },
    { x: zones[toZone].door[0], y: 200 },
    ...arrival.reverse(),
    to,
  ].filter((point, index, path) => {
    const previous = path[index - 1] || from;
    return point.x !== previous.x || point.y !== previous.y;
  });
}
