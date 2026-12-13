import { MemoryPicker } from './ProjectMemory';
import { PreflightButton, PreflightEditor, revealStep } from './Preflight.jsx';
import { GateEditor } from './QualityGate.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarClock, ChevronDown, ChevronRight, FileOutput, ListChecks, Play, Plus, Save, Trash2, Workflow } from 'lucide-react';
import { defaultStep, variables } from '../server/sdlc-model.mjs';
import { linkTo, resequence } from '../server/factory-routes.mjs';
import SdlcStepHistory from './SdlcStepHistory.jsx';

const localTime = (time, zone) => time ? new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', ...(zone && { timeZone: zone }),
}).format(time) : '—';

export function changeOrder(steps, from, to) {
  const next = resequence(steps, from, to);
  if (next.disconnected && !window.confirm('Thay đổi này làm một số liên kết không còn hợp lệ. Ngắt các liên kết đó và đặt thành Dừng?')) return null;
  return next.steps;
}

export function FlowStep({ step, index, steps, skills, patch, move, remove, open, toggle, history, embedded }) {
  const count = steps.length;
  const targets = steps.map((row, i) => i > index && <option key={i} value={linkTo(i)}>Tới {i + 1} · {row.name}</option>);
  const routes = <div className="sdlc-form-row flow-routes">
    <label>Khi thành công<select value={step.onSuccess} onChange={(event) => patch('onSuccess', event.target.value)}>
      <option value="next">Chạy bước sau</option><option value="stop">Kết thúc luồng</option>{targets}
    </select></label>
    <label>Khi lỗi<select value={step.onFailure} onChange={(event) => patch('onFailure', event.target.value)}>
      <option value="stop">Dừng luồng</option><option value="next">Chạy bước sau</option>{targets}
    </select></label>
  </div>;
  return <div className="sdlc-step" data-flow-step={index}>
    {!embedded && <div className="sdlc-step-heading">
      <button className="sdlc-step-toggle" type="button" aria-expanded={open} onClick={toggle}>
        <span className="sdlc-step-index">{index + 1}</span><span><strong>{step.name || 'Bước chưa đặt tên'}</strong>
          <small>{step.skill ? '/' + step.skill : 'Prompt'} · {index === 0 || step.history === 'new' ? 'Session mới' : 'Giữ lịch sử'}</small></span>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
    </div>}
    {open && <div className="sdlc-step-body">
      <div className="sdlc-form-row">
        <label>Tên bước<input value={step.name} maxLength={100} onChange={(event) => patch('name', event.target.value)} /></label>
        <label>Skill hoặc lệnh Claude<input list="orbit-sdlc-skills" value={step.skill} maxLength={120} placeholder="Ví dụ review-spec" onChange={(event) => patch('skill', event.target.value)} /></label>
      </div>
      <datalist id="orbit-sdlc-skills">{skills.map((skill) => <option key={skill} value={skill} />)}</datalist>
      {embedded && routes}
      <details data-tour="role" className="sdlc-hook" open={Boolean(step.role || step.agent) || undefined}>
        <summary>Agent và vai trò</summary>
        <label>Agent Claude Code<input list="orbit-sdlc-agents" value={step.agent || ''} maxLength={100} placeholder="Tên agent đã cài, ví dụ reviewer" onChange={(event) => patch('agent', event.target.value)} /></label>
        <small>Agent chính là tùy chọn. Claude và skill tự quyết định khi nào cần gọi thêm subagent.</small>
        <label>Vai trò và chỉ dẫn<textarea rows={3} value={step.role || ''} maxLength={8000} placeholder="Chỉ dẫn được thêm trước prompt của trạm" onChange={(event) => patch('role', event.target.value)} /></label>
      </details>
      <label>Prompt<textarea rows={4} value={step.prompt} maxLength={30000} onChange={(event) => patch('prompt', event.target.value)} /></label>
      <MemoryPicker step={step} patch={patch} />
      <label>Lịch sử khi vào bước<select value={index === 0 ? 'new' : step.history} disabled={index === 0} onChange={(event) => patch('history', event.target.value)}>
        <option value="new">Mở session mới</option><option value="keep">Giữ session của bước trước</option>
      </select></label>
      <details data-tour="output" className="sdlc-hook"><summary><FileOutput size={14} /> Báo cáo và hành động sau bước</summary>
        <label>Tên tệp đầu ra<input value={step.output} maxLength={120} placeholder="review.md" onChange={(event) => patch('output', event.target.value)} /></label>
        {step.output && <label>Mẫu nội dung<textarea rows={3} value={step.template} onChange={(event) => patch('template', event.target.value)} /></label>}
        {!embedded && routes}
        <label>Việc cần làm tiếp<textarea rows={2} value={step.handoff} placeholder="Ví dụ đối chiếu các testcase còn thiếu" onChange={(event) => patch('handoff', event.target.value)} /></label>
      </details>
      <PreflightEditor step={step} patch={patch} />
      <GateEditor gate={step.gate} change={(value) => patch('gate', value)} />
      {history && <SdlcStepHistory step={step} {...history} />}
      <div className="sdlc-step-actions">
        <button type="button" className="icon-button" aria-label="Di chuyển bước lên" disabled={index === 0} onClick={() => move(-1)}><ArrowUp size={14} /></button>
        <button type="button" className="icon-button" aria-label="Di chuyển bước xuống" disabled={index + 1 === count} onClick={() => move(1)}><ArrowDown size={14} /></button>
        <button type="button" className="icon-button" aria-label="Xóa bước" disabled={count === 1} onClick={remove}><Trash2 size={14} /></button>
      </div>
    </div>}
  </div>;
}

