import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Bell, ChartNoAxesCombined, CircleAlert, Download, NotebookText, Search } from 'lucide-react';
import { agentUsageWarnings } from '../server/usage-alerts.mjs';
import { summarizeUsage } from '../server/usage.mjs';
import { projectUsageReport, reportPeriod, usagePeriods } from '../server/usage-report.mjs';
import { getJson } from './api';

const number = new Intl.NumberFormat('vi-VN');
const time = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const paths = {
  alerts: { icon: Bell, title: 'Hộp cảnh báo' }, search: { icon: Search, title: 'Tìm xuyên session' },
  reports: { icon: ChartNoAxesCombined, title: 'Báo cáo token' }, updates: { icon: Download, title: 'Cập nhật Orbit' },
  'release-notes': { icon: NotebookText, title: 'Release Notes' },
};
const tokenFields = [['input', 'Input mới'], ['output', 'Output'], ['cacheRead', 'Cache đọc'], ['cacheWrite', 'Cache ghi']];
const total = (usage) => tokenFields.reduce((sum, [key]) => sum + usage[key], 0);
const timestamp = (value) => time.format(value);
export const workspaceViews = Object.keys(paths);

export function WorkspaceNav({ active, onChoose, updates }) {
  return <nav className="workspace-tools-nav" aria-label="Công cụ workspace">
    {Object.entries(paths).map(([id, { icon: Icon, title }]) => <button key={id} type="button" className="button secondary"
      aria-pressed={active === id} onClick={() => onChoose(id)}><Icon size={15} />{title}
      {id === 'updates' && ['available', 'downloaded'].includes(updates?.status) && <i className="state-dot active" aria-label="Có bản mới" />}
    </button>)}
  </nav>;
}

