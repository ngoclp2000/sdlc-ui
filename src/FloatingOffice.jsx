import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, BellRing, Maximize2, Minus, MousePointer2, Pin, PinOff, Radio, X } from 'lucide-react';
import { getJson } from './api';
import { advanceDemo, createDemo, demoLength, statusLabels } from './model';
import { overlayFeed } from '../server/overlay-feed.mjs';
import { drawEmployee } from './pixel-person';
import { OfficeMotionControl, useOfficeMotion } from './OfficeMotion.jsx';
import { demoQuestion } from './demo-interaction';
import { officeActivityDetail, workspaceActivity, zones } from './workspace';
import './floating-office.css';

const empty = { active: 0, sessions: 0, agents: [], additional: 0 };
const emptyPreferences = { pin: null, clickThrough: false, shortcut: '' };
const format = new Intl.NumberFormat('vi-VN');

function demoSnapshot(size, step, pin) {
  let demo = createDemo(size);
  const now = Date.now();
  for (let index = 0; index < step; index++) demo = advanceDemo(demo, index, now + index);
  const agents = demo.agents.map((agent, colorIndex) => ({ ...agent, sessionId: 'demo', project: demo.project, sessionTitle: demo.title, colorIndex }));
  const question = demoQuestion();
  return { demoOnly: true, ...overlayFeed(agents, pin), requests: question.state === 'waiting' ? [question] : [] };
}