export default function SdlcFlow({ tab, setTab, flow, setFlow, flows, skills, busy, item, jobs, focusedJob, initialStep = -1, otherSchedules, save, run, schedule, inspectJob, removeSchedule, history }) {
  const [opened, setOpened] = useState(initialStep);
  useEffect(() => { if (initialStep >= 0) revealStep(initialStep); }, [initialStep]);
  const edit = (index) => { setOpened(index); revealStep(index); };
  useEffect(() => {
    if (!item || !run || window.orbitSdlc) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('view') !== 'preflight') return;
    url.searchParams.delete('view');
    window.history.replaceState(window.history.state, '', url);
    void run(edit, true);
  }, [item]);
  const [at, setAt] = useState('');
  const [frequency, setFrequency] = useState('once');
  const target = useRef(null);
  const found = Boolean(focusedJob && jobs.some(({ id }) => id === focusedJob));
  useEffect(() => {
    target.current?.focus({ preventScroll: true });
    target.current?.scrollIntoView({ block: 'nearest' });
  }, [focusedJob, found, tab]);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const update = (steps) => setFlow({ ...flow, steps });
  const savedSteps = new Map(flows.find(({ id }) => id === flow.id)?.steps.map((step) => [step.id, step]));
  function choose(id) {
    const selected = flows.find((row) => row.id === id);
    setFlow(selected ? structuredClone(selected) : { name: 'Luồng mới', steps: [{ ...defaultStep }] });
    setOpened(selected ? -1 : 0);
  }
  return <section className="panel sdlc-flow" aria-label="Cấu hình luồng chạy">
    <div className="sdlc-panel-heading"><span className="sdlc-panel-icon"><Workflow size={16} /></span><h2>Điều phối</h2></div>
    <div className="sdlc-tabs" role="group" aria-label="Điều phối">
      <button type="button" aria-pressed={tab === 'flow'} onClick={() => setTab('flow')}>Luồng chạy</button>
      <button type="button" aria-pressed={tab === 'schedule'} onClick={() => setTab('schedule')}>Lịch chạy {jobs.length > 0 && <small>{jobs.length}</small>}</button>
    </div>
    <div className="sdlc-flow-body">
      <label>Luồng<select aria-label="Chọn luồng" value={flow.id || ''} onChange={(event) => choose(event.target.value)}>
        <option value="">Luồng chưa lưu</option>
        {flows.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>
      {tab === 'flow' ? <>
        <div className="sdlc-form-row sdlc-name-row">
          <label>Tên luồng<input value={flow.name} maxLength={100} onChange={(event) => setFlow({ ...flow, name: event.target.value })} /></label>
          <button type="button" className="button secondary" onClick={() => choose('')}><Plus size={14} /> Luồng mới</button>
        </div>
        <div className="sdlc-steps">
          {flow.steps.map((step, index) => <FlowStep key={step.id || index} step={step} index={index} steps={flow.steps} skills={skills}
            history={savedSteps.has(step.id) ? { ...history, flowId: flow.id, savedStep: savedSteps.get(step.id), busy } : undefined}
            open={opened === index} toggle={() => setOpened(opened === index ? -1 : index)}
            patch={(key, value) => update(flow.steps.map((row, position) => position === index ? { ...row, [key]: value } : row))}
            move={(direction) => {
              const next = changeOrder(flow.steps, index, index + direction);
              if (next) { update(next); setOpened(index + direction); }
            }}
            remove={() => {
              const next = changeOrder(flow.steps, index, null);
              if (next) { update(next); setOpened(-1); }
            }} />)}
        </div>
        <button type="button" className="button secondary sdlc-add-step" disabled={flow.steps.length >= 25}
          onClick={() => { update([...flow.steps, { ...defaultStep, name: 'Bước ' + (flow.steps.length + 1), output: '' }]); setOpened(flow.steps.length); }}>
          <Plus size={14} /> Thêm bước
        </button>
        <details className="sdlc-variables"><summary>Biến dùng trong prompt và báo cáo</summary>
          <div>{variables.map((name) => <code key={name}>{'{{' + name + '}}'}</code>)}</div>
        </details>
        <div className="sdlc-primary-actions">
          <PreflightButton disabled={busy || !item} open={() => run(edit, true)} />
          <button type="button" className="button secondary" disabled={busy} onClick={save}><Save size={14} /> Lưu luồng</button>
          <button type="button" className="button primary" disabled={busy || !item} onClick={() => run(edit)}><Play size={14} /> Chạy luồng</button>
        </div>
      </> : <>
        <form className="sdlc-schedule-form" onSubmit={(event) => {
          event.preventDefault();
          const time = new Date(at).getTime();
          if (Number.isFinite(time)) schedule({ at: time, frequency, zone }, (index) => { setTab('flow'); edit(index); });
        }}>
          <label>Ngày và giờ chạy<input type="datetime-local" required value={at} onChange={(event) => setAt(event.target.value)} /></label>
          <label>Lặp lại<select value={frequency} onChange={(event) => setFrequency(event.target.value)}>
            <option value="once">Một lần</option><option value="daily">Hằng ngày</option>
          </select></label>
          <small>Múi giờ {zone}. Lịch lưu bản luồng hiện tại cho work item {item ? '#' + item.id : 'đang chọn'}.</small>
          <button className="button primary" type="submit" disabled={busy || !item}><CalendarClock size={14} /> Đặt lịch</button>
        </form>
        <div className="sdlc-jobs">
          <h3>Lịch của checkout</h3>
          {!jobs.length && <p>Chưa có lịch chạy.</p>}
          {jobs.map((job) => <div className="sdlc-job" key={job.id} data-focused={job.id === focusedJob || undefined}
            ref={job.id === focusedJob ? target : null} tabIndex={job.id === focusedJob ? -1 : undefined}>
            <CalendarClock size={15} /><span><strong>{job.flow.name}</strong><small>{job.item.replaceAll('/', ' / ')} · {job.frequency === 'daily' ? 'Hằng ngày' : 'Một lần'}</small>
              <small>{job.enabled ? localTime(job.nextAt, job.zone) + ' · ' + job.zone : 'Đã xếp hàng chạy'}</small></span>
            <button type="button" aria-label={'Kiểm tra lịch ' + job.flow.name} title="Preflight lịch đã lưu" className="icon-button"
              disabled={busy} onClick={() => inspectJob(job.id)}><ListChecks size={15} /></button>
            <button type="button" aria-label={'Xóa lịch ' + job.flow.name} className="icon-button" disabled={busy} onClick={() => removeSchedule(job.id)}><Trash2 size={14} /></button>
          </div>)}
          {otherSchedules > 0 && <p>{otherSchedules} lịch đang bật ở checkout khác.</p>}
        </div>
      </>}
    </div>
  </section>;
}
