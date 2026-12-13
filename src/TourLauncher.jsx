import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight, BookMarked, Building2, Check, ChevronLeft, ChevronRight, CirclePlay, Compass, Factory, FileClock,
  Folders, GitCompare, Rocket, LayoutDashboard, List, LocateFixed, ShieldCheck, SkipBack, Workflow, Wrench, X, Zap,
} from 'lucide-react';
import { drawEmployee } from './pixel-person';
import { localSteps, placement, readProgress, tours } from './tour-model';
import './tour.css';

const Scenes = lazy(() => import('./TourScenes.jsx'));
const icons = { automation: Zap, memory: BookMarked, release: Rocket, overview: LayoutDashboard, office: Building2, replay: SkipBack, skills: Wrench, checkout: Folders,
  items: FileClock, cockpit: LayoutDashboard, design: Workflow, factory: Factory, gate: ShieldCheck, repair: Wrench, results: GitCompare };
const storageKey = 'orbit.tours.v1';

function visible(root, selector) {
  return [...root.querySelectorAll(selector)].find((node) => node.checkVisibility() && node.getClientRects().length);
}

function currentView() {
  const root = document.getElementById('root');
  const tools = root.querySelector('.library-toolbar [aria-pressed="true"]')?.textContent === 'Tools';
  const home = root.querySelector('.overview-heading');
  const seen = new Set();
  const steps = localSteps.filter(({ scene, target }) => {
    if (scene === (tools ? 'skills' : 'tools')) return false;
    if (target === '[data-tour=sdlc]' && !home) return false;
    if (target === '[data-tour=source]' && seen.size && (!home || root.querySelector('.source-path'))) return false;
    const node = visible(root, target);
    if (!node || seen.has(node) || node.closest('[hidden]')) return false;
    seen.add(node);
    return true;
  });
  return { name: root.querySelector('.breadcrumbs strong')?.textContent || 'Orbit', steps };
}

function Guide() {
  const canvas = useRef(null);
  useLayoutEffect(() => {
    drawEmployee(canvas.current.getContext('2d'), { x: 15, y: 30, route: [], agent: { index: 1, status: 'active', work: {} } }, 0, false);
  }, []);
  return <canvas ref={canvas} width="32" height="38" aria-hidden="true" />;
}

function Menu({ start, close, progress, local }) {
  const resume = tours.find(({ id }) => id === progress.resume?.id);
  return <section className="tour-menu">
    <header><Guide /><div><h2>Hướng dẫn Orbit</h2>
      <p>{progress.completed.length}/{tours.length} chủ đề đã xem</p></div>
      <button className="icon-button" onClick={close} aria-label="Đóng hướng dẫn"><X size={18} /></button>
    </header>
    {local.steps.length > 0 && <button className="tour-here" onClick={() => start(local)}>
      <LocateFixed size={19} /> Hướng dẫn màn này <small>{local.name} · {local.steps.length} bước</small><ArrowRight size={17} />
    </button>}
    {resume && <button className="tour-resume" onClick={() => start(resume, progress.resume.index)}>
      <CirclePlay size={18} /> Tiếp tục · {resume.name} <small>Bước {progress.resume.index + 1}/{resume.steps.length}</small>
    </button>}
    <h3>Khám phá theo chủ đề</h3>
    <p>Các tour bên dưới dùng dữ liệu mẫu, không gọi Claude hay thay đổi dự án.</p>
    <div className="tour-grid">{tours.map((tour) => {
      const Icon = icons[tour.id];
      const done = progress.completed.includes(tour.id);
      return <button key={tour.id} data-topic={tour.id} onClick={() => start(tour)}>
        <Icon size={19} /><span>{tour.name}<small>{tour.steps.length} bước{done && ' · Đã xem'}</small></span>
        {done ? <Check size={16} color="var(--accent)" /> : <ChevronRight size={15} />}
      </button>;
    })}</div>
  </section>;
}

