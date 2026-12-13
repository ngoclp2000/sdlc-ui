import React, { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, Boxes, Clock3, Copy, Factory, FileText, Hammer, Play, Plus, Save, Square, Timer, Workflow } from 'lucide-react';
import { runLabels, variables, workItemParts } from '../server/sdlc-model.mjs';
import { FlowStep } from './SdlcFlow.jsx';
import FactoryLine from './FactoryLine.jsx';
import { inProgress, makeStation, moveStation, productionLine, specKitFlow, stations } from './factory-model.js';

const stamp = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium' });
const slash = (step) => step.skill ? '/' + step.skill.replace(/^\//, '') : 'Chỉ prompt';
const ordinal = (index) => String(index + 1).padStart(2, '0');

function Duration({ start, end, live }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!live || !start) return;
    const timer = setInterval(() => tick((count) => count + 1), 1000);
    return () => clearInterval(timer);
  }, [live, start]);
  if (!start || (!live && !end)) return null;
  const seconds = Math.max(0, Math.floor(((end || Date.now()) - start) / 1000));
  return <span className="factory-duration"><Timer size={14} />{Math.floor(seconds / 60)}p {seconds % 60}s</span>;
}

function Monitor({ run, item, busy, stop, report, history }) {
  const [pinned, pin] = useState(null);
  const { line, position, completed } = productionLine(run);
  const index = pinned ?? position;
  const { step, record, status, label } = line[index];
  const active = run.status === 'running';
  return <>
    <FactoryLine line={line} selected={index} select={(i) => pin(i === position ? null : i)} active={active}
      position={position} item={item} title={run.flow.name}
      follow={active && pinned != null ? () => pin(null) : null} />
    <div className="factory-columns">
      <section className="panel factory-detail" aria-label="Chi tiết trạm">
        <div className="factory-bar">
          <span className="factory-index">{ordinal(index)}</span><h2>{step.name}</h2>
          <Duration start={record?.start} end={record?.end || run.end} live={status === 'running'} />
          <span className="sdlc-run-status" data-status={status}>{label}</span>
        </div>
        <div className="station-body">
          <div className="factory-meta"><code>{slash(step)}</code>
            <span>{!index || (record?.history || step.history) !== 'keep' ? 'Session mới' : 'Giữ lịch sử'}</span>
            {step.output && <span><FileText size={13} />{step.output}</span>}
          </div>
          {record?.result ? <>
            <pre>{record.result}</pre>
            <details><summary>Prompt của trạm</summary><pre>{step.prompt}</pre></details>
          </> : <><h3>Prompt của trạm</h3><pre>{step.prompt}</pre></>}
          {record?.sessionId && <details><summary>Session Claude Code</summary><pre>{record.sessionId}</pre></details>}
          {record?.nextAction && <p>Bàn giao · {record.nextAction}</p>}
          {record?.reportFile && <button className="button secondary" type="button" onClick={() => report(record.reportFile)}>
            <FileText size={14} /> Xem báo cáo</button>}
        </div>
      </section>
      <section className="panel factory-progress">
        <div className="factory-bar"><Activity size={16} /><h2>{runLabels[run.status]}</h2>
          <Duration start={run.start} end={run.end} live={active} /></div>
        <div className="station-body">
          <p><strong>{completed} / {line.length}</strong> trạm hoàn tất</p>
          <div className="factory-meter">{line.map((row, i) => <i key={i} data-status={row.status} />)}</div>
          <p>{run.retry ? 'Chạy lại' : run.source === 'manual' ? 'Thủ công' : 'Theo lịch'} · {stamp.format(run.createdAt)}</p>
          {run.error && <pre role="alert">{run.error}</pre>}
          <div className="factory-actions">
            <button type="button" className="button secondary" disabled={busy} onClick={() => history(run)}>Lịch sử <ArrowUpRight size={14} /></button>
            {inProgress(run) && <button type="button" className="button secondary" disabled={busy} onClick={() => stop(run.id)}><Square size={12} /> Dừng</button>}
          </div>
        </div>
      </section>
    </div>
  </>;
}

