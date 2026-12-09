import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, LayoutList, X } from 'lucide-react';
import { summarizeUsage } from '../server/usage.mjs';
import { getJson } from './api';

const number = new Intl.NumberFormat('vi-VN');
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const counters = [['input', 'Input mới'], ['output', 'Output'], ['cacheRead', 'Cache đọc'], ['cacheWrite', 'Cache ghi']];

function duration(milliseconds) {
  const seconds = Math.floor(milliseconds / 1_000);
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours && hours + ' giờ', minutes && minutes + ' phút', seconds % 60 + ' giây'].filter(Boolean).join(' ');
}

function demoRecap(recording) {
  const names = new Map(recording.agents.map((agent) => [agent.id, agent.name]));
  const files = new Map();
  const errors = [];
  for (const event of recording.events) {
    const item = { ...event, agentName: names.get(event.agentId) };
    if (event.kind === 'tool' && ['Edit', 'Write'].includes(event.title)) files.set(event.detail, { ...item, path: event.detail });
    if (event.kind === 'error') errors.push(item);
  }
  return {
    finished: true, completedAt: recording.end, duration: recording.end - recording.start, agents: recording.agents.length,
    usage: summarizeUsage(recording.usage).total, reply: recording.messages.findLast((message) => message.role === 'assistant')?.versions.at(-1).text,
    files: [...files.values()], fileCount: files.size, errors, errorCount: errors.length,
  };
}

export default function SessionRecap({ session, recording, close, open }) {
  const dialog = useRef(null);
  const [data, setData] = useState(() => recording ? demoRecap(recording) : null);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    if (recording) return;
    const controller = new AbortController();
    getJson('/api/sessions/' + session.id + '/summary', controller.signal).then(setData).catch((problem) => {
      if (!controller.signal.aborted) setError(problem.message);
    });
    return () => controller.abort();
  }, [session.id, recording]);

  function jump(item) {
    dialog.current.close();
    open(session.id, { agent: item.agentId, at: item.time, warning: true });
  }

  return <dialog ref={dialog} className="dialog session-recap" aria-labelledby="recap-title" onClose={close}>
    <div className="dialog-inner">
      <div className="panel-heading"><span className="section-icon"><LayoutList size={17} /></span>
        <div><h2 id="recap-title">Tổng kết session</h2><p>{session.title || session.project}</p></div>
        <button type="button" className="icon-button close" aria-label="Đóng tổng kết" onClick={() => dialog.current.close()}><X size={16} /></button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Đang đọc transcript để tổng kết…</p>}
      {data && <>
        <p>{data.finished ? 'Hoàn tất · ' + date.format(data.completedAt) : 'Chưa có mốc hoàn tất trong transcript'} · {duration(data.duration)} · {data.agents} agent</p>
        <dl className="recap-tokens">{counters.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{number.format(data.usage[key])}</dd></div>)}</dl>
        {data.reply && <><h3>Phản hồi gần nhất</h3><p className="recap-reply">{data.reply}</p></>}
        <h3>File đã sửa ({data.fileCount})</h3>
        {data.files.length ? data.files.map((file) => <button key={file.path} type="button" className="workspace-row-target recap-row" onClick={() => jump(file)}>
          <span><strong>{file.path}</strong><small>{file.agentName} · {date.format(file.time)}</small></span><ArrowRight size={14} />
        </button>) : <p>Chưa ghi nhận lượt sửa file thành công.</p>}
        <h3>Lỗi ghi nhận ({data.errorCount})</h3>
        {data.errors.length ? data.errors.map((event) => <button key={event.id} type="button" className="workspace-row-target recap-row" onClick={() => jump(event)}>
          <span><strong>{event.title}</strong><small>{event.agentName} · {date.format(event.time)}</small><span>{event.detail}</span></span><ArrowRight size={14} />
        </button>) : <p>Chưa ghi nhận lỗi.</p>}
      </>}
    </div>
  </dialog>;
}
