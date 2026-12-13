import { PreflightHistory } from './Preflight.jsx';
import { GateResult } from './QualityGate.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Factory, FileText, GitCompareArrows, Save, Square } from 'lucide-react';
import { matchingStepIndex, retryPromotion, runLabels, stepForRun } from '../server/sdlc-model.mjs';

const time = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const formatTime = (value) => time.format(value);
const formatSkill = (value) => value ? '/' + value : 'Chỉ prompt';
const inProgress = (run) => ['queued', 'running', 'waiting'].includes(run.status);

function Status({ entry }) {
  return <span className="sdlc-run-status" data-status={entry?.status}>
    {entry?.reused ? 'Dùng lại kết quả' : runLabels[entry?.status] || 'Chưa chạy'}
  </span>;
}

function reportReady(run) {
  return run.reportPath && !run.error && ['passed', 'failed'].includes(run.status);
}

function ReportButton({ path, report, children }) {
  return <button type="button" className="button secondary" onClick={() => report(path)}>
    <FileText size={14} /> {children}
  </button>;
}

function RunSummary({ run, label, report }) {
  return <div className="sdlc-compare-cell">
    <div className="sdlc-compare-heading"><strong>{label}</strong><Status entry={run} /></div>
    <small>{formatTime(run.createdAt)}</small>
    {run.error && <pre>{run.error}</pre>}
    {reportReady(run) && <ReportButton path={run.reportPath + '/orbit-run.md'} report={report}>Nhật ký chung</ReportButton>}
  </div>;
}

function StepResult({ step, label, report }) {
  return <div className="sdlc-compare-cell">
    <div className="sdlc-compare-heading"><small>{label}</small><Status entry={step} /></div>
    {step?.result ? <pre>{step.result}</pre> : <p>{step ? 'Chưa có kết quả được ghi lại.' : 'Chưa chạy bước này.'}</p>}
    {step?.reportFile && <ReportButton path={step.reportFile} report={report}>Xem báo cáo</ReportButton>}
  </div>;
}

function InputComparison({ original, run }) {
  const changes = [...new Set([original.retry?.override?.index, run.retry.override?.index])]
    .filter((index) => Number.isInteger(index) && index >= run.retry.from)
    .flatMap((index) => {
      const before = stepForRun(original, index);
      const after = stepForRun(run, index);
      if (!before || !after || (before.prompt === after.prompt && before.skill === after.skill)) return [];
      return [{ index, before, after }];
    });
  return changes.map(({ index, before, after }) => <details className="sdlc-compare-step" key={index}>
    <summary><ChevronRight size={13} /> Prompt và skill · Bước {index + 1} · {after.name}</summary>
    <div className="sdlc-compare-grid">
      {[[before, 'Lần bị lỗi'], [after, 'Lần chạy lại']].map(([step, label]) => <div className="sdlc-compare-cell" key={label}>
        <strong>{label}</strong>
        <small>Skill · {formatSkill(step.skill)}</small>
        {before.prompt !== after.prompt && <pre>{step.prompt}</pre>}
      </div>)}
    </div>
  </details>);
}

