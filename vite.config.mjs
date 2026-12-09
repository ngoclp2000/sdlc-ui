import { defineConfig } from 'vite';
import { createSessionApi, localJsonHeaders } from './server/api.mjs';

const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

function sessionApi(demoOnly) {
  const api = createSessionApi({ demoOnly });

  const middleware = async (request, response, next) => {
    const url = new URL(request.url, 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return next();
    const host = (request.headers.host || '').replace(/:\d+$/, '');
    const result = !demoOnly && (!loopback.has(host) || request.headers['sec-fetch-site'] === 'cross-site')
      ? { status: 403, body: { error: 'API session chỉ khả dụng trên máy cục bộ.' } }
      : await api(url, request.method);
    response.writeHead(result.status, localJsonHeaders);
    response.end(JSON.stringify(result.body));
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
