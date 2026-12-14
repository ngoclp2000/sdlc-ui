import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowDownRight, ArrowLeft, ArrowUpRight, Box, Braces, Building2, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert,
  CircleDot, Clock3, Code2, Film, Folder, LayoutDashboard, LayoutList, MapPin, Maximize2, MessagesSquare, Minimize2, Network, Orbit,
  NotebookText, Pause, Play, Radio, RefreshCw, RotateCcw, Search, Terminal, TriangleAlert, Workflow, Wrench,
} from 'lucide-react';
import '@fontsource-variable/space-grotesk';
import { advanceDemo, agentColor, createDemo, demoLength, demoUsageEvents, statusLabels } from './model';
import { workspaceActivity, zones } from './workspace';
import { getJson } from './api';
import { preferencesKey, readAttentionPreferences } from './attention';
import Overview from './Overview.jsx';
import SourceDialog from './SourceDialog.jsx';
import Usage from './Usage.jsx';
import AgentMetrics from './AgentMetrics.jsx';
import Library from './Library.jsx';
import { summarizeUsage } from '../server/usage.mjs';
import { agentUsageWarnings, usageAlertSettings } from '../server/usage-alerts.mjs';
import { readUsagePreferences, storeUsagePreferences } from './usage-preferences';
import ReplayControls, { useReplay } from './ReplayControls.jsx';
import { createDemoRecording, replayMessagesAt } from './replay';
import WorkspaceTools, { WorkspaceNav, useUpdateState, workspaceViews } from './WorkspaceTools.jsx';
import SessionRecap from './SessionRecap.jsx';
import WaitingRequest from './WaitingRequest.jsx';
import { drawEmployee, employeeColors } from './pixel-person';
import './style.css';
import TourLauncher from './TourLauncher.jsx';

const PixelOffice = lazy(() => import('./PixelOffice.jsx'));
const Conversation = lazy(() => import('./Conversation.jsx'));
const FloatingOffice = lazy(() => import('./FloatingOffice.jsx'));
const ReleaseNotes = lazy(() => import('./ReleaseNotes.jsx'));
const SdlcWorkspace = lazy(() => import('./SdlcWorkspace.jsx'));
const dateFormat = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const icons = { prompt: ArrowDownRight, tool: Code2, result: Check, message: Braces, error: CircleAlert };

function formatTime(time) {
  return time ? timeFormat.format(time) : '—';
}

function useSessions(id, refresh, eventAgent, paused, library, attentionQuery) {
  const [catalog, setCatalog] = useState({ sessions: [], demoOnly: false, ready: false });
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const controllerRef = useRef(null);
  const stopped = paused && (id === 'demo' || detail?.id === id);

  useEffect(() => {
    if (stopped) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    let timer;
    async function poll() {
      try {
        const payload = await getJson('/api/sessions' + attentionQuery, controller.signal);
        if (controller.signal.aborted) return;
        setCatalog({ ...payload, ready: true });
        const selected = !library && id && id !== 'demo' ? id : null;
        if (selected) {
          const query = eventAgent === 'all' ? '' : '?agent=' + encodeURIComponent(eventAgent);
          const next = await getJson('/api/sessions/' + selected + query, controller.signal);
          if (!controller.signal.aborted) setDetail(next);
        }
        if (!controller.signal.aborted) setError('');
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure.message);
          if (failure.source) setCatalog((previous) => ({ ...previous, source: failure.source, localWeb: failure.localWeb }));
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 2_000);
      }
    }
    poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, refresh, eventAgent, stopped, library, attentionQuery]);

  function resetForSource(source) {
    controllerRef.current?.abort();
    setCatalog({ sessions: [], demoOnly: false, ready: false, source, localWeb: catalog.localWeb });
    setDetail(null);
    setError('');
  }

  return { ...catalog, detail, error, resetForSource };
}

function Status({ status }) {
  return <span className={'status ' + status}><i className={'state-dot ' + status} />{statusLabels[status]}</span>;
}

function AgentAvatar({ index = 0, status, compact = false }) {
  const portrait = useRef(null);
  useLayoutEffect(() => {
    const context = portrait.current.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, 30, 34);
    drawEmployee(context, { x: 14, y: 28, route: [], agent: { index, status, work: {} } }, 0, false);
  }, [index, status]);
  return <span className={'avatar' + (compact ? ' compact' : '')}
    style={{ '--agent-color': employeeColors[index % employeeColors.length] }} aria-hidden="true">
    <canvas ref={portrait} width={30} height={34} />
  </span>;
}

const agentsPerPage = 12;

function searchText(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim();
}