function SaveRetrySettings({ run, flow, draft, busy, save }) {
  const target = retryPromotion(run, flow);
  if (!target?.fields.length) return null;
  if (target.index < 0) return <p className="sdlc-muted">Không xác định được bước tương ứng trong luồng đã lưu.</p>;
  const step = flow.steps[target.index];
  const editing = draft?.id === flow.id;
  const draftIndex = editing ? matchingStepIndex(draft.steps, flow.steps, target.index) : -1;
  return <section className="sdlc-compare-save" aria-label="Lưu vào cấu hình luồng">
    <strong>Lưu vào cấu hình luồng</strong>
    <small>{flow.name} · Bước {target.index + 1} · {step.name}</small>
    {target.fields.map((field) => {
      const previous = step[field] ?? '';
      const value = target.override[field];
      const saved = previous === value;
      const pending = draft?.steps[draftIndex]?.[field] ?? '';
      const conflict = editing && (draftIndex < 0 || (pending !== previous && pending !== value));
      return <div className="sdlc-compare-save-field" key={field}>
        <button type="button" className="button secondary" disabled={busy || saved || conflict}
          onClick={() => save(run.id, field, previous)}>
          <Save size={14} /> {saved ? 'Đã lưu ' : 'Lưu '}{field}
        </button>
        {conflict && <small>Bước này có thay đổi chưa lưu trong Điều phối.</small>}
        {!saved && (field === 'prompt' ? <details>
          <summary>Xem prompt đang lưu và prompt sẽ lưu</summary>
          <div className="sdlc-compare-grid">
            <div className="sdlc-compare-cell"><strong>Đang lưu</strong><pre>{previous}</pre></div>
            <div className="sdlc-compare-cell"><strong>Sẽ lưu</strong><pre>{value}</pre></div>
          </div>
        </details> : <small>{formatSkill(previous)} → {formatSkill(value)}</small>)}
      </div>;
    })}
    <small>Cấu hình này được dùng cho lần chạy mới và lịch đặt mới.</small>
  </section>;
}

function RetryComparison({ run, original, report, flow, draft, busy, save }) {
  const [open, setOpen] = useState(false);
  if (!original) return <>
    <p className="sdlc-muted">Không tìm thấy lần lỗi gốc trong lịch sử đã lưu.</p>
    <SaveRetrySettings run={run} flow={flow} draft={draft} busy={busy} save={save} />
  </>;
  const steps = Math.max(original.steps.length, run.steps.length);
  const failedStep = original.steps.findIndex((step) => ['failed', 'interrupted'].includes(step.status));
  return <details className="sdlc-compare" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><GitCompareArrows size={15} /> So sánh với lần lỗi</summary>
    {open && <div className="sdlc-compare-body">
      <div className="sdlc-compare-grid">
        <RunSummary run={original} label="Lần bị lỗi" report={report} />
        <RunSummary run={run} label="Lần chạy lại" report={report} />
      </div>
      <InputComparison original={original} run={run} />
      <SaveRetrySettings run={run} flow={flow} draft={draft} busy={busy} save={save} />
      {Array.from({ length: steps }, (_, index) => {
        const before = original.steps[index];
        const after = run.steps[index];
        if (!before && !after) return null;
        return <details className="sdlc-compare-step" key={index} open={index === (failedStep >= 0 ? failedStep : run.retry.from)}>
          <summary><ChevronRight size={13} /><strong>Bước {index + 1} · {(after || before).name}</strong>
            <span className="sdlc-compare-heading"><Status entry={before} /><span aria-hidden="true">→</span><Status entry={after} /></span>
          </summary>
          <div className="sdlc-compare-grid">
            <StepResult step={before} label="Lần bị lỗi" report={report} />
            <StepResult step={after} label="Lần chạy lại" report={report} />
          </div>
        </details>;
      })}
    </div>}
  </details>;
}

function editLabel(run) {
  const override = run.retry?.override;
  if (!override) return '';
  const original = run.flow.steps[override.index];
  if (!original) return '';
  if (original.prompt !== override.prompt && (original.skill || '') !== override.skill) return 'Đã sửa prompt và đổi skill';
  return original.prompt !== override.prompt ? 'Đã sửa prompt' : 'Đã đổi skill';
}