export function useUpdateState() {
  const [state, setState] = useState(null);
  useEffect(() => {
    const api = window.orbitUpdates;
    if (!api) return;
    let alive = true;
    const read = () => api.state().then((value) => alive && setState(value)).catch(() => {});
    void read();
    const timer = setInterval(read, 1500);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  return state;
}

function previewAlerts(catalog, demo, recording, settings) {
  if (catalog.demoOnly) {
    const warnings = agentUsageWarnings(summarizeUsage(recording.usage), settings);
    return [...warnings].flatMap(([id, list]) => list.map((item) => ({ ...item,
      id: id + ':' + item.kind, sessionId: 'demo', sessionTitle: demo.title, agentId: id,
      agentName: recording.agents.find((agent) => agent.id === id)?.name,
    }))).sort((a, b) => b.time - a.time);
  }
  return catalog.sessions.flatMap((session) => (session.attention || []).filter((item) => ['error', 'context', 'tokens'].includes(item.kind))
    .map((item) => ({ ...item, id: `${session.id}:${item.kind}:${item.time}`, sessionId: session.id, sessionTitle: session.title || session.project,
      label: item.label || 'Lỗi ghi nhận' }))).sort((a, b) => b.time - a.time);
}

function AlertInbox({ catalog, demo, recording, settings, open, previewInbox, setPreviewInbox }) {
  const api = window.orbitInbox;
  const [entries, setEntries] = useState(null);
  const [unread, setUnread] = useState(false);
  const [limit, setLimit] = useState(25);
  const [error, setError] = useState('');
  const readInbox = async () => {
    const response = await api.list();
    if (response.error) throw new Error(response.error);
    setEntries(response.entries);
  };
  useEffect(() => {
    if (!api) return;
    const refresh = () => readInbox().catch((problem) => setError(problem.message));
    void refresh();
    const timer = setInterval(refresh, 4000);
    return () => clearInterval(timer);
  }, [api, catalog.source?.configDir]);
  const current = entries || (api ? [] : previewAlerts(catalog, demo, recording, settings).map((item) => ({ ...item,
    read: Boolean(previewInbox.seen[item.id]), mutedUntil: previewInbox.muted[item.sessionId] || 0 })));
  const visible = unread ? current.filter((item) => !item.read) : current;

  async function mark(item) {
    if (item.read) return;
    if (!api) { setPreviewInbox((previous) => ({ ...previous, seen: { ...previous.seen, [item.id]: true } })); return; }
    const result = await api.markRead(item.id);
    if (result.error) throw new Error(result.error);
    await readInbox();
  }

  async function changeMute(item) {
    const next = item.mutedUntil <= Date.now();
    if (!api) {
      setPreviewInbox((previous) => ({ ...previous, muted: { ...previous.muted, [item.sessionId]: next ? Date.now() + 3_600_000 : 0 } }));
      return;
    }
    const result = await api.mute(item.sessionId, next);
    if (result.error) throw new Error(result.error);
    await readInbox();
  }

  function withError(task) { return task.catch((problem) => setError(problem.message)); }
  return <section className="panel workspace-tool-panel" aria-label="Hộp cảnh báo">
    <div className="panel-heading"><Bell size={19} /><div><h2>Hộp cảnh báo</h2><p>{current.filter((item) => !item.read).length} chưa xem</p></div>
      <label className="inbox-filter"><input type="checkbox" checked={unread} onChange={(event) => setUnread(event.target.checked)} /> Chưa xem</label>
    </div>
    {error && <p className="tool-feedback" role="alert">{error}</p>}
    {visible.slice(0, limit).map((item) => <div className="workspace-tool-row inbox-row" key={item.id}>
      <button type="button" className="workspace-row-target" onClick={() => { void withError(mark(item)); open(item.sessionId, { agent: item.agentId, at: item.time, warning: true }); }}>
        <i className={'state-dot' + (item.read ? '' : ' active')} /><span><strong>{item.label} · {item.agentName || 'Claude'}</strong>
          <small>{item.sessionTitle} · {timestamp(item.time)}</small><span>{item.detail}</span></span><ArrowRight size={15} />
      </button>
      <div className="tool-row-actions">
        {!item.read && <button type="button" className="button secondary" onClick={() => withError(mark(item))}>Đánh dấu đã xem</button>}
        {(api || catalog.demoOnly) && <button type="button" className="button secondary" onClick={() => withError(changeMute(item))}>
          {item.mutedUntil > Date.now() ? 'Bật lại thông báo' : 'Tạm tắt session 1 giờ'}
        </button>}
      </div>
    </div>)}
    {!visible.length && <p className="tool-feedback">{api && !entries ? 'Đang tải cảnh báo…' : 'Chưa có cảnh báo trong mục này.'}</p>}
    {visible.length > limit && <button type="button" className="more-events" onClick={() => setLimit((value) => value + 25)}>Xem thêm</button>}
  </section>;
}

function findDemo(demo, recording, query, kind) {
  const activity = recording.events.filter((event) => event.kind === 'tool').map((event) => ({ ...event,
    kind: ['Read', 'Write', 'Edit'].includes(event.title) ? 'file' : 'tool', label: event.title,
  }));
  const messages = recording.messages.map((message) => ({ ...message, agentId: 'claude', kind: 'conversation', messageId: message.id,
    label: message.role === 'user' ? 'Tin nhắn người dùng' : 'Phản hồi', detail: message.versions.at(-1).text }));
  const needle = query.toLowerCase();
  return [...activity, ...messages].filter((item) => (kind === 'all' || kind === item.kind) &&
    [item.label, item.detail].some((value) => value?.toLowerCase().includes(needle)))
    .map((item) => ({ ...item, sessionId: 'demo', sessionTitle: demo.title, project: demo.project,
      agentName: recording.agents.find((agent) => agent.id === item.agentId)?.name }));
}

function WorkspaceSearch({ catalog, demo, recording, open }) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState('all');
  const [search, setSearch] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!search) return;
    const controller = new AbortController();
    setError('');
    setResults(null);
    if (catalog.demoOnly) setResults(findDemo(demo, recording, search.q, search.kind));
    else getJson('/api/search?' + new URLSearchParams(search), controller.signal).then((value) => setResults(value.matches))
      .catch((problem) => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [search, catalog.demoOnly, catalog.source?.configDir, demo, recording]);
  return <section className="panel workspace-tool-panel" aria-label="Tìm xuyên session">
    <div className="panel-heading"><Search size={19} /><h2>Tìm xuyên session</h2></div>
    <form className="workspace-tool-form" onSubmit={(event) => { event.preventDefault(); if (text.trim()) setSearch({ q: text.trim(), kind }); }}>
      <label className="directory-search"><Search size={15} /><input type="search" maxLength={160} aria-label="Từ khóa tìm kiếm" value={text}
        placeholder="Tên file, lệnh, tool hoặc đoạn hội thoại…" onChange={(event) => setText(event.target.value)} /></label>
      <label className="select-wrap"><select aria-label="Loại kết quả" value={kind} onChange={(event) => setKind(event.target.value)}>
        <option value="all">Tất cả</option><option value="file">File</option><option value="tool">Lệnh và tool</option><option value="conversation">Hội thoại</option>
      </select></label>
      <button className="button primary" type="submit" disabled={!text.trim()}>Tìm</button>
    </form>
    {error && <p className="tool-feedback" role="alert">{error}</p>}
    {search && !results && !error && <p className="tool-feedback" role="status">Đang tìm trong transcript…</p>}
    {results?.map((item) => <button key={`${item.sessionId}:${item.id}`} type="button" className="workspace-row-target workspace-tool-row"
      onClick={() => open(item.sessionId, { agent: item.agentId, at: item.time, message: item.messageId, warning: item.kind !== 'conversation' })}>
      <span><strong>{item.label} · {item.agentName}</strong><small>{item.sessionTitle} · {item.project} · {timestamp(item.time)}</small>
        <span>{item.detail}</span></span><ArrowRight size={15} />
    </button>)}
    {results?.length === 0 && <p className="tool-feedback">Không tìm thấy kết quả.</p>}
  </section>;
}

