import React, { useId, useState } from 'react';
import { Activity, CalendarClock, ChevronRight, CircleAlert, Folder, RotateCcw, Search, ShieldCheck } from 'lucide-react';
import { runLabels, workItemParts } from '../server/sdlc-model.mjs';

const columns = [
  { key: 'active', label: 'Đang chạy', icon: Activity, empty: 'Chưa có lần chạy hoặc mục xếp hàng.' },
  { key: 'issues', label: 'Có lỗi hoặc gián đoạn', icon: CircleAlert, empty: 'Chưa có lỗi cần xử lý.' },
  { key: 'upcoming', label: 'Sắp đến lịch', icon: CalendarClock, empty: 'Chưa có lịch nào đang bật.' },
];
const runTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const limit = 6;

function OverviewRow({ row, checkout, showPath, scheduled, open, busy }) {
  const { id, module, release } = workItemParts(row.item);
  const status = scheduled ? (row.at <= Date.now() ? 'due' : 'scheduled') : row.status;
  const label = scheduled ? (status === 'due' ? 'Đã đến giờ' : row.frequency === 'daily' ? 'Hằng ngày' : 'Một lần') : runLabels[status];
  const time = scheduled && row.zone ? new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short', timeStyle: 'short', timeZone: row.zone,
  }) : runTime;
  return <button type="button" className="sdlc-overview-row" disabled={busy}
    onClick={() => open(row, scheduled ? 'schedule' : 'run')}>
    <span className="sdlc-overview-row-head"><strong>#{id}</strong><span className="sdlc-run-status" data-status={status}>{label}</span></span>
    <span className="sdlc-overview-flow" title={row.flowName}>{row.flowName}</span>
    <span className="sdlc-overview-location" title={checkout.root}><Folder size={13} />
      <span>{[showPath ? checkout.root : checkout.name, module, release].filter(Boolean).join(' / ')}</span></span>
    {row.step && <span className="sdlc-overview-step" title={row.step}>{row.step}</span>}
    {row.reason && <span className="gate-why">{row.reason}</span>}
    <span className="sdlc-overview-row-foot">
      <time dateTime={new Date(row.at).toISOString()}>{time.format(row.at)}{scheduled && row.zone && ' · ' + row.zone}</time>
      {row.reason && <strong>{row.status === 'waiting' ? 'Xem và duyệt' : 'Xem lỗi'}</strong>}<ChevronRight size={15} />
    </span>
  </button>;
}

export function RetryControls({ row, retryOptions, retry, busy }) {
  const listId = useId();
  const [options, setOptions] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);
  const step = row.retryStep;
  async function load() {
    setLoading(true);
    setLoadError('');
    try {
      const next = await retryOptions(row.id);
      setOptions(next);
      setDraft({ prompt: next.prompt, skill: next.skill });
    } catch (error) { setLoadError(error.message); }
    finally { setLoading(false); }
  }
  const edited = draft && (draft.prompt !== options.prompt || draft.skill !== options.skill);
  const disabled = busy || Boolean(draft && !draft.prompt.trim());
  if (row.retryPending) return <p className="sdlc-retry-pending">Đã có lần chạy đang chờ hoặc đang thực hiện.</p>;
  return <details className="sdlc-retry" onToggle={(event) => {
    if (event.currentTarget.open && step && !options && !loading && !loadError) void load();
  }}>
    <summary><RotateCcw size={13} /> Chạy lại</summary>
    <div>
      {step && loading && <p role="status">Đang tải prompt và skill của bước lỗi…</p>}
      {loadError && <div className="sdlc-retry-error">
        <p role="alert">{loadError}</p>
        <button type="button" className="button secondary" disabled={busy} onClick={() => void load()}>Tải lại cấu hình bước lỗi</button>
      </div>}
      {draft && <fieldset className="sdlc-retry-editor" disabled={busy}>
        <legend>Bước {step.index + 1} · {step.name}</legend>
        <label>Prompt của bước lỗi<textarea rows={4} required maxLength={30000} value={draft.prompt}
          onChange={(event) => setDraft({ ...draft, prompt: event.target.value })} /></label>
        <label>Skill của bước lỗi<input list={listId} maxLength={120} value={draft.skill} placeholder="Để trống để chạy chỉ với prompt"
          onChange={(event) => setDraft({ ...draft, skill: event.target.value })} /></label>
        <datalist id={listId}>{options.skills.map((name) => <option key={name} value={name} />)}</datalist>
        <p>Áp dụng cho bước này trong lần chạy lại.</p>
        {edited && <button type="button" className="sdlc-link-button" onClick={() =>
          setDraft({ prompt: options.prompt, skill: options.skill })}>Khôi phục prompt và skill gốc</button>}
      </fieldset>}
      {step ? <button type="button" className="button secondary" disabled={disabled} onClick={() => retry(row, 'step', edited ? draft : undefined)}>
        Từ bước {step.index + 1} · {step.name}
      </button> : <p>Lỗi xảy ra ngoài một bước cụ thể.</p>}
      <button type="button" className="button secondary" disabled={disabled} onClick={() => retry(row, 'full', edited ? draft : undefined)}>Chạy lại cả luồng</button>
    </div>
  </details>;
}

