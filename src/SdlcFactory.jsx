import { StationMemory } from './ProjectMemory';
import { PreflightButton, PreflightHistory, revealStep } from './Preflight.jsx';
import { GateResult } from './QualityGate.jsx';
import React, { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, BookMarked, Bot, Boxes, Clock3, Copy, Factory, FileText, Hammer, Layers, Network, Play, Plus, Save, Square, Timer, Workflow } from 'lucide-react';
import { runLabels, variables, workItemParts } from '../server/sdlc-model.mjs';
import { changeOrder, FlowStep } from './SdlcFlow.jsx';
import FactorySession, { useStationSession } from './FactorySession.jsx';
import FactoryLine from './FactoryLine.jsx';
import FactoryCanvas from './FactoryCanvas.jsx';
import FactoryLibrary from './FactoryLibrary.jsx';
import { appendAgent, inProgress, makeStation, phaseSessions, productionLine, specKitFlow, stations } from './factory-model.js';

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

function ViewSwitch({ graph, toggle }) {
  return <div className="factory-switch">
    <button type="button" aria-pressed={graph} onClick={() => toggle(true)}><Network size={14} /> Sơ đồ</button>
    <button type="button" aria-pressed={!graph} onClick={() => toggle(false)}><Factory size={14} /> Xưởng pixel</button>
  </div>;
}

