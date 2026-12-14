import { homedir } from 'node:os';
import { join } from 'node:path';
import { createSourceSettings } from '../desktop/source-settings.mjs';
import { createSessionApi, localJsonHeaders } from './api.mjs';
import { listArtifacts, normalizeWorkspace, readArtifact, scanWorkItems } from './sdlc-workspace.mjs';
import { testReport } from './sdlc-playwright.mjs';

const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const localAddresses = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function localRequest({ headers, socket }, post) {
  if (!localAddresses.has(socket.remoteAddress)) return false;
  const host = headers.host || '';
  if (!localHosts.has(host.replace(/:\d+$/, ''))) return false;
  const origin = (socket.encrypted ? 'https://' : 'http://') + host;
  if (headers.origin && headers.origin !== origin) return false;
  if (headers['sec-fetch-site'] && !['same-origin', 'none'].includes(headers['sec-fetch-site'])) return false;
  return !post || (headers.origin === origin && headers['x-orbit-local'] === '1' &&
    headers['content-type']?.split(';')[0] === 'application/json');
}

async function body(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 32768) throw new Error('Đường dẫn quá dài.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Error('Dữ liệu không hợp lệ.'); }
}

// Deliberately separate from Electron IPC. No CLI, shell, scheduling or file writes.
async function checkout({ action, project, item, path }) {
  const entry = await normalizeWorkspace(project?.root, project);
  if (action === 'scan') return { entry, items: await scanWorkItems(entry) };
  if (action === 'list') return listArtifacts(entry, item, true);
  if (action === 'read') return readArtifact(entry, item, path);
  if (action === 'testReport') return testReport(entry, { item, report: path });
  throw new Error('Bản web chỉ hỗ trợ đọc tài liệu và kết quả kiểm thử.');
}

export function localWeb({ demoOnly = false, profile = join(homedir(), '.orbit-sdlc', 'web'), fallback } = {}) {
  const preview = demoOnly && createSessionApi({ demoOnly: true });
  let ready;
  return async (request, response, next) => {
    if (!request.url.startsWith('/api/')) return next();
    const send = (status, value) => {
      response.writeHead(status, localJsonHeaders);
      response.end(JSON.stringify(value));
    };
    try {
      const url = new URL(request.url, 'http://localhost');
      const post = request.method === 'POST';
      if (demoOnly) {
        const result = await preview(url, request.method);
        return send(result.status, result.body);
      }
      if (!localRequest(request, post)) return send(403, { error: 'Hãy mở Orbit từ localhost trên máy chạy ứng dụng.' });
      const settings = await (ready ??= createSourceSettings(profile, fallback));
      if (post && url.pathname === '/api/source') {
        const { action, folder } = await body(request);
        if (action === 'apply') return send(200, { source: await settings.apply(folder) });
        if (action === 'reset') return send(200, { source: await settings.reset() });
        return send(400, { error: 'Thao tác đổi nguồn không hợp lệ.' });
      }
      if (post && url.pathname === '/api/checkout') return send(200, await checkout(await body(request)));
      const result = await settings.handle(url, request.method);
      if (url.pathname === '/api/sessions' && result.body.source) result.body.localWeb = true;
      return send(result.status, result.body);
    } catch (error) {
      const message = { ENOENT: 'Không tìm thấy thư mục hoặc tệp trên máy chạy Orbit.',
        EACCES: 'Orbit chưa có quyền đọc thư mục này.', EPERM: 'Orbit chưa có quyền đọc thư mục này.' }[error.code];
      return send(400, { error: message || error.message });
    }
  };
}
