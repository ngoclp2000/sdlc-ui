import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Grid2X2, ListFilter, Maximize, TriangleAlert } from 'lucide-react';
import { statusLabels } from './model';
import AgentMetrics from './AgentMetrics.jsx';
import { drawOffice } from './pixel-art';
import { drawEmployee } from './pixel-person';
import { officeActivityDetail, officeRoute, officeSize, workspaceRoster, zones } from './workspace';
import './pixel-office.css';

const { width, height } = officeSize;
const maxAgentsWithLabels = 8;

function placeEmployees(units, roster, snap) {
  const wanted = new Map(roster.map((agent) => [agent.id, agent]));
  const occupied = new Map(Object.keys(zones).map((zone) => [zone, new Set()]));
  for (const [id, unit] of units) {
    const agent = wanted.get(id);
    if (!agent) units.delete(id);
    else if (agent.work.zone === unit.zone) occupied.get(unit.zone).add(unit.slot);
  }
  for (const agent of roster) {
    const zone = agent.work.zone;
    const previous = units.get(agent.id);
    if (previous?.zone === zone) {
      previous.agent = agent;
      if (snap) {
        Object.assign(previous, zones[zone].seats[previous.slot]);
        previous.route.length = 0;
      }
      continue;
    }
    const used = occupied.get(zone);
    const slot = zones[zone].seats.findIndex((_, index) => !used.has(index));
    used.add(slot);
    const seat = zones[zone].seats[slot];
    const route = previous && !snap ? officeRoute(previous, seat, previous.zone, zone) : [];
    const point = route.length ? previous : seat;
    units.set(agent.id, { agent, zone, slot, route, x: point.x, y: point.y });
  }
}

function walk(unit, distance) {
  while (distance > 0 && unit.route.length) {
    const target = unit.route[0];
    const dx = target.x - unit.x;
    const dy = target.y - unit.y;
    const length = Math.hypot(dx, dy);
    if (length <= distance) {
      unit.x = target.x;
      unit.y = target.y;
      unit.route.shift();
      distance -= length;
    } else {
      unit.x += dx * distance / length;
      unit.y += dy * distance / length;
      break;
    }
  }
}

function useOfficeAnimation(floor, people, stage, buttons, roster, selected, snapPositions) {
  const update = useRef(null);
  useLayoutEffect(() => {
    const background = floor.current.getContext('2d', { alpha: false });
    const sprites = people.current.getContext('2d');
    if (!background || !sprites) return;
    drawOffice(background);
    const units = new Map();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let selection;
    let latest = [];
    let snap = false;
    let inView = true;
    let animation = 0;
    let timer = 0;
    let last = 0;

    function stop() {
      cancelAnimationFrame(animation);
      clearTimeout(timer);
      animation = 0;
      timer = 0;
      last = 0;
    }

    function render(time) {
      animation = 0;
      const still = reduce.matches || snap;
      const elapsed = last ? Math.min(time - last, 65) : 0;
      last = time;
      sprites.clearRect(0, 0, width, height);
      for (const unit of units.values()) walk(unit, elapsed * .15);
      const ordered = [...units.values()].sort((a, b) => a.y - b.y);
      for (const unit of ordered) {
        const moving = unit.route.length > 0;
        drawEmployee(sprites, unit, still ? 0 : Math.floor(time / (moving ? 104 : 210)) + unit.agent.index, unit.agent.id === selection);
        const button = buttons.current.get(unit.agent.id);
        const x = (Math.round(unit.x) / width * 100).toFixed(3) + 'cqw';
        const y = (Math.round(unit.y) / width * 100).toFixed(3) + 'cqw';
        const position = `translate(${x}, ${y})`;
        if (button && button.style.getPropertyValue('--employee-position') !== position) {
          button.style.setProperty('--employee-position', position);
          button.style.setProperty('--employee-x', x);
          button.style.setProperty('--employee-y', y);
          button.style.setProperty('--activity-lift', unit.slot % 2 ? '22px' : '0px');
        }
      }
      if (still || document.hidden || !inView) return;
      const moving = ordered.some((unit) => unit.route.length);
      if (moving || ordered.some((unit) => unit.agent.work.working)) {
        timer = window.setTimeout(() => { animation = requestAnimationFrame(render); }, moving ? 18 : 145);
      }
    }

    function refresh() {
      stop();
      if (inView && !document.hidden) animation = requestAnimationFrame(render);
    }
    const onPreference = () => {
      placeEmployees(units, latest, snap || reduce.matches);
      refresh();
    };
    update.current = (next, id, frozen) => {
      latest = next;
      selection = id;
      snap = frozen;
      placeEmployees(units, latest, snap || reduce.matches);
      if (inView && !document.hidden && !animation && !timer) animation = requestAnimationFrame(render);
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      refresh();
    });
    observer.observe(stage.current);
    document.addEventListener('visibilitychange', refresh);
    reduce.addEventListener('change', onPreference);
    return () => {
      update.current = null;
      stop();
      observer.disconnect();
      document.removeEventListener('visibilitychange', refresh);
      reduce.removeEventListener('change', onPreference);
    };
  }, [floor, people, stage, buttons]);

  useLayoutEffect(() => {
    update.current?.(roster, selected, snapPositions);
  }, [roster, selected, snapPositions]);
}

