import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, FolderOpen, Terminal, X } from 'lucide-react';

import { localRequest } from './api';

const webSource = {
  apply: (folder) => localRequest('source', { action: 'apply', folder }),
  reset: () => localRequest('source', { action: 'reset' }),
};

const sourceLabels = {
  home: 'Mặc định',
  environment: 'CLAUDE_CONFIG_DIR',
  custom: 'Thư mục đã chọn',
};

export function SourcePath({ source, onOpen }) {
  return <div className="source-path" aria-label="Thư mục đang quét">
    <span className="section-icon"><FolderOpen size={17} /></span>
    <div className="source-path-main">
      <span>Đang quét transcript</span>
      <code title={source.projectsDir}>{source.projectsDir}</code>
    </div>
    <span className="source-origin">{sourceLabels[source.origin]}</span>
    {onOpen && <button type="button" className="button secondary" onClick={onOpen}>
      Đổi thư mục
    </button>}
  </div>;
}

export default function SourceDialog({ close, demoOnly, demo, choose, localWeb, currentSource, onChanged }) {
  const dialog = useRef(null);
  const bridge = !demoOnly && (window.orbitSource || (localWeb && webSource));
  const [folder, setFolder] = useState(currentSource?.configDir || '');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [interaction, setInteraction] = useState(null);
  const [interactionError, setInteractionError] = useState('');
  useEffect(() => { dialog.current.showModal(); }, []);
  const activeConfig = currentSource?.configDir;
  const claude = bridge && window.orbitClaude;
  useEffect(() => {
    if (activeConfig) setFolder(activeConfig);
  }, [activeConfig]);
  useEffect(() => {
    if (!claude || !activeConfig) return;
    let current = true;
    setInteraction(null);
    setInteractionError('');
    void claude.setup().then((result) => {
      if (!current) return;
      setInteraction(result);
      if (result.error) setInteractionError(result.error);
    }).catch((problem) => { if (current) setInteractionError(problem.message); });
    return () => { current = false; };
  }, [claude, activeConfig]);

  async function changeInteractions() {
    setBusy('hooks');
    setInteractionError('');
    try {
      const result = await claude.configure(activeConfig, !interaction.enabled);
      if (!result || result.error) throw new Error(result?.error || 'Không đổi được hook Claude Code.');
      setInteraction(result);
    } catch (problem) { setInteractionError(problem.message); }
    finally { setBusy(''); }
  }

  async function perform(action) {
    setBusy(action);
    setError('');
    setSaved(false);
    try {
      const result = action === 'choose' ? await bridge.chooseFolder() :
        action === 'reset' ? await bridge.reset() : await bridge.apply(folder);
      if (result.error) {
        setError(result.error);
      } else if (result.folder) {
        setFolder(result.folder);
      } else if (result.source) {
        onChanged(result.source);
        setFolder(result.source.configDir);
        setSaved(true);
      }
    } catch (failure) {
      setError(failure.message || 'Không thể đổi thư mục lúc này. Hãy thử lại.');
    } finally {
      setBusy('');
    }
  }

  return <dialog ref={dialog} className="dialog source-dialog" aria-labelledby="source-title"
    onClose={close} onCancel={(event) => { if (busy) event.preventDefault(); }}
    onClick={(event) => { if (!busy && event.target === dialog.current) dialog.current.close(); }}>
    <div className="dialog-inner">
      <div className="panel-heading"><span className="section-icon"><Terminal size={17} /></span>
        <h2 id="source-title">Nguồn dữ liệu</h2>
        <button type="button" className="icon-button close" aria-label="Đóng" disabled={Boolean(busy)} onClick={() => dialog.current.close()}><X size={18} /></button>
      </div>
      {demoOnly ? <p>Bản xem trước không đọc tệp trên máy. Dùng <code>npm run dev</code> và mở <code>http://127.0.0.1:3000</code> trên máy chạy Claude Code để đổi thư mục.</p> : <>
        {currentSource ? <SourcePath source={currentSource} /> : <p>Đang xác định thư mục Claude Code…</p>}
        {bridge ? <form className="source-form" onSubmit={(event) => {
          event.preventDefault();
          if (!busy && folder.trim()) void perform('apply');
        }}>
          <label htmlFor="claude-config-path">Thư mục Claude Code</label>
          <div className="source-input-row">
            <input id="claude-config-path" value={folder} spellCheck={false} autoComplete="off" disabled={Boolean(busy)}
              aria-describedby="source-help" onChange={(event) => { setFolder(event.target.value); setError(''); setSaved(false); }} />
            {bridge.chooseFolder && <button type="button" className="button secondary" disabled={Boolean(busy)} onClick={() => perform('choose')}><FolderOpen size={15} />Duyệt…</button>}
          </div>
          <p id="source-help">{localWeb ? <>Dán đường dẫn đến <code>~/.claude</code> hoặc thư mục <code>projects</code> trên máy chạy Orbit. Áp dụng cho tất cả tab dùng chung máy chủ web này.</> : <>Chọn thư mục cấu hình Claude Code hoặc thư mục <code>projects</code> bên trong.</>}</p>
          {currentSource?.platform === 'win32' && <p className="source-wsl">Với WSL, dán đường dẫn Windows tới thư mục của distro.
            <code>{'\\\\wsl.localhost\\Ubuntu\\home\\ban\\.claude'}</code>
          </p>}
          <div className="source-actions">
            <button className="button primary" type="submit" disabled={Boolean(busy) || !folder.trim()}>
              {busy === 'apply' ? 'Đang kiểm tra…' : 'Áp dụng'}
            </button>
            {currentSource?.origin === 'custom' && <button className="button secondary" type="button"
              disabled={Boolean(busy)} onClick={() => perform('reset')}>Về mặc định</button>}
          </div>
          {error && <p className="source-error" role="alert">{error}</p>}
          {saved && <p className="source-saved" role="status"><Check size={14} />Đã lưu thư mục. Orbit đang quét nguồn này.</p>}
        </form> : <p>Hãy mở Orbit trên localhost để đổi thư mục Claude Code.</p>}
      </>}
      {claude && <section className="source-interactions" aria-label="Đang chờ bạn">
        <h3>Đang chờ bạn</h3>
        <p>Dùng hook cục bộ trong settings.json của nguồn này để nhận yêu cầu và trả lời ngay trong Orbit.</p>
        <button type="button" className="button secondary" disabled={Boolean(busy) || !interaction || (!interaction.enabled && !interaction.ready)}
          onClick={() => void changeInteractions()}>{interaction?.enabled ? 'Tắt tương tác Claude Code' : 'Bật tương tác Claude Code'}</button>
        {interaction?.enabled && <p role="status">Đã bật. Mở lại session Claude Code nếu session đang chạy chưa nhận hook mới.</p>}
        {interactionError && <p role="alert" className="source-error">{interactionError}</p>}
      </section>}
      {!demoOnly && <div className="source-footer">
        <button type="button" className="button secondary" disabled={Boolean(busy)} onClick={() => { choose(demo ? '' : 'demo'); dialog.current.close(); }}>
          {demo ? 'Mở session cục bộ' : 'Mở dữ liệu mẫu'}<ArrowUpRight size={15} />
        </button>
      </div>}
    </div>
  </dialog>;
}
