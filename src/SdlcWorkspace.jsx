import WorkflowAutomation from './WorkflowAutomation.jsx';
import ProjectMemory, { MemoryProvider } from './ProjectMemory.jsx';
import ReleaseCenter from './ReleaseCenter.jsx';
import { PreflightDialog } from './Preflight.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { House, ArrowUpRight, BookMarked, BookOpen, Braces, ChevronRight, ClipboardList, Factory, FileText, Folder, FolderOpen,
  Layers3, LayoutDashboard, LayoutGrid, Rocket, RefreshCw, Search, Settings2, X, Zap } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { defaultStep, matchingStepIndex, workItemParts } from '../server/sdlc-model.mjs';
import SdlcFactory from './SdlcFactory.jsx';
import WorkItemCockpit from './WorkItemCockpit.jsx';
import SdlcFlow from './SdlcFlow.jsx';
import SdlcOverview from './SdlcOverview.jsx';
import SdlcRunHistory from './SdlcRunHistory.jsx';
import SdlcTestComparison from './SdlcTestComparison.jsx';
import { demoSdlc } from './sdlc-demo.js';
import './sdlc.css';
import { firstReview } from './start-model.js';
import SdlcStart, { Welcome } from './SdlcStart.jsx';
import './factory.css';
import './factory-studio.css';
import './cockpit.css';

const fallbackFlow = () => ({ name: 'Review work item', steps: [{ ...defaultStep }] });
const empty = { workspaces: [], flows: [], jobs: [], runs: [], active: '', otherSchedules: 0,
  overview: { active: [], issues: [], upcoming: [] } };
const icons = { spec: BookOpen, testcase: ClipboardList, data: Braces, plan: FileText, document: FileText, report: FileText, directory: FolderOpen };
const noteKinds = { spec: 'Spec', testcase: 'Testcase', data: 'Test data', plan: 'Kế hoạch', report: 'Báo cáo' };

// Keep loader identities stable for effects and isolate practice from desktop IPC.
function makeClient(api) {
  async function call(action, payload) {
    const result = await api(action, payload);
    if (result?.error) throw new Error(result.error);
    return result;
  }
  return {
    call,
    scanPreflight: (payload) => call('preflight', payload),
    loadStepHistory: (flowId, stepId) => call('stepHistory', { flowId, stepId }),
    loadTestReport: (item, report) => call('testReport', { item, report }),
    loadTestTraces: (selection) => call('testTraces', selection),
  };
}
const desktopClient = window.orbitSdlc && makeClient(window.orbitSdlc);
const previewClient = makeClient(demoSdlc);

function CheckoutDialog({ entry, close, save, busy, request, call, error }) {
  const panel = useRef(null);
  const [fields, setFields] = useState(() => ({ root: entry?.root || '', specs: entry?.specs || '.specify/specs',
    testData: entry?.testData || '.specify/tests/testdata', tfs: entry?.tfs || '' }));
  useEffect(() => { panel.current.showModal(); }, []);
  const change = (key, value) => setFields((previous) => ({ ...previous, [key]: value }));
  return <dialog className="dialog sdlc-checkout" ref={panel} aria-labelledby="sdlc-checkout-title" onClose={close}>
    <form className="dialog-inner" onSubmit={(event) => { event.preventDefault(); void save(fields); }}>
      <div className="sdlc-panel-heading"><span className="sdlc-panel-icon"><FolderOpen size={16} /></span><h2 id="sdlc-checkout-title">Kết nối checkout</h2>
        <button className="icon-button" aria-label="Đóng cài đặt checkout" type="button" onClick={() => panel.current.close()}><X size={16} /></button></div>
      <p>Chọn thư mục gốc chứa .specify. Hai đường dẫn bên dưới tính từ thư mục gốc.</p>
      <label>Thư mục checkout <span className="sdlc-path-field"><input required value={fields.root} placeholder="D:\\SourceCode\\MISA.TaskGov.AI" onChange={(event) => change('root', event.target.value)} />
        <button type="button" className="button secondary" onClick={() => request(async () => {
          const folder = await call('chooseFolder');
          if (folder) change('root', folder);
        })}>Duyệt…</button></span></label>
      <label>Thư mục spec<input required value={fields.specs} onChange={(event) => change('specs', event.target.value)} /></label>
      <label>Thư mục test data<input required value={fields.testData} onChange={(event) => change('testData', event.target.value)} /></label>
      <label>URL dự án TFS hoặc Azure DevOps <input type="url" value={fields.tfs} placeholder="https://tfs.example.org/Collection/Project" onChange={(event) => change('tfs', event.target.value)} /></label>
      <p>Orbit ghép module, bản phát hành và mã work item giữa hai thư mục. URL giúp mở work item trên TFS.</p>
      {error && <p role="alert" className="sdlc-feedback">{error}</p>}
      <button className="button primary" type="submit" disabled={busy}><Folder size={14} /> Lưu checkout</button>
    </form>
  </dialog>;
}

