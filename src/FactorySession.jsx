import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Film, Radio, Search, Users } from 'lucide-react';
import { getJson } from './api';
import { stationSession } from './factory-model.js';
import { statusLabels } from './model';
import AgentMetrics from './AgentMetrics.jsx';
import { workspaceActivity } from './workspace';

export function useStationSession({ catalog, sample }, run, record) {
  const [response, setResponse] = useState(null);
  const demo = sample && record?.sessionId === sample.sessionId;
  const live = record?.status === 'running';
  const start = record?.sessionStart ?? record?.start;
  const end = live ? null : record?.end ?? run.end;
  const { id, error } = demo ? {} : stationSession(catalog, run, record);
  const query = id && start && (live || end) ? '/api/sessions/' + id + '/station?start=' + start +
    (live ? '' : '&end=' + end) : null;

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer;
    async function poll() {
      let retry = live;
      try {
        const data = await getJson(query, signal);
        if (!signal.aborted) setResponse({ query, data });
      } catch (problem) {
        retry = true;
        if (!signal.aborted) setResponse({ query, error: problem.message });
      } finally {
        if (retry && !signal.aborted) timer = setTimeout(poll, live ? 1600 : 5000);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [query, live]);

  if (!record?.sessionId) return null;
  const result = response?.query === query ? response : null;
  const data = demo ? sample : result?.data;
  if (!data?.agents.length || data.sessionId.toLowerCase() !== record.sessionId.toLowerCase()) {
    return { message: error || result?.error || (live ? 'Chờ Claude Code ghi hoạt động của trạm…' :
      query && !result ? 'Đang đọc transcript…' : 'Chưa tìm thấy hoạt động của trạm trong nguồn Claude hiện tại.') };
  }
  const agents = data.agents.map((agent, index) => ({
    ...agent, index: agent.colorIndex ?? index, work: workspaceActivity(agent, end ?? Date.now()),
  }));
  return { id: data.id, agents, usage: data.usage, end, live };
}

function task(agent) {
  const last = agent.events[0];
  return agent.current ? [agent.current.name, agent.current.detail].filter(Boolean).join(' · ') :
    last?.detail || agent.description || statusLabels[agent.status];
}

export default function FactorySession({ session, entry, station, open, limits, selected, select }) {
  const [query, setQuery] = useState('');
  if (!session) return null;
  if (session.message) return <div className="factory-connecting"><Radio size={15} />{session.message}</div>;
  const { id, agents, live, end, usage } = session;
  const search = query.trim().toLowerCase();
  const visible = search ? agents.filter((agent) =>
    [agent.name, agent.id, agent.role, task(agent)].join(' ').toLowerCase().includes(search)) : agents;
  const current = visible.find((agent) => agent.id === selected) || visible[0];
  const active = agents.filter((agent) => agent.status === 'active').length;
  const count = agents.filter((agent) => agent.id !== 'claude').length;
  return <section className="panel factory-session" aria-label="Agent trong session">
    <div className="factory-bar">
      <Users size={16} /><h2>{station.name} · {count} subagent</h2>
      <small title={entry.sessionId}>{live ? active + ' đang hoạt động' : 'Khi kết thúc trạm'} · {entry.sessionId.slice(0, 8)}</small>
      {(agents.length > 5 || query) && <label className="crew-search"><Search size={14} />
        <input type="search" aria-label="Tìm agent của trạm" placeholder="Tên, lệnh, tệp…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>}
    </div>
    <div className="crew-list">
      {visible.map((agent) => <button type="button" key={agent.id} aria-pressed={current.id === agent.id}
        title={agent.name + ' · ' + agent.id + '\n' + task(agent)} onClick={() => select(agent.id)}>
        <i className={'state-dot ' + agent.status} />
        <strong>{agent.name}</strong><small>{statusLabels[agent.status]}</small>
        <span>{task(agent)}</span>
      </button>)}
      {!visible.length && <p>Không tìm thấy agent.</p>}
    </div>
    {current && <div className="crew-focus">
      <div><strong>{current.name}</strong> · {current.role}
        <p>{task(current)}</p></div>
      <AgentMetrics agent={current} usage={usage?.agents.find((entry) => entry.id === current.id)}
        context={usage?.context[current.id]} limits={limits} now={end ?? Date.now()} />
      <button type="button" className="button secondary" onClick={() => open(id, current.id, end)}>
        {live ? <>Mở session <ArrowUpRight size={14} /></> : <><Film size={14} /> Phát lại</>}
      </button>
    </div>}
  </section>;
}
