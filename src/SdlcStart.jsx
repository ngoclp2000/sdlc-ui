import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, ArrowUpRight, BookMarked, BookOpen, CalendarClock, Check, CheckCheck,
  ChevronRight, CircleAlert, Download, FileText, FolderOpen, GitBranch, LayoutDashboard, ListChecks, Pencil,
  Rocket, Search, ShieldCheck, Workflow, Zap, Plus } from 'lucide-react';
import { runLabels } from '../server/sdlc-model.mjs';
import { activityFor, promptPreview, quickFlow, searchItems } from './start-model';
import WorkshopScene from './WorkshopScene';
import './sdlc-start.css';

const destinations = [
  ['checkout', 'Work items', 'Đọc spec, testcase và đặt lịch', FileText],
  ['factory', 'Factory', 'Thiết kế các bước và chọn skill', GitBranch],
  ['cockpit', 'Cockpit', 'Theo dõi agent và kết quả chạy', LayoutDashboard],
  ['automation', 'Automation', 'Tự chạy khi có thay đổi', Zap],
  ['memory', 'Memory', 'Lưu kiến thức của dự án', BookMarked],
  ['release', 'Release', 'Kiểm tra trước khi bàn giao', Rocket],
];

export function Welcome({ connect, busy, web }) {
  return <section className="sdlc-start launch-welcome" aria-label="Kết nối dự án">
    <div className="launch-intro">
      <div className="launch-feature"><WorkshopScene/></div>
      {connect ? <div>
        <h2>{web ? 'Xem tài liệu dự án' : 'Kết nối dự án đầu tiên'}</h2>
        <p>{web ? 'Mở checkout trên máy chạy Orbit để đọc spec, testcase và so sánh kết quả kiểm thử.' :
          'Chọn work item, đặt yêu cầu cho Claude rồi kiểm tra trước khi chạy. Bắt đầu bằng thư mục dự án trên máy.'}</p>
        <div className="launch-buttons">
          <button className="button primary" disabled={busy} data-tour="checkout" onClick={connect}><FolderOpen size={16}/>Chọn checkout</button>
        </div>
        <small>{web ? 'Web chỉ đọc. Dùng Orbit Desktop để chạy luồng.' : 'Kết nối chỉ quét danh sách, chưa gọi Claude Code.'}</small>
      </div> : <div>
        <h2>Mở dự án trong Orbit Desktop</h2>
        <p>Bản xem trước không đọc tệp trên máy. Dùng <code>npm run dev</code> trên máy có dự án để xem tài liệu, hoặc mở Orbit Desktop để chạy luồng.</p>
        <div className="launch-buttons">
          <a className="button primary" href="https://github.com/ngoclp2000/sdlc-ui/releases/latest" target="_blank" rel="noreferrer"><Download size={16}/>Tải Orbit Desktop</a>
        </div>
        <small>Windows · macOS · Linux</small>
      </div>}
    </div>
    <div className="launch-example">
      <h3>Nên chọn thư mục nào?</h3>
      <p>Chọn thư mục gốc của dự án đã tải về máy, nơi chứa <code>.specify</code>.</p>
      <div className="launch-tree">
        <strong><FolderOpen size={16}/> Thư mục dự án <small>Chọn ở đây</small></strong>
        <code>└─ .specify</code><code>   ├─ specs</code><code>   │  └─ module / phiên bản / mã số</code><code>   └─ tests / testdata</code>
      </div>
      <p>Bạn có thể đổi đường dẫn spec và test data khi kết nối.</p>
    </div>
  </section>;
}

export function NoItems({ entry, refresh, edit, busy }) {
  return <div className="launch-blank">
    <FolderOpen size={22}/><h3>Chưa tìm thấy work item</h3>
    <p>Orbit đang tìm trong <code>{entry.specs}</code>. Mỗi work item cần một thư mục có tên là mã số.</p>
    <code>{entry.specs}/&lt;module&gt;/&lt;phiên bản&gt;/&lt;mã work item&gt;/spec.md</code>
    <p>Đồng bộ checkout về máy, sau đó quét lại hoặc chọn đường dẫn khác.</p>
    <div className="launch-buttons"><button className="button primary" disabled={busy} onClick={refresh}>Quét lại</button>
      <button className="button secondary" disabled={busy} onClick={edit}>Đổi thư mục spec</button></div>
  </div>;
}

