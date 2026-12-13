import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, FlaskConical, GitCompareArrows, X } from 'lucide-react';
import { caseStatuses } from '../server/sdlc-test-results.mjs';
import { testSelection } from './cockpit-model';
import SdlcTestComparison, { runKey, TestResult } from './SdlcTestComparison';

export function Dialog({ title, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog className="dialog cp-dialog" ref={ref} aria-label={title} onCancel={close}>
    <header className="factory-bar"><h2>{title}</h2>
      <button className="icon-button" aria-label="Đóng" onClick={close}><X size={16} /></button>
    </header>
    <div className="cp-content">{children}</div>
  </dialog>;
}

// Keep the last good listing during a refresh, never across work items or report paths.
export function useResource(api, action, item, report, revision) {
  const [state, set] = useState(null);
  useEffect(() => {
    if (!item) return;
    let current = true;
    const payload = action === 'artifacts' ? item : action === 'read' ? { item, path: report } : { item, report };
    api(action, payload).then((data) => { if (current) set({ item, report, data }); })
      .catch((failure) => { if (current) set({ item, report, error: failure.message }); });
    return () => { current = false; };
  }, [api, action, item, report, revision]);
  return state && state.item === item && state.report === report ? state : {};
}

const colors = { passed: '#b4e699', failed: '#ff8988', skipped: '#919bb8', flaky: '#ffc874', interrupted: '#e492f8', unknown: '#c5c5cf' };
function Summary({ metrics, total, detailed, inspect }) {
  let sum = 0;
  const counts = Object.keys(colors).filter((key) => key === 'passed' || key === 'failed' || key === 'skipped' || metrics[key] > 0);
  const stops = total && counts.map((key) => {
    const start = sum;
    sum += metrics[key] || 0;
    return colors[key] + ' ' + start / total * 100 + '% ' + sum / total * 100 + '%';
  });
  return <div className="cp-chart">
    <div className="cp-ring" style={{ background: total ? 'conic-gradient(' + stops.join(',') + ')' : undefined }}>
      <span><strong>{total ? Math.round(metrics.passed / total * 1000) / 10 + '%' : '—'}</strong>
        {total != null ? total + ' ca' : 'Thiếu số liệu'}</span>
    </div>
    <div>{counts.map((key) => <button key={key} disabled={!detailed || !metrics[key]} onClick={() => inspect(key)}>
      <i style={{ background: colors[key] }} />{caseStatuses[key]} <b>{metrics[key] ?? '—'}</b></button>)}</div>
  </div>;
}

function TestCase({ row, ...props }) {
  const [open, setOpen] = useState(false);
  return <details className="sdlc-test-row" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><ChevronRight size={14} /><span className="sdlc-test-title"><strong>{row.title}</strong>
      <small>{[row.project, row.file].filter(Boolean).join(' · ')}</small></span>
      <span className="sdlc-run-status" data-status={row.status}>{caseStatuses[row.status]}</span></summary>
    {open && <TestResult entry={row} label={row.title} {...props} />}
  </details>;
}

function Cases({ api, item, report, initial, ...props }) {
  const { data, error } = useResource(api, 'testReport', item, report);
  const [query, search] = useState('');
  const [status, filter] = useState(initial);
  const [limit, more] = useState(40);
  if (!data) return <p>{error || 'Đang đọc các ca kiểm thử…'}</p>;
  const rows = data.filter((row) => (!status || row.status === status) &&
    [row.title, row.project, row.file].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <div className="cp-filters">
      <input aria-label="Tìm testcase" type="search" placeholder="Tên, dự án hoặc tệp…" value={query}
        onChange={(event) => { search(event.target.value); more(40); }} />
      <select aria-label="Lọc kết quả" value={status} onChange={(event) => { filter(event.target.value); more(40); }}>
        <option value="">Tất cả ({data.length})</option>
        {Object.keys(colors).map((key) => <option key={key} value={key}>{caseStatuses[key]}</option>)}
      </select>
    </div>
    {!rows.length && <p>Không có testcase phù hợp.</p>}
    {rows.slice(0, limit).map((row) => <TestCase key={row.id} {...{ row, item, report, ...props }} />)}
    {rows.length > limit && <button className="button secondary" onClick={() => more(limit + 40)}>Xem thêm · {rows.length - limit}</button>}
  </>;
}

export default function CockpitTests({ api, item, reports, run, index, revision, viewFile, demo }) {
  const { choices, related, selected } = testSelection(reports, run, index);
  const [picked, pick] = useState('');
  const [modal, show] = useState(null);
  const report = choices.find((file) => file.path === picked) || selected;
  const { data, error } = useResource(api, 'testSummary', report && item, report?.path, revision);
  const [traceError, setError] = useState('');
  const loadTraces = React.useCallback((payload) => api('testTraces', payload), [api]);
  const links = { demo, item, loadTraces, openTrace: (payload) => {
    setError('');
    api('openTestTrace', payload).catch((failure) => setError(failure.message));
  } };
  const compare = () => {
    const round = run?.steps.flatMap((step) => step.gate?.repair?.rounds || [])
      .find((row) => row.reportFile === report.path || row.rawFile === report.path);
    show({ compare: true, report, choices, before: round?.beforeFile });
  };
  const inspect = (status) => show({ status, report, choices });
  return <section className="panel cp-tests">
    <header className="factory-bar"><FlaskConical size={16} /><h2>Kiểm thử</h2>
      {choices.some((row) => runKey(row) !== runKey(report)) &&
        <button className="sdlc-link-button" onClick={compare}>
          <GitCompareArrows size={14} /> So sánh</button>}
    </header>
    <div className="cp-content">
      {report ? <>
        <p className="cp-source" data-linked={related.includes(report)}>{related.includes(report) ?
          'Báo cáo của lần chạy này' : run ? 'Báo cáo work item · ngoài lần chạy này' : 'Báo cáo work item'}</p>
        <select aria-label="Báo cáo kiểm thử" value={report.path} onChange={(event) => pick(event.target.value)}>
          {choices.map((file) => <option key={file.path} value={file.path}>{[file.group, file.name].filter(Boolean).join(' · ')}</option>)}
        </select>
        {data?.inconsistent && <p role="alert">Thống kê trong tệp không khớp. Các số dưới đây được đếm từ danh sách testcase.</p>}
        {data ? <Summary {...data} inspect={inspect} /> : <p>{error || 'Đang đọc báo cáo…'}</p>}
        <div className="cp-links">
          {data?.detailed && <button className="sdlc-link-button" onClick={() => inspect('')}>Xem testcase</button>}
          <button className="sdlc-link-button" onClick={() => viewFile(report.path)}>Xem JSON</button>
        </div>
      </> : <p>Chưa có báo cáo kiểm thử JSON.</p>}
    </div>
    {modal && <Dialog title={modal.compare ? 'So sánh testcase' : 'Testcase · ' + (modal.report.group || modal.report.name)}
      close={() => { show(null); setError(''); }}>
      {traceError && <p role="alert">{traceError}</p>}
      {modal.compare ? <SdlcTestComparison {...links} reports={modal.choices} initialAfter={modal.report.path} initialBefore={modal.before}
        loadReport={(item, report) => api('testReport', { item, report })} /> :
        <Cases {...links} api={api} report={modal.report.path} initial={modal.status} />}
    </Dialog>}
  </section>;
}
