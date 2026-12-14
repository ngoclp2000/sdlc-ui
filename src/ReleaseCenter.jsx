import React, { Fragment, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, ChevronRight, CircleAlert, Download, LayoutDashboard, ListChecks, Minus, Search, SlidersHorizontal } from 'lucide-react';
import { assess, batchLimit, busyItem, releaseCsv, releaseLabels } from '../server/release-model.mjs';
import { Dialog } from './CockpitTests';
import { PreflightHistory } from './Preflight';
import './release.css';

const groups = {
  ready: 'Sẵn sàng', active: 'Đang xử lý', waiting: 'Chờ duyệt', blocked: 'Bị chặn', missing: 'Thiếu dữ liệu',
};
const groupOf = ({ status }) => ['running', 'queued', 'fixing'].includes(status) ? 'active' : status;
const date = (ms) => new Date(ms).toLocaleString('vi-VN');
const toggle = (list, value) => list.includes(value) ? list.filter((key) => key !== value) : [...list, value];
const pageSize = 50;

// Cache only this view's file evidence. A state poll updates badges immediately
// without re-reading every JSON report as a station progresses.
function useEvidence(api, workspace, scope, runs, refresh, sample) {
  const [cache, setCache] = useState(new Map());
  const [error, setError] = useState('');
  const versions = scope.map(({ key }) => {
    const run = runs.get(key);
    return [key, JSON.stringify([refresh, run?.id, run?.status, run?.reportFile, run?.code])];
  });
  const pending = versions.filter(([key, version]) => cache.get(key)?.version !== version);
  const chunk = JSON.stringify(pending.slice(0, 32));
  useEffect(() => {
    if (sample || chunk === '[]') return;
    let current = true;
    const batch = JSON.parse(chunk);
    setError('');
    api('release', { workspace, items: batch.map(([key]) => key) }).then((files) => {
      if (current) setCache((old) => {
        const next = new Map(old);
        files.forEach((file, i) => next.set(file.key, { version: batch[i][1], file }));
        return next;
      });
    }).catch((failure) => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [chunk, api, workspace, sample]);
  const files = sample ? new Map(sample.map((file) => [file.key, file])) :
    new Map(versions.filter(([key, v]) => cache.get(key)?.version === v).map(([key]) => [key, cache.get(key).file]));
  return { files, error, loading: !sample && files.size < scope.length };
}

function Batch({ plan, close, submit, busy, error, demo }) {
  const [items, select] = useState(() => plan.reports.filter((r) => !r.blocked).map((r) => r.item));
  return <Dialog title="Preflight hàng loạt" close={(event) => { event?.preventDefault(); if (!busy) close(); }}>
    <div className="rc-review">
      <strong>{plan.reports[0].checkout} · {plan.flow.name}</strong>
      <p>{plan.flow.steps.map((s) => s.name + (s.skill ? ' /' + s.skill : '')).join(' → ')}</p>
      <p>{demo ? 'Mô phỏng trên dữ liệu mẫu.' : 'Claude sẽ chạy lần lượt trong cùng checkout, có thể sửa tệp và tiêu tốn token.'} Orbit kiểm tra lại từng mục trước khi chạy. Mục bị chặn sẽ được bỏ qua.</p>
      {plan.flow.steps.some((s) => s.gate?.autoFix && !s.gate.autoFix.approval) && <b>Luồng này cho phép Auto Fix tự sửa mã mà không cần duyệt từng vòng.</b>}
      {plan.reports.map((report) => <div key={report.item} data-block={report.blocked}>
        <label><input type="checkbox" disabled={busy || report.blocked} checked={items.includes(report.item)} onChange={() => select(toggle(items, report.item))} />{report.item}</label>
        {report.checks.filter((c) => ['block','warn'].includes(c.status)).map((c, i) => <p key={i}>{c.label} · {c.detail}</p>)}
        <PreflightHistory report={report} />
      </div>)}
    </div>
    {error && <p role="alert">{error}</p>}
    <footer className="rc-tools">
      <button className="button secondary" disabled={busy} onClick={close}>Hủy</button>
      <button className="button primary" disabled={busy || !items.length || !!error} onClick={() => submit(items)}>
        {busy ? 'Đang kiểm tra lại…' : 'Xếp hàng ' + items.length + ' work item'}</button>
    </footer>
  </Dialog>;
}

function Item({ row, selected, disabled, choose, open, job, stop }) {
  const [expanded, expand] = useState(false);
  const { run, summary, rate } = row;
  const m = summary?.metrics;
  return <Fragment>
    <tr data-group={groupOf(row)} data-expanded={expanded}>
      <td><input type="checkbox" aria-label={'Chọn ' + row.key} disabled={disabled} checked={selected} onChange={choose} /></td>
      <td><button className="rc-name" aria-expanded={expanded} onClick={() => expand(!expanded)}>
        <ChevronRight size={14} /><span><b>#{row.id}</b> {row.title}<small>{row.module} · {row.release || 'Chưa phân phiên bản'}</small></span>
      </button></td>
      {['spec', 'code', 'testcase'].map((kind) => <td className="rc-file" data-label={kind} key={kind}>
        {row[kind] ? <Check size={16} aria-label="Có" /> : <Minus size={15} aria-label="Thiếu" />}</td>)}
      <td className="rc-rate">{rate == null ? <small>Chưa rõ</small> : <>
        <strong>{rate}%</strong> <small>{m.passed}/{summary.total}</small>
        <div><i style={{ width: rate + '%' }} /></div></>}</td>
      <td><span className="rc-state">{releaseLabels[row.status]}</span>
        <small>{row.reasons[0] || 'Đủ điều kiện'}</small></td>
      <td><button className="icon-button" title="Mở Cockpit" aria-label={'Mở Cockpit #' + row.id} onClick={open}><ArrowUpRight size={16} /></button></td>
    </tr>
    {expanded && <tr><td colSpan="8"><div className="rc-detail">
      <div><strong>{row.key}</strong>
        {row.reasons.map((reason) => <p key={reason}>{reason}</p>)}
        <p>Code · {row.code || 'Thiếu báo cáo Implement hoặc trạm triển khai đạt'}</p>
        {row.archived && <p>Lần chạy đã ra khỏi lịch sử chi tiết.</p>}
        {run && <p>{run.flow} · {run.step} · {date(run.at)}</p>}
        {job && <p>Lịch kế tiếp · {job.flow.name} · {date(job.nextAt)}</p>}
      </div>
      <div><strong>Kết quả Playwright</strong>
        {m && <p>{m.passed ?? '–'} đạt · {m.failed ?? '–'} lỗi · {m.skipped ?? '–'} bỏ qua · {m.flaky ?? '–'} flaky</p>}
        <p>{row.report || 'Chưa có báo cáo'}</p>
        {row.testedAt && <p>{date(row.testedAt)} · {summary?.detailed ? 'Theo từng ca' : 'Theo thống kê'}</p>}
      </div>
      <div className="rc-tools"><button className="button secondary" onClick={open}><LayoutDashboard size={14} /> Mở Cockpit</button>
        {row.link && <a className="button secondary" href={row.link} target="_blank" rel="noreferrer">Mở TFS</a>}
        {['queued','running'].includes(run?.status) && <button className="button secondary" onClick={() => stop(run.id)}>{run.status === 'queued' ? 'Hủy xếp hàng' : 'Dừng chạy'}</button>}
      </div>
    </div></td></tr>}
  </Fragment>;
}

export default function ReleaseCenter({ entry, items, state, api, demo, open, stop, factory, refresh, refreshState, sample, memory }) {
  const saved = memory?.current[entry.id] || {};
  const releases = [...new Set(items.map((item) => item.release))].sort((a,b) => b.localeCompare(a, undefined, { numeric: true }));
  const [release, setRelease] = useState(saved.release ?? releases[0] ?? '*');
  const [module, setModule] = useState(saved.module || '');
  const [query, search] = useState(saved.query || '');
  const [group, filter] = useState(saved.group || '');
  const [minRate, setMin] = useState(saved.minRate || 95);
  const [criteria, showCriteria] = useState(false);
  const [selected, choose] = useState([]);
  const [chosenFlow, selectFlow] = useState(saved.flowId);
  const flowId = state.flows.find((f) => f.id === chosenFlow)?.id || state.flows[0]?.id || '';
  const [page, go] = useState(0);
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState(null);
  const [failure, setFailure] = useState('');
  const [message, setMessage] = useState('');
  const checkAll = useRef(null);
  useEffect(() => {
    if (memory) memory.current[entry.id] = { release, module, query, group, minRate, flowId };
  }, [memory, entry.id, release, module, query, group, minRate, flowId]);
  const byRelease = items.filter((row) => release === '*' || row.release === release);
  const modules = [...new Set(byRelease.map((row) => row.module))].sort();
  useEffect(() => {
    if (release !== '*' && !releases.includes(release)) {
      setRelease(releases[0] ?? '*'); setModule(''); choose([]); go(0);
    } else if (module && !modules.includes(module)) { setModule(''); choose([]); go(0); }
  }, [items, module, release]);
  const scope = byRelease.filter((row) => !module || row.module === module);
  const runs = new Map(state.releaseRuns.map((run) => [run.item, run]));
  const { files, error, loading } = useEvidence(api, entry.id, scope, runs, refresh, sample);
  const rows = scope.filter((item) => files.has(item.key)).map((item) =>
    assess({ ...item, ...files.get(item.key), run: runs.get(item.key) || files.get(item.key).archived }, minRate));
  const counts = Object.fromEntries(Object.keys(groups).map((key) => [key, rows.filter((r) => groupOf(r) === key).length]));
  const visible = rows.filter((row) => (!group || groupOf(row) === group) &&
    (row.key + ' ' + (row.title || '')).toLowerCase().includes(query.toLowerCase().trim()));
  const activePage = Math.min(page, Math.max(0, Math.ceil(visible.length / pageSize) - 1));
  const shown = visible.slice(activePage * pageSize, (activePage + 1) * pageSize);
  const available = visible.filter((r) => !busyItem(r.run)).map((r) => r.key);
  const picked = available.filter((key) => selected.includes(key));
  const all = picked.length > 0 && picked.length === Math.min(batchLimit, available.length);
  useEffect(() => { if (checkAll.current) checkAll.current.indeterminate = picked.length > 0 && !all; }, [picked.length, all]);
  function reset() { choose([]); go(0); setMessage(''); setFailure(''); }
  async function action(fn) {
    setBusy(true); setFailure(''); setMessage('');
    try { await fn(); } catch (err) { setFailure(err.message); }
    finally { setBusy(false); }
  }
  const preview = () => action(async () => setPlan(await api('previewBatch', { workspace: entry.id, flowId, items: picked })));
  const submit = (keys) => action(async () => {
    const results = await api('runBatch', { token: plan.token, items: keys });
    const skipped = results.filter((r) => !r.id);
    setPlan(null); choose([]);
    setMessage('Đã xếp hàng ' + (results.length - skipped.length) + '/' + keys.length + ' work item. ' +
      skipped.map((r) => r.item + ' · ' + r.reason).join(' / '));
    await refreshState();
  });
  const exportRows = () => action(async () => {
    const csv = releaseCsv(visible, entry.name, minRate, new Date().toISOString());
    if (demo || !window.orbitSdlc) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = demo ? 'Orbit-release-demo.csv' : 'Orbit-release-' + new Date().toISOString().slice(0, 10) + '.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } else if (!(await api('exportRelease', csv)).saved) return;
    setMessage('Đã xuất ' + visible.length + ' work item theo bộ lọc.');
  });
  return <section className="rc" aria-label="Release Command Center">
    <div className="rc-scope rc-tools">
      <select aria-label="Phiên bản" value={release} onChange={(e) => { setRelease(e.target.value); setModule(''); filter(''); reset(); }}>
        <option value="*">Tất cả phiên bản</option>
        {releases.map((r) => <option key={r} value={r}>{r || 'Chưa phân phiên bản'}</option>)}
      </select>
      <select aria-label="Module" value={module} onChange={(e) => { setModule(e.target.value); reset(); }}>
        <option value="">Tất cả module</option>
        {modules.map((m) => <option key={m}>{m}</option>)}
      </select>
      <div className="sdlc-search"><Search size={14}/><input type="search" aria-label="Tìm work item" placeholder="Tìm mã, module, tiêu đề…" value={query} onChange={(e) => { search(e.target.value); reset(); }} /></div>
      <button className="button secondary rc-policy" onClick={() => showCriteria(!criteria)} aria-expanded={criteria}><SlidersHorizontal size={14}/>Tiêu chí · ≥ {minRate}%</button>
      <button className="button secondary rc-export" disabled={busy || loading || !visible.length} onClick={exportRows}><Download size={14}/>Xuất CSV ({visible.length})</button>
    </div>
    {criteria && <div className="panel rc-criteria">
      <label>Tỷ lệ đạt tối thiểu <input type="range" min="1" max="100" value={minRate} onChange={(e) => { setMin(Number(e.target.value)); reset(); }} /> {minRate}%</label>
      <p>Cần spec.md, testcase.md và bằng chứng triển khai từ trạm Implement đạt hoặc implement.report.md. Code chưa xác nhận check-in TFS.</p>
      <p>Cần kết quả hợp lệ, không có ca lỗi và đủ tỷ lệ đạt trên tổng số ca, gồm cả flaky và bỏ qua. Orbit chặn kết quả cũ hơn spec hoặc testcase. Ngưỡng này chỉ dùng để xem và xuất CSV.</p>
    </div>}
    <div className="panel rc-summary">
      <div className="rc-track">{Object.keys(groups).map((key) => counts[key] > 0 && <span key={key} data-group={key} style={{flex:counts[key]}} />)}</div>
      <div className="rc-counts">
        <button aria-pressed={!group} onClick={() => { filter(''); reset(); }}><strong>{scope.length}</strong>Work item</button>
        {Object.entries(groups).map(([key, label]) => <button key={key} data-group={key} aria-pressed={group === key}
          onClick={() => { filter(group === key ? '' : key); reset(); }}><strong>{counts[key]}</strong>{label}</button>)}
      </div>
    </div>
    {loading && !error && <p role="status">Đang đọc báo cáo · {rows.length}/{scope.length}</p>}
    {(error || (!plan && failure)) && <p role="alert">{error || failure}</p>}
    {message && <p role="status">{message}</p>}
    <div className="panel rc-list">
      <div className="rc-tools rc-batch">
        <span>{picked.length ? 'Đã chọn ' + picked.length + '/' + batchLimit : visible.length + ' work item'}{!picked.length && available.length > batchLimit && ' · Tối đa ' + batchLimit + ' mỗi lượt'}</span>
        {picked.length > 0 && <button className="sdlc-link-button" onClick={() => choose([])}>Bỏ chọn</button>}
        {state.flows.length ? <>
          <select aria-label="Luồng đã lưu" value={flowId} onChange={(e) => selectFlow(e.target.value)}>
            {state.flows.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <button className="button primary" disabled={!picked.length || busy || loading} onClick={preview}>
            <ListChecks size={16}/>{busy && !plan ? 'Đang xử lý…' : 'Kiểm tra & chạy (' + picked.length + ')'}</button>
        </> : <button className="button secondary" onClick={factory}>Tạo luồng trong Factory</button>}
      </div>
      <table><thead><tr>
        <th><input ref={checkAll} type="checkbox" aria-label="Chọn tối đa 25 work item khả dụng" disabled={!available.length || loading} checked={all}
          onChange={() => choose(all ? [] : available.slice(0, batchLimit))} /></th>
        <th>Work item</th><th>Spec</th><th title="Bằng chứng triển khai tại checkout">Code</th><th>Testcase</th><th>Đạt / Tổng</th><th>Trạng thái</th><th />
      </tr></thead><tbody>
        {shown.map((row) => <Item key={row.key} row={row} selected={picked.includes(row.key)}
          disabled={busyItem(row.run) || loading || (picked.length >= batchLimit && !picked.includes(row.key))}
          choose={() => choose(toggle(picked, row.key))} open={() => open(row)} stop={stop}
          job={state.jobs.filter((j) => j.enabled && j.item === row.key).sort((a,b) => a.nextAt - b.nextAt)[0]} />)}
      </tbody></table>
      {!shown.length && !loading && <p className="rc-empty"><CircleAlert size={16} />{items.length ? 'Không có work item phù hợp. Thử đổi bộ lọc.' : 'Không có work item trong ' + entry.specs}</p>}
      {visible.length > pageSize && <footer className="rc-tools">
        <button className="button secondary" disabled={!activePage} onClick={() => go(activePage - 1)}>Trang trước</button>
        {activePage + 1} / {Math.ceil(visible.length / pageSize)}
        <button className="button secondary" disabled={(activePage + 1) * pageSize >= visible.length} onClick={() => go(activePage + 1)}>Trang sau</button>
      </footer>}
    </div>
    {plan && <Batch plan={plan} submit={submit} busy={busy} error={failure} demo={demo} close={() => { setPlan(null); setFailure(''); }} />}
  </section>;
}