function ActivityList({ activity, open, automation, busy }) {
  const { actions, running, upcoming } = activity;
  const [all, expand] = useState(false);
  const rows = [...actions, ...running, ...upcoming];
  return <section className="panel launch-activity">
    <WorkshopScene/>
    <header><h2>Hoạt động dự án</h2>{!!actions.length && <span>{actions.length} cần xử lý</span>}</header>
    {!actions.length && <p className="launch-clear"><CheckCheck size={16}/>Không có lỗi hay yêu cầu chờ duyệt.</p>}
    <div className="launch-feed">{(all ? rows : rows.slice(0,4)).map((row) => {
      const key = row.status || 'schedule';
      const [Icon, title] = {
        pending:[Zap, row.count + ' yêu cầu Automation'], scan:[CircleAlert, row.count + ' lỗi quét Automation'],
        waiting:[ShieldCheck,'Duyệt trạm'], running:[Activity,'Đang chạy'], queued:[Activity,'Đang xếp hàng'],
        schedule:[CalendarClock,'Lịch chạy'], failed:[CircleAlert,'Xem lỗi'], interrupted:[CircleAlert,'Gián đoạn'],
      }[key];
      const automated = key === 'pending' || key === 'scan';
      return <button key={row.id} data-type={key} disabled={busy} onClick={() => automated ?
        automation(key === 'pending' ? 'pending' : null) : open(row, key === 'schedule' ? 'schedule' : 'cockpit')}>
        <Icon size={16}/><span><strong>{title}{row.item && ' · #' + row.item.split('/').at(-1)}</strong>
          <small title={row.reason || row.item}>{row.item && row.item.split('/').slice(0,-1).join(' / ') + ' · '}{automated ? (key === 'scan' ? 'Kiểm tra quy tắc' : 'Xem và duyệt trước khi chạy') :
            key === 'schedule' ? new Date(row.at).toLocaleString('vi-VN', {dateStyle:'short',timeStyle:'short'}) + ' · ' + row.flowName :
            row.step || row.flowName}</small></span><ChevronRight size={15}/>
      </button>;
    })}</div>
    {rows.length > 4 && <button className="launch-link launch-more" aria-expanded={all} onClick={() => expand(!all)}>
      {all ? 'Thu gọn' : 'Xem thêm ' + (rows.length - 4) + ' mục'}</button>}
    {!rows.length && <p className="launch-hint">Sau khi bạn chạy, tiến độ và yêu cầu duyệt của dự án sẽ hiện ở đây.</p>}
  </section>;
}

const steps = ['Work item', 'Luồng chạy', 'Kiểm tra'];
function Progress({ stage, move, busy }) {
  return <ol className="launch-progress" aria-label="Các bước bắt đầu">
    {steps.map((name, i) => <li key={name} aria-current={stage === i ? 'step' : undefined} data-past={stage > i}>
      <button type="button" disabled={i >= stage || busy} onClick={() => move(i)}>
        <span>{stage > i ? <Check size={14}/> : i + 1}</span>{name}
      </button>
    </li>)}
  </ol>;
}

