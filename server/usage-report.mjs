import { promptTokens, summarizeUsage } from './usage.mjs';

const fields = ['input', 'output', 'cacheRead', 'cacheWrite', 'requests'];
const emptyUsage = () => Object.fromEntries(fields.map((field) => [field, 0]));
const sumTokens = (value) => promptTokens(value) + value.output;

export function reportPeriod(days, grouping, zone, now = Date.now()) {
  const formatter = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone });
  const date = (time) => {
    const parts = Object.fromEntries(formatter.formatToParts(time).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  };
  const today = date(now);
  const first = new Date(Date.parse(today) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return { first, today, date, weekly: grouping === 'week', since: Date.parse(first) - 86_400_000 };
}

export function usagePeriods(events, period) {
  const buckets = new Map();
  const previous = new Map();
  summarizeUsage(events, Infinity, (event, agent) => {
    if (!agent || event.kind !== 'usage') return;
    const before = previous.get(agent.id) || emptyUsage();
    const delta = Object.fromEntries(fields.map((field) => [field, agent[field] - before[field]]));
    previous.set(agent.id, Object.fromEntries(fields.map((field) => [field, agent[field]])));
    if (!fields.some((field) => delta[field] > 0)) return;
    const day = period.date(event.time);
    if (day < period.first || day > period.today) return;
    const utc = new Date(day);
    if (period.weekly) utc.setUTCDate(utc.getUTCDate() - (utc.getUTCDay() + 6) % 7);
    const label = utc.toISOString().slice(0, 10);
    if (!buckets.has(label)) buckets.set(label, emptyUsage());
    addUsage(buckets.get(label), delta);
  });
  return buckets;
}

function addUsage(target, value) {
  for (const key of fields) target[key] += value[key];
}

function addPeriod(timeline, label, usage) {
  if (!timeline.has(label)) timeline.set(label, emptyUsage());
  addUsage(timeline.get(label), usage);
}

export function projectUsageReport(rows, period) {
  const projects = new Map();
  const timeline = new Map();
  const sessions = [];
  const total = emptyUsage();
  for (const { session, buckets } of rows) {
    if (!buckets.size) continue;
    const key = session.projectKey || session.project;
    if (!projects.has(key)) projects.set(key, { project: session.project, key, timeline: new Map(), sessions: [], ...emptyUsage() });
    const project = projects.get(key);
    const usage = emptyUsage();
    for (const [label, values] of buckets) {
      addUsage(usage, values);
      addPeriod(timeline, label, values);
      addPeriod(project.timeline, label, values);
    }
    addUsage(project, usage);
    addUsage(total, usage);
    const row = { id: session.id, title: session.title || session.project, project: session.project, ...usage };
    sessions.push(row);
    project.sessions.push(row);
  }
  const most = (a, b) => sumTokens(b) - sumTokens(a);
  const periods = (series) => [...series].sort(([a], [b]) => a.localeCompare(b)).map(([period, usage]) => ({ period, ...usage }));
  return {
    first: period.first, today: period.today, total,
    timeline: periods(timeline), sessions: sessions.sort(most).slice(0, 10),
    projects: [...projects.values()].sort(most).map((project) => ({ ...project,
      timeline: periods(project.timeline), sessions: project.sessions.sort(most).slice(0, 10),
    })),
  };
}
