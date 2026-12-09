import { defineConfig } from 'vite';
import { createSessionStore } from './server/sessions.mjs';

const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

function sessionApi(demoOnly) {
  const store = demoOnly ? null : createSessionStore();

  const middleware = async (request, response, next) => {
    const url = new URL(request.url, 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return next();

    const send = (code, body) => {
      response.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(JSON.stringify(body));
    };

    if (request.method !== 'GET') return send(405, { error: 'Phương thức không được hỗ trợ.' });
    const host = (request.headers.host || '').replace(/:\d+$/, '');
    if (!demoOnly && (!loopback.has(host) || request.headers['sec-fetch-site'] === 'cross-site')) {
      return send(403, { error: 'API session chỉ khả dụng trên máy cục bộ.' });
    }

    try {
      if (url.pathname === '/api/sessions') {
        return send(200, { demoOnly, sessions: store ? await store.list() : [] });
      }
      const route = /^\/api\/sessions\/([a-f\d]{20})(\/conversation)?$/.exec(url.pathname);
      if (route && store) {
        const [, id, conversation] = route;
        if (conversation) {
          const before = url.searchParams.get('before');
          const after = url.searchParams.get('after');
          if ((before && after) || before?.length > 200 || after?.length > 200) {
            return send(400, { error: 'Vị trí trong hội thoại không hợp lệ.' });
          }
          const page = await store.conversation(id, { before, after });
          if (page) return send(200, page);
        } else {
          const session = await store.get(id);
          const eventAgent = url.searchParams.get('agent');
          if (session) {
            session.agents = session.agents.map((agent) => agent.id === eventAgent ? agent : { ...agent, events: agent.events.slice(0, 3) });
            return send(200, session);
          }
        }
      }
      return send(404, { error: 'Không tìm thấy session.' });
    } catch (error) {
      if (error.code === 'ENOENT') return send(404, { error: 'Session không còn trên máy.' });
      console.error('Claude transcript:', error.code || error.message);
      return send(500, { error: 'Không đọc được log Claude Code. Kiểm tra quyền đọc thư mục cấu hình.' });
    }
  };
  return {
    name: 'orbit-session-api',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [sessionApi(mode === 'orbit-demo' || process.env.ORBIT_DEMO_ONLY === '1')],
  server: { host: '127.0.0.1', port: 3000, strictPort: true },
  preview: { host: '127.0.0.1', port: 3000, strictPort: true },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.endsWith('/three/build/three.core.js')) return 'three-core';
        },
      },
    },
  },
}));
