import React, { useEffect, useRef, useState } from 'react';
import { BookMarked, Bot, Copy, Layers, Pencil, Pin, Plus, Trash2, X } from 'lucide-react';
import { dailyPresets } from './factory-model.js';

function draftFor(preset) {
  return { ...preset, shared: Boolean(preset.id && !preset.workspace) };
}

export default function FactoryLibrary({ presets, flow, index, skills, close, persist, apply, initial, demo }) {
  const panel = useRef(null);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  function snapshot(kind) {
    const single = kind === 'agent';
    return { kind, name: single ? flow.steps[index].name : flow.name, steps: single ? [flow.steps[index]] : flow.steps,
      description: '', shared: false };
  }
  const [draft, setDraft] = useState(() => initial === 'browse' ? null : snapshot(initial));
  useEffect(() => { panel.current.showModal(); }, []);
  const patch = (fields) => setDraft({ ...draft, ...fields });
  const step = draft?.steps[0];
  const patchStep = (fields) => patch({ steps: [{ ...step, ...fields }] });
  const single = draft?.kind === 'agent';
  const rows = [...presets, ...dailyPresets].filter((row) =>
    (filter === 'all' || row.kind === filter || (filter === 'pinned' && row.pinned)) &&
    [row.name, row.description, ...row.steps.flatMap((entry) => [entry.name, entry.agent, entry.skill])].join(' ')
      .toLowerCase().includes(search.trim().toLowerCase())).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));

  async function write(action, payload) {
    setError('');
    setSaving(true);
    try {
      await persist(action, payload);
      if (action === 'savePreset') {
        setDraft(null); setFilter(payload.kind); setSearch('');
      }
    } catch (failure) { setError(failure.message); }
    finally { setSaving(false); }
  }
  return <dialog ref={panel} className="dialog factory-library" aria-label="Thư viện Factory" onClose={close}>
    <header className="factory-bar"><BookMarked size={18} /><h2>{draft ? (single ? 'Lưu agent' : 'Lưu bộ skill') : 'Thư viện Factory'}</h2>
      <button type="button" className="icon-button" aria-label="Đóng thư viện" onClick={close}><X size={16} /></button>
    </header>
    {error && <p className="sdlc-feedback" role="alert">{error}</p>}
    {draft ? <form onSubmit={(event) => { event.preventDefault(); void write('savePreset', draft); }}>
      <fieldset className="preset-form" disabled={saving}>
        <label>Tên mẫu<input required maxLength={100} value={draft.name} onChange={(event) => patch({ name: event.target.value })} /></label>
        <label>Mô tả<input maxLength={500} value={draft.description || ''} onChange={(event) => patch({ description: event.target.value })} /></label>
        {single ? <>
          <div className="sdlc-form-row">
            <label>Agent Claude Code<input list="orbit-sdlc-agents" value={step.agent || ''} maxLength={100} placeholder="Tên đã cài, có thể để trống" onChange={(event) => patchStep({ agent: event.target.value })} /></label>
            <label>Skill<input list="preset-skills" value={step.skill || ''} maxLength={120} placeholder="Có thể để trống" onChange={(event) => patchStep({ skill: event.target.value })} /></label>
            <datalist id="preset-skills">{skills.map((name) => <option key={name} value={name} />)}</datalist>
          </div>
          <label>Vai trò và chỉ dẫn<textarea rows={3} maxLength={8000} value={step.role || ''} onChange={(event) => patchStep({ role: event.target.value })} /></label>
          <label>Prompt mặc định<textarea required rows={4} maxLength={30000} value={step.prompt} onChange={(event) => patchStep({ prompt: event.target.value })} /></label>
          <p>Khi thêm trạm, mẫu mang theo cấu hình báo cáo và session. Khi gán vào trạm có sẵn, chỉ thay agent, vai trò, skill và prompt.</p>
        </> : <>
          <p>{draft.steps.length} trạm · Bao gồm prompt, vai trò, skill, đầu ra, bố cục và các liên kết.</p>
          <ol>{draft.steps.map((row, i) => <li key={i}>{row.name} · {row.skill || 'Chỉ prompt'}</li>)}</ol>
          {draft.id && <button type="button" className="button secondary" onClick={() => patch({ steps: flow.steps })}>Lấy các trạm từ luồng đang thiết kế</button>}
        </>}
        <label>Phạm vi<select value={draft.shared ? 'shared' : 'project'} onChange={(event) => patch({ shared: event.target.value === 'shared' })}>
          <option value="project">Chỉ checkout này</option><option value="shared">Mọi checkout trên máy</option>
        </select></label>
        {draft.shared && draft.steps.some((s) => s.memory?.length) && <p>Mẫu dùng chung sẽ bỏ liên kết Project Memory của checkout này.</p>}
        <div className="factory-actions">
          <button type="button" className="button secondary" onClick={() => { setDraft(null); setError(''); }}>Quay lại</button>
          <button type="submit" className="button primary">Lưu mẫu</button>
        </div>
      </fieldset>
    </form> : <div className="preset-browse">
      <div className="factory-actions">
        <input type="search" aria-label="Tìm mẫu" placeholder="Tìm tên, agent, skill…" value={search} onChange={(event) => setSearch(event.target.value)} />
        <button type="button" className="button secondary" onClick={() => setDraft(snapshot('agent'))}><Plus size={14} /> Lưu agent từ trạm {index + 1}</button>
        <button type="button" className="button secondary" onClick={() => setDraft(snapshot('bundle'))}><Layers size={14} /> Lưu bộ skill</button>
      </div>
      <p>Luồng đang thiết kế · {flow.name} / Trạm {index + 1} · {flow.steps[index].name}</p>
      <div className="sdlc-tabs">{[['all','Tất cả'],['pinned','Đã ghim'],['agent','Agent'],['bundle','Bộ skill']].map(([key, text]) =>
        <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{text}</button>)}</div>
      <div className="preset-list">
        {!rows.length && <p>Chưa có mẫu phù hợp.</p>}
        {rows.map((row) => {
          const isAgent = row.kind === 'agent';
          const missing = [...new Set(row.steps.map(({ skill }) => skill).filter((key) => key && !skills.includes(key)))];
          return <section key={row.id || row.name} className="preset-entry" data-kind={row.kind}>
            <header>{isAgent ? <Bot size={18} /> : <Layers size={18} />}<h3>{row.name}</h3>
              {row.id && <button type="button" disabled={saving} className="icon-button" aria-label={'Ghim ' + row.name} aria-pressed={!!row.pinned}
                onClick={() => write('pinPreset', { id: row.id })}><Pin size={13} /></button>}</header>
            <small>{isAgent ? 'Agent' : row.steps.length + ' trạm'} · {!row.id ? 'Có sẵn' : row.workspace ? 'Checkout này' : 'Mọi checkout'}</small>
            <p>{row.description}</p>
            <details><summary>Xem cấu hình</summary>{row.steps.map((entry, i) => <div key={i}>
              <b>{entry.name} · {entry.agent} {entry.skill ? '/' + entry.skill : 'Chỉ prompt'}</b>
              <p>{entry.role}</p><p>{entry.prompt}</p>
            </div>)}</details>
            {!!missing.length && <small className="preset-warning">Chưa tìm thấy skill {missing.join(', ')}</small>}
            <div className="factory-actions">
              {isAgent && <button type="button" className="button secondary" disabled={saving} onClick={() => apply(row, 'solo')}>Luồng riêng</button>}
              {isAgent && <button type="button" className="button secondary" disabled={saving || flow.steps.length >= 25}
                onClick={() => apply(row, 'append')}>Thêm trạm</button>}
              <button type="button" className="button primary" disabled={saving} onClick={() => apply(row, isAgent ? 'assign' : 'new')}>
                {isAgent ? 'Gán trạm ' + (index + 1) : 'Tạo luồng'}</button>
              <button type="button" className="icon-button" aria-label={(row.id ? 'Sửa ' : 'Sao chép ') + row.name} disabled={saving}
                onClick={() => setDraft(draftFor(row))}>{row.id ? <Pencil size={14} /> : <Copy size={14} />}</button>
              {row.id && <button type="button" className="icon-button" aria-label={'Xóa ' + row.name} disabled={saving}
                onClick={() => { if (window.confirm('Xóa mẫu “' + row.name + '” khỏi thư viện? Các luồng đã tạo vẫn được giữ.')) void write('removePreset', { id: row.id }); }}>
                <Trash2 size={14} /></button>}
            </div>
          </section>;
        })}
      </div>
      <p>{demo ? 'Bản mẫu chỉ lưu trong lần mở trang này.' : 'Mẫu lưu trong SQLite trên máy.'} Thay đổi mẫu không ảnh hưởng đến luồng đã tạo.</p>
    </div>}
  </dialog>;
}