function fitRoom(room) {
  if (!room) return undefined;
  const [x, y, roomWidth, roomHeight] = room.bounds;
  const scale = Math.min(width / (roomWidth + 36), height / (roomHeight + 68));
  const left = width / 2 - (x + roomWidth / 2) * scale;
  const top = height / 2 - (y + roomHeight / 2 - 12) * scale;
  return {
    transform: `translate(${left / width * 100}%, ${top / height * 100}%) scale(${scale})`,
    '--office-view-left': -left / scale / width * 100 + 'cqw',
    '--office-view-right': (width - left) / scale / width * 100 + 'cqw',
    '--office-view-top': -top / scale / width * 100 + 'cqw',
  };
}

export default function PixelOffice({ agents, selected, onSelect, openDirectory, asOf, snapPositions, usage, limits, warnings, now, focusSelected }) {
  const [roomId, setRoomId] = useState('');
  const [following, setFollowing] = useState(focusSelected);
  const floor = useRef(null);
  const people = useRef(null);
  const stage = useRef(null);
  const buttons = useRef(new Map());
  const metricId = useId();
  const usageByAgent = useMemo(() => new Map(usage?.agents.map((entry) => [entry.id, entry])), [usage]);
  const { visible, counts, warned } = useMemo(() => workspaceRoster(agents, selected, asOf, warnings), [agents, selected, asOf, warnings]);
  useOfficeAnimation(floor, people, stage, buttons, visible, selected, snapPositions);
  const selectedRoom = visible.find((agent) => agent.id === selected)?.work.zone;
  const focus = following ? selectedRoom : roomId;
  const room = zones[focus];
  const roomCount = room ? counts[focus] : agents.length;
  const shown = room ? visible.filter((agent) => agent.work.zone === focus).length : visible.length;
  const hidden = roomCount - shown;
  const chooseRoom = (id) => { setFollowing(false); setRoomId(id); };
  return <div className="pixel-office">
    <div className="office-rooms" role="group" aria-label="Chọn phòng">
      <button type="button" className="office-all" aria-pressed={!focus} onClick={() => chooseRoom('')}>
        <Grid2X2 size={13} /> Toàn cảnh
      </button>
      {Object.entries(zones).map(([id, info]) =>
        <button key={id} type="button" aria-pressed={focus === id} onClick={() => chooseRoom(id)}
          aria-label={info.label + ', ' + counts[id] + ' agent' + (warned[id] ? ` · ${warned[id]} có cảnh báo` : '')} style={{ '--room-color': info.color }}>
          <i aria-hidden="true" /> {info.label} <strong>{counts[id]}</strong>
          {warned[id] > 0 && <span className="office-room-warning" aria-hidden="true"><TriangleAlert size={11} />{warned[id]}</span>}
        </button>)}
    </div>
    <div ref={stage} className="office-stage">
      <div className="office-world" style={fitRoom(room)} data-activity-labels={agents.length <= maxAgentsWithLabels ? 'all' : 'focused'}>
        <canvas width={width} height={height} ref={floor} aria-hidden="true" />
        <canvas width={width} height={height} ref={people} aria-hidden="true" />
        {Object.entries(zones).map(([id, info]) => {
          const [x, y] = info.bounds;
          return <span key={id} aria-hidden="true" className={'office-sign office-sign-' + id}
            style={{ left: (x + (id === 'standby' ? 137 : id === 'sync' ? 216 : 15)) / width * 100 + '%',
              top: (y + (id === 'sync' || id === 'standby' ? 11 : 37)) / height * 100 + '%', '--room-color': info.color }}>
            {info.label}
          </span>;
        })}
        {room && <div className="office-room-frame" aria-hidden="true" style={{
          left: room.bounds[0] / width * 100 + '%', top: room.bounds[1] / height * 100 + '%',
          width: room.bounds[2] / width * 100 + '%', height: room.bounds[3] / height * 100 + '%',
        }} />}
        {visible.map((agent) => {
          const label = agent.work.label || statusLabels[agent.status];
          const compactDetail = officeActivityDetail(agent);
          const detail = compactDetail ? agent.work.detail : '';
          const notices = warnings.get(agent.id) || [];
          return <button type="button" key={agent.id}
            className={'office-employee' + (agent.id === selected ? ' selected' : '')}
            data-clustered={counts[agent.work.zone] > 1 ? '' : undefined}
            data-warning={notices[0]?.kind}
            style={{ '--activity-color': zones[agent.work.zone].color }}
            hidden={Boolean(focus && agent.work.zone !== focus)}
            aria-pressed={agent.id === selected} aria-label={[agent.name, label, detail, ...notices.map((notice) => notice.label)].filter(Boolean).join(' · ')}
            aria-describedby={metricId + agent.id}
            onClick={() => onSelect(agent.id)} ref={(node) => {
              if (node) buttons.current.set(agent.id, node);
              else buttons.current.delete(agent.id);
            }}>
            <span className="office-activity" aria-hidden="true">
              {notices.map((notice) => <span className="office-warning-label" key={notice.kind}>
                <TriangleAlert size={11} />{notice.label}
              </span>)}
              <span className="office-activity-tool">{label}</span>
              {detail && <><span className="office-activity-short">{compactDetail}</span><span className="office-activity-full">{detail}</span></>}
              <AgentMetrics id={metricId + agent.id} agent={agent} usage={usageByAgent.get(agent.id)}
                context={usage?.context[agent.id]} limits={limits} now={now} compact />
            </span>
            <span className="office-employee-name" aria-hidden="true">{agent.name}</span>
          </button>;
        })}
      </div>
    </div>
    <div className="office-footer">
      <span><strong>{room?.label || 'Toàn cảnh'}</strong><span className="office-foot-count">{shown}/{roomCount} agent trên bản đồ</span></span>
      <button type="button" className="office-footer-button" aria-label="Theo dõi nhân viên đang chọn"
        disabled={!selectedRoom} aria-pressed={following} onClick={() => setFollowing(!following)}><Crosshair size={14} /> Theo dõi</button>
      {room && <button type="button" className="office-footer-button" onClick={() => chooseRoom('')}><Maximize size={13} /> Toàn cảnh</button>}
      {hidden > 0 && <button type="button" className="office-footer-button" onClick={() => openDirectory(focus || 'all')}>
        <ListFilter size={14} /> Xem thêm {hidden} agent
      </button>}
    </div>
  </div>;
}
