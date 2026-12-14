import { defineConfig } from 'vite';
import { localWeb } from './server/local-web.mjs';

function sessionApi(demoOnly) {
  const middleware = localWeb({ demoOnly });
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
}));
