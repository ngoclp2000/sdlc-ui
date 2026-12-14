import React, { useEffect, useState } from 'react';
import { ArrowUpRight, ChevronRight, GitCompareArrows, Search } from 'lucide-react';
import { caseChanges, caseStatuses, comparePlaywrightCases } from '../server/sdlc-test-results.mjs';

const pageSize = 40;
export const runKey = (report) => /^orbit-fix-\d+-/.test(report.name) ? report.path : report.group || report.path;
const nameOf = (report) => [report.group, report.name].filter(Boolean).join(' · ');
const preferred = (reports, run) => run && (reports.find((entry) => runKey(entry) === runKey(run) && /^results\.json$/i.test(entry.name)) || run);

function TraceLinks({ info, load, open, demo }) {
  const [traces, setTraces] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    load(info).then((next) => { if (live) setTraces(next); })
      .catch((failure) => { if (live) setError(failure.message); });
    return () => { live = false; };
  }, [info.item, info.report, info.caseId, load]);
  if (error) return <p role="alert">{error}</p>;
  if (!traces) return <p role="status">Đang tìm trace…</p>;
  if (!traces.length) return <p>Không tìm thấy tệp trace đã ghi trong báo cáo.</p>;
  if (demo) return <p>Có trace mẫu. Mở trace trên Orbit Desktop.</p>;
  return traces.map(({ index, attempt }) => <button type="button" key={index} className="button secondary"
    onClick={() => open({ ...info, index })}><ArrowUpRight size={13} /> {window.orbitSdlc ? 'Mở trace' : 'Tải trace ZIP'} · Lượt {attempt}</button>);
}

export function TestResult({ entry, label, report, item, loadTraces, openTrace, demo }) {
  return <div className="sdlc-compare-cell">
    <strong>{label}</strong>
    <span className="sdlc-run-status" data-status={entry?.status}>{caseStatuses[entry?.status || 'absent']}</span>
    {entry?.errors.map((error, index) => <pre key={index}>{error}</pre>)}
    {entry?.hasTrace && !loadTraces && <p>Mở trace trong Orbit Desktop.</p>}
    {entry?.hasTrace && loadTraces && <TraceLinks info={{ item, report, caseId: entry.id }} load={loadTraces} open={openTrace} demo={demo} />}
  </div>;
}

function TestRow({ row, item, comparison, loadTraces, openTrace, demo }) {
  const [expanded, setExpanded] = useState(false);
  const { case: test, before, after, change } = row;
  return <details className="sdlc-test-row" onToggle={(event) => setExpanded(event.currentTarget.open)}>
    <summary><ChevronRight size={14} /><span className="sdlc-test-title"><strong>{test.title}</strong>
      <small>{[test.project, test.file, test.occurrence > 1 && 'Lượt ' + test.occurrence].filter(Boolean).join(' · ')}</small></span>
      <span className="sdlc-test-badge" data-change={change}>{caseChanges[change]}</span></summary>
    {expanded && <div className="sdlc-compare-grid">
      <TestResult key={comparison.before.path} entry={before} label="Lần đối chiếu" report={comparison.before.path} item={item}
        loadTraces={loadTraces} openTrace={openTrace} demo={demo} />
      <TestResult key={comparison.after.path} entry={after} label="Lần mới" report={comparison.after.path} item={item}
        loadTraces={loadTraces} openTrace={openTrace} demo={demo} />
    </div>}
  </details>;
}

