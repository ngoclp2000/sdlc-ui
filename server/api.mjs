import { createSessionStore } from './sessions.mjs';
import { configFolderMessage, defaultClaudeSource } from './source.mjs';
import { catalog } from './catalog.mjs';
import { readUsageAlertQuery } from './usage-alerts.mjs';
import { parseOverlayPin } from './overlay-feed.mjs';
import { uuid } from './interaction-protocol.mjs';

export const localJsonHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

function reply(status, body) {
  return { status, body };
}

export function createSessionApi({
  demoOnly = false, configDir, source = demoOnly ? null : defaultClaudeSource(configDir),
  store = demoOnly ? null : createSessionStore(source.configDir),
  interactions,
} = {}) {
  return async function sessionsApi(url, method) {
    if (method !== 'GET') return reply(405, { error: 'Phương thức không được hỗ trợ.' });
    try {
      if (url.pathname === '/api/overlay') {
        if (demoOnly) return reply(200, { demoOnly: true });
        const { searchParams } = url;
        const hasPin = searchParams.has('session') || searchParams.has('agent');
        const pin = hasPin ? parseOverlayPin({ sessionId: searchParams.get('session'), agentId: searchParams.get('agent') }) : null;
        if (pin === undefined) return reply(400, { error: 'Ghim văn phòng không hợp lệ.' });
        const [office, requests] = await Promise.all([store.overlay(Date.now(), pin), store.linkRequests(interactions?.waiting() || [])]);
        return reply(200, { ...office, requests });
      }
      if (url.pathname.startsWith('/api/interaction/') && interactions && store) {
        const id = url.pathname.slice('/api/interaction/'.length);
        const request = uuid.test(id) && interactions.get(id);
        if (!request) return reply(404, { error: 'Yêu cầu này không còn trong Orbit.' });
        const [linked] = await store.linkRequests([request]);
        return reply(200, linked);
      }
      if (url.pathname === '/api/search' && store) {
        const query = url.searchParams.get('q')?.trim() || '';
        const kind = url.searchParams.get('kind') || 'all';
        if (!query || query.length > 160 || !['all', 'file', 'tool', 'conversation'].includes(kind)) {
          return reply(400, { error: 'Nhập từ khóa tìm kiếm hợp lệ.' });
        }
        return reply(200, { matches: await store.search({ query, kind }) });
      }
      if (url.pathname === '/api/report' && store) {
        const days = url.searchParams.get('days') === '30' ? 30 : 7;
        const grouping = url.searchParams.get('group') === 'week' ? 'week' : 'day';
        const requested = url.searchParams.get('zone') || 'UTC';
        let zone;
        try { zone = new Intl.DateTimeFormat('en', { timeZone: requested }).resolvedOptions().timeZone; }
        catch { return reply(400, { error: 'Múi giờ báo cáo không hợp lệ.' }); }
        return reply(200, await store.report(days, grouping, zone));
      }
      if (url.pathname === '/api/catalog' && store) {
        const id = url.searchParams.get('session');
        if (id && !/^[a-f\d]{20}$/.test(id)) return reply(400, { error: 'Session không hợp lệ.' });
        const context = id ? await store.workspace(id) : null;
        if (id && !context) return reply(404, { error: 'Không tìm thấy session.' });
        return reply(200, await catalog(source.configDir, context));
      }
      if (url.pathname === '/api/sessions') {
        const needsAttention = url.searchParams.get('attention') === '1';
        const warningSettings = readUsageAlertQuery(url.searchParams.get('usageAlerts'));
        const sessions = store ? await store.list({ needsAttention, warningSettings }) : [];
        if (needsAttention && store && interactions) {
          const waiting = await store.linkRequests(interactions.waiting());
          const index = new Map(sessions.map((item) => [item.id, item]));
          for (const request of waiting) {
            const { sessionId: id, nativeSession, project, sessionTitle, time } = request;
            let item = index.get(id);
            if (!item) {
              item = { id, sessionId: nativeSession, project, title: sessionTitle, createdAt: time, updatedAt: time, attention: [] };
              sessions.push(item);
              index.set(id, item);
            }
            item.attention.unshift({ ...request, kind: 'waiting', requestId: request.id });
          }
        }
        return reply(200, source ? { demoOnly, sessions, source, ...(interactions && { interactionSetup: interactions.setup() }) } : { demoOnly, sessions });
      }
      const route = /^\/api\/sessions\/([a-f\d]{20})(?:\/(conversation|replay|summary|station))?$/.exec(url.pathname);
      if (route && store) {
        const [, id, mode] = route;
        if (mode === 'station') {
          const start = Number(url.searchParams.get('start'));
          const end = url.searchParams.has('end') ? Number(url.searchParams.get('end')) : null;
          if (!Number.isSafeInteger(start) || start <= 0 || (end !== null && (!Number.isSafeInteger(end) || end < start))) {
            return reply(400, { error: 'Khoảng thời gian của trạm không hợp lệ.' });
          }
          const snapshot = await store.station(id, start, end);
          if (snapshot) return reply(200, snapshot);
        } else if (mode === 'summary') {
          const recap = await store.recap(id);
          if (recap) return reply(200, recap);
        } else if (mode === 'replay') {
          const recording = await store.replay(id);
          if (recording) return reply(200, recording);
        } else if (mode === 'conversation') {
          const before = url.searchParams.get('before');
          const after = url.searchParams.get('after');
          const around = url.searchParams.get('around');
          const cursors = [before, after, around].filter(Boolean);
          if (cursors.length > 1 || cursors[0]?.length > 200) {
            return reply(400, { error: 'Vị trí trong hội thoại không hợp lệ.' });
          }
          const page = await store.conversation(id, { before, after, around });
          if (page) return reply(200, page);
        } else {
          const session = await store.get(id);
          const eventAgent = url.searchParams.get('agent');
          if (session) {
            session.agents = session.agents.map((agent) => agent.id === eventAgent ? agent : { ...agent, events: agent.events.slice(0, 3) });
            session.requests = await store.linkRequests((interactions?.waiting() || []).filter((request) => request.nativeSession === session.sessionId.toLowerCase()));
            session.requests = session.requests.filter((request) => request.sessionId === session.id);
            return reply(200, session);
          }
        }
      }
      return reply(404, { error: 'Không tìm thấy session.' });
    } catch (error) {
      if (url.pathname === '/api/sessions') {
        return reply(500, { error: configFolderMessage(source, error), source });
      }
      if (error.code === 'ENOENT') return reply(404, { error: 'Session không còn trên máy.' });
      console.error('Claude transcript:', error.code || error.message);
      return reply(500, { error: 'Không đọc được log Claude Code. Kiểm tra quyền đọc thư mục cấu hình.' });
    }
  };
}