function Spotlight({ stage, step, sample, children }) {
  const card = useRef(null);
  const [position, setPosition] = useState(null);
  useLayoutEffect(() => {
    const root = sample ? stage.current : document.getElementById('root');
    const tip = card.current;
    tip.querySelector('.tour-next').focus({ preventScroll: true });
    let target, frame;
    function update() {
      const node = visible(root, step.target);
      if (target !== node) {
        if (target) resize.unobserve(target);
        target = node;
        if (target) {
          resize.observe(target);
          target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        }
      }
      if (!target) {
        setPosition(null);
        return;
      }
      const rect = target.getBoundingClientRect();
      const box = tip.getBoundingClientRect();
      const next = placement(rect, box, innerWidth, innerHeight);
      setPosition(next);
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    const resize = new ResizeObserver(schedule);
    resize.observe(tip);
    resize.observe(root);
    const mutation = new MutationObserver(schedule);
    mutation.observe(root, { childList: true, subtree: true });
    if (sample && step.expand) {
      const details = root.querySelector(step.expand);
      if (details) details.open = true;
    }
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    update();
    return () => {
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      resize.disconnect();
      mutation.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [step, sample, stage]);

  return <>
    {position ? <div aria-hidden="true" className="tour-spot" style={position.spot} /> : <div className="tour-shade" />}
    <section className="tour-card" ref={card} style={position?.card} aria-label={step.title}>{children}</section>
  </>;
}

class SceneBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <div className="tour-shade"><p>Không tải được màn mẫu. Hãy mở lại hướng dẫn.</p>
      <button className="button secondary" onClick={this.props.close}>Đóng</button></div> : this.props.children;
  }
}

function TourDialog({ initial, close, Inspector, Timeline }) {
  const dialog = useRef(null);
  const stage = useRef(null);
  const [local, setLocal] = useState(currentView);
  const positions = useRef(new Map());
  const [topic, select] = useState(initial);
  const [index, go] = useState(0);
  const [progress, setProgress] = useState(() => {
    try { return readProgress(localStorage.getItem(storageKey)); } catch { return readProgress(); }
  });
  const step = topic?.steps[index];
  const sample = Boolean(topic?.id);
  const last = index === topic?.steps.length - 1;

  useLayoutEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    return () => panel.close();
  }, []);
  useLayoutEffect(() => {
    if (!topic) dialog.current.querySelector('.tour-here, .tour-grid button')?.focus({ preventScroll: true });
    const saved = positions.current;
    return () => {
      if (topic === local) {
        saved.forEach((point, node) => node.scrollTo(point));
        saved.clear();
      }
    };
  }, [local, topic]);

  useEffect(() => {
    if (sample) setProgress((value) => ({ ...value, resume: { id: topic.id, index } }));
  }, [sample, topic, index]);
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(progress)); } catch { /* Storage may be disabled. */ }
  }, [progress]);

  function start(next, at = 0) {
    if (next === local) {
      next = currentView();
      setLocal(next);
      if (!next.steps.length) return;
      const root = document.getElementById('root');
      for (const { target } of next.steps) {
        for (let node = visible(root, target)?.parentElement; node; node = node.parentElement) {
          if (node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth) {
            positions.current.set(node, { top: node.scrollTop, left: node.scrollLeft, behavior: 'instant' });
          }
        }
      }
    }
    select(next);
    go(at);
  }
  function advance() {
    if (!last) return go(index + 1);
    if (sample) setProgress({ completed: [...new Set([...progress.completed, topic.id])], resume: null });
    start(null);
  }
  function keyboard(event) {
    if (!step || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      if (event.key === 'ArrowLeft') go(Math.max(0, index - 1));
      else advance();
    }
  }
  return <dialog className="tour-dialog" ref={dialog} aria-label="Hướng dẫn Orbit" onCancel={close} onKeyDown={keyboard}>
    {!step ? <div className="tour-shade"><Menu {...{ start, close, progress, local }} /></div> :
      <SceneBoundary key={step.scene} close={close}>
        <Suspense fallback={<div className="tour-shade"><p>Đang mở hướng dẫn…</p><button className="button secondary" onClick={close}>Đóng</button></div>}>
          {sample && <div className="tour-stage" inert aria-hidden="true" ref={stage}>
            <div><Scenes scene={step.scene} {...{ Inspector, Timeline }} /></div>
          </div>}
          <Spotlight key={index} {...{ stage, step, sample }}>
            <header><span>{sample ? 'Mẫu' : 'Tại chỗ'}</span>{topic.name}
              <button className="icon-button" onClick={close} aria-label="Thoát tour" title="Thoát tour (Esc)"><X size={17} /></button>
            </header>
            <div className="tour-progress">{topic.steps.map((item, i) =>
              <button key={i} className={i <= index ? 'filled' : ''} aria-current={index === i ? 'step' : undefined}
                title={item.title} aria-label={'Bước ' + (i + 1) + ' · ' + item.title} onClick={() => go(i)} />)}</div>
            <div aria-live="polite"><h2>{step.title}</h2><p>{step.text}</p></div>
            <footer>
              <button className="tour-list" onClick={() => start(null)} aria-label="Danh sách chủ đề" title="Danh sách chủ đề"><List size={18} /></button>
              <small>Bước {index + 1}/{topic.steps.length}</small>
              <button className="tour-prev" disabled={!index} aria-label="Bước trước" title="Bước trước (←)" onClick={() => go(index - 1)}><ChevronLeft size={17} /></button>
              <button className="tour-next" onClick={advance}>{last ? 'Hoàn tất' : 'Tiếp'}{last ? <Check size={15} /> : <ChevronRight size={15} />}</button>
            </footer>
          </Spotlight>
        </Suspense>
      </SceneBoundary>}
  </dialog>;
}

export default function TourLauncher(props) {
  const [open, setOpen] = useState(null);
  useEffect(() => {
    const url = new URL(location.href);
    const topic = tours.find(({ id }) => id === url.searchParams.get('tour'));
    if (topic || url.searchParams.get('tour') === 'menu') {
      setOpen({ initial: topic });
      url.searchParams.delete('tour');
      history.replaceState(history.state, '', url);
    }
    function shortcut(event) {
      if (event.key !== 'F1' || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      if (!document.querySelector('dialog[open]')) setOpen({});
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  return <>
    <button className="tour-trigger" title="Hướng dẫn (F1)" aria-label="Hướng dẫn" onClick={() => setOpen({})}>
      <Compass size={16} /><span>Hướng dẫn</span><kbd>F1</kbd>
    </button>
    {open && createPortal(<TourDialog {...props} {...open} close={() => setOpen(null)} />, document.body)}
  </>;
}
