export const colors = ['#cef986', '#a99aff', '#72d8fb', '#f9bf76', '#f48fb1', '#87e7c3', '#a7baff'];
export const statusLabels = { active: 'Đang hoạt động', idle: 'Chờ / nghỉ', done: 'Hoàn tất', error: 'Có lỗi' };

export function agentColor(index) {
  return colors[index % colors.length];
}

const demoActions = [
  [['explore', 'active', 'Glob', 'src/features/auth/**/*.ts'], ['verify', 'active', 'Bash', 'npm run test -- auth']],
  [['build', 'active', 'Read', 'src/lib/session.ts'], ['plan', 'active', 'Agent', 'Rà soát cách làm mới phiên']],
  [['build', 'active', 'Edit', 'src/lib/session.ts'], ['explore', 'done', 'Grep', 'Đã xác định các điểm kiểm tra session']],
  [['build', 'active', 'Bash', 'npm run test -- auth'], ['verify', 'active', 'Read', 'tests/auth/session.test.ts']],
  [['build', 'done', 'Bash', 'Tất cả kiểm thử đều đạt'], ['verify', 'done', 'Read', 'Đã xác nhận ca hết hạn phiên'], ['plan', 'done', 'Agent', 'Đã gửi phương án xử lý phiên']],
  [['claude', 'idle', 'Agent', 'Đã tổng hợp kết quả về luồng đăng nhập']],
];

export const demoLength = demoActions.length;

export function createDemo() {
  const now = Date.now();
  const definitions = [
    ['claude', 'Claude', 'Agent chính', 'Điều phối phiên làm việc cho tính năng đăng nhập.', 'active', 'Agent', 'Tổng hợp kết quả từ các subagent'],
    ['explore', 'Atlas', 'Explore', 'Khảo sát cấu trúc ứng dụng và luồng xác thực hiện tại.', 'active', 'Grep', 'Tìm các điểm gọi auth trong src/'],
    ['plan', 'Muse', 'Plan', 'Lập kế hoạch cho luồng đăng nhập và xử lý phiên.', 'done', 'Read', 'Đọc tài liệu kiến trúc và sơ đồ luồng'],
    ['build', 'Forge', 'general-purpose', 'Tích hợp form đăng nhập với quản lý phiên.', 'active', 'Edit', 'src/features/auth/SignIn.tsx'],
    ['verify', 'Sentinel', 'general-purpose', 'Kiểm thử luồng đăng nhập, đăng xuất và hết hạn phiên.', 'active', 'Bash', 'npm run typecheck'],
  ];
  const offsets = [3, 72, 40, 15, 25];
  const agents = definitions.map(([id, name, role, description, status, tool, detail], index) => {
    const lastAt = now - offsets[index] * 1_000;
    const startedAt = now - (460 - index * 70) * 1_000;
    const events = [
      { kind: status === 'done' ? 'result' : 'tool', title: tool, detail, time: lastAt },
      { kind: 'prompt', title: index === 0 ? 'Yêu cầu trong session' : 'Nhận công việc', detail: description, time: startedAt },
    ].map((event, eventIndex) => ({ ...event, id: id + ':' + eventIndex, agentId: id }));
    return { id, name, role, description, status, startedAt, lastAt, model: 'Claude Sonnet', current: status === 'active' ? { name: tool, detail } : null, events };
  });
  return {
    id: 'demo', sessionId: '8f2c9a41-demo', project: 'orbit-platform', title: 'Tích hợp luồng đăng nhập',
    createdAt: agents[0].startedAt, updatedAt: now,
    agents, events: agents.flatMap((agent) => agent.events).sort((a, b) => b.time - a.time),
  };
}

export function advanceDemo(session, step, time = Date.now()) {
  const changes = new Map(demoActions[step].map(([id, status, name, detail]) => [id, { status, name, detail }]));
  const agents = session.agents.map((agent) => {
    const change = changes.get(agent.id);
    if (!change) return agent;
    const { status, name, detail } = change;
    const event = { id: agent.id + ':step:' + step, agentId: agent.id, kind: status === 'active' ? 'tool' : 'result', title: name, detail, time };
    return { ...agent, status, current: status === 'active' ? { name, detail } : null, lastAt: time, events: [event, ...agent.events] };
  });
  return { ...session, agents, updatedAt: time, events: agents.flatMap((agent) => agent.events).sort((a, b) => b.time - a.time) };
}