export default function SdlcTestComparison({ item, reports, loadReport, loadTraces, openTrace, demo, initialAfter, initialBefore, initialComparison = null }) {
  const first = reports.find((row) => row.path === initialAfter) || reports[0];
  const second = first && reports.find((report) => runKey(report) !== runKey(first));
  const [beforePath, setBefore] = useState(() => reports.find((row) => row.path === initialBefore)?.path || preferred(reports, second)?.path || '');
  const [afterPath, setAfter] = useState(() => initialAfter === first?.path && first ? first.path : preferred(reports, first)?.path || '');
  const [comparison, setComparison] = useState(initialComparison);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [scope, setScope] = useState('changes');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const before = reports.find(({ path }) => path === beforePath);
  const after = reports.find(({ path }) => path === afterPath);
  const ready = Boolean(before && after && runKey(before) !== runKey(after));

  async function compare(event) {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError('');
    setComparison(null);
    try {
      const [a, b] = await Promise.all([before, after].map(async (report) => {
        try { return await loadReport(item, report.path); }
        catch (problem) { throw new Error(nameOf(report) + ' · ' + problem.message); }
      }));
      setComparison({ before, after, rows: comparePlaywrightCases(a, b) });
      setLimit(pageSize);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  const pick = (setter) => (event) => { setter(event.target.value); setComparison(null); setError(''); };
  const rows = comparison?.rows || [];
  const search = query.trim().toLocaleLowerCase('vi');
  const visible = rows.filter((row) => (!scope || (scope === 'changes' ? row.change !== 'other' : row.change === scope)) &&
    [row.case.title, row.case.project, row.case.file].some((value) => value.toLocaleLowerCase('vi').includes(search)));
  const counts = new Map();
  for (const row of rows) counts.set(row.change, (counts.get(row.change) || 0) + 1);

  return <section className="sdlc-test-compare" aria-label="So sánh testcase">
    <form onSubmit={compare} className="sdlc-test-select">
      <label>Lần đối chiếu<select value={beforePath} onChange={pick(setBefore)} disabled={busy}>
        <option value="">Chọn báo cáo</option>
        {reports.map((report) => <option key={report.path} value={report.path} disabled={after && runKey(report) === runKey(after)}>{nameOf(report)}</option>)}
      </select></label>
      <label>Lần mới<select value={afterPath} onChange={pick(setAfter)} disabled={busy}>
        <option value="">Chọn báo cáo</option>
        {reports.map((report) => <option key={report.path} value={report.path} disabled={before && runKey(report) === runKey(before)}>{nameOf(report)}</option>)}
      </select></label>
      <button type="submit" className="button primary" disabled={!ready || busy}><GitCompareArrows size={15} /> So sánh</button>
    </form>
    {!second && <p className="sdlc-empty">Cần hai báo cáo JSON Playwright từ hai lần chạy khác nhau của work item.</p>}
    {busy && <p role="status">Đang đọc testcase…</p>}
    {error && <p className="sdlc-feedback" role="alert">{error}</p>}
    {comparison && <>
      <div className="sdlc-test-filters" role="group" aria-label="Lọc kết quả so sánh">
        {[['changes', 'Cần xem'], ['', 'Tất cả'], ...Object.entries(caseChanges)].map(([status, label]) => <button type="button" className="button secondary"
          key={status} aria-pressed={scope === status} onClick={() => { setScope(status); setLimit(pageSize); }}>
          {label} <small>{status === 'changes' ? rows.length - (counts.get('other') || 0) : status ? counts.get(status) || 0 : rows.length}</small>
        </button>)}
      </div>
      <label className="sdlc-search"><Search size={14} /><input type="search" aria-label="Tìm testcase" value={query}
        placeholder="Tìm tên, project, tệp test…" onChange={(event) => { setQuery(event.target.value); setLimit(pageSize); }} /></label>
      {!visible.length && <p className="sdlc-empty">Không có testcase khớp bộ lọc.</p>}
      {visible.slice(0, limit).map((row) => <TestRow key={row.case.id} row={row} item={item} comparison={comparison}
        loadTraces={loadTraces} openTrace={openTrace} demo={demo} />)}
      {visible.length > limit && <button type="button" className="button secondary" onClick={() => setLimit(limit + pageSize)}>Xem thêm testcase</button>}
    </>}
  </section>;
}
