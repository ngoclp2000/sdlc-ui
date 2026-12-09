import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const limit = 1500;
const muteTime = 60 * 60 * 1_000;
const keyFor = (...values) => createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0, 24);

export async function createInbox(profile, clock = Date.now) {
  const file = join(profile, 'alert-inbox.json');
  let state = { entries: [], muted: {} };
  try {
    const previous = JSON.parse(await readFile(file, 'utf8'));
    if (Array.isArray(previous?.entries)) state.entries = previous.entries.filter((entry) => entry?.id).slice(0, limit);
    if (previous?.muted && typeof previous.muted === 'object') state.muted = previous.muted;
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  }
  let queue = Promise.resolve();

  function change(update) {
    const work = queue.then(async () => {
      const next = update(state);
      if (!next) return;
      const temporary = file + '.' + randomUUID() + '.tmp';
      try {
        await mkdir(profile, { recursive: true });
        await writeFile(temporary, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
        await rename(temporary, file);
        state = next;
      } finally {
        await rm(temporary, { force: true });
      }
    });
    queue = work.catch(() => {});
    return work;
  }

  function record(scope, alerts) {
    return change((previous) => {
      const ids = new Set(previous.entries.map((entry) => entry.id));
      const incoming = alerts.flatMap((alert) => alert.warnings.map(({ kind, label, detail }) => ({
        scope, id: keyFor(scope, alert.sessionId, alert.agentId, alert.eventId, alert.time, kind),
        sessionId: alert.sessionId, sessionTitle: alert.sessionTitle, agentId: alert.agentId, agentName: alert.agentName,
        time: alert.time, kind, label, detail, read: false,
      }))).filter((entry) => {
        if (ids.has(entry.id)) return false;
        ids.add(entry.id);
        return true;
      });
      if (!incoming.length) return null;
      return { ...previous, entries: [...incoming, ...previous.entries].sort((a, b) => b.time - a.time).slice(0, limit) };
    });
  }

  return {
    record,
    isMuted(scope, id) { return state.muted[keyFor(scope, id)] > clock(); },
    list(scope) {
      return state.entries.filter((entry) => entry.scope === scope).map(({ scope: _scope, ...entry }) => ({
        ...entry, mutedUntil: Math.max(0, state.muted[keyFor(scope, entry.sessionId)] || 0),
      }));
    },
    markRead(scope, id) {
      return change((previous) => previous.entries.some((entry) => entry.scope === scope && entry.id === id && !entry.read)
        ? { ...previous, entries: previous.entries.map((entry) => entry.scope === scope && entry.id === id ? { ...entry, read: true } : entry) }
        : null);
    },
    mute(scope, sessionId, muted) {
      return change((previous) => {
        const now = clock();
        const next = Object.fromEntries(Object.entries(previous.muted).filter(([, until]) => until > now));
        const key = keyFor(scope, sessionId);
        if (muted) next[key] = now + muteTime;
        else delete next[key];
        return { ...previous, muted: next };
      });
    },
  };
}
