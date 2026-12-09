import { defineConfig } from 'vite';
import { createSessionStore } from './server/sessions.mjs';

const demoOnly = process.env.ORBIT_DEMO_ONLY === '1';
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

function sessionApi() {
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
      const id = /^\/api\/sessions\/([a-f\d]{20})$/.exec(url.pathname)?.[1];
      const session = id && store ? await store.get(id) : null;
      return session ? send(200, session) : send(404, { error: 'Không tìm thấy session.' });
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

export default defineConfig({
  plugins: [sessionApi()],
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
});
