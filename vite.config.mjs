import { defineConfig } from 'vite';
import { localWeb } from './server/local-web.mjs';

function sessionApi(demoOnly) {
  function install(server) {
    const middleware = localWeb({ demoOnly });
    middleware.listen(server.httpServer);
    server.middlewares.use(middleware);
    if (!demoOnly) server.middlewares.use((_request, response, next) => {
      response.setHeader('X-Frame-Options', 'DENY');
      response.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
      next();
    });
  }
  return {
    name: 'orbit-session-api',
    configureServer: install,
    configurePreviewServer: install,
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [sessionApi(mode === 'orbit-demo' || process.env.ORBIT_DEMO_ONLY === '1')],
  server: { host: '127.0.0.1', port: 3000, strictPort: true },
  preview: { host: '127.0.0.1', port: 3000, strictPort: true },
}));
