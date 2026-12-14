import { StationMemory } from './ProjectMemory';
import React, { useEffect, useState } from 'react';
import { ArrowUpRight, BookOpen, Braces, CalendarClock, ChevronDown, ChevronRight, ClipboardList, Clock3, Coins,
  Factory, FileText, FolderOpen, History, Layers, Play, ShieldCheck, Square, Users, XCircle } from 'lucide-react';
import { runLabels } from '../server/sdlc-model.mjs';
import { PreflightButton, PreflightHistory } from './Preflight';
import { GateResult } from './QualityGate';
import { RetryControls } from './SdlcOverview';
import { Production, useMonitor } from './SdlcFactory';
import { inProgress } from './factory-model';
import { cockpitRun, cockpitRuns, elapsed, runReports, runUsage } from './cockpit-model';
import CockpitTests, { Dialog, useResource } from './CockpitTests';

const stamp = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'medium' });
const count = new Intl.NumberFormat('vi-VN');
const source = (run) => run.retry ? 'Chạy lại' : run.automation ? 'Automation · ' + run.automation.name : run.source === 'manual' ? 'Thủ công' : 'Theo lịch';

function Metrics({ run, monitor }) {
  const [, tick] = useState(0);
  const { line, position, index, session, following, completed } = monitor;
  const live = position === index && monitor.choice === '' ? session : following;
  const usage = runUsage(run, live?.usage);
  const agents = session?.agents;
  useEffect(() => {
    if (!run.start || run.end) return;
    const timer = setInterval(() => tick((previous) => previous + 1), 1000);
    return () => clearInterval(timer);
  }, [run.start, run.end]);
  return <section className="panel cp-metrics" aria-label="Chỉ số lần chạy">
    <div><Layers /><div><small>Trạm hoàn tất</small><strong>{completed} / {line.length}</strong>
      <div className="factory-meter">{line.map((row, i) => <i key={i} data-status={row.status} />)}</div></div></div>
    <div><Users /><div><small>Agent · trạm {index + 1}</small><strong>{agents?.length ?? '—'}</strong>
      <small>{agents ? session.live ? agents.filter((row) => row.status === 'active').length + ' đang hoạt động' : 'Đã ghi nhận' : 'Chưa có dữ liệu'}</small></div></div>
    <div><Clock3 /><div><small>Thời gian chạy</small><strong>{elapsed(run, Date.now())}</strong>
      <small>{run.start ? 'Kể cả chờ duyệt' : run.end ? 'Chưa ghi nhận' : 'Chưa bắt đầu'}</small></div></div>
    <div title="Gồm đầu vào, đầu ra và cache. Loại trừ trạm dùng lại."><Coins /><div><small>Token lần chạy</small>
      <strong>{usage.tokens == null ? '—' : count.format(usage.tokens)}</strong>
      <small>{usage.missing ? 'Thiếu ' + usage.missing + ' trạm' : usage.live ? 'Tạm tính từ session' : usage.tokens == null ? 'Chưa ghi nhận' : 'Đã ghi nhận'}</small></div></div>
  </section>;
}

