import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Maximize2, Minus, Radio, X } from 'lucide-react';
import { getJson } from './api';
import { advanceDemo, createDemo, demoLength } from './model';
import { drawEmployee } from './pixel-person';
import { officeActivityDetail, workspaceActivity, zones } from './workspace';
import './floating-office.css';

const empty = { active: 0, sessions: 0, agents: [] };
const format = new Intl.NumberFormat('vi-VN');

function demoSnapshot(size, step) {
  let demo = createDemo(size);
  const now = Date.now();
  for (let index = 0; index < step; index++) demo = advanceDemo(demo, index, now + index);
  const agents = demo.agents.filter((agent) => agent.status === 'active');
  const visible = [...agents].sort((a, b) => b.lastAt - a.lastAt).slice(0, 3);
  return { demoOnly: true, active: agents.length, sessions: agents.length ? 1 : 0,
    agents: visible.map((agent) => ({ ...agent, sessionId: 'demo', project: demo.project, colorIndex: demo.agents.indexOf(agent) })) };
}

function useFloatingFeed() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let timer;
    let step = 0;
    const demoSize = new URLSearchParams(location.search).has('crowd') ? 96 : 5;
    const controller = new AbortController();
    async function refresh() {
      let interval = 3000;
      try {
        const result = await getJson('/api/overlay', controller.signal);
        if (controller.signal.aborted) return;
        setData(result.demoOnly ? demoSnapshot(demoSize, step++ % (demoLength + 1)) : result);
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
  }, []);
  return { data, error };
}

function Desk({ agent }) {
  const canvas = useRef(null);
  const zone = agent?.work.zone || 'standby';
  const color = zones[zone].color;
  const working = Boolean(agent?.work.working);
  const index = agent?.colorIndex || 0;
  useEffect(() => {
    const context = canvas.current.getContext('2d');
    if (!context) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let started;
    let last = -Infinity;
    function paint(time) {
      started ??= time;
      const elapsed = time - started;
      const phase = motion.matches ? 0 : Math.floor(elapsed / 145);
      const walk = agent && !motion.matches ? Math.min(1, elapsed / 680) : 1;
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
      rect(working ? color : '#5a6881', 61, 24, 7 + phase % 4, 1);
      rect(working ? '#aabcb1' : '#515d72', 61, 27, 12, 1);
      rect('#a17c7d', 60, 37, 14, 2);
      rect('#393044', 83, 20, 2, 16);
      rect('#b77076', 80, 18, 8, 3);
      rect(working ? '#f8cf8a' : '#906a76', 81, 21, 6, 2);
      if (agent) drawEmployee(context, {
        x: 17 + Math.round(20 * walk), y: 55, route: walk < 1 ? [1] : [],
        agent: { index, status: 'active', work: { zone, working } },
      }, phase, false);
    }
    function update(time) {
      if (time - last >= 80) { paint(time); last = time; }
      if (agent && !motion.matches) frame = requestAnimationFrame(update);
    }
    function start() { cancelAnimationFrame(frame); update(performance.now()); }
    start();
    motion.addEventListener('change', start);
    return () => { cancelAnimationFrame(frame); motion.removeEventListener('change', start); };
  }, [agent?.id, agent?.sessionId, working, zone, color, index, agent?.current?.startedAt]);
  return <canvas ref={canvas} width={98} height={62} aria-hidden="true" />;
}

const agentKey = (agent) => agent.sessionId + ':' + agent.id;

export default function FloatingOffice() {
  const { data, error } = useFloatingFeed();
  const [compact, setCompact] = useState(false);
  const [pointed, setPointed] = useState('');
  const [actionError, setActionError] = useState('');
  const { agents, active, sessions } = data || empty;
  const staff = agents.map((agent) => ({ ...agent, work: workspaceActivity(agent) }));
  const selected = staff.find((agent) => agentKey(agent) === pointed) || staff[0];
  const bridge = window.orbitOverlay;

  async function invoke(action) {
    try {
      setActionError('');
      const result = await action;
      if (result?.error) throw new Error(result.error);
    } catch (problem) { setActionError(problem.message); }
  }

  function open(agent = null) {
    if (bridge) return invoke(bridge.open(agent && { sessionId: agent.sessionId, agentId: agent.id }));
    const params = agent ? '?' + new URLSearchParams({ ...(agent.sessionId === 'demo' ? { demo: '1' } : { session: agent.sessionId }),
      agent: agent.id, warning: '1' }) : '';
    location.href = '/' + params;
  }

  function changeSize() {
    setCompact(!compact);
    if (bridge) void invoke(bridge.resize(!compact));
  }

  const status = error ? 'Mất kết nối' : !data ? 'Đang đọc session' : active ? format.format(active) + ' agent hoạt động' : 'Văn phòng đang nghỉ';
  return <main className={'floating-surface' + (compact ? ' is-compact' : '')} aria-label="Văn phòng nổi Orbit">
    <header className="floating-header">
      <span className="floating-mark"><Radio size={14} /></span>
      <div className="floating-title">
        <strong>{compact ? status : 'Văn phòng nổi'}</strong>
        {!compact && <small><i className={active && !error ? 'working' : ''} />{status}</small>}
      </div>
      <div className="floating-controls">
        <button type="button" aria-label={compact ? 'Mở rộng' : 'Thu gọn'} onClick={changeSize}>{compact ? <Maximize2 size={14} /> : <Minus size={15} />}</button>
        {bridge && <button type="button" aria-label="Ẩn văn phòng nổi" onClick={() => void invoke(bridge.hide())}><X size={15} /></button>}
      </div>
    </header>
    {!compact && <>
      <div className="floating-stage" aria-label="Nhân viên đang hoạt động">
        {Array.from({ length: 3 }, (_, seat) => {
          const agent = staff[seat];
          if (!agent) return <div className="floating-desk empty-desk" key={seat}><Desk /></div>;
          return <button className={'floating-desk' + (agent === selected ? ' selected' : '')} key={seat} type="button"
            aria-label={'Mở ' + agent.name + ' · ' + agent.work.label} title={agent.work.detail || agent.work.label}
            onFocus={() => setPointed(agentKey(agent))} onBlur={() => setPointed('')}
            onPointerEnter={() => setPointed(agentKey(agent))} onPointerLeave={() => setPointed('')}
            onClick={() => open(agent)}>
            <Desk agent={agent} /><span>{agent.name}</span>
          </button>;
        })}
      </div>
      <div className="floating-activity">
        {error || actionError ? <strong role="status">{actionError || error}</strong> : selected ? <>
          <strong style={{ '--task-color': zones[selected.work.zone].color }}>{selected.work.label}</strong>
          <span title={selected.work.detail}>{officeActivityDetail(selected) || selected.project}</span>
        </> : <span>{data ? 'Tác vụ mới sẽ hiện khi Claude Code ghi log.' : 'Đang kết nối với Claude Code…'}</span>}
      </div>
      <footer className="floating-footer">
        <span>{active > 3 ? '+' + format.format(active - 3) + ' agent khác · ' : ''}{format.format(sessions)} session{data?.demoOnly ? ' · Demo' : ''}</span>
        <button type="button" onClick={() => open()}>Tổng quan <ArrowUpRight size={13} /></button>
      </footer>
    </>}
  </main>;
}