export function WorkTree({ items, chosen, setChosen }) {
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const lookup = new Map();
    for (const item of items) {
      if (![item.id, item.module, item.release, item.title].filter(Boolean).join(' ').toLowerCase().includes(query.trim().toLowerCase())) continue;
      if (!lookup.has(item.module)) lookup.set(item.module, new Map());
      const releases = lookup.get(item.module);
      if (!releases.has(item.release)) releases.set(item.release, []);
      releases.get(item.release).push(item);
    }
    return lookup;
  }, [items, query]);
  const current = items.find((item) => item.key === chosen);
  return <section className="panel sdlc-tree" aria-label="Danh sách work item">
    <div className="sdlc-panel-heading"><span className="sdlc-panel-icon"><Layers3 size={16} /></span><h2>Work items</h2><span className="sdlc-total">{items.length}</span></div>
    <label className="sdlc-search"><Search size={14} /><input type="search" aria-label="Tìm work item" value={query}
      placeholder="Tìm mã, module, release…" onChange={(event) => setQuery(event.target.value)} /></label>
    <div className="sdlc-tree-body">
      {!groups.size && <p className="sdlc-muted">{items.length ? 'Không có kết quả.' : 'Chưa tìm thấy work item trong thư mục spec.'}</p>}
      {[...groups].map(([module, releases]) => <details key={module} open={Boolean(query || current?.module === module)}>
        <summary><ChevronRight size={13} /><Folder size={14} /><span>{module}</span></summary>
        {[...releases].map(([release, records]) => <details className="sdlc-release" key={release} open={Boolean(query || (current?.module === module && current?.release === release))}>
          <summary><ChevronRight size={13} /><span>{release || 'Work item trực tiếp'}</span><small>{records.length}</small></summary>
          {records.map((item) => <button key={item.key} type="button" aria-pressed={chosen === item.key} onClick={() => setChosen(item.key)}>
            <strong>#{item.id}</strong>{item.title && <small>{item.title}</small>}
          </button>)}
        </details>)}
      </details>)}
    </div>
  </section>;
}

function ArtifactDisplay({ file, open }) {
  const result = file.results;
  return <div className="sdlc-file-view">
    <div className="sdlc-file-heading"><FileText size={15} /><strong>{file.name}</strong>{file.group && <small>{file.group}</small>}
      {open && <button type="button" className="sdlc-link-button" onClick={open}>Mở tệp <ArrowUpRight size={12} /></button>}</div>
    {result && <div className="sdlc-results">
      <div>{[['passed', 'Đạt'], ['failed', 'Lỗi'], ['flaky', 'Flaky'], ['skipped', 'Bỏ qua']].map(([key, label]) =>
        <div key={key} data-metric={key}><small>{label}</small><strong>{result.metrics[key] ?? '—'}</strong></div>)}</div>
      {result.failures.length > 0 && <ul>{result.failures.map((item, index) => <li key={index}>
        <strong>{item.name}</strong>{item.detail && <pre>{item.detail}</pre>}
      </li>)}</ul>}
      <details><summary>Xem JSON kết quả</summary><pre>{file.text}</pre></details>
    </div>}
    {!result && (file.name.endsWith('.md') ? <article className="sdlc-markdown"><Markdown remarkPlugins={[remarkGfm]}
      components={{ img: ({ alt }) => <span>{alt}</span>, a: ({ href, children }) => /^https?:/i.test(href || '') ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <span>{children}</span> }}>
      {file.text}</Markdown></article> : <pre>{file.text}</pre>)}
    {file.truncated && <p className="sdlc-muted">Đang hiển thị phần đầu của tệp.</p>}
  </div>;
}

export default function SdlcWorkspace(props) {
  const [practice, setPractice] = useState(() => Boolean(desktopClient && window.history.state?.factory?.practice));
  return <Workspace key={practice ? 'sample' : 'real'} {...props} practice={practice} setPractice={setPractice}/>;
}

