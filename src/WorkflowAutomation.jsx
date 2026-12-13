import React, { useEffect, useState } from 'react';
import { AlarmClock, ArrowUpRight, CheckCircle2, ChevronRight, CircleAlert, FilePenLine, Filter, FlaskConical, FolderPlus,
  History, ListChecks, Pause, Pencil, Play, Plus, RefreshCw, Search, ShieldCheck, Trash2, Workflow, Zap } from 'lucide-react';
import { eventLabels, fileTrigger, matchesScope, normalizeRule, ruleDefaults, triggers } from '../server/automation-model.mjs';
import { Dialog } from './CockpitTests';
import './automation.css';

const symbols = { created: FolderPlus, spec: FilePenLine, tests: FlaskConical, completed: CheckCircle2 };
const scopeLabel = (rule) => (rule.module || 'Mọi module') + ' / ' + (rule.release || 'Mọi phiên bản');
const stamp = (at) => new Date(at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'medium' });
const hint = {
  created: 'Phát hiện thư mục work item mới trong checkout đã đồng bộ.',
  spec: 'Theo dõi nội dung spec.md của các work item đã biết. Lưu lại cùng nội dung sẽ không kích hoạt.',
  tests: 'Dùng kết quả Quality Gate sau khi luồng kết thúc, kể cả sau Auto Fix. Khi chọn mọi nguồn, Orbit đọc thêm results.json bên ngoài Factory.',
  completed: 'Chỉ kích hoạt khi luồng nguồn hoàn tất thành công. Mỗi chuỗi tối đa 5 luồng và không lặp lại luồng đã chạy.',
};
const unique = (values) => [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b, 'vi', { numeric: true }));
const modeName = (rule) => rule.mode === 'review' ? 'Duyệt trước' : 'Tự chạy';
function TriggerIcon({ type }) {
  const Icon = symbols[type];
  return <span className="wa-symbol" data-trigger={type}><Icon size={17}/></span>;
}

function RuleEditor({ original, items, flows, close, save, busy, error }) {
  const [draft, set] = useState(() => original || { ...ruleDefaults, flowId: flows[0]?.id });
  const patch = (change) => set((prev) => ({ ...prev, ...change }));
  const field = (key, numeric = false) => ({ value: draft[key], onChange: (e) =>
    patch({ [key]: numeric && e.target.value !== '' ? Number(e.target.value) : e.target.value }) });
  const [validation, warn] = useState('');
  const target = flows.find((f) => f.id === draft.flowId);
  const source = ['tests', 'completed'].includes(draft.trigger);
  const labels = (rows) => rows.map((f) => <option key={f.id} value={f.id}>{f.name}</option>);
  const options = (key) => unique(items.map((row) => row[key])).map((v) => <option key={v}>{v}</option>);
  const match = items.filter((i) => matchesScope(draft, i)).length;
  return <Dialog title={original?.id ? 'Sửa quy tắc' : 'Tạo quy tắc'} close={(e) => { e.preventDefault(); if (!busy) close(); }}>
    <form className="wa-form" onSubmit={(e) => {
      e.preventDefault(); warn('');
      try {
        const input = normalizeRule(draft, flows);
        save({ ...input, id: original?.id, revision: original?.revision });
      } catch (err) { warn(err.message); }
    }}>
      <label>Tên quy tắc<input required autoFocus maxLength={100} placeholder="Ví dụ · Rà soát khi thay đổi đặc tả" {...field('name')}/></label>
      <fieldset disabled={busy}><legend>Khi có sự kiện</legend>
        <div className="wa-triggers">{Object.entries(triggers).map(([key, name]) =>
          <button type="button" key={key} aria-pressed={key === draft.trigger} onClick={() => patch({ trigger:key, sourceId:'' })}>
            <TriggerIcon type={key} />{name}</button>)}</div>
        <p>{hint[draft.trigger]}</p>
        {source && <div className="wa-fields">
          <label>Luồng nguồn<select {...field('sourceId')} required={draft.trigger === 'completed'}>
            <option value="">{draft.trigger === 'tests' ? 'Mọi nguồn và báo cáo ngoài Factory' : 'Chọn luồng nguồn'}</option>
            {labels(flows)}</select></label>
          {draft.trigger === 'tests' && <label>Số ca lỗi tối thiểu<input type="number" min="1" max="10000" required {...field('minFailed', true)}/></label>}
        </div>}
      </fieldset>
      <div className="wa-fields">
        <label>Module<input list="wa-modules" maxLength={160} placeholder="Mọi module" {...field('module')}/>
          <datalist id="wa-modules">{options('module')}</datalist></label>
        <label>Phiên bản<input list="wa-releases" maxLength={160} placeholder="Mọi phiên bản" {...field('release')}/>
          <datalist id="wa-releases">{options('release')}</datalist></label>
      </div>
      <p>{match} work item hiện có trong phạm vi. Để trống để theo dõi tất cả. Khi bật, Orbit lấy dữ liệu hiện tại làm mốc và chỉ xử lý sự kiện mới.</p>
      <div className="wa-fields">
        <label>Luồng sẽ chạy<select required {...field('flowId')}>{labels(flows)}</select></label>
        <label>Chế độ<select {...field('mode')}><option value="review">Duyệt trước khi chạy</option><option value="auto">Tự chạy sau Preflight</option></select></label>
        <label>Nghỉ mỗi work item (phút)<input type="number" min="0" max="1440" required {...field('cooldown',true)}/></label>
        <label>Tối đa mỗi giờ (1–25)<input type="number" min="1" max="25" required {...field('hourly',true)}/></label>
      </div>
      <p>{target?.steps.map((s) => s.name).join(' → ')}</p>
      {draft.mode === 'auto' && <p className="wa-alert">Khi bật, Claude có thể sửa tệp và tiêu tốn token mà không chờ xác nhận từng lượt. Quality Gate vẫn áp dụng.</p>}
      <p>Quy tắc lưu bản sao luồng hiện tại ở trạng thái tạm dừng.{original?.id && ' Các yêu cầu chưa duyệt của bản trước sẽ hết hiệu lực.'}</p>
      {(validation || error) && <span role="alert">{validation || error}</span>}
      <footer className="wa-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>Hủy</button>
        <button className="button primary" disabled={busy}>Lưu quy tắc</button></footer>
    </form>
  </Dialog>;
}