export function ItemList({ items, activity, select, open, busy, query, search, chosen, filter, setFilter, clearChoice }) {
  const [limit, more] = useState(40);
  const modules = useMemo(() => [...new Set(items.map((row) => row.module))], [items]);

  const group = modules.includes(filter.group) ? filter.group : '';
  const scoped = useMemo(() => group ? items.filter((row) => row.module === group) : items, [items, group]);
  const versions = useMemo(() => [...new Set(scoped.map((row) => row.release))], [scoped]);
  const version = versions.includes(filter.version) ? filter.version : null;
  const matches = useMemo(() => searchItems(version == null ? scoped : scoped.filter((row) => row.release === version),
    query, activity?.occupied), [scoped, version, query, activity]);
  useEffect(() => {
    if (chosen && !matches.some((row) => row.key === chosen)) clearChoice('');
  }, [chosen, matches, clearChoice]);
  return <>
    <label className="launch-search"><Search size={16}/><input type="search" aria-label="Tìm work item"
      value={query} onChange={(e) => { search(e.target.value); more(40); }} placeholder="Tìm mã, module hoặc phiên bản…"/>
      <small aria-live="polite">{matches.length} mục</small></label>
    {(modules.length > 1 || versions.length > 1) && <div className="item-filters">
      {modules.length > 1 && <select aria-label="Lọc module" value={group}
        onChange={(e) => { setFilter({ group:e.target.value }); more(40); }}>
        <option value="">Tất cả module</option>{modules.map((name) => <option key={name}>{name}</option>)}
      </select>}
      {versions.length > 1 && <select aria-label="Lọc phiên bản" value={version == null ? '' : versions.indexOf(version)}
        onChange={(e) => { setFilter({ group, version:versions[e.target.value] }); more(40); }}>
        <option value="">Tất cả phiên bản</option>{versions.map((name,i) => <option key={name} value={i}>{name || 'Không có phiên bản'}</option>)}
      </select>}
    </div>}
    <div className="launch-list" key={JSON.stringify([query,group,version])}>
      {matches.slice(0,limit).map((item) => {
        const active = activity?.occupied.get(item.key);
        return <button className="launch-row" aria-current={chosen === item.key || undefined} key={item.key} disabled={busy} onClick={() => active ? open(active, 'cockpit') : select(item)}>
          <FileText size={16}/><span><strong>#{item.id}{item.title && ' · ' + item.title}</strong>
            <small>{[item.module,item.release].filter(Boolean).join(' / ')}</small></span>
          {active && <em data-state={active.status}>{runLabels[active.status]} · Cockpit</em>}
          {active ? <ArrowUpRight size={15}/> : chosen != null ? <ChevronRight size={15}/> : <b>Chọn <ArrowRight size={14}/></b>}
        </button>;
      })}
      {!matches.length && <p className="launch-hint">Không tìm thấy công việc khớp. <button className="launch-link" onClick={() => { search(''); setFilter({}); }}>Xóa bộ lọc</button></p>}
      {matches.length > limit && <button className="launch-link launch-more" onClick={() => more(limit+40)}>Xem thêm work item</button>}
    </div>
  </>;
}

function FlowList({ flows, pick, design, busy, draft, starter, create }) {
  const options = [...(draft ? [draft] : []),...flows];
  if (!options.some((flow) => flow.name === starter.name)) options.splice(draft ? 1 : 0, 0, starter);
  return <>
    <div className="launch-list">
      {options.map((row) => <button className="launch-row" disabled={busy} key={row === draft ? 'draft' : row.id || 'starter'} onClick={() => pick(row)}>
        {row === starter ? <BookOpen size={17}/> : <Workflow size={17}/>}
        <span><strong>{row.name || 'Chưa đặt tên'}</strong>
          <small>{row === starter ? 'Đọc spec.md và tóm tắt tiêu chí nghiệm thu' : row.steps.map((s) => s.skill ? '/' + s.skill : s.name).join(' → ')}</small>
        </span>
        <em>{row === draft ? 'Bản nháp' : row.steps.length + ' bước'}</em><ChevronRight size={16}/>
      </button>)}
    </div>
    <div className="launch-buttons flow-actions">
      <button className="button primary" disabled={busy} onClick={create}><Plus size={15}/>Tạo luồng một bước</button>
      <button className="button secondary" disabled={busy} onClick={design}><GitBranch size={15}/>Thiết kế trong Factory</button>
    </div>
  </>;
}

