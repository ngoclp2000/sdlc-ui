import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { configureClaudeHooks, hasClaudeHooks, hookPath, hookPort, waitSeconds } from './claude-hook-settings.mjs';
import { hookRequest, hookResponse, normalizeHook, requestKinds } from './interaction-protocol.mjs';

const maxBody = 1024 * 1024;
const maxWaiting = 48;
const terminalWindow = 120_000;
const ownedWindow = waitSeconds * 1000;

function sameCredential(candidate, expected) {
  if (typeof candidate !== 'string' || candidate.length !== expected.length) return false;
  const supplied = Buffer.from(candidate);
  const secret = Buffer.from(expected);
  return supplied.length === secret.length && timingSafeEqual(supplied, secret);
}

function json(response, status, body) {
  if (response.destroyed || response.writableEnded) return;
  if (body === undefined) response.writeHead(status);
  else response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(body === undefined ? undefined : JSON.stringify(body));
}

async function input(request) {
  let length = 0;
  const body = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length > maxBody) throw new Error('Hook input too large');
    body.push(chunk);
  }
  return JSON.parse(Buffer.concat(body).toString('utf8'));
}

async function profileSecret(profile) {
  const file = join(profile, 'claude-hook-secret');
  await mkdir(profile, { recursive: true });
  const next = randomBytes(32).toString('hex');
  await writeFile(file, next, { flag: 'wx', mode: 0o600 }).catch((error) => {
    if (error.code !== 'EEXIST') throw error;
  });
  const secret = (await readFile(file, 'utf8')).trim();
  if (!/^[a-f\d]{64}$/.test(secret)) throw new Error('Khóa kết nối Claude Code của Orbit không hợp lệ.');
  return secret;
}