function AgentList({ agents, selected, select, zone, setZone, warnings, asOf = Date.now() }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(0);
  const needle = searchText(query);
  const matching = agents.map((agent, index) => ({ agent, index: agent.colorIndex ?? index, area: workspaceActivity(agent, asOf).zone }))
    .filter(({ agent, area }) => (zone === 'all' || area === zone) &&
      (status === 'all' || (status === 'warnings' ? warnings.has(agent.id) : agent.status === status)) &&
      (!needle || searchText([agent.name, agent.role, agent.id, agent.description].filter(Boolean).join(' ')).includes(needle)));
  const pages = Math.max(1, Math.ceil(matching.length / agentsPerPage));
  const current = Math.min(page, pages - 1);
  const start = current * agentsPerPage;
  const visible = matching.slice(start, start + agentsPerPage);
  return <div className="agent-directory">
    <div className="directory-filters">
      <label className="directory-search"><Search size={15} /><input type="search" value={query} placeholder="Tìm tên, vai trò hoặc ID…"
        aria-label="Tìm agent" onChange={(event) => { setQuery(event.target.value); setPage(0); }} /></label>
      <label className="select-wrap">
        <select aria-label="Lọc theo khu làm việc" value={zone} onChange={(event) => { setZone(event.target.value); setPage(0); }}>
          <option value="all">Tất cả khu</option>
          {Object.entries(zones).map(([id, area]) => <option key={id} value={id}>{area.label}</option>)}
        </select><ChevronDown size={13} />
      </label>
      <label className="select-wrap">
        <select aria-label="Lọc theo trạng thái" value={status} onChange={(event) => { setStatus(event.target.value); setPage(0); }}>
          <option value="all">Tất cả trạng thái</option>
          <option value="warnings">Có cảnh báo sử dụng</option>
          {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select><ChevronDown size={13} />
      </label>
    </div>
    <div className="agent-list">{visible.map(({ agent, index, area }) => (
    <button key={agent.id} className={'agent-row' + (agent.id === selected ? ' selected' : '')}
      aria-pressed={agent.id === selected} onClick={() => select(agent.id)}>
      <AgentAvatar index={index} status={agent.status} compact />
      <span className="agent-row-main"><strong>{agent.name}</strong>
        {warnings.has(agent.id) ? <small className="agent-usage-warning">{warnings.get(agent.id).map((warning) => warning.label).join(' · ')}</small> :
          <small>{agent.current?.detail || agent.description || agent.role}</small>}
      </span>
      <span className="directory-zone" style={{ '--zone-color': zones[area].color }}>{zones[area].label}</span>
      <Status status={agent.status} />
      <ChevronRight size={15} className="row-arrow" />
    </button>
    ))}{!visible.length && <p className="no-events">Không tìm thấy agent phù hợp.</p>}</div>
    <div className="directory-footer">
      <span>{matching.length ? (start + 1) + '–' + (start + visible.length) + ' / ' + matching.length + ' agent' : '0 agent'}</span>
      {pages > 1 && <div>
        <button className="icon-button" type="button" aria-label="Trang agent trước" disabled={!current} onClick={() => setPage(current - 1)}><ChevronLeft size={15} /></button>
        <span>{current + 1} / {pages}</span>
        <button className="icon-button" type="button" aria-label="Trang agent sau" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}><ChevronRight size={15} /></button>
      </div>}
    </div>
  </div>;
}

function Inspector({ agent, index, openEvents, openMap, asOf, usage, limits, warnings, now }) {
  const latest = agent.events[0];
  const activity = agent.current || (latest && { name: latest.title, detail: latest.detail });
  const zone = zones[workspaceActivity(agent, asOf).zone];
  return <section className="inspector" aria-label="Chi tiết agent">
    <div className="inspector-content">
      <div className="agent-identity">
        <AgentAvatar index={index} status={agent.status} />
        <div className="identity-text"><h3>{agent.name}</h3><span>{agent.role}</span></div>
      </div>
      <div className="agent-state-line">
        <Status status={agent.status} />
        <span className="agent-zone" style={{ '--zone-color': zone.color }}><MapPin size={12} />{zone.label}</span>
      </div>
      <div className="detail-divider" />
      <p className="eyebrow">NHIỆM VỤ</p>
      <p className="task-copy">{agent.description || 'Chưa có mô tả trong log.'}</p>
      <p className="eyebrow activity-label">{agent.current ? 'ĐANG LÀM' : 'HOẠT ĐỘNG GẦN NHẤT'}</p>
      <div className="current-card">
        <Code2 size={16} />
        <div><strong>{activity?.name || 'Chưa có sự kiện'}</strong>
          {activity?.detail && <span>{activity.detail}</span>}
        </div>
      </div>
      <AgentMetrics agent={agent} usage={usage?.agents.find((entry) => entry.id === agent.id)}
        context={usage?.context[agent.id]} limits={limits} now={now} />
      {warnings?.map((warning) => <div key={warning.kind} className="agent-usage-warning inspector-warning">
        <TriangleAlert size={14} /><span><strong>{warning.label}</strong><small>{warning.detail}</small></span>
      </div>)}
      <div className="last-seen"><Clock3 size={13} /><span>Cập nhật lúc</span><time>{formatTime(agent.lastAt)}</time></div>
    </div>
    {openMap && <button className="inspector-footer" onClick={openMap}>Xem agent trong văn phòng <Building2 size={15} /></button>}
    <button className="inspector-footer" onClick={openEvents}>Xem hoạt động của agent <ArrowUpRight size={15} /></button>
  </section>;
}

