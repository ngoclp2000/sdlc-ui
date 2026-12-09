export const colors = ['#cef986', '#a99aff', '#72d8fb', '#f9bf76', '#f48fb1', '#87e7c3', '#a7baff'];
export const statusLabels = { active: 'Đang hoạt động', idle: 'Chờ / nghỉ', done: 'Hoàn tất', error: 'Có lỗi' };

export function agentColor(index) {
  return colors[index % colors.length];
}

export function demoUsageEvents({ messages, events }) {
  const main = messages.filter((item) => item.role === 'assistant').map((item, index) => ({
    kind: 'usage', id: item.id, agentId: 'claude', time: item.time, input: 2400 + index * 920,
    output: 340 + index * 110, cacheRead: 12200 + index * 1600, cacheWrite: index === 0 ? 2300 : 400,
    model: 'Claude Sonnet', limit: 200000,
  }));
  const children = events.filter((event) => event.kind === 'tool' && event.agentId !== 'claude').flatMap((event) => {
    const sample = {
      kind: 'usage', id: event.id, agentId: event.agentId, time: event.time, input: 2400, output: 310,
      cacheRead: event.id === 'build:0' ? 173600 : event.id === 'verify:0' ? 129000 : 6100, cacheWrite: 0,
      model: 'Claude Sonnet', limit: 200000,
    };
    return event.id === 'verify:0' ? [{ ...sample, id: sample.id + ':earlier' }, sample] : [sample];
  });
  return [...main, ...children].sort((a, b) => a.time - b.time);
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

export function createDemo(size = 5) {
  const now = Date.now();
  const definitions = [
    ['claude', 'Claude', 'Agent chính', 'Điều phối phiên làm việc cho tính năng đăng nhập.', 'active', 'Agent', 'Tổng hợp kết quả từ các subagent'],
    ['explore', 'Atlas', 'Explore', 'Khảo sát cấu trúc ứng dụng và luồng xác thực hiện tại.', 'active', 'Grep', 'Tìm các điểm gọi auth trong src/'],
    ['plan', 'Muse', 'Plan', 'Lập kế hoạch cho luồng đăng nhập và xử lý phiên.', 'done', 'Read', 'Đọc tài liệu kiến trúc và sơ đồ luồng'],
    ['build', 'Forge', 'general-purpose', 'Tích hợp form đăng nhập với quản lý phiên.', 'active', 'Edit', 'src/features/auth/SignIn.tsx'],
    ['verify', 'Sentinel', 'general-purpose', 'Kiểm thử luồng đăng nhập, đăng xuất và hết hạn phiên.', 'active', 'Bash', 'npm run typecheck'],
  ];
  const workerKinds = [
    ['Explore', 'active', 'Grep', 'src/'],
    ['Implementation', 'active', 'Edit', 'src/features/auth/session.ts'],
    ['QA', 'active', 'Bash', 'npm run test -- auth'],
    ['Review', 'active', 'Agent', 'Đối chiếu kết quả kiểm thử'],
    ['Explore', 'done', 'Read', 'docs/session.md'],
    ['QA', 'idle', 'Read', 'tests/auth/index.test.ts'],
    ['Review', 'error', 'Bash', 'Kiểm thử yêu cầu xác thực thất bại'],
  ];
  for (let index = 5; index < size; index++) {
    const [role, status, tool, detail] = workerKinds[(index - 5) % workerKinds.length];
    definitions.push(['worker-' + index, role + ' ' + (index - 4), role, detail, status, tool, detail]);
  }
  const offsets = [3, 72, 40, 15, 25];
  const agents = definitions.map(([id, name, role, description, status, tool, detail], index) => {
    const lastAt = now - (offsets[index] ?? (index % 32)) * 1_000;
    const startedAt = now - Math.max(35, 460 - index * 70) * 1_000;
    const events = [
      { kind: status === 'done' ? 'result' : status === 'error' ? 'error' : 'tool', title: tool, detail, time: lastAt },
      { kind: 'prompt', title: index === 0 ? 'Yêu cầu trong session' : 'Nhận công việc', detail: description, time: startedAt },
    ].map((event, eventIndex) => ({ ...event, id: id + ':' + eventIndex, agentId: id }));
    return { id, name, role, description, status, startedAt, lastAt, model: 'Claude Sonnet', current: status === 'active' ? { name: tool, detail, startedAt: lastAt } : null, events };
  });
  return {
    id: 'demo', sessionId: '8f2c9a41-demo', project: 'orbit-platform', title: 'Tích hợp luồng đăng nhập',
    createdAt: agents[0].startedAt, updatedAt: now,
    agents, events: agents.flatMap((agent) => agent.events).sort((a, b) => b.time - a.time),
    messages: [
      { id: 'demo:request', role: 'user', time: now - 104_000, text: 'Thêm luồng đăng nhập và làm mới phiên. Nhờ các agent khảo sát mã, cập nhật form và kiểm thử ca hết hạn phiên.' },
      { id: 'demo:reply', role: 'assistant', time: now - 96_000, text: [
        'Mình đã xác định điểm kiểm tra phiên và đang chia công việc giữa triển khai và kiểm thử.',
        'Ví dụ kiểm tra phiên còn hiệu lực:',
        '```ts',
        'export function hasActiveSession(expiresAt: number) {',
        '  return Date.now() < expiresAt;',
        '}',
        '```',
      ].join('\n') },
    ],
  };
}

export function advanceDemo(session, step, time = Date.now()) {
  const changes = new Map(demoActions[step].map(([id, status, name, detail]) => [id, { status, name, detail }]));
  const agents = session.agents.map((agent) => {
    const change = changes.get(agent.id);
    if (!change) return agent;
    const { status, name, detail } = change;
    const event = { id: agent.id + ':step:' + step, agentId: agent.id, kind: status === 'active' ? 'tool' : 'result', title: name, detail, time };
    return { ...agent, status, current: status === 'active' ? { name, detail, startedAt: time } : null, lastAt: time, events: [event, ...agent.events] };
  });
  const updates = [
    'Bộ kiểm thử xác thực đang chạy. Mình sẽ đối chiếu ca đăng xuất và hết hạn phiên.',
    'Mình đang rà soát cách làm mới phiên trước khi nối vào form đăng nhập.',
    'Đã xác định các điểm kiểm tra phiên cũ. Forge đang cập nhật phần quản lý phiên.',
    'Mã đã sửa. Mình đang kiểm tra lại các ca đăng nhập và hết hạn phiên.',
    'Các ca kiểm thử trong kịch bản mẫu đã đạt.',
    '**Tóm tắt** Sử dụng thời điểm hết hạn để kiểm tra phiên và làm mới trước khi gọi API cần xác thực.',
  ];
  const messages = [...session.messages, { id: 'demo:reply:' + step, role: 'assistant', time, text: updates[step] }];
  return { ...session, agents, messages, updatedAt: time, events: agents.flatMap((agent) => agent.events).sort((a, b) => b.time - a.time) };
}