function Workspace({ catalog, sample, openSession, limits, practice, setPractice }) {
  const demo = practice || !desktopClient;
  const { call, scanPreflight, loadStepHistory, loadTestReport, loadTestTraces } = demo ? previewClient : desktopClient;
  const [restore] = useState(() => window.history.state?.factory);
  const [starter] = useState(firstReview);
  const [initialRun, setInitialRun] = useState(() => restore?.run || new URLSearchParams(window.location.search).get('run'));
  const [state, setState] = useState(empty);
  const [items, setItems] = useState(null);
  const [chosen, setChosen] = useState(restore?.item || '');
  const [screen, setScreen] = useState(() => {
    if (practice && !restore) return 'start';
    const view = new URLSearchParams(window.location.search).get('view');
    return ['overview', 'checkout', 'cockpit', 'factory', 'release', 'memory', 'automation'].includes(view) ? view : demo && view === 'preflight' ? 'checkout' : 'start';
  });
  const start = screen === 'start';
  const releaseMemory = useRef({});
  const automation = screen === 'automation';
  const [eventFocus, focusEvent] = useState(null);
  const attention = (state.automationSummary || []).filter((r) => r.pending || r.errors);
  const latestItem = (start || automation) && state.automationSummary?.find((r) => r.workspace === state.active)?.latestItem;
  const pending = attention.find((r) => r.workspace === state.active)?.pending;
  const memory = screen === 'memory';
  const [designMemory, setDesignMemory] = useState(false);
  const release = screen === 'release';
  const cockpit = screen === 'cockpit';
  const factory = screen === 'factory';
  const [focus, setFocus] = useState(restore ? { type: 'run', id: restore.run, item: restore.item } : null);
  const [listing, setListing] = useState(null);
  const [artifact, setArtifact] = useState(null);
  const [tab, setTab] = useState('docs');
  const [compareItem, setCompareItem] = useState('');
  const [rightTab, setRightTab] = useState('flow');
  const [flow, setFlow] = useState(restore?.flow || null);
  const [agents, setAgents] = useState([]);
  const [skills, setSkills] = useState(null);
  const [check, setCheck] = useState(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [setup, setSetup] = useState('');
  const [refresh, setRefresh] = useState(0);
  const switching = useRef(false);
  const selection = useRef(0);
  const view = useRef(null);
  view.current = { chosen, tab, active: state.active, focus };
  const entry = state.workspaces.find((workspace) => workspace.id === state.active);
  const availableItem = items?.find((row) => row.key === chosen);
  const item = availableItem || (focus?.item === chosen ? workItemParts(chosen) : null);
  const effectiveFlow = flow || state.flows[0] || fallbackFlow();
  const saved = state.flows.find((row) => row.id === effectiveFlow.id);
  const dirty = !saved || (saved !== effectiveFlow && JSON.stringify(saved) !== JSON.stringify(effectiveFlow));
  // Picking the built-in example doesn't edit it. A customized copy is a normal unsaved draft.
  const edited = flow && flow !== starter && dirty;
  const queue = state.overview.active.filter((row) => row.workspace === state.active);
  const reportTarget = useRef('');
  const firstActive = state.runs.find((row) => row.id === initialRun)?.item ||
    (cockpit && queue.find((row) => row.status === 'running')?.item) || queue[0]?.item;
  const watching = (factory || cockpit || release) && queue.length > 0;

  useEffect(() => {
    let current = true;
    const poll = async () => {
      if (switching.current) return;
      const revision = selection.current;
      const accept = () => current && !switching.current && selection.current === revision;
      try {
        const next = await call('state', chosen);
        if (accept()) setState(next);
      } catch (failure) { if (accept()) setError(failure.message); }
      finally { if (accept()) setReady(true); }
    };
    void poll();
    const timer = setInterval(poll, watching ? 1000 : 2500);
    return () => { current = false; clearInterval(timer); };
  }, [chosen, watching]);
  useEffect(() => {
    if (!state.active || screen === 'overview') return;
    let current = true;
    void call('items').then((rows) => {
      if (!current) return;
      setItems(rows);
      setChosen((previous) => view.current.focus?.item === previous || rows.some(({ key }) => key === previous) ? previous : start ? '' :
        ((factory || cockpit) && rows.find(({ key }) => key === firstActive)?.key) || rows[0]?.key || '');
    }).catch((failure) => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [state.active, screen, refresh, latestItem]);
  useEffect(() => {
    if (!state.active || screen === 'overview' || automation || start) return;
    let current = true;
    void call('agents').then((rows) => { if (current) setAgents(rows); }).catch(() => { if (current) setAgents([]); });
    void call('skills').then((rows) => { if (current) setSkills(rows); }).catch(() => { if (current) setSkills([]); });
    return () => { current = false; };
  }, [state.active, screen, refresh]);
  useEffect(() => {
    const activeTab = view.current.tab;
    if (!availableItem || activeTab === 'runs' || screen !== 'checkout') return;
    let current = true;
    setListing(null);
    setArtifact(null);
    void call('artifacts', chosen).then((rows) => {
      if (!current) return;
      setListing(rows);
      if (view.current.tab !== activeTab) return;
      const first = activeTab === 'results' ? rows.reports.find((file) => file.path === reportTarget.current) ||
        rows.reports.find((file) => file.kind !== 'directory') :
        rows.documents.find((file) => file.kind === 'spec') || rows.documents[0];
      reportTarget.current = '';
      if (first) return call('read', { item: chosen, path: first.path }).then((file) => {
        if (current && view.current.tab === activeTab) setArtifact(file);
      });
    }).catch((failure) => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [state.active, availableItem?.key, screen, refresh]);

  async function request(action) {
    setError('');
    setMessage('');
    setBusy(true);
    try { return await action(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function openCheckout(action, payload, target = null) {
    switching.current = true;
    selection.current += 1;
    try {
      const next = await call(action, payload);
      if (target?.id && ['run', 'cockpit'].includes(target?.type) && !next.runs.some(({ id }) => id === target.id)) {
        throw new Error('Lần chạy này đã ra khỏi lịch sử được lưu.');
      }
      if (next.active !== state.active || action === 'configure') {
        setItems(null);
        setFlow(null);
        setAgents([]);
        setSkills(null);
        setRefresh((value) => value + 1);
      }
      setState(next);
      setChosen(target?.item || '');
      setInitialRun(null);
      setFocus(target);
      setListing(null);
      setArtifact(null);
      setTab(target?.type === 'run' ? 'runs' : 'docs');
      setRightTab(target?.type === 'schedule' ? 'schedule' : 'flow');
      if (target) setScreen(target.type === 'cockpit' ? 'cockpit' : 'checkout');
      else if (!state.active) setScreen('start');
      else if (screen === 'overview') setScreen('checkout');
    } finally { switching.current = false; }
  }
  const openActivity = (row, type) => request(() => openCheckout(row.workspace === state.active ? 'state' : 'select',
    row.workspace === state.active ? row.item : row.workspace, { item: row.item, id: row.id, type }));
  function showAutomation(id, event = 'pending') {
    if (id !== state.active && edited && !window.confirm('Bỏ thay đổi chưa lưu và chuyển checkout?')) return;
    void request(async () => {
      if (id !== state.active) await openCheckout('select', id);
      focusEvent(event);
      setScreen('automation');
    });
  }
  useEffect(() => {
    if (!ready || practice) return;
    const url = new URL(window.location.href);
    const target = url.searchParams.get('automation');
    if (target) {
      const event = url.searchParams.get('event');
      url.searchParams.delete('automation'); url.searchParams.delete('event');
      window.history.replaceState(window.history.state, '', url);
      showAutomation(target, event);
      return;
    }
    const review = url.searchParams.get('review');
    const blocked = url.searchParams.get('blocked');
    if (!review && !blocked) return;
    url.searchParams.delete('blocked');
    url.searchParams.delete('review');
    window.history.replaceState(window.history.state, '', url);
    if (blocked) {
      const row = state.overview.issues.find((entry) => entry.id === blocked);
      if (row) void openActivity(row, 'run');
      else setMessage('Lỗi Preflight này đã có kết quả mới hơn. Xem lịch sử chạy của work item.');
      return;
    }
    const row = state.overview.active.find((entry) => entry.id === review && entry.status === 'waiting');
    if (row) void openActivity(row, 'run');
    else setMessage('Lần chạy này không còn chờ duyệt.');
  }, [ready]);
  const changeItem = (id) => {
    if (chosen === id && !start) return cockpit ? undefined : selectTab('docs');
    setInitialRun(null);
    setChosen(id);
    setFocus(null);
    setListing(null);
    setArtifact(null);
    setTab('docs');
    setError('');
  };
  const visible = tab === 'results' ? listing?.reports || [] : listing?.documents || [];
  const compareKey = state.active + ':' + chosen;
  const comparing = tab === 'results' && compareItem === compareKey;
  const testReports = listing?.reports.filter((row) => row.kind === 'report' && /\.json$/i.test(row.name)) || [];
  const runList = state.runs.filter((run) => run.item === chosen);
  const refreshState = async () => setState(await call('state', view.current.chosen));
  async function saveStepInput(action, payload, field, message) {
    const { flow: saved, index } = await call(action, payload);
    const value = saved.steps[index][field];
    setFlow((draft) => {
      if (draft?.id !== saved.id) return draft;
      const target = matchingStepIndex(draft.steps, saved.steps, index);
      if (target < 0 || (draft.steps[target][field] ?? '') !== payload.expected) return draft;
      return { ...draft, steps: draft.steps.map((step, position) => position === target ? { ...step, [field]: value } : step) };
    });
    await refreshState();
    setMessage(message + ' ' + field + ' cho bước ' + saved.steps[index].name + '.');
  }
  async function saveFlow() {
    const saved = await call('save', effectiveFlow);
    setFlow(saved);
    await refreshState();
    return saved;
  }
  function selectTab(next) {
    setTab(next);
    if (next === 'runs' || !availableItem) return;
    void request(async () => {
      const latest = await call('artifacts', chosen);
      if (view.current.chosen !== chosen || view.current.tab !== next || view.current.active !== state.active) return;
      setListing(latest);
      const first = (next === 'results' ? latest.reports : latest.documents).find((file) => file.kind !== 'directory');
      const detail = first ? await call('read', { item: chosen, path: first.path }) : null;
      if (view.current.chosen === chosen && view.current.tab === next && view.current.active === state.active) setArtifact(detail);
    });
  }
  function showFile(file) {
    return request(async () => {
      if (file.kind === 'directory') await call('openFolder', { item: chosen, path: file.path });
      else {
        const detail = await call('read', { item: chosen, path: file.path });
        if (view.current.chosen === chosen && view.current.tab === tab && view.current.active === state.active) setArtifact(detail);
      }
    });
  }

  const history = { version: state.historyVersion, load: loadStepHistory,
    restore: ({ id, field }, expected) => request(() => saveStepInput('restoreStep', { changeId: id, expected }, field, 'Đã khôi phục')),
    openRun: ({ item, runId }) => openActivity({ workspace: state.active, item, id: runId }, 'run') };
  const save = () => request(async () => { await saveFlow(); setMessage('Đã lưu luồng.'); });
  function review(action) {
    return new Promise((resolve) => setCheck({ ...action, resolve }));
  }
  const draft = { workspace: state.active, item: chosen, flow: effectiveFlow };
  const run = async (edit, preview = false) => {
    const label = dirty ? (demo ? 'Lưu và chạy thử' : 'Lưu và chạy') : demo ? 'Chạy thử' : 'Chạy luồng';
    if (!await review({ payload: draft, edit, label: preview ? null : label,
      context: (dirty ? 'Bản nháp' : 'Luồng đã lưu') + (preview ? ' · Chỉ kiểm tra' : ' · Chạy thủ công'),
      note: preview ? 'Kiểm tra không lưu thay đổi và không chạy luồng. Chọn số bước để sửa điều kiện.' : undefined })) return;
    return request(async () => {
      const saved = dirty ? await saveFlow() : effectiveFlow;
      const { id } = await call('run', { workspace: state.active, item: chosen, flowId: saved.id });
      await refreshState();
      if (!factory) {
        setTab('runs');
        setMessage(demo ? 'Đang mô phỏng.' : 'Đã xếp hàng chạy cho #' + item.id + '.');
      }
      return id;
    });
  };
  async function retry(row, mode, edit) {
    const payload = { runId: row.id, mode, edit };
    if (!await review({ payload, label: 'Chạy lại',
      context: (mode === 'step' ? 'Từ bước lỗi' : 'Cả luồng') + (edit ? ' · Có chỉnh sửa tạm thời' : ''),
      note: 'Kiểm tra theo checkout và cấu hình của lần lỗi. Chỉnh sửa tạm thời chỉ áp dụng cho lần thử này.' })) return;
    await request(async () => {
      const { id } = await call('retry', payload);
      if (cockpit) pickRun(id);
      await refreshState();
      setMessage('Đã xếp hàng chạy lại #' + workItemParts(row.item).id + '.');
    });
  }
  async function schedule(schedule, edit) {
    if (!await review({ payload: { ...draft, schedule }, edit, label: dirty ? 'Lưu và đặt lịch' : 'Đặt lịch',
      context: new Date(schedule.at).toLocaleString('vi-VN') + ' · ' + (schedule.frequency === 'daily' ? 'Hằng ngày' : 'Một lần'),
      note: 'Lịch giữ cấu hình này. Mỗi lượt sẽ kiểm tra lại khi đến giờ, kể cả khi Orbit chạy trong khay.' })) return;
    await request(async () => {
      const saved = dirty ? await saveFlow() : effectiveFlow;
      await call('schedule', { workspace: state.active, item: chosen, flowId: saved.id, schedule });
      await refreshState(); setMessage('Đã đặt lịch cho #' + item.id + '.');
    });
  }
  const inspectJob = (jobId) => review({ payload: { jobId }, context: 'Cấu hình đã lưu trong lịch',
    note: 'Kiểm tra tại thời điểm hiện tại. Lịch và bản nháp của bạn được giữ nguyên.' });
  const decide = (input) => request(async () => {
    await call('decide', input);
    await refreshState();
    const fixing = state.runs.find((row) => row.id === input.runId)?.steps.at(-1)?.gate?.fixPending;
    setMessage(input.approved ? (fixing ? 'Đã duyệt một vòng sửa.' : 'Đã duyệt trạm.') : 'Đã từ chối. Orbit sẽ theo nhánh lỗi.');
  });
  const stop = (id) => request(async () => setState(await call('stop', id)));
  const switchScreen = (next) => {
    setMessage('');
    setError('');
    focusEvent(null);
    setDesignMemory(next === 'factory' && (memory || automation));
    setScreen(next);
  };

  const picked = focus?.type === 'run' || focus?.type === 'cockpit' ? focus.id : initialRun;
  function pickRun(id) {
    setInitialRun(null);
    setFocus({ type: 'run', id, item: chosen });
  }
  function navigateFromCockpit(target, id) {
    if (target === 'schedule') {
      setRightTab('schedule');
      setTab('docs');
      setFocus({ type: 'schedule', item: chosen, id });
    } else if (target === 'results') {
      setCompareItem('');
      setTab('results');
    } else {
      pickRun(id);
      setTab('runs');
    }
    switchScreen(target === 'factory' ? 'factory' : 'checkout');
    window.scrollTo(0, 0);
  }
  async function startSaved(saved, preview) {
    const payload = { workspace: state.active, item: chosen, flow: saved };
    const edit = (index) => {
      if (edited && !window.confirm('Bỏ bản nháp chưa lưu để sửa điều kiện của luồng đã lưu?')) return;
      setFlow(saved);
      setRightTab('flow');
      setFocus({ type: 'edit', index, item: chosen });
      setTab('docs');
      switchScreen('checkout');
    };
    if (!await review({ payload, edit, context: 'Luồng đã lưu · ' + saved.name,
      note: preview ? 'Kiểm tra môi trường hiện tại. Kết quả đã lưu của lần chạy cũ được giữ nguyên. Bấm số bước để sửa điều kiện.' : undefined,
      label: preview ? null : demo ? 'Chạy thử' : 'Chạy luồng' })) return false;
    return request(async () => {
      const { id } = await call('run', { workspace: state.active, item: chosen, flowId: saved.id });
      pickRun(id);
      await refreshState();
      return true;
    });
  }
  async function checkStart() {
    const id = await run((index) => {
      setRightTab('flow');
      setTab('docs');
      setFocus({ type: 'edit', index, item: chosen });
      switchScreen('checkout');
    });
    if (id) {
      pickRun(id);
      switchScreen('cockpit');
      window.scrollTo(0, 0);
    }
  }
  const refreshItems = () => { setError(''); setRefresh((value) => value + 1); };
  function exitPractice() {
    if (restore?.practice) {
      const url = new URL(window.location.href);
      url.searchParams.delete('run');
      url.searchParams.delete('view');
      window.history.replaceState(null, '', url);
    }
    setPractice(false);
  }
  const observer = { catalog: practice ? { ready: false, sessions: [] } : catalog, sample: demo ? sample : null, limits, open: (run, index, id, agent, end, phase) => {
    const url = new URL(window.location.href);
    url.searchParams.set('view', screen);
    url.searchParams.set('run', run.id);
    window.history.replaceState({ factory: { practice, run: run.id, item: run.item, index, flow, agent, screen, phase } }, '', url);
    openSession(id, { agent, at: end, warning: !end });
  } };

  return <div className="sdlc" aria-label="Luồng SDLC">
    <MemoryProvider key={state.active} workspace={state.active} api={call} version={state.memoryVersion}
      items={items} go={switchScreen} setMessage={setMessage} refresh={refresh}>
    <datalist id="orbit-sdlc-agents">{agents.map((agent) => <option key={agent} value={agent} />)}</datalist>
    <header className={start ? 'sdlc-header launch-header' : 'sdlc-header'}>
      {start ? <div><h1>Luồng SDLC</h1>{entry && <p title={entry.root}><FolderOpen size={14}/>{entry.root}</p>}</div> : <div><div className="sdlc-context"><Layers3 size={14} /> {screen !== 'overview' && entry ? entry.name : 'Workspace'} <ChevronRight size={13} /> Luồng SDLC</div>
        <h1>{automation ? 'Workflow Automation' : memory ? 'Project Memory' : release ? 'Release Command Center' : cockpit ? 'Work Item Cockpit' : factory ? 'SDLC Factory 2.0' : 'Luồng SDLC'}</h1>{!cockpit && <p>{automation ? 'Kích hoạt luồng Factory theo sự kiện và theo dõi từng lượt xử lý.' : memory ? 'Lưu kiến thức của checkout và chọn phiên bản dùng trong từng trạm Factory.' : release ? 'Kiểm tra điều kiện bàn giao và chạy luồng theo phiên bản trong checkout.' : factory ? 'Thiết kế dây chuyền cho dự án và theo dõi từng work item qua các trạm.' :
          'Tra cứu tài liệu, kiểm thử và lần chạy Claude Code theo work item.'}</p>}</div>}
      <div className="sdlc-header-controls">
        {demo && <span className="sdlc-demo">Dữ liệu mẫu</span>}
        {practice && <button className="button secondary" onClick={exitPractice}>Thoát bản mẫu</button>}
        {screen !== 'overview' && entry && state.workspaces.length > 1 && <select aria-label="Chọn checkout" value={state.active} disabled={busy} onChange={(event) => {
          if (edited && !window.confirm('Bỏ thay đổi chưa lưu và chuyển checkout?')) return;
          const id = event.target.value;
          void request(() => openCheckout('select', id));
        }}>{state.workspaces.map((row) => <option key={row.id} value={row.id} title={row.root}>{state.workspaces.some((other) => other.name === row.name && other.id !== row.id) ? row.root : row.name}</option>)}</select>}
        {screen !== 'overview' && entry && <button type="button" className="icon-button" title="Làm mới work items" aria-label="Làm mới work items" onClick={refreshItems}><RefreshCw size={16} /></button>}
        {!demo && screen !== 'overview' && entry && <button type="button" className="button secondary" disabled={busy} onClick={() => { setError(''); setSetup('edit'); }}><Settings2 size={15} /> Sửa đường dẫn</button>}
        {start && entry && <button className="button secondary" disabled={busy} onClick={() => switchScreen('overview')}><LayoutGrid size={15}/>Tổng quan checkout</button>}
        {!demo && entry && <button data-tour="checkout" type="button" className="button secondary" disabled={busy} onClick={() => { setError(''); setSetup('add'); }}><FolderOpen size={15} /> Chọn checkout</button>}
      </div>
    </header>
    {error && !setup && <p className="sdlc-feedback" role="alert">{error}</p>}
    {message && <p className="sdlc-feedback success" role="status">{message}</p>}
    {check && <PreflightDialog action={check} scan={scanPreflight} demo={demo}
      close={(confirmed = false) => { setCheck(null); check.resolve(confirmed); }} />}
    {setup && <CheckoutDialog call={call} error={error} entry={setup === 'edit' ? entry : null} close={() => { setSetup(''); setError(''); }} request={request} busy={busy}
      save={(fields) => {
        if (edited && !window.confirm('Bỏ thay đổi chưa lưu và lưu checkout?')) return;
        return request(async () => { await openCheckout('configure', fields); setSetup(''); });
      }} />}
    {entry ? <>
      {start ? <SdlcStart key={state.active} {...{ state, entry, items, chosen, demo, busy }}
        flow={effectiveFlow} starter={starter} draft={edited ? flow : null} loadingError={error}
        selectItem={(key) => { changeItem(key); setRightTab('flow'); }}
        selectFlow={(next) => {
          if (edited && flow !== next && !window.confirm('Bỏ thay đổi chưa lưu và chọn luồng này?')) return false;
          setFlow(next);
          return true;
        }}
        check={checkStart} open={openActivity} automation={(event) => showAutomation(state.active, event)}
        go={(next, design) => { switchScreen(next); if (design) setDesignMemory(true); window.scrollTo(0, 0); }}
        refresh={refreshItems} edit={() => { setError(''); setSetup('edit'); }}/> :
      <div className="sdlc-tabs sdlc-view-tabs" role="group" aria-label="Chế độ xem SDLC">
        <button type="button" disabled={busy} onClick={() => switchScreen('start')}><House size={15}/> Bắt đầu</button>
        <button type="button" aria-pressed={screen === 'overview'} disabled={busy} onClick={() => switchScreen('overview')}><LayoutGrid size={15} /> Tổng quan checkout</button>
        <button type="button" aria-pressed={screen === 'checkout'} disabled={busy} onClick={() => switchScreen('checkout')}><Folder size={15} /> Work items</button>
        <button type="button" aria-pressed={cockpit} disabled={busy} onClick={() => switchScreen('cockpit')}><LayoutDashboard size={15} /> Cockpit</button>
        <button type="button" aria-pressed={factory} disabled={busy} onClick={() => switchScreen('factory')}><Factory size={15} /> Factory</button>
        <button type="button" aria-pressed={release} disabled={busy} onClick={() => switchScreen('release')}><Rocket size={15} /> Release</button>
        <button type="button" aria-pressed={memory} disabled={busy} onClick={() => switchScreen('memory')}><BookMarked size={15} /> Memory</button>
        <button type="button" aria-pressed={automation} disabled={busy} onClick={() => switchScreen('automation')}><Zap size={15} /> Automation{pending ? ' · ' + pending : ''}</button>
      </div>}
      {screen === 'overview' && attention.length > 0 && <div className="wa-review-banner"><Zap size={16}/> Automation cần chú ý
        {attention.map((r) => <button key={r.workspace} className="button secondary" disabled={busy} onClick={() => showAutomation(r.workspace, r.pending ? 'pending' : null)}>
          {state.workspaces.find((w) => w.id === r.workspace)?.name} · {r.pending} chờ duyệt{r.errors ? ' · ' + r.errors + ' lỗi quét' : ''}<ChevronRight size={14}/></button>)}
      </div>}
      <div hidden={screen !== 'overview'}><SdlcOverview workspaces={state.workspaces} overview={state.overview}
        open={(row, type) => {
          if (row.workspace !== state.active && edited && !window.confirm('Bỏ thay đổi chưa lưu và chuyển checkout?')) return;
          void openActivity(row, type === 'run' ? 'cockpit' : type);
        }} busy={busy} retryOptions={(id) => call('retryOptions', id)} retry={retry} /></div>
    </> : ready ? <Welcome busy={busy} connect={() => { setError(''); setSetup('add'); }} tryDemo={() => setPractice(true)}/> :
      <p role="status" className="sdlc-muted">Đang mở hồ sơ SDLC…</p>}
    {entry && automation && items && <WorkflowAutomation key={state.active + (eventFocus || '')} {...{ state, items, review, demo, refresh }}
      focus={eventFocus} api={call} factory={() => switchScreen('factory')}
      open={(item,id) => openActivity({ workspace: state.active, item, id }, 'cockpit')} />}
    {entry && memory && items && <ProjectMemory state={state} items={items} design={() => switchScreen('factory')}
      openSource={(source) => request(() => openCheckout('state', source.item,
        { item: source.item, id: source.runId, index: source.index, type: 'cockpit' }))} />}
    {entry && release && items && <ReleaseCenter key={state.active} {...{ entry, items, state, demo, refresh, refreshState, stop }}
      memory={releaseMemory} api={call} factory={() => switchScreen('factory')}
      open={(row) => openActivity({ workspace: state.active, item: row.key, id: row.archived ? undefined : row.run?.id }, 'cockpit')} />}
    {entry && cockpit && (items && item ?
      <WorkItemCockpit key={state.active + ':' + chosen} item={{ ...item, key: chosen }} available={Boolean(availableItem)}
        {...{ items, picked, state, busy, demo, observer, restore: focus?.type === 'cockpit' && focus.index != null ? { run: focus.id, index: focus.index } : restore, refresh, changeItem, WorkTree, ArtifactDisplay,
          stop, decide, retry, inspectJob, startSaved }} api={call} pick={pickRun} go={navigateFromCockpit} /> :
      <p className="sdlc-muted">{items?.length === 0 ? 'Chưa có work item trong thư mục spec.' : 'Đang mở work item…'}</p>)}
    {entry && factory && (items && skills ? <SdlcFactory startDesign={designMemory} key={state.active} items={items} item={item}
      presets={state.presets || []} persist={async (action, payload) => {
        await call(action, payload);
        await refreshState();
      }}
      initialRun={picked} restore={restore} observer={observer} onPick={(id) => { setFocus(null); setInitialRun(id); }}
      canRun={Boolean(availableItem)} hasDraft={Boolean(flow)} changeItem={changeItem} runs={runList} queue={queue} flow={effectiveFlow} flows={state.flows}
      {...{ setFlow, skills, busy, demo, history, save, run, stop, decide, dirty }}
      openRun={(row) => openActivity(row, 'run')}
      report={(path) => {
        reportTarget.current = path;
        setCompareItem(''); setTab('results'); setScreen('checkout');
      }} /> : <p className="sdlc-muted">Đang mở xưởng…</p>)}
    {entry && screen === 'checkout' &&
      <div className="sdlc-grid">
        <WorkTree key={'tree:' + state.active} items={items || []} chosen={chosen} setChosen={changeItem} />
        <section className="panel sdlc-item" aria-label="Chi tiết work item">
          {item ? <>
            <header className="sdlc-item-top">
              <div className="sdlc-item-path"><Folder size={14} /> {item.module}{item.release && <><ChevronRight size={13} /> {item.release}</>}</div>
              <div><h2>#{item.id}</h2><button className="sdlc-link-button" onClick={() => switchScreen('cockpit')}><LayoutDashboard size={14} /> Mở Cockpit</button>{listing?.link && <a className="button secondary" href={listing.link} target="_blank" rel="noreferrer">Mở TFS <ArrowUpRight size={13} /></a>}</div>
              {item.title && <p>{item.title}</p>}
              <div className="sdlc-file-index">
                {['spec', 'testcase', 'data'].map((kind) => <span key={kind} data-available={listing?.documents.some((file) => file.kind === kind) || undefined}>{noteKinds[kind]}</span>)}
                {!demo && availableItem && <button className="sdlc-link-button" type="button" onClick={() => request(() => call('openFolder', { item: chosen }))}>Mở thư mục <ArrowUpRight size={12} /></button>}
              </div>
            </header>
            {items && !availableItem && <p className="sdlc-empty">Không còn thấy thư mục work item trong checkout này.</p>}
            <div className="sdlc-tabs" role="group" aria-label="Nội dung work item">
              <button type="button" aria-pressed={tab === 'docs'} disabled={Boolean(items && !availableItem)} onClick={() => selectTab('docs')}>Tài liệu <small>{listing?.documents.length ?? '—'}</small></button>
              <button type="button" aria-pressed={tab === 'results'} disabled={Boolean(items && !availableItem)} onClick={() => selectTab('results')}>Kết quả <small>{listing?.reports.length ?? '—'}</small></button>
              <button type="button" aria-pressed={tab === 'runs'} onClick={() => selectTab('runs')}>Lần chạy <small>{runList.length}</small></button>
            </div>
            {tab === 'runs' ? <SdlcRunHistory key={state.active + ':' + chosen} runs={runList} focusedRun={focus?.type === 'run' ? focus.id : null}
              flows={state.flows} draft={flow} busy={busy}
              watch={(id) => {
                setFocus({ type: 'run', id, item: chosen });
                switchScreen('factory');
                window.scrollTo(0, 0);
              }}
              save={(runId, field, expected) => request(() => saveStepInput('promoteRetry', { runId, field, expected }, field, 'Đã lưu'))}
              stop={stop} decide={decide}
              report={(path) => request(async () => {
                const rows = await call('artifacts', chosen);
                setListing(rows); setArtifact(await call('read', { item: chosen, path })); setCompareItem(''); setTab('results');
              })} /> : <>
              {tab === 'results' && availableItem && <div className="sdlc-tabs sdlc-run-filter" role="group" aria-label="Chế độ kết quả">
                <button type="button" aria-pressed={!comparing} onClick={() => setCompareItem('')}>Báo cáo</button>
                <button type="button" aria-pressed={comparing} onClick={() => setCompareItem(compareKey)}>So sánh testcase</button>
              </div>}
              {comparing ? (listing ? <SdlcTestComparison key={compareKey} item={chosen} reports={testReports} demo={demo}
                loadReport={loadTestReport} loadTraces={loadTestTraces}
                openTrace={(selection) => request(() => call('openTestTrace', selection))} /> :
                <p className="sdlc-empty">Đang đọc thư mục…</p>) : <>
              <div className="sdlc-files">{visible.map((file) => {
                const Icon = icons[file.kind] || FileText;
                return <button type="button" key={file.path} title={file.path} aria-pressed={artifact?.path === file.path} onClick={() => showFile(file)}>
                  <Icon size={15} /><span><strong>{file.name}</strong>{file.group && <small>{file.group}</small>}</span>
                </button>;
              })}</div>
              {!visible.length && (!items || availableItem) && <p className="sdlc-empty">{listing ? 'Chưa có tệp trong mục này.' : 'Đang đọc thư mục…'}</p>}
              {artifact && visible.some(({ path }) => path === artifact.path) && <ArtifactDisplay file={artifact}
                open={demo ? null : () => request(() => call('openFolder', { item: chosen, path: artifact.path }))} />}
              </>}
            </>}
          </> : <p className="sdlc-empty">Chọn một work item để xem tài liệu và lần chạy.</p>}
        </section>
        <SdlcFlow key={state.active} tab={rightTab} setTab={setRightTab} flow={effectiveFlow} setFlow={setFlow} flows={state.flows} skills={skills || []}
          initialStep={focus?.type === 'edit' ? focus.index : undefined}
          focusedJob={focus?.type === 'schedule' ? focus.id : null} busy={busy} item={availableItem} jobs={state.jobs} otherSchedules={state.otherSchedules}
          history={history} save={save} run={run}
          schedule={schedule} inspectJob={inspectJob}
          removeSchedule={(id) => request(async () => setState(await call('removeSchedule', id)))} />
      </div>}
    </MemoryProvider>
  </div>;
}
