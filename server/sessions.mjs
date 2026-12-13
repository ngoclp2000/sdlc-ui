import { createHash } from 'node:crypto';
import { open, readFile, readdir, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { activityWindow, agentObservations, attentionWindow, buildSession, excerpt, sessionAttention } from './transcript.mjs';
import { conversationPage, firstConversationPrompt } from './conversation.mjs';
import { buildReplay } from './replay.mjs';
import { defaultClaudeSource } from './source.mjs';
import { summarizeUsage, transcriptUsage, usageTimeline } from './usage.mjs';
import { agentUsageWarnings, usageAttentionNotices, usageCrossings } from './usage-alerts.mjs';
import { findTranscriptMatches, sessionRecap, transcriptErrors } from './workspace-insights.mjs';
import { projectUsageReport, reportPeriod, usagePeriods } from './usage-report.mjs';
import { overlayFeed } from './overlay-feed.mjs';

const maxCacheBytes = 64 * 1024 * 1024;
const maxCachedFiles = 512;
const previewBytes = 32 * 1024;
const sessionFile = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\.jsonl$/i;
const unavailableLog = new Set(['ENOENT', 'EACCES', 'EPERM', 'EBUSY']);

async function entries(path) {
  try {
    return await readdir(path, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return [];
    throw error;
  }
}

function json(line) {
  try {
    const value = JSON.parse(line);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function titleFrom(records) {
  return records.findLast((item) => item.customTitle)?.customTitle ||
    records.findLast((item) => item.type === 'summary' && item.summary)?.summary;
}

function projectFrom(records) {
  const cwd = records.find((item) => typeof item.cwd === 'string')?.cwd;
  return cwd?.split(/[/\\]/).filter(Boolean).at(-1);
}

async function readPreview(path, size) {
  const handle = await open(path, 'r');
  try {
    async function readWindow(start, length, trimHead, trimTail) {
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, start);
      const lines = buffer.toString('utf8', 0, bytesRead).split('\n');
      if (trimHead) lines.shift();
      if (trimTail) lines.pop();
      return lines.map(json).filter(Boolean);
    }
    const header = await readWindow(0, Math.min(size, previewBytes), false, size > previewBytes);
    const offset = Math.max(0, size - previewBytes);
    const tail = offset ? await readWindow(offset, size - offset, true, false) : [];
    const prompt = firstConversationPrompt(header);
    return {
      project: projectFrom(header) || projectFrom(tail),
      title: excerpt(titleFrom(tail) || titleFrom(header) || prompt, 100),
      preview: excerpt(prompt, 170),
    };
  } finally {
    await handle.close();
  }
}

export function createSessionStore(configDir = defaultClaudeSource().configDir) {
  const projectsDir = resolve(configDir, 'projects');
  const transcripts = new Map();
  const pending = new Map();
  const recentCrossings = new WeakMap();
  let cacheBytes = 0;
  let catalog;
  let catalogAt = 0;
  let previews = new Map();
  let attention;
  let attentionAt = 0;

  function readTranscript(file) {
    if (!pending.has(file)) {
      pending.set(file, readChanges(file).finally(() => pending.delete(file)));
    }
    return pending.get(file);
  }

  function forget(file) {
    const saved = transcripts.get(file);
    if (saved) cacheBytes -= saved.size;
    transcripts.delete(file);
  }

  function remember(file, next) {
    forget(file);
    if (next.size > maxCacheBytes) return;
    transcripts.set(file, next);
    cacheBytes += next.size;
    while (cacheBytes > maxCacheBytes || transcripts.size > maxCachedFiles) {
      forget(transcripts.keys().next().value);
    }
  }

  async function readChanges(file) {
    const handle = await open(file, 'r');
    try {
      const info = await handle.stat();
      const prior = transcripts.get(file);
      const sameFile = prior && prior.inode === info.ino && prior.createdAt === info.birthtimeMs;
      if (sameFile && prior.offset === info.size && prior.updatedAt === info.mtimeMs) {
        remember(file, prior);
        return prior.snapshot;
      }
      const appended = sameFile && prior.offset < info.size;
      const saved = appended ? { ...prior, records: prior.records.slice() } : {
        inode: info.ino, createdAt: info.birthtimeMs, offset: 0, tail: '',
        decoder: new StringDecoder('utf8'), records: [],
      };

      const buffer = Buffer.alloc(Math.min(64 * 1024, info.size - saved.offset));
      while (saved.offset < info.size) {
        const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, info.size - saved.offset), saved.offset);
        if (!bytesRead) break;
        saved.offset += bytesRead;
        const lines = (saved.tail + saved.decoder.write(buffer.subarray(0, bytesRead))).split('\n');
        saved.tail = lines.pop();
        for (const line of lines) {
          const record = json(line);
          if (record) saved.records.push(record);
        }
      }
      const tail = json(saved.tail);
      saved.snapshot = Object.freeze(tail ? [...saved.records, tail] : saved.records);
      saved.updatedAt = info.mtimeMs;
      saved.size = info.size;
      remember(file, saved);
      return saved.snapshot;
    } catch (error) {
      forget(file);
      throw error;
    } finally {
      await handle.close();
    }
  }

  async function scan() {
    const items = [];
    const freshPreviews = new Map();
    for (const project of await entries(projectsDir)) {
      if (!project.isDirectory()) continue;
      const folder = join(projectsDir, project.name);
      const files = (await entries(folder)).filter((file) => file.isFile() && sessionFile.test(file.name));
      for (let index = 0; index < files.length; index += 50) {
        const batch = await Promise.all(files.slice(index, index + 50).map(async (file) => {
          const path = join(folder, file.name);
          const info = await stat(path).catch((error) => {
            if (error.code !== 'ENOENT') throw error;
          });
          if (!info?.size) return null;
          const sessionId = basename(file.name, '.jsonl');
          const id = createHash('sha256').update(project.name + '/' + sessionId).digest('hex').slice(0, 20);
          let heading = previews.get(path);
          if (!heading || heading.mtime !== info.mtimeMs || heading.size !== info.size) {
            const data = await readPreview(path, info.size).catch((error) => {
              if (!['ENOENT', 'EACCES', 'EPERM', 'EBUSY'].includes(error.code)) throw error;
              return {};
            });
            heading = { mtime: info.mtimeMs, size: info.size, data };
          }
          freshPreviews.set(path, heading);
          return {
            id, path, folder, sessionId,
            projectKey: project.name,
            project: heading.data.project || project.name.split('-').filter(Boolean).slice(-2).join('-') || project.name,
            title: heading.data.title || '',
            preview: heading.data.preview || '',
            updatedAt: info.mtimeMs, createdAt: info.birthtimeMs || info.mtimeMs,
          };
        }));
        items.push(...batch.filter(Boolean));
      }
    }
    previews = freshPreviews;
    return items.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function getCatalog() {
    if (!catalog || Date.now() - catalogAt > 3_000) {
      catalogAt = Date.now();
      catalog = scan().catch((error) => {
        catalog = undefined;
        throw error;
      });
    }
    return catalog;
  }

  function summary({ path, folder, ...session }) {
    return session;
  }

  async function find(id) {
    return (await getCatalog()).find((item) => item.id === id);
  }

  async function agentFiles(session) {
    const subagents = join(session.folder, session.sessionId, 'subagents');
    const files = (await entries(subagents)).filter((file) => file.isFile() && /^agent-[\w-]+\.jsonl$/.test(file.name));
    return { subagents, files };
  }

  async function loadTranscript(session, { subagents, files }) {
    const main = await readTranscript(session.path);
    const children = [];
    for (let index = 0; index < files.length; index += 24) {
      const batch = await Promise.all(files.slice(index, index + 24).map(async ({ name }) => {
        const stem = basename(name, '.jsonl');
        try {
          const [records, meta] = await Promise.all([
            readTranscript(join(subagents, name)),
            readFile(join(subagents, stem + '.meta.json'), 'utf8').then(json).catch((error) => {
              if (error.code !== 'ENOENT') throw error;
            }),
          ]);
          return { id: stem.slice(6), records, meta: meta || {}, createdAt: Date.parse(records[0]?.timestamp) || null };
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          return null;
        }
      }));
      children.push(...batch.filter(Boolean));
    }
    return { main, children: children.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)) };
  }

  async function recentTranscript(session, since) {
    const source = await agentFiles(session);
    if (session.updatedAt >= since) return loadTranscript(session, source);
    for (const file of source.files) {
      const info = await stat(join(source.subagents, file.name)).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (info?.mtimeMs >= since) return loadTranscript(session, source);
    }
    return null;
  }

  async function attentionFor(session, now) {
    try {
      const logs = await recentTranscript(session, now - attentionWindow);
      if (!logs) return null;
      const { main, children } = logs;
      const agents = agentObservations(session, main, children, now);
      return {
        notices: sessionAttention(session, main, children, now, agents),
        usage: transcriptUsage(main, children), names: new Map(agents.map((agent) => [agent.id, agent.name])),
      };
    } catch (error) {
      if (!unavailableLog.has(error.code)) throw error;
      return null;
    }
  }

  function getAttention(items) {
    if (!attention || Date.now() - attentionAt > 4_000) {
      attentionAt = Infinity;
      attention = (async () => {
        const now = Date.now();
        const result = new Map();
        for (let index = 0; index < items.length; index += 6) {
          const batch = await Promise.all(items.slice(index, index + 6).map(async (item) => [item.id, await attentionFor(item, now)]));
          for (const [id, entry] of batch) if (entry) result.set(id, entry);
        }
        return result;
      })().catch((error) => {
        attention = undefined;
        throw error;
      }).finally(() => { attentionAt = Date.now(); });
    }
    return attention;
  }

  function scanCrossings(events, settings, since, through) {
    const end = Math.min(events.at(-1)?.time ?? 0, through);
    if (end <= since) return [];
    let entry = recentCrossings.get(events);
    if (!entry || entry.settings !== settings || entry.since > since || entry.through < end) {
      entry = { settings, since, through, crossings: usageCrossings(events, settings, since, through) };
      recentCrossings.set(events, entry);
    }
    return entry.crossings.filter((crossing) => crossing.time > since && crossing.time <= through);
  }

  async function scanSessions(since, visit, includeId) {
    const items = await getCatalog();
    const results = [];
    for (let index = 0; index < items.length; index += 6) {
      const batch = await Promise.all(items.slice(index, index + 6).map(async (item) => {
        try {
          const logs = item.id === includeId ? await loadTranscript(item, await agentFiles(item)) : await recentTranscript(item, since);
          return logs ? visit(item, logs.main, logs.children) : [];
        } catch (error) {
          if (!unavailableLog.has(error.code)) throw error;
          return [];
        }
      }));
      results.push(...batch.flat());
    }
    return results;
  }

  return {
    async linkRequests(requests) {
      if (!requests.length) return [];
      const items = await getCatalog();
      return requests.map(({ nativeSession, projectKey, ...request }) => {
        const matches = items.filter((item) => item.sessionId.toLowerCase() === nativeSession);
        const item = matches.find((candidate) => candidate.projectKey === projectKey) || (matches.length === 1 ? matches[0] : null);
        const project = item?.project || 'Claude Code';
        return { ...request, project, sessionTitle: item?.title || project, recorded: Boolean(item), nativeSession,
          sessionId: item?.id || createHash('sha256').update((projectKey || 'Claude Code') + '/' + nativeSession).digest('hex').slice(0, 20) };
      });
    },
    async overlay(now = Date.now(), pin = null) {
      const agents = await scanSessions(now - activityWindow, (item, main, children) =>
        agentObservations(item, main, children, now).flatMap((agent, colorIndex) => {
          const lastAt = agent.log.lastTime || agent.startedAt;
          if (item.id !== pin?.sessionId && (agent.status !== 'active' || !lastAt || now - lastAt >= activityWindow)) return [];
          return [{ id: agent.id, name: agent.name, colorIndex, lastAt, status: agent.status,
            sessionId: item.id, sessionTitle: item.title || item.project, project: item.project,
            current: agent.status === 'active' ? agent.log.pending || null : null, events: agent.log.events.slice(0, 1) }];
        }), pin?.sessionId);
      return overlayFeed(agents, pin);
    },
    async usageCrossings({ settings, since, through, includeErrors = false }) {
      const alerts = await scanSessions(since, (item, main, children) => {
        const crossings = scanCrossings(usageTimeline(main, children), settings, since, through);
        if (!crossings.length && !includeErrors) return [];
        const agents = agentObservations(item, main, children, through);
        const names = new Map(agents.map((agent) => [agent.id, agent.name]));
        const errors = includeErrors ? transcriptErrors(agents).filter((event) => event.time > since && event.time <= through)
          .map((event) => ({ agentId: event.agentId, eventId: event.id, time: event.time,
            warnings: [{ kind: 'error', label: 'Lỗi · ' + event.title, detail: event.detail }] })) : [];
        return [...crossings, ...errors].map((crossing) => ({
          ...crossing, sessionId: item.id, sessionTitle: item.title || item.project,
          agentName: names.get(crossing.agentId) || crossing.agentId,
        }));
      });
      return alerts.sort((a, b) => a.time - b.time);
    },
    async search(options) {
      const matches = await scanSessions(0, (session, main, children) => findTranscriptMatches(session, main, children, options));
      return matches.sort((a, b) => b.time - a.time).slice(0, 60);
    },
    async report(days, grouping, zone) {
      const period = reportPeriod(days, grouping, zone);
      const rows = await scanSessions(period.since, (session, main, children) => ({
        session, buckets: usagePeriods(usageTimeline(main, children), period),
      }));
      return projectUsageReport(rows, period);
    },
    async station(id, start, end) {
      const session = await find(id);
      if (!session) return null;
      const source = await loadTranscript(session, await agentFiles(session));
      // A resumed session may now include later stations. Keep earlier launch records
      // to link tools with their results, but expose only activity within this step.
      const throughEnd = (records) => end == null ? records : records.filter((row) => Date.parse(row.timestamp) <= end);
      const main = throughEnd(source.main);
      const children = source.children.map((child) => ({ ...child, records: throughEnd(child.records) }))
        .filter((child) => child.records.length);
      const now = end ?? Date.now();
      const observed = buildSession({ createdAt: start }, main, children, now);
      const agents = observed.agents.flatMap((agent, colorIndex) => {
        if (agent.lastAt < start || (agent.id === 'claude' && !agent.events.length)) return [];
        const events = agent.events.filter((event) => event.time >= start).slice(0, 1);
        return [{ ...agent, colorIndex, startedAt: Math.max(start, agent.startedAt || start), events,
          current: agent.current?.startedAt >= start ? agent.current : null,
          description: agent.id === 'claude' ? '' : agent.description }];
      });
      const usage = summarizeUsage(usageTimeline(main, children).filter((entry) => entry.time >= start), now);
      return { id, sessionId: session.sessionId, agents, usage };
    },
    async recap(id) {
      const session = await find(id);
      if (!session) return null;
      const { main, children } = await loadTranscript(session, await agentFiles(session));
      return sessionRecap(session, main, children);
    },
    async workspace(id) {
      const session = await find(id);
      if (!session) return null;
      const { main, children } = await loadTranscript(session, await agentFiles(session));
      const cwd = main.findLast((record) => !record.isSidechain && typeof record.cwd === 'string')?.cwd;
      return { cwd, main, children };
    },
    async replay(id) {
      const session = await find(id);
      if (!session) return null;
      const { main, children } = await loadTranscript(session, await agentFiles(session));
      return buildReplay(session, main, children);
    },
    async conversation(id, cursor) {
      const session = await find(id);
      return session ? conversationPage(await readTranscript(session.path), cursor) : null;
    },
    async list({ needsAttention = false, warningSettings } = {}) {
      const items = await getCatalog();
      if (!needsAttention) return items.map(summary);
      const notes = await getAttention(items);
      const now = Date.now();
      return items.map((item) => {
        const entry = notes.get(item.id);
        const attention = entry ? [...entry.notices, ...usageAttentionNotices(
          agentUsageWarnings(entry.usage, warningSettings), entry.names, now - attentionWindow, now + 60_000,
        )].sort((a, b) => b.time - a.time) : [];
        return { ...summary(item), attention };
      });
    },
    async get(id) {
      const session = await find(id);
      if (!session) return null;
      const { main, children } = await loadTranscript(session, await agentFiles(session));
      return buildSession({
        ...summary(session),
        project: projectFrom(main) || session.project,
        title: excerpt(titleFrom(main) || session.title, 100),
        updatedAt: (await stat(session.path)).mtimeMs,
        usage: transcriptUsage(main, children),
      }, main, children);
    },
  };
}