export default function SdlcRunHistory({ runs, focusedRun, report, stop, decide, flows, draft, busy, save, watch }) {
  const target = useRef(null);
  const [retriesOnly, setRetriesOnly] = useState(false);
  const retries = runs.filter((run) => run.retry);
  const visible = retriesOnly ? retries : runs;
  const byId = new Map(runs.map((run) => [run.id, run]));
  const found = Boolean(focusedRun && visible.some(({ id }) => id === focusedRun));
  useEffect(() => {
    target.current?.focus({ preventScroll: true });
    const pending = target.current?.parentElement.querySelector('.gate-result[data-status="waiting"]');
    if (pending) { pending.scrollIntoView({ block: 'center' }); return; }
    target.current?.scrollIntoView({ block: 'nearest' });
  }, [focusedRun, found]);
  if (!runs.length) return <p className="sdlc-empty">Chưa có lần chạy cho work item này.</p>;
  return <>
    <div className="sdlc-tabs sdlc-run-filter" role="group" aria-label="Lọc lịch sử chạy">
      <button type="button" aria-pressed={!retriesOnly} onClick={() => setRetriesOnly(false)}>Tất cả <small>{runs.length}</small></button>
      <button type="button" aria-pressed={retriesOnly} onClick={() => setRetriesOnly(true)}>Chạy lại <small>{retries.length}</small></button>
    </div>
    {!visible.length && <p className="sdlc-empty">Chưa có lần chạy lại cho work item này.</p>}
    <div className="sdlc-runs">{visible.map((run, index) => {
      const edit = editLabel(run);
      return <details key={run.id} open={found ? run.id === focusedRun : index === 0} data-focused={run.id === focusedRun || undefined}>
        <summary ref={run.id === focusedRun ? target : null}><ChevronRight size={14} />
          <span className="sdlc-run-title"><strong>{run.flow.name}</strong>
            <small>{formatTime(run.createdAt)} · {run.retry ? (run.retry.mode === 'step' ? 'Chạy lại từ bước ' + (run.retry.from + 1) : 'Chạy lại cả luồng') :
              run.automation ? 'Automation · ' + run.automation.name : run.source === 'manual' ? 'Chạy thủ công' : 'Theo lịch'}</small>
            {edit && <small className="sdlc-run-edit">{edit} · Bước {run.retry.override.index + 1}</small>}
          </span><Status entry={run} />
        </summary>
        <div className="sdlc-run-body">
          <button type="button" className="button secondary" disabled={busy} onClick={() => watch(run.id)}>
            <Factory size={14} /> Xem trong Factory</button>
          {run.retry && <RetryComparison run={run} original={byId.get(run.retry.of)} report={report}
            flow={flows.find(({ id, workspace }) => id === run.flow.id && workspace === run.workspace)} draft={draft} busy={busy} save={save} />}
          <PreflightHistory report={run.preflight} />
          {run.error && <pre>{run.error}</pre>}
          {run.steps.map((step, number) => <div key={number} className="sdlc-run-step">
            <div><strong>{number + 1}. {step.name}</strong><Status entry={step} /></div>
            {step.status !== 'skipped' && <small>{step.skill ? '/' + step.skill + ' · ' : ''}{step.history === 'keep' ? 'Giữ lịch sử' : 'Session mới'}{step.sessionId && ' · ' + step.sessionId}</small>}
            {step.preflight && !(run.preflight?.blocked && run.preflight.from === number) && <PreflightHistory report={step.preflight} />}
            {step.gate && <GateResult index={number} {...{ run, busy, decide, report }} />}
            {step.result && <details open={run.id === focusedRun && step.status === 'failed'}><summary>Kết quả của bước</summary><pre>{step.result}</pre></details>}
            {step.nextAction && <p>Việc tiếp theo · {step.nextAction}</p>}
            {step.reportFile && <ReportButton path={step.reportFile} report={report}>Xem báo cáo</ReportButton>}
          </div>)}
          {inProgress(run) && <button type="button" className="button secondary" onClick={() => stop(run.id)}><Square size={13} /> Dừng lần chạy</button>}
          {reportReady(run) && <ReportButton path={run.reportPath + '/orbit-run.md'} report={report}>Nhật ký chung</ReportButton>}
        </div>
      </details>;
    })}</div>
  </>;
}