function UsageReport({ catalog, demo, recording, open }) {
  const [days, setDays] = useState('7');
  const [group, setGroup] = useState('day');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [project, setProject] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    setReport(null);
    setError('');
    if (catalog.demoOnly) {
      const period = reportPeriod(Number(days), group, zone);
      setReport(projectUsageReport([{ session: demo, buckets: usagePeriods(recording.usage, period) }], period));
    } else getJson('/api/report?' + new URLSearchParams({ days, group, zone }), controller.signal).then(setReport)
      .catch((problem) => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [days, group, catalog.demoOnly, catalog.source?.configDir, demo, recording]);
  const selected = report?.projects.find((row) => row.key === project);
  const timeline = selected?.timeline || report?.timeline || [];
  const sessions = selected?.sessions || report?.sessions || [];
  const peak = Math.max(1, ...timeline.map(total));
  return <section className="panel workspace-tool-panel" aria-label="Báo cáo token">
    <div className="panel-heading"><ChartNoAxesCombined size={19} /><div><h2>Báo cáo token</h2><p>{report ? `${number.format(total(selected || report.total))} token · ${report.first} → ${report.today}` : 'Theo dự án và thời điểm ghi nhận'}</p></div></div>
    <div className="workspace-tool-form">
      <label className="select-wrap"><select aria-label="Khoảng báo cáo" value={days} onChange={(event) => setDays(event.target.value)}><option value="7">7 ngày</option><option value="30">30 ngày</option></select></label>
      <label className="select-wrap"><select aria-label="Nhóm báo cáo" value={group} onChange={(event) => setGroup(event.target.value)}><option value="day">Theo ngày</option><option value="week">Theo tuần</option></select></label>
      {!!report?.projects.length && <label className="select-wrap"><select aria-label="Dự án báo cáo" value={selected?.key || ''} onChange={(event) => setProject(event.target.value)}>
        <option value="">Tất cả dự án</option>{report.projects.map((row) => <option key={row.key} value={row.key}>{row.project}</option>)}
      </select></label>}
    </div>
    {error && <p className="tool-feedback" role="alert">{error}</p>}
    {!report && !error && <p className="tool-feedback" role="status">Đang cộng dữ liệu token…</p>}
    {report && <>
      {!!timeline.length && <div className="report-chart" aria-label="Token theo thời điểm">
        <div className="report-legend">{tokenFields.map(([key, label]) => <span key={key}><i className={key} />{label}</span>)}</div>
        {timeline.map((row) => <div className="report-bar-row" key={row.period} title={tokenFields.map(([key, label]) => `${label} ${number.format(row[key])}`).join(' · ')}>
          <span>{row.period}</span><div className="report-bar" aria-hidden="true">{tokenFields.map(([key]) =>
            <i key={key} className={key} style={{ width: row[key] / peak * 100 + '%' }} />)}</div><strong>{number.format(total(row))}</strong>
        </div>)}
      </div>}
      {report.projects.length ? <div className="report-table" tabIndex={0}><table><thead><tr><th scope="col">Dự án</th>{tokenFields.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}<th scope="col">Tổng</th></tr></thead><tbody>
        {(selected ? [selected] : report.projects).map((item) => <tr key={item.key}><th scope="row">{item.project}</th>{tokenFields.map(([key]) => <td key={key}>{number.format(item[key])}</td>)}<td>{number.format(total(item))}</td></tr>)}
      </tbody></table></div> : <p className="tool-feedback">Chưa có token ghi nhận trong khoảng này.</p>}
      {!!sessions.length && <h3 className="tool-feedback">Session dùng nhiều token nhất</h3>}
      {sessions.map((item) => <button key={item.id} type="button" className="workspace-row-target workspace-tool-row" onClick={() => open(item.id)}>
        <span><strong>{item.title}</strong><small>{item.project} · {number.format(total(item))} token</small></span><ArrowRight size={15} />
      </button>)}
    </>}
  </section>;
}