function Station({ run, monitor, busy, decide, viewFile }) {
  const { line, index } = monitor;
  const { step, record, status, label } = line[index];
  return <section className="panel cp-station">
    <header className="factory-bar"><span className="factory-index">{index + 1}</span>
      <h2>{step.name}</h2><span className="sdlc-run-status" data-status={status}>{label}</span></header>
    <div className="cp-content">
      <div className="factory-meta">
        <code>{step.skill ? '/' + step.skill.replace(/^\//, '') : 'Chỉ prompt'}</code>
        <span>{index && (record?.history || step.history) === 'keep' ? 'Giữ lịch sử' : 'Session mới'}</span>
        {step.agent && <span>{step.agent}</span>}
        {(record?.tokens ?? record?.gate?.tokens) != null && <span>{count.format(record.tokens ?? record.gate.tokens)} token</span>}
      </div>
      {record?.gate && <GateResult {...{ run, index, busy, decide, report: viewFile }} />}
      {record?.result && <pre>{record.result}</pre>}
      <StationMemory {...{ run, index, record }} />
      {record?.nextAction && <p>Bàn giao · {record.nextAction}</p>}
      <details><summary><ChevronRight size={14} /> Prompt và chỉ dẫn</summary>
        {step.role && <pre>{step.role}</pre>}<pre>{step.prompt}</pre></details>
      {record?.reportFile && <button className="sdlc-link-button" onClick={() => viewFile(record.reportFile)}>
        <FileText size={14} />{record.reportFile.split('/').at(-1)}</button>}
    </div>
  </section>;
}

function Checks({ run, monitor, scan }) {
  const index = monitor?.index;
  const record = run.steps[index];
  return <section className="panel cp-checks">
    <header className="factory-bar"><ShieldCheck size={16} /><h2>Preflight Check</h2>
      {scan && <button className="sdlc-link-button" onClick={scan}>Kiểm tra bản đã lưu</button>}</header>
    <div className="cp-content">
      {run.preflight && <div><small>Khi bắt đầu lần chạy</small><PreflightHistory report={run.preflight} /></div>}
      {record?.preflight && (!run.preflight?.blocked || record.preflight.at !== run.preflight.at) && <div>
        <small>Trạm {index + 1}{record.reused && ' · Dùng lại'}</small><PreflightHistory report={record.preflight} /></div>}
      {!run.preflight && !record?.preflight && <p>Chưa có kết quả Preflight được lưu.</p>}
    </div>
  </section>;
}

function Documents({ listing, run, viewFile, go, open, demo }) {
  const reports = runReports(listing.reports, run);
  const names = ['spec.md', 'plan.md', 'tasks.md', 'testcase.md'];
  const keyFiles = names.map((name) => listing.documents.find((file) => file.name.toLowerCase() === name) || { name, missing: true });
  const data = listing.documents.find((file) => file.kind === 'data');
  const others = listing.documents.filter((file) => !keyFiles.includes(file) && file !== data);
  const button = (file) => {
    const Icon = file.kind === 'data' ? Braces : file.kind === 'spec' ? BookOpen : file.kind === 'testcase' ? ClipboardList : FileText;
    return <button key={file.path || file.name} title={file.path} disabled={file.missing}
      onClick={() => viewFile(file.path)}><Icon size={15} /><span>{file.name}</span>
      {file.missing ? <small>Thiếu</small> : <ChevronRight size={13} />}</button>;
  };
  return <section className="panel cp-files">
    <header className="factory-bar"><FolderOpen size={16} /><h2>Tài liệu</h2>
      {!demo && window.orbitSdlc && <button className="sdlc-link-button" onClick={() => open()}>Mở thư mục</button>}</header>
    <div className="cp-content">
      {keyFiles.map(button)}
      {button(data || { name: 'Test data', missing: true })}
      {!!others.length && <details><summary><ChevronRight size={14} /> Tài liệu khác ({others.length})</summary>{others.map(button)}</details>}
      {!!reports.length && <><small>Báo cáo lần chạy</small>{reports.filter((file) => file.kind !== 'directory').map(button)}</>}
      <button className="sdlc-link-button" onClick={() => go('results')}>Tất cả báo cáo ({listing.reports.length}) <ArrowUpRight size={13} /></button>
    </div>
  </section>;
}

function HistoryPanel({ runs, run, pick, go, busy }) {
  return <section className="panel cp-history">
    <header className="factory-bar"><History size={16} /><h2>Lịch sử chạy · {runs.length}</h2>
      <button className="sdlc-link-button" disabled={busy} onClick={() => go('runs', run.id)}>Xem chi tiết <ArrowUpRight size={13} /></button></header>
    <div>{runs.map((row) => <button key={row.id} aria-pressed={run.id === row.id} disabled={busy} onClick={() => {
      pick(row.id); document.querySelector('.cp-heading')?.scrollIntoView({ block: 'start' });
    }}>
      <span><strong>{row.flow.name}</strong><small>{stamp.format(row.createdAt)} · {source(row)}{row.retry?.override && ' · Đã chỉnh sửa'}</small></span>
      <span className="sdlc-run-status" data-status={row.status}>{runLabels[row.status]}</span>
    </button>)}</div>
  </section>;
}

function SchedulePanel({ jobs, go, busy, inspectJob, available }) {
  return <section className="panel cp-jobs">
    <header className="factory-bar"><CalendarClock size={16} /><h2>Lịch chạy</h2>
      {available && <button className="sdlc-link-button" onClick={() => go('schedule')}>Quản lý</button>}</header>
    <div className="cp-content">
      {!jobs.length && <p>Chưa có lịch đang bật.</p>}
      {jobs.map((job) => <div key={job.id}><strong>{job.flowName}</strong>
        <p>{new Date(job.at).toLocaleString('vi-VN', { timeZone: job.zone || undefined })} {job.zone}</p>
        <div className="cp-links"><button className="sdlc-link-button" disabled={busy} onClick={() => inspectJob(job.id)}>Preflight</button>
          <button className="sdlc-link-button" onClick={() => go('schedule', job.id)}>Xem lịch</button></div></div>)}
    </div>
  </section>;
}

function Dashboard({ run, monitor, runs, item, state, listing, revision, api, demo, busy, observer, stop, retry, decide,
  pick, go, inspectJob, viewFile, open, available, launch, startSaved }) {
  const saved = state.flows.find((row) => row.id === run?.flow.id);
  const scan = saved && available ? () => startSaved(saved, true) : null;
  const issue = state.overview.issues.find((row) => row.id === run?.id);
  const jobs = state.overview.upcoming.filter((row) => row.item === item.key && row.workspace === state.active);
  const waiting = runs.find((row) => row.status === 'waiting' && row.id !== run?.id);
  return <>
    {waiting && <button className="button secondary" onClick={() => pick(waiting.id)}>Chờ duyệt · {waiting.flow.name} · {stamp.format(waiting.createdAt)}</button>}
    {run && <Metrics {...{ run, monitor }} />}
    <nav className="cp-jump" aria-label="Đi tới mục">
      {[['checks', 'Preflight', run], ['tests', 'Kiểm thử', listing.data], ['files', 'Tài liệu', listing.data], ['history', 'Lịch sử', run]].map(([id, title, show]) =>
        show && <button key={id} onClick={(event) => {
          const panel = event.currentTarget.closest('.cockpit').querySelector('.cp-' + id);
          panel?.scrollIntoView({ block: 'start' });
          panel?.querySelector('summary, button:not(:disabled), select')?.focus({ preventScroll: true });
        }}>{title}</button>)}
    </nav>
    <div className="cp-grid">
      <div className="cp-column">
        {run ? <>
          {(run.error || issue) && <section className="panel cp-issue">
            <p><XCircle size={16} />{run.error || issue.reason || run.steps.find((row) => row.status === 'failed')?.result || runLabels[run.status]}</p>
            {issue && <RetryControls row={issue} retryOptions={(id) => api('retryOptions', id)} {...{ retry, busy }} />}
          </section>}
          {run.preflight?.blocked && <Checks {...{ run, monitor, scan }} />}
          <Production {...{ run, item, monitor, observer }} />
          <Station key={monitor.index} {...{ run, monitor, busy, decide, viewFile }} />
          {!run.preflight?.blocked && <Checks {...{ run, monitor, scan }} />}
          <div className="cp-links"><button className="button secondary" disabled={busy} onClick={() => go('factory', run.id)}>
            <Factory size={14} /> Mở Factory</button>
            {inProgress(run) && <button className="button secondary" disabled={busy}
              onClick={() => { if (window.confirm('Dừng ' + run.flow.name + ' cho #' + item.id + '?')) stop(run.id); }}>
              <Square size={12} /> Dừng</button>}
          </div>
          <HistoryPanel {...{ run, runs, pick, go, busy }} />
        </> : <section className="panel cp-empty"><Factory size={28} /><h2>Chưa có lần chạy</h2>
          <p>Chọn một luồng và kiểm tra điều kiện trước khi bắt đầu.</p>{launch}</section>}
      </div>
      <div className="cp-column">
        {listing.data ? <>
          <CockpitTests key={monitor?.index} reports={listing.data.reports} item={item.key} index={monitor?.index}
            {...{ api, run, revision, demo, viewFile }} />
          <Documents listing={listing.data} {...{ run, viewFile, go, open, demo }} />
        </> : <p className="sdlc-muted">{listing.error || (available ? 'Đang đọc tài liệu…' : 'Không còn thấy thư mục work item trong checkout.')}</p>}
        <SchedulePanel {...{ jobs, go, busy, inspectJob, available }} />
      </div>
    </div>
  </>;
}

function WithRun(props) {
  const monitor = useMonitor(props.run, props.observer, props.restore);
  return <Dashboard {...props} monitor={monitor} />;
}

function FilePreview({ api, item, path, open, ArtifactDisplay, demo }) {
  const { data, error } = useResource(api, 'read', item, path);
  return data ? <ArtifactDisplay file={data} open={demo || !window.orbitSdlc ? null : () => open(path)} /> : <p>{error || 'Đang đọc tệp…'}</p>;
}

export default function WorkItemCockpit({ items, item, picked, changeItem, refresh, startSaved, WorkTree, ArtifactDisplay, ...props }) {
  const { state, api, busy, pick, go, available, demo } = props;
  const [modal, show] = useState(null);
  const [flowId, select] = useState('');
  const runs = cockpitRuns(state.runs, state.active, item.key);
  const run = cockpitRun(runs, picked);
  const flow = state.flows.find((row) => row.id === flowId) || state.flows[0];
  const revision = [refresh, ...runs.filter(inProgress).map((row) => [row.id, row.status, row.steps.length, row.steps.at(-1)?.end, row.steps.at(-1)?.gate?.reportFile]), runs[0]?.end].join('|');
  const listing = useResource(api, 'artifacts', available && item.key, null, revision);
  const close = () => show(null);
  const viewFile = (path) => show({ path, title: path.split('/').at(-1) });
  const open = (path) => api('openFolder', { item: item.key, path }).catch((failure) => show({ title: 'Không thể mở', error: failure.message }));
  const launch = available && <button className="button primary" disabled={busy} onClick={() => {
    select(run?.flow.id || state.flows[0]?.id); show({ title: 'Chạy mới · #' + item.id, start: true });
  }}><Play size={14} /> Chạy mới</button>;
  const Body = run ? WithRun : Dashboard;
  return <div className="cockpit">
    <header className="cp-heading">
      <button className="cp-item" disabled={busy} onClick={() => show({ title: 'Chọn work item', picker: true })}>
        <small>{[item.module, item.release].filter(Boolean).join(' / ')}</small>
        <span><b>#{item.id}</b> {item.title || listing.data?.title} <ChevronDown size={16} /></span>
      </button>
      {listing.data?.link && <a className="sdlc-link-button" href={listing.data.link} target="_blank" rel="noreferrer">TFS <ArrowUpRight size={13} /></a>}
      {run && <><span className="sdlc-run-status" data-status={run.status}>{runLabels[run.status]}</span>
        <select disabled={busy} aria-label="Lần chạy trong Cockpit" value={picked === run.id ? run.id : ''} onChange={(event) => pick(event.target.value)}>
          <option value="">Tự động · {stamp.format(run.createdAt)}</option>
          {runs.map((row) => <option key={row.id} value={row.id}>{stamp.format(row.createdAt)} · {row.flow.name} · {runLabels[row.status]}</option>)}
        </select>{launch}</>}
    </header>
    {picked && picked !== run?.id && <p role="status">Lần đã chọn không còn trong lịch sử của work item. {run && 'Đang theo dõi tự động.'}</p>}
    <Body key={run?.id} {...props} {...{ item, run, runs, listing, revision, viewFile, open, launch, startSaved }} />
    {modal && <Dialog title={modal.title} close={close}>
      {modal.error}
      {modal.picker && <WorkTree items={items} chosen={item.key} setChosen={(key) => { close(); changeItem(key); }} />}
      {modal.path && <FilePreview {...{ api, item: item.key, path: modal.path, open, ArtifactDisplay, demo }} />}
      {modal.start && (flow ? <>
        <label>Luồng đã lưu<select aria-label="Luồng đã lưu" value={flow.id} onChange={(event) => select(event.target.value)}>
          {state.flows.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <ol>{flow.steps.map((step, i) => <li key={i}>{step.name}{step.skill && ' · ' + step.skill}</li>)}</ol>
        <p>Lần chạy mới dùng cấu hình đã lưu. Bản nháp trong Factory được giữ nguyên.</p>
        <div className="cp-links"><PreflightButton open={() => startSaved(flow, true)} />
          <button className="button primary" disabled={busy} onClick={async () => { if (await startSaved(flow)) close(); }}>Kiểm tra và chạy</button></div>
      </> : <button className="button secondary" onClick={() => go('factory')}>Tạo luồng trong Factory</button>)}
    </Dialog>}
  </div>;
}
