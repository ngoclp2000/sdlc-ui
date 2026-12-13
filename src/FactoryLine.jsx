import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, CircleAlert, GripVertical, Loader, LocateFixed, ShieldCheck } from 'lucide-react';
import { useOfficeMotion } from './OfficeMotion.jsx';
import { drawStation, machineType } from './factory-art.js';

const number = (index) => String(index + 1).padStart(2, '0');

function Machine({ index, type, status, agents, selectedAgent, animated }) {
  const canvas = useRef(null);
  const crew = useRef(null);
  crew.current = { agents, selectedAgent };
  const repaint = useRef(null);
  useEffect(() => { repaint.current?.(); }, [agents, selectedAgent]);
  useEffect(() => {
    const context = canvas.current.getContext('2d');
    let phase = 0;
    function paint() { drawStation(context, index, type, status, phase, crew.current); }
    repaint.current = paint;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (height) context.canvas.width = Math.max(112, Math.round(96 * width / height));
      paint();
    });
    observer.observe(context.canvas);
    const timer = status === 'running' && animated && setInterval(() => {
      if (!document.hidden) { phase++; paint(); }
    }, 160);
    return () => { observer.disconnect(); if (timer) clearInterval(timer); };
  }, [index, type, status, animated]);
  return <canvas aria-hidden="true" width="112" height="96" ref={canvas} />;
}

export default function FactoryLine({ line, selected, select, move, position, item, title, follow, active, session, following, selectedAgent }) {
  const motion = useOfficeMotion();
  const viewport = useRef(null);
  const drag = useRef(null);
  const [over, setOver] = useState(null);
  const [edges, setEdges] = useState({});
  const [animated, setAnimated] = useState(false);
  const count = line.length;
  const repair = line[position]?.record?.gate?.repair;
  const phase = repair?.rounds.at(-1)?.phases.at(-1);
  const fixing = active && phase?.status === 'running' && phase.key === 'fix';
  const bench = fixing ? line.findLastIndex(({ step }, i) => i < position && machineType(step, i) === 3) : -1;
  useEffect(() => {
    const container = viewport.current;
    function update() {
      setEdges({ left: container.scrollLeft > 1, right: container.scrollLeft + container.clientWidth < container.scrollWidth - 1 });
    }
    const observer = new ResizeObserver(update);
    observer.observe(container);
    container.addEventListener('scroll', update);
    update();
    return () => { observer.disconnect(); container.removeEventListener('scroll', update); };
  }, [count]);
  useEffect(() => {
    const container = viewport.current;
    function reveal() {
      const width = container.firstElementChild.offsetWidth / count;
      const left = selected * width;
      if (left < container.scrollLeft || left + width > container.scrollLeft + container.clientWidth) {
        container.scrollTo({ left: left + width / 2 - container.clientWidth / 2, behavior: motion.animated ? 'smooth' : 'instant' });
      }
    }
    const observer = new ResizeObserver(reveal);
    observer.observe(container);
    setAnimated(true);
    return () => observer.disconnect();
  }, [selected, count, motion.animated]);
  const scroll = (direction) => viewport.current.scrollBy({ left: direction * viewport.current.clientWidth * .75 });
  return <section className="panel production" aria-label="Dây chuyền SDLC">
    <div className="factory-bar">
      <h2>{title}</h2>
      {move && <span className="factory-hint"><GripVertical size={14} /> Kéo trạm để đổi thứ tự</span>}
      {follow && <button type="button" className="factory-follow" onClick={follow}><LocateFixed size={14} /> Theo trạm đang chạy</button>}
      <small>{count} trạm</small>
      {(edges.left || edges.right) && <>
        <button type="button" className="icon-button" aria-label="Cuộn sang trái" disabled={!edges.left} onClick={() => scroll(-1)}><ChevronLeft size={16} /></button>
        <button type="button" className="icon-button" aria-label="Cuộn sang phải" disabled={!edges.right} onClick={() => scroll(1)}><ChevronRight size={16} /></button>
      </>}
    </div>
    <div className="factory-viewport" ref={viewport}>
      <div className="factory-line" style={{ '--count': count }}>
        {line.map(({ step, status, label }, index) => {
          const agents = (selected === index ? session : position === index ? following : null)?.agents;
          const Icon = status === 'waiting' || (move && step.gate) ? ShieldCheck : move ? GripVertical : status === 'passed' ? Check : status === 'running' ? Loader :
            ['interrupted','failed'].includes(status) ? CircleAlert : null;
          return <button type="button" className="factory-station" key={step.id || index} aria-pressed={selected === index}
            data-status={status} data-over={over === index || undefined} draggable={Boolean(move)}
            onDragStart={(event) => {
              drag.current = index;
              event.dataTransfer.setData('text/plain', String(index));
              event.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(event) => {
              if (!move || drag.current == null) return;
              event.preventDefault();
              setOver(index);
            }}
            onDragEnd={() => { drag.current = null; setOver(null); }}
            onDrop={(event) => {
              if (!move || drag.current == null) return;
              event.preventDefault();
              move(drag.current, index);
              drag.current = null;
              setOver(null);
            }}
            onClick={() => select(index)}>
            <span className="factory-name" title={step.name}><b>{number(index)}</b><strong>{step.name || 'Chưa đặt tên'}</strong></span>
            <Machine index={index} type={machineType(step, index)} status={status} agents={agents}
              selectedAgent={selected === index ? selectedAgent : null} animated={motion.animated} />
            <span className="station-status" title={label}>{Icon && <Icon size={14} />}<span>{label}{agents && ' · ' + agents.length + ' agent'}</span></span>
          </button>;
        })}
        <div className="factory-rail" data-fixing={fixing} data-active={active && motion.animated || undefined} aria-hidden="true">
          {position != null && item && <div className="factory-crate" data-fixing={fixing} data-animated={animated || undefined}
            style={{ transform: 'translateX(' + ((bench >= 0 ? bench : position) * 100) + '%)' }}><b>{fixing && '↶ '}#{item.id}</b></div>}
        </div>
      </div>
    </div>
  </section>;
}