function Monitor({ run, item, busy, stop, decide, report, history, library, observer, restore }) {
  const [graph, toggle] = useState(false);
  const monitor = useMonitor(run, observer, restore);
  const { line, completed, index, active } = monitor;
  const { step, record, status, label } = line[index];
  return <>
    <div className="factory-view"><ViewSwitch graph={graph} toggle={toggle} />{library}</div>
    <Production {...{ monitor, run, observer, item, graph }} />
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
          {record?.gate && <GateResult key={index} {...{ run, index, busy, decide, report }} />}
          {step.agent && <p>Agent · {step.agent}</p>}
          {step.role && <details><summary>Vai trò và chỉ dẫn</summary><pre>{step.role}</pre></details>}
          {record?.result ? <>
            <pre>{record.result}</pre>
            <details><summary>Prompt của trạm</summary><pre>{step.prompt}</pre></details>
          </> : <><h3>Prompt của trạm</h3><pre>{step.prompt}</pre></>}
          <StationMemory {...{ run, index, record }} />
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
          <p>{run.retry ? 'Chạy lại' : run.automation ? 'Automation · ' + run.automation.name : run.source === 'manual' ? 'Thủ công' : 'Theo lịch'} · {stamp.format(run.createdAt)}</p>
          <PreflightHistory report={record?.preflight || run.preflight} />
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

function Designer({ flow, setFlow, skills, changeFlow, dirty, saved, history, busy, selected, select, library, openLibrary }) {
  const [graph, toggle] = useState(true);
  const { steps } = flow;
  const index = Math.min(selected, steps.length - 1);
  const step = steps[index];
  const savedStep = saved?.steps.find((row) => row.id && row.id === step.id);
  const update = (steps, next) => { setFlow({ ...flow, steps }); select(next); };
  const move = (from, to) => {
    const next = changeOrder(steps, from, to);
    if (next) update(next, to ?? Math.max(0, from - 1));
  };
  const patch = (key, value) => update(steps.map((row, i) => i === index ? { ...row, [key]: value } : row), index);
  const line = steps.map((step) => ({ step, label: slash(step) }));
  const missing = [...new Set(steps.map((row) => row.skill).filter((skill) => skill && !skills.includes(skill.replace(/^\//, ''))))];
  const create = (draft) => { if (changeFlow(draft)) select(0); };
  return <>
    <div className="factory-view">
      <ViewSwitch graph={graph} toggle={toggle} />
      <div className="factory-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={() => openLibrary('agent')}><Bot size={15} /> Lưu agent</button>
        <button type="button" className="button secondary" disabled={busy} onClick={() => openLibrary('bundle')}><Layers size={15} /> Lưu bộ skill</button>
        {library}
      </div>
    </div>
    {!!missing.length && <p className="factory-warning">Chưa thấy trong danh sách skill của checkout · {missing.join(', ')}</p>}
    {graph ? <FactoryCanvas {...{ line, select, update, busy }} selected={index} title={flow.name || 'Chưa đặt tên'} /> :
      <FactoryLine line={line} selected={index} select={select} move={busy ? null : move} title={flow.name || 'Chưa đặt tên'} />}
    <div className="factory-columns">
      <section className="panel factory-detail" aria-label="Thiết kế trạm">
        <div className="factory-bar"><span className="factory-index">{ordinal(index)}</span><h2>{step.name || 'Chưa đặt tên'}</h2>
          <small>{dirty ? 'Chưa lưu' : 'Đã lưu'}</small></div>
        <fieldset disabled={busy}>
          <FlowStep key={step.id || index} embedded open step={step} skills={skills} steps={steps} index={index} patch={patch}
            history={savedStep && { ...history, flowId: flow.id, savedStep, busy }}
            move={(direction) => move(index, index + direction)}
            remove={() => move(index, null)} />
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
        </fieldset>
      </section>
    </div>
  </>;
}

export default function SdlcFactory({ items, item, changeItem, runs, queue, flow, setFlow, flows, skills,
  busy, demo, history, openRun, onPick, report, save, run, stop, decide, dirty, hasDraft, initialRun, canRun, presets, persist, observer, restore, initialStation = 0, startDesign }) {
  const [selected, select] = useState(initialStation);
  const edit = (index) => { select(index); revealStep(index); };
  const [modal, openLibrary] = useState(null);
  const index = Math.min(selected, flow.steps.length - 1);
  const library = <button type="button" className="button secondary open-library" disabled={busy}
    onClick={() => { design(); openLibrary('browse'); }}><BookMarked size={15} /> Thư viện</button>;
  const [mode, setMode] = useState(startDesign ? 'design' : null);
  const [picked, setPicked] = useState(initialRun);
  const pick = (id) => { setPicked(id); onPick?.(id); };
  const current = runs.find((row) => row.id === picked) || runs.find((row) => row.status === 'waiting') || runs.find((row) => row.status === 'running') || runs[0];
  const designing = mode === 'design' || !current;
  const saved = flows.find((row) => row.id === flow.id);
  const changeFlow = (draft) => {
    if (dirty && hasDraft && !window.confirm('Bỏ thay đổi chưa lưu trong luồng này?')) return false;
    select(0);
    setFlow(draft);
    return true;
  };
  function apply(row, command) {
    if (command === 'solo') {
      if (!changeFlow({ name: row.name, steps: appendAgent([], row) })) return;
    } else if (command === 'new') {
      if (!changeFlow({ name: row.name, steps: structuredClone(row.steps) })) return;
    } else if (command === 'append') {
      select(flow.steps.length);
      setFlow({ ...flow, steps: appendAgent(flow.steps, row) });
    } else {
      const { agent = '', role = '', skill, prompt } = row.steps[0];
      setFlow({ ...flow, steps: flow.steps.map((step, i) => i === index ? { ...step, agent, role, skill, prompt } : step) });
    }
    openLibrary(null);
    setMode('design');
  }
  function design() {
    if (designing) return;
    const linked = flows.find((row) => row.id === current?.flow.id);
    if (linked && !dirty) { setFlow(linked); select(0); }
    setMode('design');
  }
  function selectItem(key) {
    if (key === item?.key) return;
    pick('');
    if (mode !== 'design') setMode(null);
    changeItem(key);
  }
  return <div className="factory">
    {modal && <FactoryLibrary {...{ presets, flow, index, skills, persist, apply, demo }} initial={modal} close={() => openLibrary(null)} />}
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
          <PreflightButton disabled={busy || !canRun} open={() => run(edit, true)} />
          <button className="button secondary" type="button" disabled={busy || !dirty} onClick={save}><Save size={14} /> Lưu luồng</button>
          <button className="button primary" type="button" disabled={busy || !canRun} onClick={async () => {
            const id = await run(edit);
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
    {designing ? <Designer key={flow.id || 'new'} {...{ flow, setFlow, skills, changeFlow, dirty, saved, history, busy, selected, select, library, openLibrary }} /> :
      <Monitor key={current.id} {...{ run: current, item, busy, stop, decide, report, library, history: openRun, observer, restore }} />}
    {!!queue.length && <div className="factory-queue"><Clock3 size={15} /> Trong xưởng
      {queue.map((row) => <button type="button" key={row.id} disabled={busy} aria-pressed={!designing && current.id === row.id}
        onClick={() => { selectItem(row.item); pick(row.id); setMode('monitor'); }}>
        {row.status === 'running' ? <Activity size={13} /> : <Clock3 size={13} />} #{workItemParts(row.item).id} · {runLabels[row.status]}</button>)}
    </div>}
  </div>;
}

export function useMonitor(run, observer, restore) {
  const { line, position, completed } = productionLine(run);
  const [pinned, pin] = useState(restore?.run === run.id && restore.index !== position && line[restore.index] ? restore.index : null);
  const [selection, selectAgent] = useState(restore?.run === run.id ? { index: restore.index, id: restore.agent } : null);
  const index = pinned ?? position;
  const { record } = line[index];
  useEffect(() => { if (run.status === 'waiting') pin(null); }, [run.status, position]);
  const active = run.status === 'running';
  const [phase, selectPhase] = useState(restore?.run === run.id ? restore.phase : null);
  const sessions = phaseSessions(record);
  const choice = phase?.index === index && sessions[phase.key] ? phase.key : '';
  const entry = sessions[choice] || record;
  const session = useStationSession(observer, run, entry);
  const following = useStationSession(observer, run, active && (index !== position || choice !== '') ? line[position].record : null);
  const selected = selection?.index === index ? selection.id : 'claude';
  return { line, position, completed, index, active, pinned, pin, session, following, selected, selectAgent,
    sessions, entry, choice, selectPhase };
}

export function Production({ monitor, run, observer, item, graph }) {
  const { line, position, index, active, pinned, pin, session, following, selected, selectAgent } = monitor;
  const { step } = line[index];
  const { sessions, entry, choice, selectPhase } = monitor;
  return <>
    {graph ? <FactoryCanvas line={line} selected={index} title={run.flow.name} select={(i) => pin(i === position ? null : i)} /> :
    <FactoryLine line={line} selected={index} select={(i) => pin(i === position ? null : i)} active={active}
      session={session} following={following} selectedAgent={selected}
      position={position} item={item} title={run.flow.name}
      follow={active && pinned != null ? () => pin(null) : null} />}
    {graph && active && pinned != null && <button type="button" className="factory-follow" onClick={() => pin(null)}>Theo trạm đang chạy</button>}
    {sessions.length > 1 && <label className="fix-session">Session Auto Fix
      <select value={choice} onChange={(event) => {
        selectPhase({ index, key: event.target.value });
        selectAgent(null);
      }}>
        <option value="">Theo pha mới nhất</option>
        {sessions.map((row, key) => <option key={key} value={key}>{row.label}</option>)}
      </select>
    </label>}
    <FactorySession key={index + ':' + choice} session={session} entry={entry} station={step} limits={observer.limits}
      selected={selected} select={(id) => selectAgent({ index, id })}
      open={(id, agent, end) => observer.open(run, index, id, agent, end, { index, key: choice })} />
  </>;
}