function QuickEditor({ value, update, pick, cancel, skills }) {
  const [error, fail] = useState('');
  const prompt = useRef(null);
  function insert(key) {
    const box = prompt.current;
    const token = '{{' + key + '}}';
    const { selectionStart: start, selectionEnd: end } = box;
    const next = box.value.slice(0, start) + token + box.value.slice(end);
    if (next.length > box.maxLength) return fail('Prompt quá dài để chèn thêm biến.');
    fail('');
    update({ ...value, prompt: next });
    box.focus();
    requestAnimationFrame(() => box.setSelectionRange(start + token.length, start + token.length));
  }
  const field = (key) => ({ value: value[key], onChange: (e) => { fail(''); update({ ...value, [key]: e.target.value }); } });
  return <form className="quick-editor" onSubmit={(e) => {
    e.preventDefault();
    try { pick(quickFlow(value)); } catch (problem) { fail(problem.message); }
  }}>
    <label>Tên luồng<input {...field('name')} required maxLength={100} autoFocus placeholder="Đặt tên để dùng lại"/></label>
    <label>Skill hoặc lệnh Claude<select {...field('skill')}>
      <option value="">Chỉ dùng prompt</option>
      {skills?.map((skill) => <option key={skill} value={skill}>/{skill}</option>)}
    </select></label>
    {(!skills?.length || (value.skill && !skills.includes(value.skill))) && <small>{!skills ? 'Đang tải skill…' :
      value.skill ? 'Skill đã chọn không có trong nguồn hiện tại. Hãy chọn lại.' : 'Chưa tìm thấy skill. Bạn có thể dùng prompt hoặc đổi nguồn Claude Code.'}</small>}
    <label>Prompt<textarea ref={prompt} rows={3} {...field('prompt')} required maxLength={30000} placeholder="Bạn cần Claude làm gì cho work item này?"/></label>
    <div className="quick-variables" role="group" aria-label="Chèn biến vào prompt">
      <small>Chèn vào prompt</small>
      {[['workItem','Mã số'], ['specPath','Spec'], ['testcasePath','Testcase'], ['testDataPath','Test data']].map(([key,title]) =>
        <button type="button" key={key} onClick={() => insert(key)} title={'{{' + key + '}}'}>{title}</button>)}
    </div>
    <label>Tệp đầu ra (tùy chọn)<input {...field('output')} maxLength={120} placeholder="Tên tệp .md, .txt, .json hoặc .csv"/></label>
    {error && <p className="sdlc-feedback" role="alert">{error}</p>}
    <div className="launch-buttons">
      <button type="submit" className="button primary" disabled={Boolean(value.skill && !skills?.includes(value.skill))}>Xem trước <ArrowRight size={15}/></button>
      <button type="button" className="button secondary" onClick={cancel}>Quay lại danh sách</button>
    </div>
  </form>;
}

function Summary({ flow, busy, edit, check, active, open, entry, item }) {
  return <>
    <div className="launch-steps">
      {flow.steps.map((step,index) => <details key={index} open={flow.steps.length === 1}>
        <summary><ChevronRight size={15}/><strong>{index+1}. {step.name}</strong><small>{step.skill ? '/' + step.skill : 'Prompt'}</small></summary>
        <p>{promptPreview(entry, item, step)}</p>
        <small>{!index || step.history === 'new' ? 'Session mới' : 'Giữ lịch sử bước trước'}{step.agent && ' · ' + step.agent}</small>
        {step.output && <small>Đầu ra · {step.output}</small>}
      </details>)}
    </div>
    {active ? <button className="button secondary" onClick={() => open(active, 'cockpit')}>Work item đang bận · Mở Cockpit</button> :
      <><p className="launch-note">Preflight chỉ kiểm tra. Khi bạn xác nhận chạy, Claude có thể tiêu tốn token. Xem tiến độ và kết quả trong Cockpit.</p>
      <div className="launch-buttons">
        <button className="button primary" disabled={busy} onClick={check}><ListChecks size={16}/>Kiểm tra trước khi chạy<ArrowRight size={15}/></button>
        <button className="button secondary" disabled={busy} onClick={edit}><Pencil size={14}/>Tùy chỉnh</button>
      </div></>}
  </>;
}

