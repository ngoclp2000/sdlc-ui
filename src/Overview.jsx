import React, { useState } from 'react';
import {
  Activity, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Clock3, Folder, Layers, Play, RefreshCw, Search, Terminal,
} from 'lucide-react';

const pageSize = 10;
const recentWindow = 15 * 60 * 1_000;
const timestamp = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function searchable(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim();
}

function SessionRow({ session, recent, open }) {
  return <button type="button" className="overview-session" onClick={() => open(session.id)}>
    <span className="overview-session-icon"><Terminal size={17} /></span>
    <span className="overview-session-copy">
      <strong>{session.title || 'Session Claude Code'}</strong>
      <small><Folder size={12} />{session.project}<code>{session.sessionId.slice(0, 8)}</code></small>
    </span>
    <span className="overview-session-date">{recent && <i className="state-dot active" />}{timestamp.format(session.updatedAt)}</span>
    <ChevronRight size={16} />
  </button>;
}

export default function Overview({ catalog, demo, open, reload }) {
  const [query, setQuery] = useState('');
  const [project, setProject] = useState('all');
  const [page, setPage] = useState(0);
  const sessions = catalog.sessions;
  const newest = sessions[0];
  const projects = new Map(sessions.map((item) => [item.projectKey || item.project, item.project]));
  const projectFilter = projects.has(project) ? project : 'all';
  const needle = searchable(query);
  const results = sessions.filter((item) =>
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
      <button className="button secondary" onClick={() => open('demo')}><Play size={15} />Xem demo</button>
    </div>
    {!catalog.demoOnly && <div className="overview-metrics" aria-label="Thống kê workspace">
      <div className="overview-metric"><span className="metric-icon violet"><Layers size={18} /></span><div><small>Session đã lưu</small><strong>{sessions.length}</strong></div></div>
      <div className="overview-metric"><span className="metric-icon lime"><Activity size={18} /></span><div><small>Cập nhật trong 15 phút</small><strong>{sessions.filter(recentlyUpdated).length}</strong></div></div>
      <div className="overview-metric"><span className="metric-icon blue"><Folder size={18} /></span><div><small>Project có session</small><strong>{projects.size}</strong></div></div>
    </div>}
    {newest && <section className="overview-spotlight panel" aria-label="Session gần nhất">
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
      {catalog.demoOnly ? <SessionRow session={demo} recent={false} open={open} /> : sessions.length > 0 ? <>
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
        <div className="overview-sessions">{visible.map((item) => <SessionRow key={item.id} session={item} recent={recentlyUpdated(item)} open={open} />)}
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