export async function createClaudeInteractions(profile, { port = hookPort, timeout = ownedWindow } = {}) {
  const secret = await profileSecret(profile);
  const entries = new Map();
  let source;
  let authorization = '';
  let enabled = false;
  let listenerError = '';
  let ready = false;

  function view(entry, detail = false) {
    const { id, nativeSession, projectKey, agentId, agentName, time, expires, toolName, kind, state } = entry;
    const summary = {
      id, nativeSession, projectKey, agentId, agentName: agentName || (agentId === 'claude' ? 'Claude' : 'Agent ' + agentId.slice(0, 7)),
      time, expires, toolName, waitKind: kind, state, label: requestKinds[kind],
      detail: detail ? entry.detail : entry.detail.slice(0, 240),
    };
    if (detail) Object.assign(summary, {
      input: entry.input, questions: entry.questions, fields: entry.fields, required: entry.required, server: entry.server,
    });
    return summary;
  }

  function finish(entry, state, response) {
    if (entry.state !== 'waiting') return;
    clearTimeout(entry.timer);
    const connection = entry.connection;
    entry.connection = null;
    entry.state = state;
    if (connection) json(connection, response && Object.keys(response).length ? 200 : 204, response && Object.keys(response).length ? response : undefined);
    entry.timer = setTimeout(() => entries.delete(entry.id), 600_000);
    entry.timer.unref();
  }

  function reset() {
    for (const entry of entries.values()) {
      finish(entry, 'terminal');
      clearTimeout(entry.timer);
    }
    entries.clear();
  }

  function onProgress(hook) {
    const turnEnded = ['UserPromptSubmit', 'Stop'].includes(hook.event);
    const toolFinished = ['PostToolUse', 'PostToolUseFailure'].includes(hook.event);
    if (!turnEnded && !toolFinished && !['ElicitationResult', 'SessionEnd'].includes(hook.event)) return;
    for (const entry of entries.values()) {
      if (entry.nativeSession !== hook.nativeSession || entry.state !== 'waiting') continue;
      if (hook.event === 'SessionEnd' || (turnEnded && entry.agentId === hook.agentId)) finish(entry, 'closed');
      else if (hook.event === 'ElicitationResult' && entry.kind === 'terminal' &&
          entry.notification !== 'permission_prompt' && entry.agentId === hook.agentId) finish(entry, 'closed');
      else if (toolFinished && ((entry.toolId && entry.toolId === hook.toolId) ||
          (entry.kind === 'terminal' && entry.notification === 'permission_prompt' && entry.agentId === hook.agentId))) finish(entry, 'closed');
    }
  }

  function accept(hook, response) {
    const details = hookRequest(hook);
    if (!details) {
      onProgress(hook);
      json(response, 204);
      return;
    }
    const active = [...entries.values()].filter((entry) => entry.state === 'waiting');
    if (active.length >= maxWaiting || (details.kind === 'terminal' && active.some((entry) =>
      entry.nativeSession === hook.nativeSession && entry.agentId === hook.agentId &&
      (entry.kind !== 'terminal' || (entry.notification === details.notification && entry.detail === details.detail))))) {
      json(response, 204);
      return;
    }
    const observing = details.kind === 'terminal';
    const time = Date.now();
    const expires = time + (observing ? terminalWindow : timeout);
    if (entries.size >= 128) {
      const closed = [...entries.values()].find((entry) => entry.state !== 'waiting');
      if (closed) { clearTimeout(closed.timer); entries.delete(closed.id); }
    }
    const { event, nativeSession, projectKey, agentId, agentName, toolName, toolId } = hook;
    const entry = { ...details, id: randomUUID(), event, nativeSession, projectKey, agentId, agentName, toolName, toolId,
      time, expires, state: 'waiting', connection: observing ? null : response };
    entries.set(entry.id, entry);
    entry.timer = setTimeout(() => finish(entry, observing ? 'closed' : 'terminal'), expires - time);
    entry.timer.unref();
    if (observing) json(response, 204);
    else response.once('close', () => { if (entry.connection === response) finish(entry, 'closed'); });
  }

  const server = createServer(async (request, response) => {
    const credential = authorization;
    if (request.url !== hookPath || request.method !== 'POST') return json(response, 404);
    if (!enabled || request.headers.host !== '127.0.0.1:' + port || request.headers.origin ||
        !sameCredential(request.headers.authorization, credential)) return json(response, 403);
    if (!request.headers['content-type']?.startsWith('application/json')) return json(response, 415);
    try {
      const hook = normalizeHook(await input(request));
      if (!enabled || authorization !== credential) return json(response, 403);
      if (!hook) return json(response, 400);
      if (!response.destroyed) accept(hook, response);
    } catch { json(response, 400); }
  });
  await new Promise((resolve) => {
    server.once('error', (error) => {
      listenerError = error.code === 'EADDRINUSE' ? 'Cổng cục bộ của Orbit đang được dùng.' : 'Không mở được kết nối cục bộ với Claude Code.';
      resolve();
    });
    server.listen(port, '127.0.0.1', () => {
      port = server.address().port;
      ready = true;
      resolve();
    });
  });
  server.unref();

  return {
    async useSource(folder) {
      if (folder === source) return;
      reset();
      enabled = false;
      source = folder;
      authorization = 'Bearer ' + createHmac('sha256', secret).update(folder).digest('hex');
      enabled = ready && await hasClaudeHooks(folder, authorization).catch(() => false);
    },
    setup() { return { enabled, ready, error: listenerError || undefined }; },
    async configure(folder, value) {
      if (folder !== source || typeof value !== 'boolean') throw new Error('Nguồn Claude Code đã đổi. Hãy mở lại cài đặt nguồn.');
      if (value && !ready) throw new Error(listenerError);
      const credential = authorization;
      await configureClaudeHooks(folder, { enabled: value, authorization: credential, port });
      if (source === folder && credential === authorization) {
        enabled = value;
        if (!enabled) reset();
      }
      return { enabled, ready };
    },
    waiting() { return [...entries.values()].filter((entry) => entry.state === 'waiting').map((entry) => view(entry)); },
    get(id) { const entry = entries.get(id); return entry ? view(entry, true) : null; },
    respond(id, action) {
      const entry = entries.get(id);
      if (!entry || entry.state !== 'waiting' || !entry.connection || entry.connection.destroyed ||
          Date.now() >= entry.expires) throw new Error('Yêu cầu này đã hết hạn hoặc Claude Code đã tiếp tục.');
      const result = hookResponse(entry, action);
      finish(entry, action.type === 'terminal' ? 'terminal' : action.type === 'deny' ? 'denied' : 'answered', result);
      return view(entry, true);
    },
    close() { enabled = false; reset(); if (ready) server.close(); },
    get port() { return port; },
  };
}