export default function SdlcStart({ state, items, entry, chosen, flow, draft, starter, selectItem, selectFlow, busy, open,
  check, go, automation, refresh, edit, loadingError, skills, listing, ItemPreview, ArtifactDisplay, readFile }) {
  const [step, setStep] = useState(0);
  const [query, search] = useState('');
  const [filter, setFilter] = useState({});
  const [preview, show] = useState(false);
  const [creating, create] = useState(false);
  const [quick, updateQuick] = useState({ name:'', skill:'', prompt:'', output:'' });
  const [created, remember] = useState(null);
  function pick(row) {
    if (!selectFlow(row, creating && flow === created)) return;
    if (creating) remember(row);
    create(false);
    setStep(2);
  }
  function move(to) { create(false); show(false); setStep(to); }
  const heading = useRef(null);
  const selected = items?.find((i) => i.key === chosen);
  const stage = selected ? step : 0;
  const activity = useMemo(() => activityFor(state), [state]);
  const latest = state.runs.find((run) => run.item === chosen);
  const previous = useRef(stage);
  useEffect(() => {
    if (previous.current !== stage) {
      heading.current?.focus({ preventScroll:true });
      if (heading.current?.getBoundingClientRect().top < 0) heading.current.scrollIntoView({ block:'center' });
    }
    previous.current = stage;
  }, [stage]);
  return <div className="launch">
    <div className="launch-layout">
      <section className="panel launch-run" aria-label="Bắt đầu lượt chạy">
        <Progress stage={stage} move={move} busy={busy}/>
        <div className="launch-body">
          {stage > 0 && <button className="launch-back" disabled={busy} onClick={() => move(stage-1)}>
            <ArrowLeft size={14}/> {selected.key}</button>}
          <h2 tabIndex={-1} ref={heading}>{['Chọn work item', creating ? 'Tạo luồng một bước' : 'Chọn luồng cho #' + selected?.id, flow.name][stage]}</h2>
          {!items && !loadingError ? <p role="status" className="launch-hint">Đang đọc thư mục spec…</p> :
            !items?.length ? <NoItems {...{entry, refresh, edit, busy}}/> :
            stage === 0 ? <><p>Chọn một mục để xem tài liệu hoặc chuẩn bị chạy Claude Code.</p>
              <ItemList {...{items, activity, open, busy, query, search, filter, setFilter}} select={(item) => { selectItem(item.key); setStep(1); }}/></> :
            stage === 1 && creating ? <QuickEditor value={quick} update={updateQuick} pick={pick} skills={skills} cancel={() => create(false)}/> :
            stage === 1 ? <><p>{state.flows.length ? 'Chọn luồng để xem từng bước, prompt và tệp đầu ra.' : 'Chọn luồng có sẵn hoặc tạo một bước bằng prompt và skill của bạn.'}</p>
              <FlowList flows={state.flows} {...{busy, draft, starter}} pick={pick} create={() => create(true)} design={() => go('factory', true)}/></> :
            <Summary {...{flow, busy, check, open, entry}} item={selected} active={activity.occupied.get(chosen)} edit={() => {
              if (flow === created) { create(true); setStep(1); } else go('factory', true);
            }}/>}
        </div>
      </section>
      {!stage ? <ActivityList {...{activity, open, automation, busy}}/> :
        <section className="panel launch-context" aria-label="Work item đã chọn">
          <header><FileText size={17}/><strong>#{selected.id}</strong>
            {listing?.link && <a href={listing.link} target="_blank" rel="noreferrer">Mở TFS <ArrowUpRight size={13}/></a>}</header>
          <p>{[selected.module,selected.release].filter(Boolean).join(' / ')}</p>
          {listing?.title && <h2>{listing.title}</h2>}
          {!listing ? <p role="status">{loadingError ? 'Không đọc được tài liệu.' : 'Đang đọc tài liệu…'}</p> : <>
            <ul>{[['spec','Đặc tả'],['testcase','Testcase'],['data','Test data']].map(([kind,label]) => {
              const file = listing.documents.find((row) => row.kind === kind);
              return <li key={kind}><span>{label}</span>{file ? <code>{file.name}</code> : <small>Chưa có</small>}</li>;
            })}</ul>
            <button className="button secondary" onClick={() => show(true)}><BookOpen size={15}/>Xem tài liệu và kết quả</button>
            {preview && <ItemPreview listing={listing} item={chosen} close={() => show(false)} read={readFile} ArtifactDisplay={ArtifactDisplay}/>}
          </>}
          {latest && <button className="launch-link" disabled={busy}
            onClick={() => open(latest, 'cockpit')}>Lần gần nhất · {runLabels[latest.status]} <ArrowUpRight size={14}/></button>}
        </section>}
    </div>
    <section className="launch-tools" aria-label="Công cụ dự án">
      <h2>Công cụ dự án</h2>
      <div>{destinations.map(([screen,name,description,Icon]) =>
        <button key={screen} aria-label={name} disabled={busy} onClick={() => go(screen, screen === 'factory')}>
          <Icon size={18}/><span><strong>{name}</strong><small>{description}</small></span><ArrowUpRight size={15}/>
        </button>)}</div>
    </section>
  </div>;
}