function Designer({ flow, setFlow, skills, changeFlow, dirty, saved, history, busy }) {
  const [selected, select] = useState(0);
  const { steps } = flow;
  const index = Math.min(selected, steps.length - 1);
  const step = steps[index];
  const savedStep = saved?.steps.find((row) => row.id && row.id === step.id);
  const update = (steps, next) => { setFlow({ ...flow, steps }); select(next); };
  const move = (from, to) => update(moveStation(steps, from, to), to);
  const patch = (key, value) => update(steps.map((row, i) => i === index ? { ...row, [key]: value } : row), index);
  const earlyStop = steps.findIndex((row, i) => row.onSuccess === 'stop' && i < steps.length - 1);
  const create = (draft) => { if (changeFlow(draft)) select(0); };
  return <>
    <FactoryLine line={steps.map((step) => ({ step, label: slash(step) }))} selected={index} select={select}
      move={busy ? null : move} title={flow.name || 'Chưa đặt tên'} />
    <div className="factory-columns">
      <section className="panel factory-detail" aria-label="Thiết kế trạm">
        <div className="factory-bar"><span className="factory-index">{ordinal(index)}</span><h2>{step.name || 'Chưa đặt tên'}</h2>
          <small>{dirty ? 'Chưa lưu' : 'Đã lưu'}</small></div>
        <fieldset disabled={busy}>
          <FlowStep key={step.id || index} embedded open step={step} skills={skills} count={steps.length} index={index} patch={patch}
            history={savedStep && { ...history, flowId: flow.id, savedStep, busy }}
            move={(direction) => move(index, index + direction)}
            remove={() => update(steps.filter((_, i) => i !== index), Math.max(0, index - 1))} />
          <details className="sdlc-variables"><summary>Biến dùng trong prompt và báo cáo</summary>
            <div>{variables.map((key) => <code key={key}>{'{{' + key + '}}'}</code>)}</div>
          </details>
        </fieldset>
      </section>
      <section className="panel factory-tools">
        <div className="factory-bar"><Boxes size={16} /><h2>Thiết kế luồng</h2></div>
        <fieldset className="station-body" disabled={busy}>
          <label>Tên luồng<input maxLength={100} value={flow.name} onChange={(event) => setFlow({ ...flow, name: event.target.value })} /></label>
          <div className="factory-actions">
            <button className="button secondary" type="button" onClick={() => create(specKitFlow(skills))}><Workflow size={14} /> Tạo từ Spec Kit</button>
            <button className="button secondary" type="button" onClick={() => create({ name: (flow.name.slice(0, 89) + ' · Bản sao'),
              steps: steps.map(({ id, ...fields }) => fields) })}><Copy size={14} /> Nhân bản</button>
          </div>
          <h3>Thêm trạm · {steps.length}/25</h3>
          <div className="station-shelf">{Object.entries(stations).map(([type, [name]]) =>
            <button type="button" key={type} disabled={steps.length >= 25} onClick={() =>
              update([...steps, makeStation(type, skills, steps)], steps.length)}><Plus size={13} /> {name}</button>)}</div>
          <p>Trạm dùng prompt nếu chưa tìm thấy skill Spec Kit tương ứng. Bạn có thể tự nhập skill của dự án.</p>
          {earlyStop >= 0 && <button type="button" className="factory-warning" onClick={() => select(earlyStop)}>
            Trạm {earlyStop + 1} đang kết thúc luồng khi thành công. Xem hành động sau bước.</button>}
        </fieldset>
      </section>
    </div>
  </>;
}