function Snapshot({ rule }) {
  if (!rule) return null;
  return <details className="wa-snapshot"><summary><ChevronRight size={14}/>Xem luồng đã ghim · {stamp(rule.updated)}</summary>
      {rule.steps.map((s, i) => <div key={i}><strong>{i+1}. {s.name}</strong> {s.skill && '/' + s.skill} {s.autoFix && ' · Auto Fix'} {s.memory > 0 && ' · ' + s.memory + ' ghi chú'}<pre>{s.prompt}</pre></div>)}</details>;
}

function RuleDetail({ rule, items, setRule, edit, preview, busy, demo, simulate, pending, showPending }) {
  const [key, pick] = useState('');
  const matches = items.filter((i) => matchesScope(rule, i));
  const chosen = matches.find((i) => i.key === key) || matches[0];
  const type = rule.trigger;
  return <section className="panel wa-detail">
    <header className="wa-actions">
      <h2>{rule.name}</h2>
      <button className="icon-button" title="Sửa quy tắc" aria-label="Sửa quy tắc" onClick={edit} disabled={busy}><Pencil size={15}/></button>
      <button className="icon-button" title="Xóa quy tắc" aria-label="Xóa quy tắc" disabled={busy} onClick={() => setRule('delete')}><Trash2 size={15}/></button>
      <button className={'button ' + (rule.enabled ? 'secondary' : 'primary')} disabled={busy} onClick={() => setRule(rule.enabled ? 'pause' : 'enable')}>
        {rule.enabled ? <><Pause size={14}/>Tạm dừng</> : <><Play size={14}/>Bật quy tắc</>}</button>
    </header>
    {rule.error && <p className="wa-alert">{rule.error}</p>}
    {rule.changed && <p className="wa-alert">Luồng trong Factory đã thay đổi. Sửa và lưu lại quy tắc để dùng bản mới.</p>}
    <div className="wa-route">
      <div><TriggerIcon type={type}/><section><small>Khi</small><strong>{triggers[type]}</strong>
        <p>{rule.sourceName || (type === 'tests' ? 'Mọi nguồn' : 'Checkout cục bộ')}{type === 'tests' && ' · ≥ ' + rule.minFailed + ' ca lỗi'}</p></section></div>
      <div><span className="wa-symbol"><Filter size={16}/></span><section><small>Trong phạm vi</small>
        <strong>{scopeLabel(rule)}</strong><p>{matches.length} work item hiện có</p></section></div>
      <div><span className="wa-symbol"><Workflow size={17}/></span><section><small>Thực hiện</small>
        <strong>{rule.flowName}</strong><p>{modeName(rule)} · {rule.steps.length} trạm</p></section></div>
    </div>
    <div className="wa-limits"><span><ShieldCheck size={14}/>Preflight bắt buộc</span>
      <span><AlarmClock size={14}/>{rule.cooldown ? 'Nghỉ ' + rule.cooldown + ' phút / mục' : 'Không nghỉ'}</span><span>Tối đa {rule.hourly} lượt / giờ</span></div>
    <Snapshot rule={rule}/>
    <div className="wa-try">
      <strong>Kiểm tra với một work item</strong>
      <p>Giả định sự kiện xảy ra để xem Preflight. Không gửi prompt hay thêm lượt vào hàng đợi.</p>
      <div className="wa-actions">
        <select aria-label="Work item kiểm tra" value={chosen?.key || ''} disabled={!matches.length} onChange={(e) => pick(e.target.value)}>
          {!matches.length && <option value="">Chưa có work item phù hợp</option>}
          {matches.map((item) => <option key={item.key}>{item.key}</option>)}
        </select>
        <button className="button secondary" disabled={!chosen || busy} onClick={() => preview(chosen.key)}><ListChecks size={15}/>Kiểm tra thử</button>
        {demo && rule.enabled && <button className="button secondary" disabled={!chosen || busy} onClick={() => simulate(chosen.key)}>Tạo sự kiện mẫu</button>}
      </div>
    </div>
    {pending > 0 && <button className="wa-attention" onClick={showPending}><CircleAlert size={15}/>{pending} yêu cầu chờ bạn duyệt<ChevronRight size={15}/></button>}
    <p className="wa-last">{!rule.enabled ? 'Đã tạm dừng · Bật quy tắc để bắt đầu theo dõi.' : fileTrigger(rule) ?
      'Quét gần nhất · ' + stamp(rule.lastScan) + (rule.settling ? ' · Đang chờ ổn định ' + rule.settling + ' mục' : '') :
      'Đang theo dõi kết quả Factory.'}</p>
  </section>;
}