function OverviewColumn({ column, rows, checkouts, duplicate, filtered, open, retryOptions, retry, busy }) {
  const [expanded, setExpanded] = useState(false);
  const { icon: Icon, key, label, empty } = column;
  return <section className="panel sdlc-overview-column" data-queue={key} aria-label={label}>
    <div className="sdlc-panel-heading">
      <span className="sdlc-panel-icon"><Icon size={16} /></span><h2>{label}</h2><span className="sdlc-total">{rows.length}</span>
    </div>
    {!!rows.length ? <ul className="sdlc-overview-list">{(expanded ? rows : rows.slice(0, limit)).map((row) => {
      const checkout = checkouts.get(row.workspace);
      return <li key={row.id} className={key === 'issues' ? 'sdlc-overview-issue' : undefined}>
        <OverviewRow row={row} checkout={checkout} showPath={duplicate.has(checkout.name)} scheduled={key === 'upcoming'} open={open} busy={busy} />
        {key === 'issues' && <RetryControls row={row} retryOptions={retryOptions} retry={retry} busy={busy} />}
      </li>;
    })}</ul> : <p className="sdlc-overview-empty">{filtered ? 'Không có mục khớp bộ lọc.' : empty}</p>}
    {rows.length > limit && <button type="button" className="sdlc-overview-more" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? 'Thu gọn' : `Xem thêm ${rows.length - limit} mục`}</button>}
  </section>;
}

export default function SdlcOverview({ workspaces, overview, open, retryOptions, retry, busy }) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('');
  const checkouts = new Map(workspaces.map((row) => [row.id, row]));
  const names = new Set();
  const duplicate = new Set();
  for (const { name } of workspaces) {
    if (names.has(name)) duplicate.add(name);
    names.add(name);
  }
  const search = query.trim().replace(/^#/, '').toLocaleLowerCase('vi');
  const matches = (row) => {
    const checkout = checkouts.get(row.workspace);
    return checkout && (!scope || row.workspace === scope) &&
      [row.item.replaceAll('/', ' '), row.flowName, row.step, row.reason, checkout.name, checkout.root]
        .some((value) => value?.toLocaleLowerCase('vi').includes(search));
  };

  const waiting = overview.active.filter((row) => row.status === 'waiting' && matches(row));
  return <section className="sdlc-overview" aria-label="Tổng quan checkout">
    <div className="sdlc-overview-toolbar">
      <div><h2>Tình trạng work item</h2><p>{workspaces.length} checkout đang theo dõi</p></div>
      <div className="sdlc-overview-filters">
        <label className="sdlc-search"><Search size={15} />
          <input type="search" aria-label="Tìm trong tất cả checkout" placeholder="Tìm mã, module hoặc luồng…"
            value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        {workspaces.length > 1 && <select aria-label="Lọc theo checkout" value={scope} onChange={(event) => setScope(event.target.value)}>
          <option value="">Tất cả checkout</option>
          {workspaces.map(({ id, name, root }) => <option key={id} value={id}>{duplicate.has(name) ? root : name}</option>)}
        </select>}
      </div>
    </div>
    {!!waiting.length && <OverviewColumn column={{ key: 'waiting', label: 'Chờ bạn duyệt', icon: ShieldCheck }}
      rows={waiting} {...{ checkouts, duplicate, open, busy }} />}
    <div className="sdlc-overview-grid">
      {columns.map((column) => <OverviewColumn key={column.key} column={column}
        rows={overview[column.key].filter((row) => row.status !== 'waiting' && matches(row))} filtered={Boolean(search || scope)} checkouts={checkouts} duplicate={duplicate}
        open={open} retryOptions={retryOptions} retry={retry} busy={busy} />)}
    </div>
  </section>;
}
