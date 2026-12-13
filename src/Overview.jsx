import React, { useState } from 'react';
import {
  Activity, ArrowRight, BellRing, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Clock3, Folder, Layers,
  MessagesSquare, Pin, PinOff, Play, RefreshCw, Search, Terminal, TriangleAlert,
} from 'lucide-react';
import { prioritizeSessions } from './attention';
import { SourcePath } from './SourceDialog.jsx';
import { agentUsageWarnings, usageAttentionNotices } from '../server/usage-alerts.mjs';
import { demoQuestion } from './demo-interaction';

const pageSize = 10;
const recentWindow = 15 * 60 * 1_000;
const timestamp = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function searchable(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim();
}

function PinButton({ session, pinned, toggle }) {
  const label = (pinned ? 'Bỏ ghim ' : 'Ghim ') + (session.title || session.sessionId.slice(0, 8));
  return <button type="button" className={'icon-button session-pin' + (pinned ? ' pinned' : '')}
    aria-label={label} title={label} aria-pressed={pinned} onClick={() => toggle(session.id)}>
    {pinned ? <PinOff size={15} /> : <Pin size={15} />}
  </button>;
}

function SessionRow({ session, recent, pinned, open, toggle }) {
  return <div className="overview-session">
    <button type="button" className="overview-session-open" onClick={() => open(session.id)}>
      <span className="overview-session-icon"><Terminal size={17} /></span>
      <span className="overview-session-copy">
        <strong>{session.title || 'Session Claude Code'}</strong>
        <small><Folder size={12} />{session.project}<code>{session.sessionId.slice(0, 8)}</code></small>
      </span>
      <span className="overview-session-date">{recent && <i className="state-dot active" />}{timestamp.format(session.updatedAt)}</span>
      <ChevronRight size={16} />
    </button>
    <PinButton session={session} pinned={pinned} toggle={toggle} />
  </div>;
}

const noticeTypes = {
  error: { icon: CircleAlert, label: 'Vừa lỗi' },
  done: { icon: CheckCircle2, label: 'Hoàn tất' },
  reply: { icon: MessagesSquare, label: 'Phản hồi mới' },
  context: { icon: TriangleAlert },
  tokens: { icon: TriangleAlert },
  waiting: { icon: BellRing },
};

function noticeTarget(notice) {
  if (!notice) return undefined;
  if (notice.requestId) return { agent: notice.agentId, request: notice.requestId, warning: true };
  return notice.messageId ? { message: notice.messageId } : { agent: notice.agentId, warning: notice.kind === 'context' || notice.kind === 'tokens' };
}

function AttentionPanel({ rows, open, toggle }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? rows : rows.slice(0, 5);
  return <section className="panel attention-panel" aria-labelledby="attention-title">
    <div className="panel-heading">
      <span className="section-icon"><CircleAlert size={17} /></span>
      <div><h2 id="attention-title">Session cần chú ý</h2>
        <p>Session đã ghim và hoạt động trong 24 giờ gần đây</p>
      </div>
      {rows.length > 0 && <span className="attention-count">{rows.length}</span>}
    </div>
    {visible.length ? <div className="attention-list">{visible.map(({ session, notices, pinned }) => (
      <div className="attention-row" key={session.id}>
        <div className="attention-row-top">
          <button type="button" className="attention-session" onClick={() => open(session.id, noticeTarget(notices[0]))}>
            <span className="overview-session-icon"><Terminal size={15} /></span>
            <span className="overview-session-copy">
              <strong>{session.title || 'Session Claude Code'}</strong>
              <small>{session.project} {pinned && <span className="pinned-caption"><Pin size={11} />Đã ghim</span>}</small>
            </span>
          </button>
          {notices.some((notice) => notice.kind === 'done') && <button type="button" className="button secondary attention-recap"
            onClick={() => open(session.id, { recap: true })}>Tổng kết</button>}
          <PinButton session={session} pinned={pinned} toggle={toggle} />
        </div>
        {notices.length > 0 && <div className="attention-notices">
          {notices.map((notice) => {
            const { icon: Icon, label = notice.label } = noticeTypes[notice.kind];
            return <button type="button" className={'attention-notice ' + notice.kind} key={notice.requestId || notice.kind}
              title={notice.detail || label}
              onClick={() => open(session.id, noticeTarget(notice))}>
              <Icon size={14} /><span>{label} · {notice.agentName}{notice.count > 1 && ` (+${notice.count - 1})`}</span>
              <time>{timestamp.format(notice.time)}</time><ArrowRight size={13} />
            </button>;
          })}
        </div>}
      </div>
    ))}</div> : <div className="attention-empty">
      <Pin size={15} /><p>Ghim session từ danh sách để giữ ở đầu Tổng quan.</p>
    </div>}
    {rows.length > 5 && <button type="button" className="more-events" onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Thu gọn' : 'Xem tất cả session cần chú ý'}<ChevronDown size={15} className={expanded ? 'flip' : ''} />
    </button>}
  </section>;
}

