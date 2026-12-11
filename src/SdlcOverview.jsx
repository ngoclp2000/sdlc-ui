import React, { useState } from 'react';
import { Activity, CalendarClock, ChevronRight, CircleAlert, Folder, Search } from 'lucide-react';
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
    <span className="sdlc-overview-row-foot">
      <time dateTime={new Date(row.at).toISOString()}>{time.format(row.at)}{scheduled && row.zone && ' · ' + row.zone}</time>
      <ChevronRight size={15} />
    </span>
  </button>;
}

function OverviewColumn({ column, rows, checkouts, duplicate, filtered, open, busy }) {
  const [expanded, setExpanded] = useState(false);
  const { icon: Icon, key, label, empty } = column;
  return <section className="panel sdlc-overview-column" data-queue={key} aria-label={label}>
    <div className="sdlc-panel-heading">
      <span className="sdlc-panel-icon"><Icon size={16} /></span><h2>{label}</h2><span className="sdlc-total">{rows.length}</span>
    </div>
    {!!rows.length ? <ul className="sdlc-overview-list">{(expanded ? rows : rows.slice(0, limit)).map((row) => {
      const checkout = checkouts.get(row.workspace);
      return <li key={row.id}><OverviewRow row={row} checkout={checkout} showPath={duplicate.has(checkout.name)}
        scheduled={key === 'upcoming'} open={open} busy={busy} /></li>;
    })}</ul> : <p className="sdlc-overview-empty">{filtered ? 'Không có mục khớp bộ lọc.' : empty}</p>}
    {rows.length > limit && <button type="button" className="sdlc-overview-more" aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? 'Thu gọn' : `Xem thêm ${rows.length - limit} mục`}</button>}
  </section>;
}

export default function SdlcOverview({ workspaces, overview, open, busy }) {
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
      [row.item.replaceAll('/', ' '), row.flowName, row.step, checkout.name, checkout.root]
        .some((value) => value?.toLocaleLowerCase('vi').includes(search));
  };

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
    <div className="sdlc-overview-grid">
      {columns.map((column) => <OverviewColumn key={column.key} column={column}
        rows={overview[column.key].filter(matches)} filtered={Boolean(search || scope)} checkouts={checkouts} duplicate={duplicate} open={open} busy={busy} />)}
    </div>
  </section>;
}