function useFloatingFeed(pin) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const step = useRef(0);
  useEffect(() => {
    let timer;
    const demoSize = new URLSearchParams(location.search).has('crowd') ? 96 : 5;
    const controller = new AbortController();
    const query = pin ? '?' + new URLSearchParams({ session: pin.sessionId, ...(pin.agentId && { agent: pin.agentId }) }) : '';
    async function refresh() {
      let interval = 3000;
      try {
        const result = await getJson('/api/overlay' + query, controller.signal);
        if (controller.signal.aborted) return;
        setData(result.demoOnly ? demoSnapshot(demoSize, step.current++ % (demoLength + 1), pin) : result);
        setError('');
        if (result.demoOnly) interval = 4700;
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem.message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, interval);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [pin?.sessionId, pin?.agentId]);
  return { data, error };
}

function Desk({ agent, animated }) {
  const canvas = useRef(null);
  const zone = agent?.work.zone || 'standby';
  const color = zones[zone].color;
  const working = Boolean(agent?.work.working);
  const status = agent?.status;
  const moving = animated && status === 'active';
  const index = agent?.colorIndex || 0;
  useEffect(() => {
    const context = canvas.current.getContext('2d');
    if (!context) return;
    const started = performance.now();
    function paint() {
      const elapsed = performance.now() - started;
      const phase = moving ? Math.floor(elapsed / 145) : 0;
      const walk = moving ? Math.min(1, elapsed / 680) : 1;
      const rect = (shade, x, y, w, h) => { context.fillStyle = shade; context.fillRect(x, y, w, h); };
      rect('#27283a', 0, 0, 98, 40);
      rect('#323044', 0, 7, 98, 2);
      rect('#323044', 0, 30, 98, 1);
      rect('#151822', 0, 39, 98, 3);
      rect('#3d3545', 0, 42, 98, 20);
      for (let row = 43; row < 63; row += 6) {
        rect('#302c3b', 0, row, 98, 1);
        for (let x = row % 4 ? 5 : 15; x < 98; x += 20) rect('#302c3b', x, row, 1, 6);
      }
      rect('#161925', 8, 12, 15, 14);
      rect('#3c4b68', 10, 14, 11, 10);
      rect('#7e8fab', 11, 15, 9, 1);
      rect('#26293a', 15, 14, 1, 10);
      rect('#653f42', 24, 30, 5, 8);
      rect('#728a6d', 23, 26, 7, 5);
      rect('#abc493', 26, 23, 3, 5);
      rect('#1b1824', 44, 35, 48, 17);
      rect('#805c63', 47, 36, 42, 6);
      rect('#573b4d', 47, 42, 42, 4);
      rect('#9a6d75', 48, 36, 39, 2);
      rect('#74586a', 48, 46, 3, 5);
      rect('#74586a', 84, 46, 3, 5);
      rect('#1d2032', 56, 20, 24, 16);
      rect(working ? '#485a62' : '#333c50', 58, 22, 20, 10);
      rect(working ? color : '#5a6881', 61, 24, 5 + (phase % 5) * 2, 1);
      rect(working ? '#aabcb1' : '#515d72', 61, 27, 12, 1);
      if (status === 'active' && Math.floor(phase / 2) % 2 === 0) rect(working ? color : '#7f95b1', 74, 26, 2, 4);
      rect('#a17c7d', 60, 37, 14, 2);
      rect('#393044', 83, 20, 2, 16);
      rect('#b77076', 80, 18, 8, 3);
      rect(working ? '#f8cf8a' : '#906a76', 81, 21, 6, 2);
      if (agent) drawEmployee(context, {
        x: 17 + Math.round(20 * walk), y: 55, route: walk < 1 ? [1] : [],
        agent: { index, status, work: { zone, working } },
      }, phase, false);
    }
    paint();
    if (!moving) return;
    const timer = setInterval(paint, 80);
    return () => clearInterval(timer);
  }, [agent?.id, agent?.sessionId, working, zone, color, index, agent?.current?.startedAt, moving, status]);
  return <canvas ref={canvas} width={98} height={62} aria-hidden="true" />;
}

const agentKey = (agent) => agent.sessionId + ':' + agent.id;

function PinChoices({ agents, pin, choose, close }) {
  const sessions = [...new Map(agents.map((agent) => [agent.sessionId, agent])).values()];
  return <section className="floating-pin-menu" aria-label="Chọn ghim văn phòng" onKeyDown={(event) => { if (event.key === 'Escape') close(); }}>
    <header><strong>Ghim vào văn phòng</strong>{pin && <button type="button" onClick={() => choose(null)}><PinOff size={12} />Bỏ ghim</button>}</header>
    {agents.length ? <>
      {agents.map((agent) => <button key={agentKey(agent)} type="button" onClick={() => choose({ sessionId: agent.sessionId, agentId: agent.id })}>
        <Pin size={12} /><span>Agent · {agent.name}</span><small>{agent.project}</small>
      </button>)}
      {sessions.map((session) => <button key={session.sessionId} type="button" onClick={() => choose({ sessionId: session.sessionId, agentId: null })}>
        <Pin size={12} /><span>Session · {session.sessionTitle}</span>
      </button>)}
    </> : <p>Mở một session trong Orbit để ghim.</p>}
  </section>;
}

export default function FloatingOffice() {
  const bridge = window.orbitOverlay;
  const [preferences, setPreferences] = useState(emptyPreferences);
  const { pin, clickThrough, shortcut } = preferences;
  const { data, error } = useFloatingFeed(pin);
  const [compact, setCompact] = useState(false);
  const [pointed, setPointed] = useState('');
  const [actionError, setActionError] = useState('');
  const [pinMenu, setPinMenu] = useState(false);
  const [waitingMenu, setWaitingMenu] = useState(false);
  const pinButton = useRef(null);
  const pinMenuId = 'orbit-overlay-pins';
  const motion = useOfficeMotion();
  const { agents, active, sessions, additional, pinLabel, requests = [] } = data || empty;
  const staff = agents.map((agent) => ({ ...agent, work: workspaceActivity(agent) }));
  const selected = staff.find((agent) => agentKey(agent) === pointed) || staff[0];

  useEffect(() => {
    if (!bridge) return;
    let current = true;
    let received = false;
    const unsubscribe = bridge.subscribe((state) => {
      received = true;
      setPreferences(state);
      if (state.clickThrough) { setPinMenu(false); setWaitingMenu(false); }
    });
    void bridge.state().then((result) => { if (current && !received && !result.error) setPreferences(result); })
      .catch((problem) => { if (current) setActionError(problem.message); });
    return () => { current = false; unsubscribe(); };
  }, [bridge]);

  async function invoke(action) {
    try {
      setActionError('');
      const result = await action;
      if (result?.error) throw new Error(result.error);
      return result;
    } catch (problem) { setActionError(problem.message); }
  }

  function closePinMenu() {
    setPinMenu(false);
    pinButton.current?.focus();
  }

  async function choosePin(target) {
    if (!bridge) setPreferences({ ...emptyPreferences, pin: target });
    else if (!await invoke(bridge.pin(target))) return;
    closePinMenu();
  }

  function open(agent = null, request = null) {
    const target = request ? { sessionId: request.sessionId, agentId: request.agentId, requestId: request.id } :
      agent && { sessionId: agent.sessionId, agentId: agent.id };
    if (bridge) return invoke(bridge.open(target));
    const params = target ? '?' + new URLSearchParams({ ...(target.sessionId === 'demo' ? { demo: '1' } : { session: target.sessionId }),
      agent: target.agentId, warning: '1', ...(target.requestId && { request: target.requestId }) }) : '';
    location.href = '/' + params;
  }

  function changeSize() {
    setCompact(!compact);
    if (bridge) void invoke(bridge.resize(!compact));
  }

  function showWaiting() {
    if (requests.length === 1) { void open(null, requests[0]); return; }
    if (compact) changeSize();
    setPinMenu(false);
    setWaitingMenu(!waitingMenu);
  }

  const status = error ? 'Mất kết nối' : !data ? 'Đang đọc session' : active ? format.format(active) + ' agent hoạt động' : 'Văn phòng đang nghỉ';
  const pinnedName = pinLabel ? (pin?.agentId ? 'Đã ghim agent · ' : 'Đã ghim session · ') + pinLabel : 'Không tìm thấy mục đã ghim';
  return <main className={'floating-surface' + (compact ? ' is-compact' : '') + (clickThrough ? ' is-pass-through' : '')} aria-label="Văn phòng nổi Orbit">
    <header className="floating-header">
      <span className="floating-mark"><Radio size={14} /></span>
      <div className="floating-title">
        <strong>{compact && requests.length && !clickThrough ? <button className="floating-waiting compact-waiting" type="button" onClick={showWaiting}>
          <BellRing size={12} />Đang chờ bạn · {requests.length}
        </button> : compact ? (requests.length ? 'Có yêu cầu đang chờ' : clickThrough ? 'Đang bấm xuyên' : status) : 'Văn phòng nổi'}</strong>
        {!compact && <small className={clickThrough ? 'floating-mouse-status' : ''}>
          <i className={active && !error ? 'working' : ''} /><span>{clickThrough ? 'Đang bấm xuyên' : status}</span>
        </small>}
      </div>
      {clickThrough ? <kbd className="floating-shortcut">{shortcut || 'Menu Orbit'}</kbd> : <div className="floating-controls">
        {!compact && <OfficeMotionControl motion={motion} />}
        {bridge && !compact && <button type="button" aria-label="Bấm xuyên cửa sổ nổi" aria-pressed={clickThrough}
          title={shortcut || 'Dùng menu Orbit để tắt bấm xuyên'} onClick={() => { setPinMenu(false); void invoke(bridge.toggleClickThrough()); }}>
          <MousePointer2 size={14} />
        </button>}
        <button type="button" aria-label={compact ? 'Mở rộng' : 'Thu gọn'} onClick={changeSize}>{compact ? <Maximize2 size={14} /> : <Minus size={15} />}</button>
        {bridge && <button type="button" aria-label="Ẩn văn phòng nổi" onClick={() => void invoke(bridge.hide())}><X size={15} /></button>}
      </div>}
    </header>
    {!compact && <>
      <div className="floating-stage" aria-label={pin ? 'Nhân viên trong văn phòng nổi' : 'Nhân viên đang hoạt động'}>
        {Array.from({ length: 3 }, (_, seat) => {
          const agent = staff[seat];
          if (!agent) return <div className="floating-desk empty-desk" key={'empty-' + seat}><Desk /></div>;
          const label = agent.work.label || statusLabels[agent.status];
          const pinned = agent.id === pin?.agentId && agent.sessionId === pin.sessionId;
          return <button className={'floating-desk' + (agent === selected ? ' selected' : '')} key={agentKey(agent)} type="button"
            aria-label={'Mở ' + agent.name + ' · ' + label} title={agent.work.detail || label} data-pinned={pinned || undefined}
            onFocus={() => setPointed(agentKey(agent))} onBlur={() => setPointed('')}
            onPointerEnter={() => setPointed(agentKey(agent))} onPointerLeave={() => setPointed('')}
            onClick={() => open(agent)}>
            <Desk agent={agent} animated={motion.animated} /><span>{pinned && <Pin aria-label="Đã ghim" size={10} />}{agent.name}</span>
          </button>;
        })}
      </div>
      <div className="floating-activity">
        {error || actionError ? <strong role="status">{actionError || error}</strong> : requests.length > 0 ?
          <button type="button" className="floating-waiting" onClick={showWaiting} aria-expanded={requests.length > 1 ? waitingMenu : undefined}
            title={requests[0].detail}><BellRing size={14} /><strong>Đang chờ bạn</strong>
            <span>{requests.length === 1 ? requests[0].label + ' · ' + requests[0].agentName : format.format(requests.length) + ' yêu cầu'}</span>
          </button> : selected ? <>
          <strong style={{ '--task-color': zones[selected.work.zone].color }}>{selected.work.label || statusLabels[selected.status]}</strong>
          <span title={selected.work.detail}>{officeActivityDetail(selected) || selected.project}</span>
        </> : <span>{data ? 'Tác vụ mới sẽ hiện khi Claude Code ghi log.' : 'Đang kết nối với Claude Code…'}</span>}
      </div>
      <footer className="floating-footer">
        <span title={pin ? pinnedName : undefined}>{pin ? pinnedName : <>{additional > 0 ? '+' + format.format(additional) + ' agent khác · ' : ''}
          {format.format(sessions)} session{data?.demoOnly ? ' · Demo' : ''}</>}</span>
        <div>
          <button type="button" ref={pinButton} aria-expanded={pinMenu && !clickThrough} aria-controls={pinMenuId} onClick={() => { setWaitingMenu(false); setPinMenu(!pinMenu); }}>
            <Pin size={13} /> Ghim
          </button>
          <button type="button" onClick={() => open()}>Tổng quan <ArrowUpRight size={13} /></button>
        </div>
      </footer>
      {pinMenu && !clickThrough && <div id={pinMenuId}><PinChoices agents={staff} pin={pin} choose={choosePin} close={closePinMenu} /></div>}
      {waitingMenu && !clickThrough && requests.length > 1 && <section className="floating-pin-menu" aria-label="Các yêu cầu đang chờ"
        onKeyDown={(event) => { if (event.key === 'Escape') setWaitingMenu(false); }}>
        <header><strong>Đang chờ bạn</strong></header>
        {requests.map((request) => <button key={request.id} type="button" title={request.detail}
          onClick={() => { setWaitingMenu(false); void open(null, request); }}>
          <BellRing size={12} /><span>{request.label} · {request.agentName}</span><small>{request.project}</small>
        </button>)}
      </section>}
    </>}
  </main>;
}