export default function Overview({ catalog, demo, demoUsage, warningSettings, open, reload, preferences, togglePin, openSource, tools, demoRequest }) {
  const [query, setQuery] = useState('');
  const [project, setProject] = useState('all');
  const [page, setPage] = useState(0);
  const [overlayError, setOverlayError] = useState('');
  const sessions = catalog.sessions;
  const newest = sessions[0];
  const projects = new Map(sessions.map((item) => [item.projectKey || item.project, item.project]));
  const projectFilter = projects.has(project) ? project : 'all';
  const needle = searchable(query);
  const demoReply = demo.messages.findLast((message) => message.role === 'assistant');
  const demoDone = demo.agents.find((agent) => agent.status === 'done');
  const question = catalog.demoOnly ? (demoRequest ?? demoQuestion()) : null;
  const demoNotices = [
    demoReply && { kind: 'reply', time: demoReply.time, messageId: demoReply.id, agentName: 'Claude', detail: demoReply.text },
    demoDone && { kind: 'done', time: demoDone.lastAt, agentId: demoDone.id, agentName: demoDone.name, detail: demoDone.description },
    ...usageAttentionNotices(agentUsageWarnings(demoUsage, warningSettings), new Map(demo.agents.map((agent) => [agent.id, agent.name])), 0),
  ].filter(Boolean).sort((a, b) => b.time - a.time);
  if (question?.state === 'waiting') demoNotices.unshift(question);
  const rows = prioritizeSessions(catalog.demoOnly ? [{ ...demo, attention: demoNotices }] : sessions, preferences);
  const attention = rows.filter((row) => row.pinned || row.notices.length);
  const results = rows.filter(({ session: item }) =>
    (projectFilter === 'all' || (item.projectKey || item.project) === projectFilter) &&
    (!needle || searchable([item.title, item.preview, item.project, item.sessionId].filter(Boolean).join(' ')).includes(needle)));
  const now = Date.now();
  const recentlyUpdated = (item) => item.updatedAt >= now - recentWindow;
  const pages = Math.max(1, Math.ceil(results.length / pageSize));
  const index = Math.min(page, pages - 1);
  const visible = results.slice(index * pageSize, (index + 1) * pageSize);

  return <>
    <div className="page-heading overview-heading">
      <div>
        <div className="run-code"><Layers size={14} /> WORKSPACE</div>
        <h1>Tổng quan workspace</h1>
        <p>Theo dõi các session Claude Code trên máy này.</p>
      </div>
      <div className="heading-actions">
        {window.orbitClaude && !catalog.interactionSetup?.enabled && <button type="button" className="button secondary" onClick={openSource}>
          <BellRing size={15} />Thiết lập Đang chờ bạn
        </button>}
        {window.orbitOverlay && <button type="button" className="button secondary" onClick={() => {
          setOverlayError('');
          void window.orbitOverlay.show().then((result) => { if (result?.error) setOverlayError(result.error); })
            .catch((error) => setOverlayError(error.message));
        }}>Văn phòng nổi</button>}
        {catalog.demoOnly && <a className="button secondary" href="?overlay=1">Xem văn phòng nổi</a>}
        <button className="button secondary" onClick={() => open('demo')}><Play size={15} />Xem demo</button>
      </div>
    </div>
    {overlayError && <p className="notice" role="alert">{overlayError}</p>}
    {tools}
    {catalog.source && <SourcePath source={catalog.source} onOpen={openSource} />}
    {!catalog.demoOnly && <div className="overview-metrics" aria-label="Thống kê workspace">
      <div className="overview-metric"><span className="metric-icon violet"><Layers size={18} /></span><div><small>Session đã lưu</small><strong>{sessions.length}</strong></div></div>
      <div className="overview-metric"><span className="metric-icon lime"><Activity size={18} /></span><div><small>Cập nhật trong 15 phút</small><strong>{sessions.filter(recentlyUpdated).length}</strong></div></div>
      <div className="overview-metric"><span className="metric-icon blue"><Folder size={18} /></span><div><small>Project có session</small><strong>{projects.size}</strong></div></div>
    </div>}
    <AttentionPanel rows={attention} open={open} toggle={togglePin} />
    {newest && !attention.length && <section className="overview-spotlight panel" aria-label="Session gần nhất">
      <div><p className="eyebrow"><Clock3 size={14} /> SESSION GẦN NHẤT</p>
        <h2>{newest.title || 'Session Claude Code'}</h2>
        <p className="overview-project"><Folder size={14} />{newest.project}<span>{timestamp.format(newest.updatedAt)}</span></p>
      </div>
      <button type="button" className="button primary" onClick={() => open(newest.id)}>Mở session <ArrowRight size={16} /></button>
    </section>}
    <section className="panel overview-directory">
      <div className="panel-heading"><span className="section-icon"><Layers size={17} /></span>
        <div><h2>Session Claude Code</h2><p>{catalog.demoOnly ? 'Dữ liệu mẫu cho bản xem trước' : 'Chọn session để xem agent, hội thoại và nhật ký'}</p></div>
        {!catalog.demoOnly && <button type="button" className="icon-button overview-refresh" title="Quét lại session" aria-label="Quét lại session" onClick={reload}><RefreshCw size={15} /></button>}
      </div>
      {catalog.demoOnly ? <SessionRow session={demo} recent={false} pinned={preferences.pinned.includes(demo.id)} open={open} toggle={togglePin} /> : sessions.length > 0 ? <>
        <div className="directory-filters overview-filters">
          <label className="directory-search"><Search size={15} /><input type="search" aria-label="Tìm session"
            placeholder="Tìm tiêu đề, project hoặc ID…" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} /></label>
          <label className="select-wrap">
            <select aria-label="Lọc session theo project" value={projectFilter} onChange={(event) => { setProject(event.target.value); setPage(0); }}>
              <option value="all">Tất cả project</option>
              {[...projects.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select><ChevronDown size={13} />
          </label>
        </div>
        <div className="overview-sessions">{visible.map(({ session, pinned }) => <SessionRow key={session.id} session={session} recent={recentlyUpdated(session)} pinned={pinned} open={open} toggle={togglePin} />)}
          {!visible.length && <p className="no-events">Không tìm thấy session phù hợp.</p>}
        </div>
        <div className="directory-footer">
          <span>{results.length ? (index * pageSize + 1) + '–' + (index * pageSize + visible.length) + ' / ' + results.length + ' session' : '0 session'}</span>
          {pages > 1 && <div>
            <button type="button" className="icon-button" aria-label="Trang session trước" disabled={!index} onClick={() => setPage(index - 1)}><ChevronLeft size={15} /></button>
            <span>{index + 1} / {pages}</span>
            <button type="button" className="icon-button" aria-label="Trang session sau" disabled={index + 1 >= pages} onClick={() => setPage(index + 1)}><ChevronRight size={15} /></button>
          </div>}
        </div>
      </> : <div className="overview-empty">
        <span className="section-icon"><Terminal size={20} /></span>
        <h3>{catalog.error ? 'Chưa đọc được nguồn dữ liệu' : catalog.ready ? 'Chưa có transcript trên máy' : 'Đang tìm session…'}</h3>
        <p>Mở Claude Code và gửi một yêu cầu. Session sẽ xuất hiện khi Claude ghi transcript.</p>
      </div>}
    </section>
  </>;
}