export default function SdlcFactory({ items, item, changeItem, runs, queue, flow, setFlow, flows, skills,
  busy, demo, history, openRun, report, save, run, stop, dirty, hasDraft, initialRun, canRun }) {
  const [mode, setMode] = useState(null);
  const [picked, pick] = useState(initialRun);
  const current = runs.find((row) => row.id === picked) || runs.find((row) => row.status === 'running') || runs[0];
  const designing = mode === 'design' || !current;
  const saved = flows.find((row) => row.id === flow.id);
  const changeFlow = (draft) => {
    if (dirty && hasDraft && !window.confirm('Bỏ thay đổi chưa lưu trong luồng này?')) return false;
    setFlow(draft);
    return true;
  };
  function design() {
    if (designing) return;
    const linked = flows.find((row) => row.id === current?.flow.id);
    if (linked && !dirty) setFlow(linked);
    setMode('design');
  }
  function selectItem(key) {
    if (key === item?.key) return;
    pick('');
    if (mode !== 'design') setMode(null);
    changeItem(key);
  }
  return <div className="factory">
    {!items.length && <p className="sdlc-muted">Chưa có work item trong checkout. Bạn có thể thiết kế và lưu luồng trước.</p>}
    <div className="factory-controls">
      <div className="factory-switch">
        <button type="button" aria-pressed={!designing} disabled={!current || busy} onClick={() => setMode('monitor')}><Factory size={15} /> Theo dõi</button>
        <button type="button" aria-pressed={designing} disabled={busy} onClick={design}><Hammer size={15} /> Thiết kế</button>
      </div>
      <label>Work item<select aria-label="Work item" value={canRun ? item.key : ''} disabled={busy || !items.length} onChange={(event) => selectItem(event.target.value)}>
        {!canRun && <option value="" disabled>{item ? '#' + item.id + ' · Thiếu thư mục' : 'Chọn work item'}</option>}
        {items.map((row) => <option key={row.key} value={row.key}>#{row.id} · {row.module} {row.release} {row.title}</option>)}
      </select></label>
      {designing ? <>
        <label>Luồng của dự án<select aria-label="Luồng của dự án" disabled={busy} value={flow.id || ''} onChange={(event) => changeFlow(
          flows.find((row) => row.id === event.target.value) || { name: 'Luồng mới', steps: [makeStation('custom', skills)] })}>
          <option value="">{flow.id ? '＋ Luồng mới' : 'Bản nháp'}</option>
          {flows.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
        <div className="factory-actions">
          <button className="button secondary" type="button" disabled={busy || !dirty} onClick={save}><Save size={14} /> Lưu luồng</button>
          <button className="button primary" type="button" disabled={busy || !canRun} onClick={async () => {
            const id = await run();
            if (id) { pick(id); setMode('monitor'); }
          }}><Play size={14} /> {dirty ? 'Lưu và chạy' : demo ? 'Chạy thử' : 'Chạy luồng'}</button>
        </div>
      </> : <>
        <label>Lần chạy<select aria-label="Lần chạy" disabled={busy} value={current.id} onChange={(event) => pick(event.target.value)}>
          {runs.map((row) => <option key={row.id} value={row.id}>{runLabels[row.status]} · {stamp.format(row.createdAt)} · {row.flow.name}</option>)}
        </select></label>
        <button type="button" className="button primary" disabled={busy} onClick={() => {
          if (changeFlow(specKitFlow(skills))) setMode('design');
        }}><Plus size={14} /> Tạo từ Spec Kit</button>
      </>}
    </div>
    {designing ? <Designer key={flow.id || 'new'} {...{ flow, setFlow, skills, changeFlow, dirty, saved, history, busy }} /> :
      <Monitor key={current.id} {...{ run: current, item, busy, stop, report, history: openRun }} />}
    {!!queue.length && <div className="factory-queue"><Clock3 size={15} /> Trong xưởng
      {queue.map((row) => <button type="button" key={row.id} disabled={busy} aria-pressed={!designing && current.id === row.id}
        onClick={() => { selectItem(row.item); pick(row.id); setMode('monitor'); }}>
        {row.status === 'running' ? <Activity size={13} /> : <Clock3 size={13} />} #{workItemParts(row.item).id} · {runLabels[row.status]}</button>)}
    </div>}
  </div>;
}
