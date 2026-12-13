import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, ArrowUpRight, CalendarDays, Download, GitBranch, Search, X } from 'lucide-react';
import markdown from '../CHANGELOG.md?raw';
import { kinds, parseNotes, selectNotes } from './release-notes';
import './release-notes.css';

const notes = parseNotes(markdown);
const latest = notes[0].version;
const oldest = notes.at(-1).version;
const labels = { 'Mới': 'new', 'Cải tiến': 'improved', 'Sửa lỗi': 'fixed' };
const displayDate = (iso) => iso.split('-').reverse().join('/');
const noteId = (version) => 'release-' + version;

function VersionNote({ note, current }) {
  return <article id={noteId(note.version)} className="rn-note" data-current={current} tabIndex={-1}>
    <header>
      <strong>v{note.version}</strong>
      {current && <span>Đang dùng</span>}
      <time dateTime={note.date}><CalendarDays size={13}/>{displayDate(note.date)}</time>
      <a href={note.url} target="_blank" rel="noopener noreferrer" aria-label={note.source + ' v' + note.version}>
        {note.source}<ArrowUpRight size={14}/>
      </a>
    </header>
    <h2>{note.title}</h2>
    <ul>{note.changes.map(({ kind, text }) => <li key={text}>
      <span data-kind={labels[kind]}>{kind}</span><p>{text}</p>
    </li>)}</ul>
  </article>;
}

export default function ReleaseNotes({ onChoose }) {
  const [query, search] = useState('');
  const [kind, filter] = useState('');
  const [since, setSince] = useState('');
  const [active, setActive] = useState(latest);
  const index = useRef(null);
  const toolbar = useRef(null);
  const visible = useMemo(() => selectNotes(notes, { query, kind, since }), [query, kind, since]);
  const filtered = !!(query || kind || since);
  function reset() { search(''); filter(''); setSince(''); }

  function select(version) {
    const target = document.getElementById(noteId(version));
    if (!target) return;
    target.focus({ preventScroll: true });
    setActive(version);
    target.scrollIntoView({ block: 'start' });
    const url = new URL(window.location.href);
    url.searchParams.set('version', version);
    window.history.replaceState(window.history.state, '', url);
  }

  // Keep the sticky toolbar clear of a linked version even when controls wrap.
  useLayoutEffect(() => {
    const node = toolbar.current;
    const measure = () => node.parentElement.style.setProperty('--rn-bar', node.offsetHeight + 'px');
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    const version = new URLSearchParams(window.location.search).get('version')?.replace(/^v/, '');
    if (notes.some((row) => row.version === version)) select(version);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const bar = toolbar.current;
    const list = [...bar.parentElement.querySelectorAll('.rn-note')];
    function track() {
      const edge = bar.getBoundingClientRect().bottom + 32;
      const focused = document.activeElement;
      const selected = list.includes(focused) && focused.getBoundingClientRect().top >= edge - 33 &&
        focused.getBoundingClientRect().top < window.innerHeight;
      const note = selected ? focused : list.find((el) => el.getBoundingClientRect().bottom > edge);
      setActive(note?.id.slice('release-'.length) || '');
    }
    track();
    window.addEventListener('scroll', track, { passive: true });
    window.addEventListener('resize', track);
    return () => { window.removeEventListener('scroll', track); window.removeEventListener('resize', track); };
  }, [visible]);

  useEffect(() => {
    const menu = index.current;
    const button = menu?.querySelector('[aria-current=true]');
    if (!button) return;
    const y = button.offsetTop - menu.scrollTop;
    if (y < 0 || y + button.offsetHeight > menu.clientHeight) menu.scrollTop = button.offsetTop - menu.clientHeight / 2;
  }, [active, visible]);

  function updateFilter(setter, value) {
    setter(value);
    const url = new URL(window.location.href);
    url.searchParams.delete('version');
    window.history.replaceState(window.history.state, '', url);
    if (toolbar.current.getBoundingClientRect().top <= 55) toolbar.current.scrollIntoView();
  }

  return <section className="rn" aria-labelledby="rn-title">
    <header className="rn-heading">
      <div><div className="run-code"><GitBranch size={14}/> ORBIT SDLC</div>
        <h1 id="rn-title">Release Notes</h1>
        <p>{notes.length} phiên bản từ v{oldest} đến v{latest}</p>
      </div>
      <button className="button secondary" onClick={() => onChoose('updates')}><Download size={15}/>Cập nhật Orbit</button>
    </header>
    <div ref={toolbar} className="rn-bar">
      <label><Search size={16}/><input type="search" value={query} placeholder="Tìm phiên bản, tính năng hoặc lỗi…" aria-label="Tìm trong Release Notes"
        onChange={(e) => updateFilter(search, e.target.value)}/></label>
      <select value={kind} aria-label="Loại thay đổi" onChange={(e) => updateFilter(filter, e.target.value)}>
        <option value="">Mọi thay đổi</option>
        {kinds.map((name) => <option key={name}>{name}</option>)}
      </select>
      <select value={since} aria-label="Thay đổi sau phiên bản" onChange={(e) => updateFilter(setSince, e.target.value)}>
        <option value="">Tất cả phiên bản</option>
        {notes.slice(1).map((row) => <option key={row.version} value={row.version}>Sau v{row.version}</option>)}
      </select>
      <select className="rn-jump" value="" aria-label="Đến phiên bản" disabled={!visible.length} onChange={(e) => select(e.target.value)}>
        <option value="">Đến phiên bản…</option>
        {visible.map((row) => <option key={row.version} value={row.version}>v{row.version} · {row.title}</option>)}
      </select>
      {filtered && <button className="icon-button" title="Xóa bộ lọc" aria-label="Xóa bộ lọc" onClick={() => updateFilter(reset)}><X size={16}/></button>}
      <span role="status">{visible.length}/{notes.length} phiên bản</span>
    </div>
    {visible.length ? <div className="rn-layout">
      <div className="rn-timeline">
        {visible.map((note) => <VersionNote key={note.version} note={note} current={note.version === latest}/>)}
        <button className="rn-top" onClick={() => window.scrollTo(0, 0)}><ArrowUp size={15}/>Về đầu trang</button>
      </div>
      <aside className="rn-directory">
        <h2>Đến phiên bản</h2>
        <nav ref={index} aria-label="Danh sách phiên bản">
          {visible.map(({ version, title }) => <button key={version} aria-current={version === active} title={title} onClick={() => select(version)}>
            <strong>v{version}</strong><span>{title}</span>
          </button>)}
        </nav>
      </aside>
    </div> : <div className="panel rn-empty"><Search size={24}/><h2>Không tìm thấy phiên bản phù hợp</h2>
      <button className="button secondary" onClick={() => updateFilter(reset)}>Xem tất cả phiên bản</button></div>}
  </section>;
}
