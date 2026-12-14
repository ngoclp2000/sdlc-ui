import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, ArrowUpRight, BookMarked, BookOpen, CalendarClock, Check, CheckCheck,
  ChevronRight, CircleAlert, Download, FileText, FolderOpen, GitBranch, LayoutDashboard, ListChecks, Pencil,
  Rocket, Search, ShieldCheck, Workflow, Zap } from 'lucide-react';
import { runLabels } from '../server/sdlc-model.mjs';
import { activityFor, searchItems } from './start-model';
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

export function Welcome({ connect, busy }) {
  return <section className="sdlc-start launch-welcome" aria-label="Kết nối dự án">
    <div className="launch-intro">
      <div className="launch-feature"><WorkshopScene/></div>
      {connect ? <div>
        <h2>Kết nối dự án đầu tiên</h2>
        <p>Chọn thư mục dự án trên máy để Orbit tìm work item, tài liệu và kết quả kiểm thử của bạn.</p>
        <div className="launch-buttons">
          <button className="button primary" disabled={busy} data-tour="checkout" onClick={connect}><FolderOpen size={16}/>Chọn checkout</button>
        </div>
      </div> : <div>
        <h2>Mở dự án trong Orbit Desktop</h2>
        <p>Trình duyệt không kết nối với checkout trên máy. Trong Orbit Desktop, mở <strong>Luồng SDLC → Chọn checkout</strong> để bắt đầu.</p>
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
        <code>└─ .specify</code><code>   ├─ specs</code><code>   └─ tests</code><code>      └─ testdata</code>
      </div>
      <p>Bạn có thể đổi đường dẫn spec và test data khi kết nối.</p>
    </div>
  </section>;
}

function NoItems({ entry, refresh, edit }) {
  return <div className="launch-blank">
    <FolderOpen size={22}/><h3>Chưa tìm thấy work item</h3>
    <p>Orbit đang tìm trong <code>{entry.specs}</code>. Mỗi work item cần một thư mục có tên là mã số.</p>
    <code>{entry.specs}/&lt;module&gt;/&lt;phiên bản&gt;/&lt;mã work item&gt;/spec.md</code>
    <p>Đồng bộ checkout về máy, sau đó quét lại hoặc chọn đường dẫn khác.</p>
    <div className="launch-buttons"><button className="button primary" onClick={refresh}>Quét lại</button>
      <button className="button secondary" onClick={edit}>Đổi thư mục spec</button></div>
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

function ItemList({ items, activity, select, open, busy, query, search }) {
  const [limit, more] = useState(40);
  const matches = useMemo(() => searchItems(items, query, activity.occupied), [items, query, activity]);
  return <>
    <label className="launch-search"><Search size={16}/><input type="search" aria-label="Tìm work item"
      value={query} onChange={(e) => { search(e.target.value); more(40); }} placeholder="Tìm mã, module hoặc phiên bản…"/>
      <small aria-live="polite">{matches.length} mục</small></label>
    <div className="launch-list" key={query}>
      {matches.slice(0,limit).map((item) => {
        const active = activity.occupied.get(item.key);
        return <button className="launch-row" key={item.key} disabled={busy} onClick={() => active ? open(active, 'cockpit') : select(item)}>
          <FileText size={16}/><span><strong>#{item.id}{item.title && ' · ' + item.title}</strong>
            <small>{[item.module,item.release].filter(Boolean).join(' / ')}</small></span>
          {active && <em data-state={active.status}>{runLabels[active.status]} · Cockpit</em>}
          {active ? <ArrowUpRight size={15}/> : <b>Chọn <ArrowRight size={14}/></b>}
        </button>;
      })}
      {!matches.length && <p className="launch-hint">Không tìm thấy công việc khớp. <button className="launch-link" onClick={() => search('')}>Xóa tìm kiếm</button></p>}
      {matches.length > limit && <button className="launch-link launch-more" onClick={() => more(limit+40)}>Xem thêm work item</button>}
    </div>
  </>;
}

function FlowList({ flows, pick, design, busy, draft, starter }) {
  const options = [...(draft ? [draft] : []),...flows];
  if (!options.some((flow) => flow.name === starter.name)) options.splice(draft ? 1 : 0, 0, starter);
  return <>
    <div className="launch-list">
      {options.map((row) => <button className="launch-row" disabled={busy} key={row === draft ? 'draft' : row.id || 'starter'} onClick={() => pick(row)}>
        {row === starter ? <BookOpen size={17}/> : <Workflow size={17}/>}
        <span><strong>{row.name || 'Chưa đặt tên'}</strong>
          <small>{row === starter ? 'Đọc spec.md và tóm tắt tiêu chí nghiệm thu' : row.steps.map((s) => s.name).join(' → ')}</small>
        </span>
        <em>{row === draft ? 'Bản nháp' : row.steps.length + ' bước'}</em><ChevronRight size={16}/>
      </button>)}
    </div>
    <button className="launch-link launch-more" disabled={busy} onClick={design}><Pencil size={14}/>Thiết kế luồng trong Factory</button>
  </>;
}

function Summary({ flow, busy, edit, check, active, open }) {
  return <>
    <div className="launch-steps">
      {flow.steps.map((step,index) => <details key={index} open={flow.steps.length === 1}>
        <summary><ChevronRight size={15}/><strong>{index+1}. {step.name}</strong><small>{step.skill ? '/' + step.skill : 'Prompt'}</small></summary>
        <p>{step.prompt}</p>
        {step.output && <small>Đầu ra · {step.output}</small>}
      </details>)}
    </div>
    {active ? <button className="button secondary" onClick={() => open(active, 'cockpit')}>Work item đang bận · Mở Cockpit</button> :
      <><p className="launch-note">Preflight kiểm tra điều kiện trước. Sau khi bạn xác nhận, Orbit sẽ chạy Claude Code và có thể tiêu tốn token.</p>
      <div className="launch-buttons">
        <button className="button primary" disabled={busy} onClick={check}><ListChecks size={16}/>Kiểm tra trước khi chạy<ArrowRight size={15}/></button>
        <button className="button secondary" disabled={busy} onClick={edit}><Pencil size={14}/>Tùy chỉnh</button>
      </div></>}
  </>;
}

export default function SdlcStart({ state, items, entry, chosen, flow, draft, starter, selectItem, selectFlow, busy, open,
  check, go, automation, refresh, edit, loadingError }) {
  const [step, setStep] = useState(0);
  const [query, search] = useState('');
  const heading = useRef(null);
  const selected = items?.find((i) => i.key === chosen);
  const stage = selected ? step : 0;
  const activity = useMemo(() => activityFor(state), [state]);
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
        <Progress stage={stage} move={setStep} busy={busy}/>
        <div className="launch-body">
          {stage > 0 && <button className="launch-back" disabled={busy} onClick={() => setStep(stage-1)}>
            <ArrowLeft size={14}/> {selected.key}</button>}
          <h2 tabIndex={-1} ref={heading}>{['Chọn work item', 'Chọn luồng cho #' + selected?.id, flow.name][stage]}</h2>
          {!items && !loadingError ? <p role="status" className="launch-hint">Đang đọc thư mục spec…</p> :
            !items?.length ? <NoItems {...{entry, refresh, edit}}/> :
            stage === 0 ? <><p>Chọn công việc để bắt đầu. Mở Cockpit để theo dõi công việc đang chạy.</p>
              <ItemList {...{items, activity, open, busy, query, search}} select={(item) => { selectItem(item.key); setStep(1); }}/></> :
            stage === 1 ? <><p>{state.flows.length ? 'Chọn luồng để xem từng bước, prompt và tệp đầu ra.' : 'Chọn Rà soát đặc tả để đọc spec.md hoặc tự thiết kế luồng.'}</p>
              <FlowList flows={state.flows} {...{busy, draft, starter}} pick={(row) => { if (selectFlow(row)) setStep(2); }} design={() => go('factory', true)}/></> :
            <Summary {...{flow, busy, check, open}} active={activity.occupied.get(chosen)} edit={() => go('factory', true)}/>}
        </div>
      </section>
      <ActivityList {...{activity, open, automation, busy}}/>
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