function UpdatesPanel({ state, onChoose }) {
  const api = window.orbitUpdates;
  const installed = state?.installed;
  const status = state?.status || 'idle';
  const messages = {
    idle: 'Kiểm tra phiên bản mới từ GitHub.', checking: 'Đang kiểm tra bản phát hành…', current: 'Bạn đang dùng bản mới nhất.',
    available: `Có phiên bản ${state?.version}.`, downloading: `Đang tải bản ${state?.version} · ${state?.percent || 0}%`,
    downloaded: `Bản ${state?.version} đã tải xong và đã xác minh.`, unavailable: `Bản ${state?.version} chưa có bộ cài cho máy này.`,
    error: state?.message,
  };
  return <section className="panel workspace-tool-panel" aria-label="Cập nhật Orbit">
    <div className="panel-heading"><Download size={19} /><div><h2>Cập nhật Orbit</h2>{installed && <p>Phiên bản đang chạy {installed}</p>}</div></div>
    <p className="tool-feedback" role="status">{api ? messages[status] : 'Mở Orbit Desktop để kiểm tra và tải bản cập nhật.'}</p>
    <div className="workspace-tool-form">
      <button className="button secondary" type="button" onClick={() => onChoose('release-notes')}><NotebookText size={15}/>Xem lịch sử phiên bản</button>
      {api && <>
        <button className="button secondary" type="button" disabled={['checking', 'downloading'].includes(status)} onClick={() => void api.check()}>Kiểm tra bản mới</button>
        {status === 'available' && <button className="button primary" type="button" onClick={() => void api.download()}>Tải bản cập nhật</button>}
        {status === 'downloaded' && <button className="button primary" type="button" onClick={() => void api.install()}>{navigator.userAgent.includes('Linux') ? 'Mở thư mục bản tải' : 'Mở bộ cài'}</button>}
        {status === 'downloading' && <progress aria-label="Tiến độ tải cập nhật" max="100" value={state.percent || 0} />}
      </>}
    </div>
  </section>;
}

export default function WorkspaceTools({ active, onChoose, open, catalog, demo, recording, settings, updates, previewInbox, setPreviewInbox }) {
  return <>
    <button className="return-local session-back" type="button" onClick={() => onChoose('')}><ArrowLeft size={14} />Tổng quan workspace</button>
    <WorkspaceNav active={active} onChoose={onChoose} updates={updates} />
    {active === 'alerts' && <AlertInbox catalog={catalog} demo={demo} recording={recording} settings={settings} open={open}
      previewInbox={previewInbox} setPreviewInbox={setPreviewInbox} />}
    {active === 'search' && <WorkspaceSearch catalog={catalog} demo={demo} recording={recording} open={open} />}
    {active === 'reports' && <UsageReport catalog={catalog} demo={demo} recording={recording} open={open} />}
    {active === 'updates' && <UpdatesPanel state={updates} onChoose={onChoose} />}
  </>;
}