function ReplayAgentSummary({ agent }) {
  const latest = agent.events[0];
  return <div className="replay-agent-summary">
    <AgentAvatar compact index={agent.colorIndex} status={agent.status} />
    <div><strong>{agent.name}</strong>
      <small>{agent.current?.name || latest?.title || 'Chưa có thao tác'}
        {(agent.current?.detail || latest?.detail) && ' · ' + (agent.current?.detail || latest.detail)}</small>
    </div>
    <Status status={agent.status} />
  </div>;
}

function Timeline({ id = 'hoat-dong', session, filter, setFilter, select, seek }) {
  const events = filter === 'all' ? session.events : session.agents.find((agent) => agent.id === filter)?.events || [];
  const [expanded, setExpanded] = useState(false);
  const items = expanded ? events : events.slice(0, 5);
  return <section className="panel timeline" id={id} tabIndex={-1}>
    <div className="panel-heading timeline-heading">
      <span className="section-icon"><Activity size={17} /></span>
      <div><h2>Nhật ký hoạt động</h2><p>Sự kiện trong session được chọn</p></div>
      <label className="select-wrap timeline-filter">
        <select aria-label="Lọc nhật ký theo agent" value={filter} onChange={(event) => { setFilter(event.target.value); setExpanded(false); }}>
          <option value="all">Tất cả agent</option>
          {session.agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
        </select>
        <ChevronDown size={14} />
      </label>
    </div>
    <div className="event-list">
      {items.length ? items.map((event) => {
        const index = session.agents.findIndex((agent) => agent.id === event.agentId);
        const agent = session.agents[index];
        const Icon = icons[event.kind] || Activity;
        return <div className="event-row" key={event.id}>
          {seek ? <button type="button" className="event-time-link" onClick={() => seek(event.time)}
            aria-label={'Đi tới ' + formatTime(event.time)}><time>{formatTime(event.time)}</time></button> : <time>{formatTime(event.time)}</time>}
          <span className={'event-symbol ' + event.kind}><Icon size={15} /></span>
          <div className="event-copy"><strong>{event.title}</strong><span>{event.detail}</span></div>
          {agent && <button className="event-agent" onClick={() => select(agent.id)} style={{ '--agent-color': agentColor(agent.colorIndex ?? index) }}>
            <i />{agent.name}
          </button>}
        </div>;
      }) : <p className="no-events">Chưa có sự kiện phù hợp.</p>}
    </div>
    {events.length > 5 && <button className="more-events" onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Thu gọn' : 'Xem thêm hoạt động'}<ChevronDown size={15} className={expanded ? 'flip' : ''} />
    </button>}
  </section>;
}

function routeDetails() {
  const params = new URLSearchParams(window.location.search);
  const workspace = params.get('workspace');
  const at = params.has('at') ? Number(params.get('at')) : NaN;
  return {
    id: params.has('demo') ? 'demo' : params.get('session') || '',
    agent: params.get('agent'),
    message: params.get('message'),
    library: params.has('library'),
    warning: params.has('warning'),
    request: params.get('request'),
    recap: params.has('recap'),
    workspace: workspace === 'sdlc' || workspaceViews.includes(workspace) ? workspace : '',
    at: Number.isFinite(at) && at > 0 ? at : null,
  };
}

function App() {
  const [target, setTarget] = useState(routeDetails);
  const chosen = target.id;
  const [preferences, setPreferences] = useState(readAttentionPreferences);
  const [usagePreferences, setUsagePreferences] = useState(readUsagePreferences);
  const warningSettings = useMemo(() => usageAlertSettings(usagePreferences), [usagePreferences]);
  const [sample, setSample] = useState(createDemo);
  const [sampleSize, setSampleSize] = useState(5);
  const [demoOrigin] = useState(Date.now);
  const demoRecording = useMemo(() => createDemoRecording(sampleSize, demoOrigin), [sampleSize, demoOrigin]);
  const [demoStep, setDemoStep] = useState(0);
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState(() => target.agent || 'claude');
  const [view, setView] = useState('map');
  const [directoryZone, setDirectoryZone] = useState('all');
  const [pane, setPane] = useState(() => target.message || target.at !== null ? 'conversation' : 'agent');
  const [expanded, setExpanded] = useState(false);
  const [section, setSection] = useState(() => target.message ? 'conversation' : 'session');
  const [filter, setFilter] = useState('all');
  const [source, setSource] = useState(false);
  const [recap, setRecap] = useState(() => target.recap);
  const [previewInbox, setPreviewInbox] = useState({ seen: {}, muted: {} });
  const [agentConversation, setAgentConversation] = useState(() => Boolean(target.at && target.message && target.agent && target.agent !== 'claude'));
  const [replaying, setReplaying] = useState(() => target.at !== null && Boolean(chosen));
  const library = target.library;
  const workspace = target.workspace;
  const webSdlc = workspace === 'sdlc' && typeof window.orbitSdlc !== 'function';
  const updates = useUpdateState();
  const attentionQuery = chosen || library || (workspace && workspace !== 'alerts') ? '' : '?' + new URLSearchParams({ attention: '1', usageAlerts: JSON.stringify(warningSettings) });
  const live = useSessions(chosen, refresh, filter, replaying, library, attentionQuery);
  const replay = useReplay(replaying ? chosen : null, demoRecording, target.at);
  const demo = chosen === 'demo';
  const overview = !chosen && !library;

  function applyRoute(route) {
    setTarget(route);
    setSelected(route.agent || 'claude');
    setFilter('all');
    setDirectoryZone('all');
    setView('map');
    setSection(route.message ? 'conversation' : 'session');
    setPane(route.message || route.at !== null ? 'conversation' : 'agent');
    setExpanded(false);
    setRecap(route.recap);
    setAgentConversation(Boolean(route.at && route.message && route.agent && route.agent !== 'claude'));
    setReplaying(route.at !== null && Boolean(route.id));
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    const onHistory = () => applyRoute(routeDetails());
    window.addEventListener('popstate', onHistory);
    return () => window.removeEventListener('popstate', onHistory);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(preferencesKey, JSON.stringify(preferences));
    } catch {
      // The current window can still use its in-memory preferences.
    }
  }, [preferences]);
  useEffect(() => {
    storeUsagePreferences(warningSettings);
    window.orbitNotifications?.configure(warningSettings).then((result) => {
      if (result.error) console.error('Orbit notifications:', result.error);
    }).catch((error) => console.error('Orbit notifications:', error.message));
  }, [warningSettings]);
  const togglePin = (id) => setPreferences((previous) => ({
    ...previous,
    pinned: previous.pinned.includes(id) ? previous.pinned.filter((pinned) => pinned !== id) : [id, ...previous.pinned],
  }));
  const markReplySeen = useCallback((message) => {
    if (!chosen) return;
    const seen = { id: message.id, revision: message.revision, time: message.updatedAt || message.time };
    setPreferences((previous) => {
      const current = previous.seen[chosen];
      if (current && (current.time > seen.time || (current.id === seen.id && current.revision === seen.revision))) return previous;
      return { ...previous, seen: { ...previous.seen, [chosen]: seen } };
    });
  }, [chosen]);
  const demoFinished = demoStep === demoLength;
  useEffect(() => {
    if (!demo || !demoPlaying || demoFinished || replaying || library) return;
    const timer = setTimeout(() => {
      const time = Date.now();
      setSample((previous) => advanceDemo(previous, demoStep, time));
      setDemoStep(demoStep + 1);
    }, 5_200);
    return () => clearTimeout(timer);
  }, [demo, demoPlaying, demoFinished, demoStep, replaying, library]);
  const toggleDemo = () => {
    if (demoFinished) {
      setSample(createDemo(sampleSize));
      setDemoStep(0);
      setDemoPlaying(true);
    } else {
      setDemoPlaying(!demoPlaying);
    }
  };
  const switchSample = (size) => {
    setSampleSize(size);
    setSample(createDemo(size));
    setDemoStep(0);
    setDemoPlaying(true);
    setSelected('claude');
    setFilter('all');
    setDirectoryZone('all');
  };
  const liveSession = demo ? sample : chosen && live.detail?.id === chosen ? live.detail : null;
  const session = replaying ? liveSession && replay.snapshot ? { ...liveSession, ...replay.snapshot } : null : liveSession;
  const asOf = replaying ? replay.cursor : undefined;
  const showDemoUsage = demo || live.demoOnly;
  const demoUsage = useMemo(() => showDemoUsage ? summarizeUsage(demoUsageEvents(sample)) : null, [showDemoUsage, sample]);
  const usage = demo && !replaying ? demoUsage : session?.usage;
  const warnings = useMemo(() => agentUsageWarnings(usage, warningSettings), [usage, warningSettings]);
  const now = asOf ?? (demo && !demoPlaying ? sample.updatedAt : Date.now());
  const loadedId = session?.id;
  useEffect(() => {
    if (library || replaying || !loadedId || (!target.agent && !target.message)) return;
    const frame = requestAnimationFrame(() => {
      const panel = document.getElementById(target.warning ? 'van-phong' : 'hoi-thoai');
      panel?.focus({ preventScroll: true });
      panel?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [loadedId, target, replaying, library]);
  const selectedIndex = session ? Math.max(0, session.agents.findIndex((agent) => agent.id === selected)) : 0;
  const agent = session?.agents[selectedIndex];
  const agentHistory = replay.recording?.subagentMessages?.find((entry) => entry.id === agent?.id);
  const showingAgentChat = Boolean(replaying && agentConversation && agentHistory);
  const filtered = session?.agents.some((item) => item.id === filter) ? filter : 'all';
  const subagents = session?.agents.filter((item) => item.id !== 'claude') || [];
  const active = session?.agents.filter((item) => item.status === 'active').length || 0;
  const done = subagents.filter((item) => item.status === 'done').length;
  const choose = (id, { agent = null, message = null, library = false, warning = false, workspace = '', at = null, recap = false, request = null } = {}) => {
    if (chosen === id && target.agent === agent && target.message === message && target.library === library && target.warning === warning &&
      target.workspace === workspace && target.at === at && target.recap === recap && target.request === request) return;
    const url = new URL(window.location.href);
    for (const key of ['demo', 'session', 'agent', 'message', 'library', 'warning', 'workspace', 'at', 'recap', 'request', 'view', 'review', 'run', 'version']) url.searchParams.delete(key);
    if (id === 'demo') url.searchParams.set('demo', '1');
    else if (id) url.searchParams.set('session', id);
    if (agent) url.searchParams.set('agent', agent);
    if (message) url.searchParams.set('message', message);
    if (library) url.searchParams.set('library', '1');
    if (warning) url.searchParams.set('warning', '1');
    if (workspace) url.searchParams.set('workspace', workspace);
    if (at !== null) url.searchParams.set('at', at);
    if (recap) url.searchParams.set('recap', '1');
    if (request) url.searchParams.set('request', request);
    window.history.pushState(target.workspace === 'sdlc' && id ? { fromFactory: true, fromCockpit: window.history.state?.factory?.screen === 'cockpit' } : null, '', url);
    applyRoute({ id, agent, message, library, warning, workspace, at, recap, request });
  };
  const changeSource = (next) => {
    live.resetForSource(next);
    if (library) choose('', { library: true });
    else if (workspace !== 'sdlc') choose('');
    setRefresh((previous) => previous + 1);
  };
  const go = (destination) => {
    setSection(destination === 'hoat-dong' ? 'activity' : destination === 'hoi-thoai' ? 'conversation' : 'session');
    if (destination === 'hoi-thoai') setPane('conversation');
    if (destination === 'session') setExpanded(false);
    const target = document.getElementById(destination);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  };
  const selectAgent = (id) => {
    setSelected(id);
    if (!replaying) {
      setPane('agent');
      setExpanded(false);
    }
  };
  const inspect = (id) => { selectAgent(id); go('session'); };
  const openDirectory = (zone) => { setDirectoryZone(zone); setView('list'); };
  const openReplay = () => {
    setPane('conversation');
    setExpanded(false);
    setSection('session');
    setReplaying(true);
  };
  const closeReplay = () => {
    setReplaying(false);
    if (target.at === null) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('at');
    const message = target.agent && target.agent !== 'claude' ? null : target.message;
    if (!message) url.searchParams.delete('message');
    window.history.replaceState(window.history.state, '', url);
    setTarget({ ...target, message, at: null });
  };
  const showWorkspace = (view) => choose('', { workspace: view });
  const closeRequest = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('request');
    window.history.replaceState(window.history.state, '', url);
    setTarget({ ...target, request: null });
  };
  const closeRecap = () => {
    setRecap(false);
    if (!target.recap) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('recap');
    window.history.replaceState(window.history.state, '', url);
    setTarget({ ...target, recap: false });
  };

  return <div className={'shell' + (!overview && !library ? ' office-shell' : '')}>
    <aside className="sidebar">
      <button className="brand" onClick={() => choose('')} aria-label="Orbit, tổng quan workspace">
        <span className="brand-mark"><Orbit size={23} strokeWidth={2.35} /></span>
        <span><strong>Orbit<span>.</span></strong><small>SDLC Console</small></span>
      </button>
      <nav aria-label="Điều hướng chính">
        <p className="nav-label">WORKSPACE</p>
        <button className={'nav-item' + (overview && workspace !== 'sdlc' && workspace !== 'release-notes' ? ' active' : '')} onClick={() => choose('')}>
          <LayoutDashboard size={17} /><span>Tổng quan</span>
        </button>
        <button data-tour="sdlc" className={'nav-item' + (workspace === 'sdlc' ? ' active' : '')} onClick={() => showWorkspace('sdlc')}>
          <Workflow size={17} /><span>Luồng SDLC</span>
        </button>
        <button className={'nav-item' + (!overview && !library && section === 'session' ? ' active' : '')}
          disabled={library ? !chosen : !session} onClick={() => library ? choose(chosen) : go('session')}>
          <Network size={17} /><span>Không gian làm việc</span>
        </button>
        <button className={'nav-item' + (!library && section === 'conversation' ? ' active' : '')} disabled={!session || library} onClick={() => go('hoi-thoai')}>
          <MessagesSquare size={17} /><span>Hội thoại</span>
        </button>
        <button className={'nav-item' + (!library && section === 'activity' ? ' active' : '')} disabled={!session || library} onClick={() => go('hoat-dong')}>
          <Activity size={17} /><span>Nhật ký hoạt động</span>
        </button>
        <button className={'nav-item' + (library ? ' active' : '')} onClick={() => choose(chosen, { library: true })}>
          <Wrench size={17} /><span>Skills &amp; Tools</span>
        </button>
        <button data-tour="source" className="nav-item" onClick={() => setSource(true)}><Terminal size={17} /><span>Nguồn dữ liệu</span></button>
        <button className={'nav-item notes-nav' + (workspace === 'release-notes' ? ' active' : '')} title="Release Notes"
          onClick={() => showWorkspace('release-notes')}><NotebookText size={17}/><span>Release Notes</span></button>
      </nav>
      {!(webSdlc && live.demoOnly) && <div className="sidebar-bottom">
        <span className="connector-icon"><Code2 size={16} /></span>
        <span><strong>Claude Code</strong><small><i className={'state-dot ' + (demo ? 'demo' : live.ready && !live.error ? 'active' : 'idle')} />{demo ? 'Dữ liệu mẫu' : 'Nguồn cục bộ'}</small></span>
      </div>}
    </aside>

    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumbs"><Box size={15} /><span>Workspace</span><ChevronRight size={13} /><strong>{workspace === 'sdlc' ? 'Luồng SDLC' : workspace === 'release-notes' ? 'Release Notes' : library ? 'Skills & Tools' : overview ? 'Tổng quan' : 'Claude Code'}</strong></div>
        <div className="topbar-right">
          <TourLauncher Inspector={Inspector} Timeline={Timeline} />
          {['available', 'downloaded'].includes(updates?.status) && <button className="button secondary update-indicator" type="button"
            onClick={() => showWorkspace('updates')}><i className="state-dot active" />Có bản Orbit mới</button>}
          {webSdlc ? <span className={'connection' + (live.localWeb ? '' : ' demo')}><i/>{live.localWeb ? 'Web cục bộ' : 'Bản web'}</span> : <span className={'connection' + (demo || replaying ? ' demo' : '')}><i />{replaying ? 'Đang phát lại' : demo ? 'Mô phỏng' : live.error ? 'Mất kết nối' : live.ready ? 'Kết nối cục bộ' : 'Đang kết nối'}</span>}
          {!webSdlc && !demo && !replaying && <button type="button" className="icon-button refresh" title="Làm mới session" aria-label="Làm mới session" onClick={() => setRefresh(refresh + 1)}><RefreshCw size={16} /></button>}
        </div>
      </header>
      <main className="content" id="session" tabIndex={-1}>
        {library ? <>
          {live.error && <div className="notice" role="status"><CircleAlert size={17} />{live.error}</div>}
          <Library key={live.source?.configDir} source={live.source} sessions={live.sessions} activeSession={chosen}
            demo={demo || live.demoOnly} catalogReady={live.ready || Boolean(live.source)} />
        </> : overview ? <>
          {live.error && <div className="notice" role="status"><CircleAlert size={17} />{live.error}</div>}
          {workspace === 'release-notes' ? <Suspense fallback={<p>Đang mở Release Notes…</p>}><ReleaseNotes onChoose={showWorkspace}/></Suspense>
            : workspace === 'sdlc' ? <Suspense fallback={<p>Đang mở Luồng SDLC…</p>}><SdlcWorkspace catalog={live} openSource={() => setSource(true)}
              limits={warningSettings.limits} openSession={choose} /></Suspense> : workspace ? <WorkspaceTools active={workspace} onChoose={showWorkspace} open={choose} catalog={live} demo={sample}
            recording={demoRecording} settings={warningSettings} updates={updates} previewInbox={previewInbox} setPreviewInbox={setPreviewInbox} /> :
            <Overview catalog={live} demo={sample} demoUsage={demoUsage} warningSettings={warningSettings} open={choose} reload={() => setRefresh(refresh + 1)}
              preferences={preferences} togglePin={togglePin} openSource={() => setSource(true)}
              tools={<WorkspaceNav onChoose={showWorkspace} updates={updates} />} />}
        </> : <>
        {window.history.state?.fromFactory ?
          <button type="button" className="return-local session-back factory-return" onClick={() => window.history.back()}><ArrowLeft size={14} />{window.history.state?.fromCockpit ? 'Về Cockpit' : 'Về Factory'}</button> :
          <button type="button" className="return-local session-back" onClick={() => choose('')}><ArrowLeft size={14} />Tổng quan workspace</button>}
        <div className="page-heading session-heading">
          <div>
            <div className="run-code"><Radio size={14} /> {liveSession ? 'SESSION / ' + liveSession.sessionId.slice(0, 8).toUpperCase() : 'CLAUDE CODE'}</div>
            <h1>{liveSession?.title || (liveSession ? 'Session Claude Code' : 'Quan sát session')}</h1>
            {liveSession && <div className="session-meta">
              <span><Folder size={14} />{liveSession.project}</span>
              <span><Clock3 size={14} />{dateFormat.format(liveSession.createdAt)}</span>
            </div>}
          </div>
          <div className="heading-actions">
            {demo && <label className="select-wrap demo-picker">
              <select aria-label="Kịch bản demo" value={sampleSize} onChange={(event) => switchSample(Number(event.target.value))}>
                <option value={5}>Mẫu 5 agent</option>
                <option value={96}>Mẫu 96 agent</option>
              </select>
              <ChevronDown size={14} />
            </label>}
            {demo && !replaying && <button className="button secondary demo-controls" onClick={toggleDemo}>
              {demoFinished ? <><RotateCcw size={15} /> Chạy lại demo</> : demoPlaying ? <><Pause size={15} /> Tạm dừng demo</> : <><Play size={15} /> Tiếp tục demo</>}
            </button>}
            {liveSession && !replaying && <button type="button" className="button secondary replay-entry" onClick={openReplay}>
              <Film size={16} />Phát lại
            </button>}
            {liveSession && <button type="button" className="button secondary" onClick={() => setRecap(true)}><LayoutList size={16} />Tổng kết</button>}
            {liveSession && !demo && window.orbitOverlay && <OverlayTracking key={chosen} sessionId={chosen} agent={agent} />}
            {!live.demoOnly && <label className="select-wrap session-picker">
              <Folder size={16} />
              <select aria-label="Chọn session" value={chosen} onChange={(event) => choose(event.target.value)}>
                <option value="">Tổng quan workspace</option>
                {chosen && chosen !== 'demo' && !live.sessions.some((item) => item.id === chosen) && <option value={chosen}>Session đã chọn</option>}
                {live.sessions.map((item) => <option key={item.id} value={item.id}>{item.title || item.project} · {item.sessionId.slice(0, 8)}</option>)}
                <option value="demo">Dữ liệu mẫu</option>
              </select>
              <ChevronDown size={15} />
            </label>}
            {live.demoOnly && <button className="button secondary source-button" onClick={() => setSource(true)}><Terminal size={16} /> Nguồn dữ liệu</button>}
          </div>
        </div>
        {live.error && !demo && !replaying && <div className="notice" role="status"><CircleAlert size={17} />{live.error}</div>}
        {!replaying && liveSession?.requests?.length > 0 && <div className="workspace-tools-nav" aria-label="Đang chờ bạn">
          {liveSession.requests.map((request) => <button type="button" key={request.id} className="button secondary"
            onClick={() => choose(chosen, { agent: request.agentId, request: request.id, warning: true })}>
            <CircleAlert size={14} />{request.label} · {request.agentName}
          </button>)}
        </div>}
        {replaying && <ReplayControls replay={replay} close={closeReplay} />}
        {recap && liveSession && <SessionRecap session={liveSession} recording={demo ? demoRecording : null} close={closeRecap} open={choose} />}
        {session ? <>
          <div className="metrics" aria-label="Thống kê session">
            <Metric icon={Network} tone="violet" label="Tổng agent" value={session.agents.length} />
            <Metric icon={Activity} tone="lime" label="Đang hoạt động" value={active} />
            <Metric icon={Check} tone="blue" label="Subagent hoàn tất" value={done} />
            <Metric icon={Clock3} tone="amber" label="Sự kiện gần nhất" value={formatTime(session.events[0]?.time)} />
          </div>
          <div className={'dashboard' + (expanded ? ' conversation-expanded' : '')}>
            <section className="panel visual-panel" id="van-phong" tabIndex={-1} aria-label="Không gian làm việc của agent">
              <div className="panel-heading map-heading">
                <span className="section-icon"><Building2 size={17} /></span>
                <div><h2>Văn phòng pixel</h2><p>Chọn một nhân viên để xem công việc</p></div>
                <div className="segmented" aria-label="Chế độ hiển thị">
                  <button className={view === 'map' ? 'active' : ''} onClick={() => setView('map')} aria-pressed={view === 'map'}><Building2 size={14} /> <span>Văn phòng</span></button>
                  <button className={view === 'list' ? 'active' : ''} onClick={() => openDirectory('all')} aria-pressed={view === 'list'}><LayoutList size={15} /> <span>Danh sách</span></button>
                </div>
              </div>
              {view === 'map' ? <Suspense fallback={<div className="office-loading" role="status">Đang mở văn phòng…</div>}>
                <PixelOffice key={target.warning ? session.id + ':' + target.agent : session.id} agents={session.agents} selected={agent.id} onSelect={selectAgent}
                  openDirectory={openDirectory} asOf={asOf} snapPositions={replaying && !replay.playing} usage={usage} now={now}
                  warnings={warnings} limits={warningSettings.limits} focusSelected={target.warning} />
              </Suspense> : <AgentList key={session.id} agents={session.agents} selected={agent.id} select={selectAgent}
                zone={directoryZone} setZone={setDirectoryZone} asOf={asOf} warnings={warnings} />}
              <div className="map-legend">{Object.entries(statusLabels).map(([status, label]) =>
                <span key={status}><i className={'state-dot ' + status} />{label}</span>)}</div>
            </section>
            <section id="hoi-thoai" tabIndex={-1} className="panel observer-panel" aria-label="Chi tiết session">
              <div className="observer-toolbar">
                <div className="observer-tabs" aria-label="Chọn nội dung chi tiết">
                  <button type="button" aria-pressed={pane === 'agent'} onClick={() => { setPane('agent'); setExpanded(false); }}>
                    <CircleDot size={15} />Agent
                  </button>
                  <button type="button" aria-pressed={pane === 'conversation'} onClick={() => setPane('conversation')}>
                    <MessagesSquare size={15} />Hội thoại
                  </button>
                </div>
                {pane === 'conversation' && <button type="button" className="icon-button conversation-expand"
                  title={expanded ? 'Thu gọn hội thoại' : 'Mở rộng hội thoại'} aria-label={expanded ? 'Thu gọn hội thoại' : 'Mở rộng hội thoại'}
                  onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>}
              </div>
              {pane === 'conversation' ? <>
                {replaying && <ReplayAgentSummary agent={agent} />}
                {agentHistory && <label className="select-wrap replay-conversation-source"><select aria-label="Nguồn hội thoại phát lại"
                  value={showingAgentChat ? 'agent' : 'claude'} onChange={(event) => setAgentConversation(event.target.value === 'agent')}>
                  <option value="claude">Hội thoại chính</option><option value="agent">Transcript của {agent.name}</option>
                </select><ChevronDown size={14} /></label>}
                <Suspense fallback={<p className="no-events">Đang mở hội thoại…</p>}>
                  <Conversation key={session.id + ':' + (replaying ? `replay:${showingAgentChat ? agent.id : 'claude'}` : 'live') + ':' + (target.message || '')} sessionId={session.id}
                    focusMessage={target.message && (!replaying || (showingAgentChat ? agent.id === target.agent : !target.agent || target.agent === 'claude')) ? target.message : undefined}
                    assistantName={showingAgentChat ? agent.name : 'Claude'} onReplySeen={replaying ? undefined : markReplySeen}
                    demoMessages={demo && !replaying ? session.messages : undefined}
                    replayMessages={replaying ? (showingAgentChat ? replayMessagesAt(agentHistory.messages, replay.cursor) : session.messages) : undefined} />
                </Suspense>
              </> : <Inspector agent={agent} index={agent.colorIndex ?? selectedIndex} asOf={asOf} usage={usage} now={now}
                limits={warningSettings.limits} warnings={warnings.get(agent.id)}
                openMap={view === 'list' ? () => setView('map') : undefined}
                openEvents={() => { setFilter(agent.id); go('hoat-dong'); }} />}
            </section>
          </div>
          <Usage agents={session.agents} usage={usage} settings={warningSettings} setSettings={setUsagePreferences} />
          <Timeline key={session.id} session={session} filter={filtered} setFilter={setFilter} select={inspect}
            seek={replaying ? replay.seek : undefined} />
        </> : !replaying && <section className="panel empty">
          <span className="empty-icon"><Network size={29} /></span>
          <h2>{live.ready ? live.sessions.length ? 'Đang tải session' : 'Chưa tìm thấy session' : live.error ? 'Chưa kết nối được nguồn dữ liệu' : 'Đang tìm session…'}</h2>
          <p>Mở Claude Code và gửi một yêu cầu trên cùng máy đang chạy Orbit. Session sẽ hiện khi Claude ghi transcript.</p>
          {live.source && <code className="path">{live.source.projectsDir}</code>}
          <div className="empty-actions">
            <button className="button primary" onClick={() => setRefresh(refresh + 1)}><RefreshCw size={16} /> Quét lại</button>
            <button className="button secondary" onClick={() => choose('demo')}>Xem dữ liệu mẫu <ArrowUpRight size={16} /></button>
          </div>
        </section>}
        </>}
      </main>
    </div>
    {source && <SourceDialog close={() => setSource(false)} demoOnly={live.demoOnly} demo={demo} choose={choose}
      localWeb={live.localWeb} currentSource={live.source} onChanged={changeSource} />}
    {chosen && target.request && <WaitingRequest key={target.request} id={target.request} demo={demo}
      close={closeRequest} changed={() => setRefresh((value) => value + 1)} />}
  </div>;
}

function Metric({ icon: Icon, label, value, tone }) {
  return <div className="metric">
    <span className={'metric-icon ' + tone}><Icon size={18} /></span>
    <div><span>{label}</span><strong>{value}</strong></div>
  </div>;
}

function OverlayTracking({ sessionId, agent }) {
  const [feedback, setFeedback] = useState('');

  async function pin(value) {
    if (!value) return;
    const agentId = value === 'agent' ? agent?.id : null;
    try {
      const response = await window.orbitOverlay.pin({ sessionId, agentId });
      if (response.error) throw new Error(response.error);
      setFeedback(agentId ? 'Đã ghim ' + agent.name : 'Đã ghim session');
    } catch (error) { setFeedback(error.message); }
  }

  return <div className="overlay-tracking">
    <label className="select-wrap">
      <select aria-label="Ghim vào văn phòng nổi" value="" onChange={(event) => void pin(event.target.value)}>
        <option value="">Văn phòng nổi</option>
        <option value="session">Ghim session này</option>
        {agent && <option value="agent">Ghim {agent.name}</option>}
      </select><ChevronDown size={14} />
    </label>
    {feedback && <small role="status">{feedback}</small>}
  </div>;
}

const floating = new URLSearchParams(window.location.search).has('overlay');
createRoot(document.getElementById('root')).render(floating ? <Suspense fallback={null}><FloatingOffice /></Suspense> : <App />);
