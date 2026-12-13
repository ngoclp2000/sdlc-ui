import { FixEditor, FixProgress } from './AutoFix';
import React, { useState } from 'react';
import { Check, FileJson, ShieldCheck, X } from 'lucide-react';
import { defaultGate } from '../server/quality-gate.mjs';
import { routeAfter } from '../server/factory-routes.mjs';
import './quality-gate.css';

const counts = [['passed', 'đạt'], ['failed', 'lỗi'], ['flaky', 'flaky'], ['skipped', 'bỏ qua']];
const number = new Intl.NumberFormat('vi-VN');

export function GateEditor({ gate, change }) {
  const update = (fields) => change({ ...gate, ...fields });
  const numeric = (key, label) => <label>{label}<input type="number" min="0" step="1"
    max={key === 'minRate' ? 100 : undefined} placeholder={key === 'minRate' ? '0–100' : 'Không giới hạn'}
    value={gate[key] ?? ''} onChange={(event) => update({ [key]: event.target.value })} /></label>;
  const playwright = gate && gate.report !== '';
  return <section className="gate-editor">
    <label className="gate-toggle"><ShieldCheck size={16} /> Quality Gate
      <input type="checkbox" checked={!!gate} onChange={(event) => change(event.target.checked ? { ...defaultGate } : null)} />
    </label>
    {gate && <>
      <label className="gate-toggle">Kiểm tra Playwright
        <input type="checkbox" checked={playwright} onChange={() => playwright
          ? update({ report: '', approval: 'always', autoFix: null })
          : change({ ...defaultGate, ...gate, report: defaultGate.report })} />
      </label>
      {playwright && <>
        <label>Tệp Playwright trong thư mục lần chạy<input maxLength={120} value={gate.report ?? ''}
          onChange={(event) => update({ report: event.target.value || null })} placeholder="results.json" /></label>
        <div className="gate-fields">{numeric('minRate', 'Tỷ lệ đạt tối thiểu (%)')}{numeric('maxFailed', 'Số ca lỗi tối đa')}
          {numeric('maxFlaky', 'Flaky tối đa')}{numeric('maxSkipped', 'Bỏ qua tối đa')}</div>
        <small>Tỷ lệ đạt tính trên tất cả các ca, kể cả flaky và bỏ qua. Thiếu báo cáo mới hoặc JSON không hợp lệ sẽ đi theo nhánh lỗi.</small>
        <FixEditor config={gate.autoFix} change={(autoFix) => update({ autoFix })} />
      </>}
      <label>{gate.autoFix ? 'Duyệt kết quả cuối' : 'Duyệt thủ công'}<select value={gate.approval} onChange={(event) => update({ approval: event.target.value })}>
        <option value="none">Tự động theo kết quả</option>
        {playwright && <option value="failed">Khi kiểm thử dưới ngưỡng</option>}
        <option value="always">Luôn chờ duyệt</option>
      </select></label>
      {numeric('maxTokens', 'Ngân sách token của trạm')}
      <small>Nếu đặt ngân sách, Orbit sẽ chờ duyệt sau trạm khi vượt mức hoặc thiếu số liệu token. Tính cả cache.</small>
    </>}
  </section>;
}

export function GateResult({ run, index, busy, decide, report }) {
  const [note, setNote] = useState('');
  React.useEffect(() => setNote(''), [run.steps[index].gate.reviewId]);
  const step = run.steps[index];
  const { gate, status } = step;
  const { metrics, reasons, tokens, decision, reportFile, reviewId } = gate;
  const pending = status === 'waiting' && run.status === 'waiting';
  const route = (outcome) => {
    const { target } = routeAfter(run.flow.steps, index, outcome);
    return target === null ? 'Kết thúc' : (target + 1) + '. ' + run.flow.steps[target].name;
  };
  const submit = (approved) => decide({ runId: run.id, reviewId, approved, note });
  const fixing = gate.fixPending && pending;
  const title = fixing ? 'Chờ duyệt vòng sửa' : decision ? (decision.approved ? 'Đã duyệt' : 'Đã từ chối') :
    ({ running: 'Đang sửa và xác minh', queued: 'Đã xếp hàng', interrupted: 'Gián đoạn', waiting: 'Chờ bạn duyệt', passed: 'Đạt', failed: 'Không đạt', stopped: 'Đã dừng' })[status];
  return <section className="gate-result" data-status={status} aria-label="Kết quả Quality Gate">
    <header><ShieldCheck size={17} />Quality Gate · {title}
      {tokens != null && <span>{number.format(tokens)} token</span>}</header>
    {metrics && <>
      <div className="gate-numbers"><strong>{(100 * metrics.passed / metrics.total).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%</strong>
        {counts.map(([key, name]) => <span key={key} data-count={key}>{metrics[key]} {name}</span>)}</div>
      <div className="gate-chart" aria-hidden="true">{counts.map(([key]) =>
        <i key={key} data-count={key} style={{ flexGrow: metrics[key] }} />)}</div>
    </>}
    {!!reasons.length && <div className="gate-reasons">{reasons.join(' ')}</div>}
    {reportFile && <button type="button" className="sdlc-link-button" onClick={() => report(reportFile)}>
      <FileJson size={13} /> {reportFile.split('/').at(-1)}</button>}
    {gate.repair && <FixProgress gate={gate} config={run.flow.steps[index].gate.autoFix} report={report} />}
    {decision && <div className="gate-note">{new Date(decision.at).toLocaleString('vi-VN')}{decision.note && ' · ' + decision.note}</div>}
    {pending && <>
      <textarea aria-label="Ghi chú duyệt" rows="2" disabled={busy} maxLength={1000} value={note}
        onChange={(event) => setNote(event.target.value)} placeholder={fixing ? 'Chỉ dẫn bổ sung cho vòng sửa (tuỳ chọn)' : 'Ghi chú cho trạm sau và nhật ký (tuỳ chọn)'} />
      <div className="gate-actions">
        <div><button type="button" disabled={busy} className="button primary" onClick={() => submit(true)}><Check size={14} /> {fixing ? 'Duyệt vòng sửa' : 'Duyệt'}</button>
          <small>→ {fixing ? 'Phân tích lỗi' : route('passed')}</small></div>
        <div><button type="button" disabled={busy} className="button secondary" onClick={() => submit(false)}><X size={14} /> {fixing ? 'Không sửa' : 'Từ chối'}</button>
          <small>→ {route('failed')}</small></div>
      </div>
    </>}
  </section>;
}
