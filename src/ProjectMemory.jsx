import React, { createContext, useContext, useEffect, useState } from 'react';
import { Archive, ArrowUpRight, BookMarked, BookmarkPlus, Boxes, Bug, ChevronRight, FileText, History, Lightbulb, Pencil, Plus, RotateCcw, Search, Workflow } from 'lucide-react';
import { maxNotes, memoryKinds, memoryLimit, resolveMemory, memoryBlock } from '../server/project-memory.mjs';
import { Dialog } from './CockpitTests';
import './memory.css';

const Library = createContext(null);
const icons = { architecture: Boxes, business: Workflow, convention: FileText, incident: Bug, lesson: Lightbulb };
const latest = (note) => note.versions.at(-1);
const when = (ms) => new Date(ms).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
const matches = (note, query) => [latest(note).title, latest(note).body, latest(note).module, note.source?.item]
  .join(' ').toLowerCase().includes(query.toLowerCase().trim());
const scopes = (items) => [...new Set(items.map((row) => row.module))].sort();

function Editor({ draft, items, close, save, pending, error }) {
  const [entry, change] = useState(draft.entry);
  const field = (key) => ({ value: entry[key], onChange: (e) => change({ ...entry, [key]: e.target.value }) });
  const modules = [...new Set([...scopes(items), entry.module].filter(Boolean))];
  return <Dialog title={draft.note ? 'Chỉnh sửa ghi chú' : 'Thêm vào Project Memory'} close={(e) => { e.preventDefault(); if (!pending) close(); }}>
    <form className="pm-form" onSubmit={(e) => {
      e.preventDefault();
      save('saveMemory', { ...entry, source: draft.source, id: draft.note?.id, version: draft.note?.version });
    }}>
      {draft.source && <p>Trích từ {draft.source.item} · {draft.source.step}. Hãy rút gọn kết quả và bỏ thông tin nhạy cảm trước khi lưu.</p>}
      <label>Tiêu đề<input autoFocus required maxLength={120} {...field('title')} placeholder="Ví dụ · Quy tắc phân quyền khi duyệt bài" /></label>
      <div className="sdlc-form-row">
        <label>Loại kiến thức<select {...field('kind')}>{Object.entries(memoryKinds).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Phạm vi<select {...field('module')}><option value="">Toàn checkout</option>{modules.map((m) => <option key={m}>{m}</option>)}</select></label>
      </div>
      <label>Nội dung<textarea rows={9} required maxLength={4000} {...field('body')} placeholder="Ghi lại bối cảnh, quyết định và cách kiểm chứng…" /></label>
      {entry.body.length > 4000 && <span role="alert">Rút gọn kết quả còn tối đa 4.000 ký tự để lưu.</span>}
      <small>{entry.body.length.toLocaleString('vi-VN')} / 4.000 ký tự · Không lưu mật khẩu, khóa API hay dữ liệu khách hàng.</small>
      <p>{draft.note ? 'Bản mới chỉ được dùng khi bạn cập nhật trạm. Các bản cũ vẫn được lưu.' : 'Ghi chú chỉ được gửi cho Claude khi bạn chọn trong trạm và chạy luồng.'}</p>
      {error && <span role="alert">{error}</span>}
      <footer className="pm-actions"><button type="button" className="button secondary" disabled={pending} onClick={close}>Hủy</button>
        <button className="button primary" disabled={pending || !entry.title.trim() || !entry.body.trim() || entry.body.length > 4000}>{draft.note ? 'Lưu bản mới' : 'Lưu ghi chú'}</button></footer>
    </form>
  </Dialog>;
}

export function MemoryProvider({ workspace, items, api, version, refresh, children, go, setMessage }) {
  const [notes, update] = useState(null);
  const [draft, edit] = useState(null);
  const [selected, select] = useState('');
  const [pending, setPending] = useState(false);
  const [error, fail] = useState('');
  const [revision, reload] = useState(0);
  useEffect(() => {
    if (!workspace) return;
    let current = true;
    api('memories', { workspace }).then((rows) => {
      if (current) update(rows.sort((a,b) => b.updated - a.updated));
    }).catch((err) => { if (current) fail(err.message); });
    return () => { current = false; };
  }, [workspace, api, version, refresh, revision]);
  function editor(value) { fail(''); edit(value); }
  async function save(action, input) {
    setPending(true); fail('');
    try {
      const { id } = await api(action, { ...input, workspace });
      select(id); edit(null); reload((n) => n + 1);
      setMessage(action === 'saveMemory' ? 'Đã lưu ghi chú trong Project Memory.' : input.archived ? 'Đã lưu trữ ghi chú.' : 'Đã khôi phục ghi chú.');
    } catch (err) { fail(err.message); }
    finally { setPending(false); }
  }
  return <Library.Provider value={{ notes, selected, select, editor, save, pending, error, go }}>
    {children}
    {draft && <Editor draft={draft} items={items || []} close={() => editor(null)} {...{ save, pending, error }} />}
  </Library.Provider>;
}

function MemoryText({ entries }) {
  return <div className="pm-references">{entries.map((e) => <div key={e.id}>
    <strong>{e.title} · v{e.revision}</strong><pre>{e.body}</pre>
  </div>)}</div>;
}

export function StationMemory({ run, index, record }) {
  const library = useContext(Library);
  if (!record) return null;
  return <>
    {!!record.memory?.length && <details className="pm-used"><summary><ChevronRight size={14} />Project Memory · {record.memory.length} ghi chú{record.reused ? ' từ bước dùng lại' : ''}</summary>
      <MemoryText entries={record.memory} />
      <details><summary>Đoạn ghép vào prompt</summary><pre>{memoryBlock(record.memory)}</pre></details>
    </details>}
    {library && !!record.result && ['passed','failed','waiting'].includes(record.status) && <button className="sdlc-link-button pm-capture" onClick={() => {
      const source = { runId: run.id, index, item: run.item, step: record.name };
      library.editor({ source, entry: { title: ('#' + run.item.split('/').at(-1) + ' · ' + record.name).slice(0,120),
        kind: record.status === 'failed' ? 'incident' : 'lesson', module: run.item.split('/')[0], body: record.result } });
    }}><BookmarkPlus size={14} /> Lưu vào Memory</button>}
  </>;
}

export function MemoryPicker({ step, patch }) {
  const library = useContext(Library);
  const [query, search] = useState('');
  if (!library) return null;
  const { notes, go, error } = library;
  const refs = step.memory || [];
  const change = (value) => patch('memory', value.length ? value : undefined);
  const resolved = refs.map((ref) => ({ ...ref, note: notes?.find((n) => n.id === ref.id) }));
  const entries = resolved.flatMap(({ note, revision, id }) => {
    const version = note?.versions[revision - 1];
    return version ? [{ ...version, id }] : [];
  });
  const candidates = notes?.filter((n) => !n.archived && !refs.some((r) => r.id === n.id) && matches(n, query));
  const size = Math.max(...['', ...scopes(entries)].map((module) => resolveMemory(notes || [], step, module + '/1').size));
  return <details className="sdlc-hook pm-picker">
    <summary><BookMarked size={14} />Project Memory · {refs.length}/{maxNotes}</summary>
    <p>Ghim bản đã chọn vào trạm. Ghi chú khác module sẽ được bỏ qua. Khi giữ session, Claude vẫn có thể thấy nội dung từ bước trước.</p>
    {error && <span role="alert">{error}</span>}
    {resolved.map(({ note, revision, id }) => {
      const entry = note?.versions[revision - 1];
      return <div className="pm-pinned" key={id}>
        <label><input type="checkbox" checked onChange={() => change(refs.filter((r) => r.id !== id))} />
          {entry ? entry.title + ' · v' + revision : 'Thiếu ghi chú'}{note?.archived && ' · Đã lưu trữ'}</label>
        {entry && <small>{entry.module || 'Toàn checkout'}</small>}
        {note && !note.archived && latest(note).revision !== revision && <button type="button" className="sdlc-link-button" onClick={() =>
          change(refs.map((r) => r.id === id ? { id, revision: latest(note).revision } : r))}>Cập nhật lên v{latest(note).revision}</button>}
      </div>;
    })}
    <input type="search" placeholder="Tìm ghi chú…" aria-label="Tìm ghi chú cho trạm" value={query} onChange={(e) => search(e.target.value)} />
    <div className="pm-options">{candidates?.map((note) => {
      const e = latest(note);
      return <label key={note.id} title={e.body}><input type="checkbox" disabled={refs.length >= maxNotes}
        onChange={() => change([...refs, { id: note.id, revision: e.revision }])} />
        <span>{e.title}<small>{e.module || 'Toàn checkout'} · v{e.revision}</small></span></label>;
    })}</div>
    {!candidates?.length && <p>{notes ? 'Không còn ghi chú phù hợp.' : 'Đang đọc ghi chú…'}</p>}
    {!!entries.length && <details><summary>Xem nội dung · tối đa {size} / {memoryLimit} ký tự</summary><MemoryText entries={entries} /></details>}
    {size > memoryLimit && <p role="alert">Giảm nội dung trước khi chạy.</p>}
    <button type="button" className="sdlc-link-button" onClick={() => go('memory')}>Quản lý ghi chú <ArrowUpRight size={13} /></button>
  </details>;
}

function NoteDetail({ note, state, openSource, editor, save, pending, design }) {
  const [revision, view] = useState(0);
  const entry = note.versions[revision - 1] || latest(note);
  const previous = entry !== latest(note);
  const links = [...state.flows, ...state.jobs.filter((j) => j.enabled)].flatMap((row) => {
    const flow = row.flow || row;
    return flow.steps.flatMap((s) => {
      const ref = s.memory?.find((r) => r.id === note.id);
      return ref ? [(row.item ? 'Lịch · ' + row.item + ' · ' : '') + flow.name + ' → ' + s.name + ' · v' + ref.revision] : [];
    });
  });
  const Icon = icons[entry.kind];
  return <section className="panel pm-detail" data-kind={entry.kind}>
    <div className="pm-actions"><span className="pm-kind"><Icon size={15} />{memoryKinds[entry.kind]}</span>
      <span>{entry.module || 'Toàn checkout'}</span>
      <select aria-label="Phiên bản ghi chú" value={entry.revision} onChange={(e) => view(Number(e.target.value))}>
        {[...note.versions].reverse().map((v) => <option key={v.revision} value={v.revision}>v{v.revision} · {when(v.at)}</option>)}
      </select>
    </div>
    <h2>{entry.title}</h2>
    {previous && <p>Bạn đang xem bản cũ. Lưu lại để tạo phiên bản mới từ nội dung này.</p>}
    <pre>{entry.body}</pre>
    {note.source && <button className="sdlc-link-button pm-source" onClick={() => openSource(note.source)}>
      <History size={14} />{note.source.item} · {note.source.step}<ArrowUpRight size={13} /></button>}
    <div className="pm-actions pm-edit">
      {!note.archived && <button className="button secondary" onClick={() => editor({ note, entry })}><Pencil size={14} />{previous ? 'Khôi phục bản này' : 'Chỉnh sửa'}</button>}
      <button className="button secondary" disabled={pending} onClick={() => {
        if (!note.archived && !window.confirm('Lưu trữ ghi chú sẽ chặn các trạm và lịch cần ghi chú này ở lần kiểm tra tiếp theo. Tiếp tục?')) return;
        save('archiveMemory', { id: note.id, version: note.version, archived: !note.archived });
      }}>{note.archived ? <><RotateCcw size={14} />Khôi phục</> : <><Archive size={14}/>Lưu trữ</>}</button>
    </div>
    <div className="pm-links">
      <strong>Đang dùng trong luồng và lịch · {links.length}</strong>
      {links.map((text,i) => <p key={i}>{text}</p>)}
      {!note.archived && <><p>Để dùng ghi chú, chọn trạm trong Factory → Thiết kế → Project Memory, rồi lưu luồng.</p>
        <button className="sdlc-link-button" onClick={design}>Mở thiết kế Factory <ArrowUpRight size={14} /></button></>}
    </div>
  </section>;
}

export default function ProjectMemory({ state, items, openSource, design, sample }) {
  const context = useContext(Library);
  const { notes, selected, select, editor, error, ...actions } = context || { notes: sample };
  const [query, search] = useState('');
  const [kind, category] = useState('');
  const [module, scope] = useState('*');
  const [archived, archive] = useState(false);
  const modules = [...new Set([...scopes(items), ...scopes((notes || []).map(latest))].filter(Boolean))];
  const results = (notes || []).filter((n) => n.archived === archived && (!kind || latest(n).kind === kind) &&
    (module === '*' || latest(n).module === module) && matches(n,query));
  const current = results.find((n) => n.id === selected) || results[0];
  return <div className="pm">
    <div className="pm-actions pm-filters">
      <div className="sdlc-search"><Search size={15} /><input type="search" aria-label="Tìm trong Memory" placeholder="Tìm nội dung hoặc mã work item…" value={query} onChange={(e) => search(e.target.value)} /></div>
      <select aria-label="Lọc loại kiến thức" value={kind} onChange={(e) => category(e.target.value)}><option value="">Tất cả loại</option>
        {Object.entries(memoryKinds).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>
      <select aria-label="Lọc phạm vi ghi chú" value={module} onChange={(e) => scope(e.target.value)}>
        <option value="*">Mọi phạm vi</option><option value="">Toàn checkout</option>{modules.map((m) => <option key={m}>{m}</option>)}</select>
      <button className="button primary" onClick={() => {
        category(''); scope('*'); search(''); archive(false);
        editor({ entry: { title: '', kind: kind || 'lesson', body: '', module: module === '*' ? '' : module } });
      }}><Plus size={15}/>Thêm ghi chú</button>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="pm-grid">
      <section className="panel pm-list">
        <div className="sdlc-tabs">{[false,true].map((flag) => <button key={String(flag)} aria-pressed={flag === archived} onClick={() => archive(flag)}>
          {flag ? 'Đã lưu trữ' : 'Thư viện'} · {notes?.filter((n) => n.archived === flag).length || 0}</button>)}</div>
        <div>{results.map((n) => {
          const e = latest(n), Icon = icons[e.kind];
          return <button key={n.id} className="pm-row" data-kind={e.kind} aria-pressed={n === current} onClick={() => select(n.id)}>
            <Icon size={17} /><span><small>{memoryKinds[e.kind]} · v{e.revision}</small><strong>{e.title}</strong><small>{e.module || 'Toàn checkout'}</small></span>
            <ChevronRight size={13}/></button>;
        })}</div>
        {!results.length && <p>{notes ? 'Không có ghi chú phù hợp.' : 'Đang đọc ghi chú…'}</p>}
      </section>
      {current ? <NoteDetail key={current.id + ':' + current.version} note={current} {...{ state, openSource, editor, design, ...actions }} /> :
        <section className="panel pm-blank"><BookMarked size={28} /><h2>{notes?.length ? 'Thử đổi bộ lọc' : 'Lưu kiến thức của dự án'}</h2>
          <p>Thêm ghi chú tại đây hoặc chọn “Lưu vào Memory” từ kết quả một trạm trong Cockpit. Bạn quyết định nội dung nào được đưa vào từng lần chạy.</p></section>}
    </div>
  </div>;
}
