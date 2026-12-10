const id = '00000000-0000-4000-8000-000000000071';
const key = 'orbit-demo:waiting';

export function demoQuestion() {
  let answered = false;
  try { answered = sessionStorage.getItem(key) === 'answered'; } catch { /* Demo remains usable. */ }
  return {
    id, requestId: id, sessionId: 'demo', sessionTitle: 'Tích hợp luồng đăng nhập', project: 'orbit-platform',
    agentId: 'claude', agentName: 'Claude', kind: 'waiting', waitKind: 'question',
    toolName: 'AskUserQuestion', label: 'Chờ trả lời', time: Date.now(), state: answered ? 'answered' : 'waiting',
    detail: 'Bạn muốn xử lý phiên hết hạn theo cách nào?',
    questions: [{ header: 'Phiên đăng nhập', question: 'Bạn muốn xử lý phiên hết hạn theo cách nào?', options: [
      { label: 'Làm mới phiên', description: 'Giữ người dùng trên trang hiện tại.' },
      { label: 'Đăng nhập lại', description: 'Chuyển về màn hình đăng nhập.' },
    ] }],
  };
}

export function finishDemoQuestion(type) {
  try { sessionStorage.setItem(key, 'answered'); } catch { /* Demo remains usable. */ }
  return { ...demoQuestion(), state: type === 'terminal' ? 'terminal' : 'answered' };
}
