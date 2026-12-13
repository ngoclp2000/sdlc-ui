import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, ChevronRight, CircleX, Clock3, ListChecks, RefreshCw, TriangleAlert, X } from 'lucide-react';
import { policies, rules } from '../server/preflight.mjs';
import './preflight.css';

const states = {
  block: { icon: CircleX, label: 'Chặn chạy' }, warn: { icon: TriangleAlert, label: 'Cảnh báo' },
  later: { icon: Clock3, label: 'Khi tới bước' }, pass: { icon: CheckCircle2, label: 'Đạt' },
};
const time = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function PreflightEditor({ step, patch }) {
  const current = step.preflight || {};
  return <details className="sdlc-hook pf-editor">
    <summary><ListChecks size={15} /> Preflight Check <small>{Object.keys(current).length ? 'Tùy chỉnh' : 'Tự động'}</small></summary>
    <p>Tự động cảnh báo nếu thiếu tài liệu, skill hoặc agent đã chọn. Orbit tìm cấu hình Playwright khi bước có kiểm thử Playwright.</p>
    {Object.entries(rules).map(([key, name]) => <label key={key}>{name}
      <select value={current[key] || 'auto'} onChange={(event) => {
        const next = { ...current, [key]: event.target.value };
        if (next[key] === 'auto') delete next[key];
        patch('preflight', Object.keys(next).length ? next : undefined);
      }}>{Object.entries(policies).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
    </label>)}
    <p>Chọn “Bắt buộc khi tới bước” nếu bước trước sẽ tạo tệp. Nhánh chỉ đi tới khi có lỗi được kiểm tra bắt buộc lúc vào nhánh.</p>
    <p>Orbit luôn kiểm tra CLI, thư mục work item, quyền ghi báo cáo và luồng trùng.</p>
    {step.preflight && <button type="button" className="sdlc-link-button" onClick={() => patch('preflight', undefined)}>Về mặc định</button>}
  </details>;
}

export function revealStep(index) {
  requestAnimationFrame(() => {
    const editor = document.querySelector('#root [data-flow-step="' + index + '"] .pf-editor');
    if (!editor) return;
    editor.open = true;
    editor.querySelector('summary')?.focus({ preventScroll: true });
    editor.scrollIntoView({ block: 'center' });
  });
}

export function PreflightButton({ disabled, open }) {
  return <button className="button secondary pf-open" type="button" disabled={disabled} onClick={open} title="Kiểm tra trước khi chạy">
    <ListChecks size={15} /> Preflight
  </button>;
}

function CheckList({ report, filter, edit }) {
  const groups = Object.keys(states).filter((key) => !filter || filter === key);
  return <div className="pf-checks">
    {groups.map((type) => {
      const { icon: Icon, label } = states[type];
      return report.checks.filter((row) => row.status === type).map((row, i) =>
        <div className="pf-row" key={type + i} data-check={type}>
          <Icon size={17} aria-label={label} />
          <div><strong>{row.label}</strong><p>{row.detail}</p>
            {row.fix && <p className="pf-fix">{row.fix}</p>}
            {type === 'later' && <p>Orbit sẽ kiểm tra lại và dừng nếu vẫn thiếu khi đến bước này.</p>}
          </div>
          {!!row.steps?.length && <div className="pf-steps">{row.steps.length > 4 && edit ?
            <select aria-label={'Sửa bước · ' + row.label} value="" onChange={(event) => edit(Number(event.target.value))}>
              <option value="" disabled>{row.steps.length} bước</option>
              {row.steps.map((index) => <option key={index} value={index}>Bước {index + 1}</option>)}
            </select> : row.steps.map((index) => edit ?
            <button type="button" key={index} onClick={() => edit(index)} title={'Sửa điều kiện ở bước ' + (index + 1)}>
              Bước {index + 1}<ChevronRight size={12} /></button> : <span key={index}>Bước {index + 1}</span>)}</div>}
        </div>);
    })}
  </div>;
}

export function PreflightHistory({ report }) {
  const [expanded, setExpanded] = useState(false);
  if (!report) return null;
  const count = report.checks.filter((row) => row.status === 'warn').length;
  return <details className="pf-history" onToggle={(event) => setExpanded(event.currentTarget.open)}>
    <summary><ChevronRight size={14} /> Preflight · {time.format(report.at)} · {report.blocked ? 'Đã chặn' :
      count ? count + ' cảnh báo' : report.checks.some(({ status }) => status === 'later') ? 'Kiểm tra tiếp tại trạm' : 'Đạt'}</summary>
    {expanded && <CheckList report={report} />}
  </details>;
}

export function PreflightDialog({ scan, action, close, demo }) {
  const panel = useRef(null);
  const [report, setReport] = useState(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const element = panel.current;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    let active = true;
    scan(action.payload).then((result) => {
      if (active) setReport(result);
    }).catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [action, revision, scan]);
  const loading = !report && !error;
  const stats = Object.entries(states).map(([key, value]) => ({ ...value, key,
    count: report?.checks.filter((row) => row.status === key).length || 0 }));
  const first = stats.find((row) => row.count);
  const status = first?.key || 'pass';
  const Icon = states[status].icon;
  const title = { block: 'Cần xử lý trước khi chạy', warn: 'Có thể chạy với cảnh báo',
    later: 'Có điều kiện cần kiểm tra sau', pass: 'Sẵn sàng chạy' }[status];

  return <dialog ref={panel} className="dialog pf-dialog" aria-labelledby="pf-title" onCancel={() => close()}>
    <header><span className="sdlc-panel-icon"><ListChecks size={18} /></span>
      <div><h2 id="pf-title">Preflight Check</h2><p>{action.context}{demo && ' · Dữ liệu mẫu'}</p></div>
      <button type="button" className="icon-button" aria-label="Đóng Preflight" onClick={() => close()}><X size={18} /></button>
    </header>
    {loading ? <p role="status" className="pf-loading">Đang kiểm tra môi trường và đầu vào…</p> :
      error ? <p role="alert" className="pf-loading">{error}</p> :
      <>
        <div className="pf-verdict" data-check={status}>
          <div role="status"><Icon size={20} /><strong>{title}</strong><time>{time.format(report.at)}</time></div>
          <p>{report.checkout} / {report.item.replaceAll('/', ' / ')}</p>
          <p>{report.flowName} · Từ bước {report.from + 1}</p>
        </div>
        <div className="pf-filters" role="group" aria-label="Lọc điều kiện">
          <button type="button" aria-pressed={!filter} onClick={() => setFilter('')}>Tất cả {report.checks.length}</button>
          {stats.filter((row) => row.count).map(({ key, label, count, icon: Mark }) =>
            <button type="button" key={key} data-check={key} aria-pressed={filter === key}
              onClick={() => setFilter(filter === key ? '' : key)}><Mark size={14} /> {label} {count}</button>)}
        </div>
        <section className="pf-scroll" key={filter} aria-label="Kết quả Preflight" tabIndex={0}>
          <CheckList report={report} filter={filter} edit={action.edit ? (index) => { close(); action.edit(index); } : undefined} />
        </section>
      </>}
    <footer>
      <p>{action.note || 'Chỉ kiểm tra, chưa gửi prompt. Orbit kiểm tra lại khi bắt đầu chạy.'}</p>
      <div><button type="button" disabled={loading} className="button secondary" onClick={() => {
        setReport(null); setError(''); setFilter(''); setRevision(revision + 1);
      }}><RefreshCw size={14} /> Kiểm tra lại</button>
        <button type="button" className="button secondary" onClick={() => close()}>{action.label ? 'Quay lại' : 'Đóng'}</button>
        {action.label && <button type="button" className="button primary" disabled={!report || report.blocked} onClick={() => close(true)}>
          {action.label}<ArrowRight size={14} /></button>}
      </div>
    </footer>
  </dialog>;
}
