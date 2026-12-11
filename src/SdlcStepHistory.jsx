import React, { useEffect, useState } from 'react';
import { ArrowUpRight, History, RotateCcw } from 'lucide-react';
import { workItemParts } from '../server/sdlc-model.mjs';

const formatter = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium' });
const time = (value) => formatter.format(value);
const showValue = (field, value) => field === 'prompt' ? value : value ? '/' + value : 'Chỉ prompt';

function Change({ entry, step, savedStep, busy, restore, openRun }) {
  const { field, origin } = entry;
  const current = savedStep[field] ?? '';
  const draft = step[field] ?? '';
  const alreadyRestored = current === entry.before;
  const conflict = draft !== current && draft !== entry.before;
  const verb = { editor: 'Lưu trong Điều phối', retry: 'Lưu từ lần chạy lại', restore: 'Khôi phục' }[origin.kind];
  return <li className="sdlc-step-change">
    <details>
      <summary><strong>{field === 'prompt' ? 'Prompt' : 'Skill'}</strong><span>{verb} · {time(entry.at)}</span></summary>
      {origin.kind === 'retry' && <div className="sdlc-step-change-source">
        <small title={origin.runId}>#{workItemParts(origin.item).id} · {time(origin.at)} · {origin.runId.slice(0, 8)}</small>
        {entry.runAvailable && <button type="button" className="sdlc-link-button" disabled={busy}
          onClick={() => openRun(origin)}>Xem lần chạy lại <ArrowUpRight size={12} /></button>}
      </div>}
      {origin.kind === 'restore' && <small>Từ bản trước của thay đổi lúc {time(origin.at)}</small>}
      <div className="sdlc-compare-grid">
        <div className="sdlc-compare-cell"><strong>Trước khi lưu</strong><pre>{showValue(field, entry.before)}</pre></div>
        <div className="sdlc-compare-cell"><strong>Sau khi lưu</strong><pre>{showValue(field, entry.after)}</pre></div>
      </div>
      <button type="button" className="button secondary" disabled={busy || alreadyRestored || conflict}
        onClick={() => restore(entry, current)}><RotateCcw size={13} />
        {alreadyRestored ? 'Đang dùng bản trước' : 'Khôi phục ' + field + ' trước lần lưu này'}</button>
      {conflict && !alreadyRestored && <small>Trường này có chỉnh sửa chưa lưu trong Điều phối.</small>}
    </details>
  </li>;
}

export default function SdlcStepHistory({ step, savedStep, flowId, version, load, restore, openRun, busy }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let current = true;
    setError('');
    void load(flowId, savedStep.id).then((rows) => {
      if (current) setEntries(rows);
    }).catch((failure) => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [open, flowId, savedStep.id, version, load]);
  return <details className="sdlc-step-history" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><History size={14} /> Lịch sử prompt và skill</summary>
    {open && (error ? <p role="alert">{error}</p> : !entries ? <p role="status">Đang tải lịch sử…</p> :
      entries.length ? <ol>{entries.map((entry) => <Change key={entry.id} entry={entry} step={step}
        savedStep={savedStep} busy={busy} restore={restore} openRun={openRun} />)}</ol> :
        <p>Chưa có thay đổi nào được ghi lịch sử cho bước này.</p>)}
  </details>;
}