function Events({ initialRule, rows, rules, reviewOnly, busy, decide, open, focus }) {
  const [query, search] = useState('');
  const [filter, pick] = useState(initialRule);
  const [status, setStatus] = useState('');
  const visible = rows.filter((e) => (!filter || e.ruleId === filter) && (!status || status === e.status) &&
    [e.name, e.item, e.flowName, e.reason].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const names = new Map([...rows].reverse().map((e) => [e.ruleId, e.name]));
  if (filter && !names.has(filter)) names.set(filter, rules.find((r) => r.id === filter)?.name || 'Quy tắc đã xóa');
  return <section className="panel wa-log">
    <div className="wa-actions">
      <div className="sdlc-search"><Search size={15}/><input type="search" placeholder="Tìm work item, quy tắc, lý do…" aria-label="Tìm sự kiện" value={query} onChange={(e) => search(e.target.value)}/></div>
      <select aria-label="Lọc quy tắc" value={filter} onChange={(e) => pick(e.target.value)}><option value="">Mọi quy tắc</option>
        {[...names].map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select>
      {!reviewOnly && <select aria-label="Lọc trạng thái" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Mọi trạng thái</option>
        {Object.entries(eventLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select>}
    </div>
    {visible.map((e) => <article key={e.id} data-focus={e.id === focus}>
      <TriggerIcon type={e.trigger}/>
      <div><strong>{e.item}</strong><p>{e.name} → {e.flowName}</p><small>{e.detail}</small>
        {e.reason && <p className="wa-alert">{e.reason}</p>}
        {e.status === 'pending' && <Snapshot rule={rules.find((r) => r.id === e.ruleId && r.revision === e.revision)}/>}
        {e.sourceRun && !e.sourceAvailable && <p>Lần chạy nguồn đã ra khỏi lịch sử Cockpit.</p>}
        {e.sourceAvailable && <button className="sdlc-link-button" onClick={() => open(e.item, e.sourceRun)}>Lần chạy nguồn <ArrowUpRight size={13}/></button>}
      </div>
      <div><span className="wa-status" data-status={e.status}>{eventLabels[e.status]}</span><small>{stamp(e.at)}</small></div>
      <div className="wa-actions">
        {e.status === 'pending' && <>
          <button className="button secondary" disabled={busy} onClick={() => decide(e,false)}>Từ chối</button>
          <button className="button primary" disabled={busy || !rules.some((r) => r.id === e.ruleId && r.enabled)} onClick={() => decide(e,true)}>Xem và duyệt</button></>}
        {e.runId && !e.runAvailable && <small>Đã ra khỏi lịch sử Cockpit</small>}
        {e.runAvailable && <button className="button secondary" onClick={() => open(e.item, e.runId)}>Cockpit <ArrowUpRight size={13}/></button>}
      </div>
    </article>)}
    {!visible.length && <p className="wa-empty">{reviewOnly ? 'Không có yêu cầu chờ duyệt phù hợp.' : 'Chưa có sự kiện phù hợp.'}</p>}
  </section>;
}

export default function WorkflowAutomation({ state, items, api, review, open, demo, factory, focus, sample, refresh }) {
  const workspace = state.active;
  const [board, update] = useState(sample);
  const [tab, show] = useState(focus ? 'pending' : 'rules');
  const [selected, select] = useState('');
  const [editor, edit] = useState(null);
  const [busy, lock] = useState(false);
  const [error, fail] = useState('');
  const [message, tell] = useState('');
  const [version, reload] = useState(0);
  useEffect(() => {
    if (sample) return;
    let active = true;
    api('automationBoard', { workspace }).then((value) => { if (active) update(value); })
      .catch((err) => { if (active) fail(err.message); });
    return () => { active = false; };
  }, [api, workspace, sample, state.automationVersion, refresh, version]);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (!focus || focus === 'pending' || !board || opened) return;
    setOpened(true);
    const event = board.events.find((e) => e.id === focus);
    if (event?.status !== 'pending') show('log');
    if (!event) tell('Sự kiện này không còn trong nhật ký.');
  }, [focus, board, opened]);
  const { rules = [], events = [] } = board || {};
  const ordered = focus ? [...events].sort((a,b) => Number(b.id === focus) - Number(a.id === focus)) : events;
  const pending = ordered.filter((e) => e.status === 'pending');
  const current = rules.find((r) => r.id === selected) || rules[0];
  const ref = current && { id: current.id, revision: current.revision };
  const tabs = [['rules', 'Quy tắc', rules.length], ['pending', 'Chờ duyệt', pending.length], ['log','Nhật ký', events.length]];
  const [filterRule, setFilterRule] = useState('');
  function switchTab(value, id = '') { setFilterRule(id); show(value); tell(''); fail(''); }
  async function act(action, fields, text) {
    lock(true); fail(''); tell('');
    try {
      const result = await api(action, { ...fields, workspace });
      if (action === 'saveAutomation') { edit(null); select(result.id); show('rules'); }
      reload((v) => v + 1);
      tell(text);
    } catch (err) { fail(err.message); }
    finally { lock(false); }
  }
  function setRule(action) {
    const confirm = action === 'enable' ? 'Bật “' + current.name + '” cho ' + scopeLabel(current) + '? ' +
      (current.mode === 'auto' ? 'Claude có thể tự sửa tệp và sử dụng token, kể cả khi Orbit ở khay hệ thống.' : 'Orbit sẽ chờ bạn duyệt từng sự kiện.') :
      (action === 'delete' ? 'Xóa' : 'Tạm dừng') + ' “' + current.name + '”? Yêu cầu chờ duyệt sẽ hết hiệu lực. Các lượt đã xếp hàng vẫn tiếp tục.';
    if (window.confirm(confirm)) act('setAutomation', { ...ref, action }, { enable:'Đã bật quy tắc.', pause:'Đã tạm dừng.', delete:'Đã xóa quy tắc.' }[action]);
  }
  async function decide(event, approved) {
    if (approved) {
      if (!await review({ payload: { automation: { workspace, eventId: event.id } }, context: event.name + ' · ' + event.item,
        note: event.detail + ' · Luồng đã ghim có thể thay đổi tệp và sử dụng token.', label: 'Duyệt và xếp hàng' })) return;
    } else if (!window.confirm('Từ chối yêu cầu cho ' + event.item + '?')) return;
    await act('decideAutomation', { eventId: event.id, approved }, approved ? 'Đã xếp hàng. Xem kết quả trong Nhật ký.' : 'Đã từ chối yêu cầu.');
  }
  const enabled = rules.filter((r) => r.enabled).length;
  return <div className="wa">
    <div className="wa-toolbar wa-actions">
      <div className="sdlc-tabs" aria-label="Khu vực Automation" role="group">
        {tabs.map(([key,label,count]) => <button key={key} aria-pressed={tab === key} onClick={() => switchTab(key)}>{label}<b data-alert={key === 'pending' && count > 0}>{count}</b></button>)}
      </div>
      <button className="icon-button" aria-label="Quét sự kiện ngay" title="Quét sự kiện ngay" disabled={busy || !enabled}
        onClick={() => act('scanAutomation', {}, demo ? 'Dùng Tạo sự kiện mẫu để thử quy tắc.' : 'Đã quét. Thay đổi tệp cần ổn định qua hai lần quét.')}>
        <RefreshCw size={16}/></button>
      <button className="button primary" disabled={busy} onClick={() => { if (!state.flows.length) return factory(); fail(''); edit({}); }}>
        <Plus size={16}/>{state.flows.length ? 'Tạo quy tắc' : 'Tạo luồng trong Factory'}</button>
    </div>
    {error && !editor && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!board ? <p>Đang tải quy tắc…</p> : tab === 'rules' ? current ? <div className="wa-grid">
      <section className="panel wa-rules">
        <header><Zap size={15}/> Đang bật · {enabled}/{rules.length}</header>
        <div>{rules.map((r) => <button className="wa-rule" key={r.id} aria-pressed={r.id === current.id} onClick={() => { select(r.id); tell(''); fail(''); }}>
          <TriggerIcon type={r.trigger}/><span><strong>{r.name}</strong><small>{triggers[r.trigger]} · {modeName(r)}</small></span>
          <i data-on={r.enabled} data-error={!!r.error} aria-label={r.error ? 'Lỗi quét' : r.enabled ? 'Đang bật' : 'Đang tạm dừng'} /></button>)}</div>
      </section>
      <RuleDetail key={current.id} rule={current} {...{ items, busy, demo, setRule }} edit={() => { fail(''); edit(current); }}
        pending={pending.filter((e) => e.ruleId === current.id).length} showPending={() => switchTab('pending', current.id)}
        preview={(item) => review({ payload: { automation: { ...ref, workspace, item } }, context: 'Kiểm tra thử · ' + current.name,
          note: 'Không tạo lượt chạy hay ghi sự kiện.' })}
        simulate={(item) => act('simulateAutomation', { ...ref, item }, 'Đã tạo sự kiện mẫu. Xem Nhật ký để biết kết quả.')} />
    </div> : <div className="panel wa-empty"><Zap size={26}/><h2>Tự động hóa công việc lặp lại</h2>
      <p>{state.flows.length ? 'Tạo quy tắc đầu tiên từ một luồng đã lưu. Bạn có thể kiểm tra thử trước khi bật.' : 'Lưu một luồng trong Factory để bắt đầu.'}</p>
      <div className="wa-triggers">{Object.entries(triggers).map(([type,name]) => <button key={type} disabled={!state.flows.length} onClick={() => edit({ ...ruleDefaults, trigger:type, flowId:state.flows[0]?.id })}>
        <TriggerIcon type={type}/>{name}</button>)}</div></div> :
      <Events key={tab + filterRule} initialRule={filterRule} rows={tab === 'pending' ? pending : ordered} reviewOnly={tab === 'pending'} {...{ rules, busy, decide, open, focus }}/>}
    <small className="wa-foot"><History size={14}/>Theo dõi các checkout khi Orbit đang chạy, kể cả ở khay hệ thống. Tệp được quét mỗi 15 giây.</small>
    {editor && <RuleEditor original={editor.id || editor.trigger ? editor : null} items={items} flows={state.flows} {...{ busy, error }}
      close={() => { edit(null); fail(''); }} save={(fields) => act('saveAutomation', fields, 'Đã lưu ở trạng thái tạm dừng. Kiểm tra thử rồi bật quy tắc.')} />}
  </div>;
}
