import { createSessionStore } from './sessions.mjs';

export const localJsonHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

function reply(status, body) {
  return { status, body };
}

export function createSessionApi({ demoOnly = false, configDir } = {}) {
  const store = demoOnly ? null : createSessionStore(configDir);
  return async function sessionsApi(url, method) {
    if (method !== 'GET') return reply(405, { error: 'Phương thức không được hỗ trợ.' });
    try {
      if (url.pathname === '/api/sessions') {
        return reply(200, { demoOnly, sessions: store ? await store.list() : [] });
      }
      const route = /^\/api\/sessions\/([a-f\d]{20})(\/conversation)?$/.exec(url.pathname);
      if (route && store) {
        const [, id, conversation] = route;
        if (conversation) {
          const before = url.searchParams.get('before');
          const after = url.searchParams.get('after');
          if ((before && after) || before?.length > 200 || after?.length > 200) {
            return reply(400, { error: 'Vị trí trong hội thoại không hợp lệ.' });
          }
          const page = await store.conversation(id, { before, after });
          if (page) return reply(200, page);
        } else {
          const session = await store.get(id);
          const eventAgent = url.searchParams.get('agent');
          if (session) {
            session.agents = session.agents.map((agent) => agent.id === eventAgent ? agent : { ...agent, events: agent.events.slice(0, 3) });
            return reply(200, session);
          }
        }
      }
      return reply(404, { error: 'Không tìm thấy session.' });
    } catch (error) {
      if (error.code === 'ENOENT') return reply(404, { error: 'Session không còn trên máy.' });
      console.error('Claude transcript:', error.code || error.message);
      return reply(500, { error: 'Không đọc được log Claude Code. Kiểm tra quyền đọc thư mục cấu hình.' });
    }
  };
}
