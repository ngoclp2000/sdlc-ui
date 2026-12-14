import React, { useEffect, useState } from 'react';
import { BookOpen, ChevronDown, Wrench, Search, RefreshCw, Layers } from 'lucide-react';
import { getJson } from './api';

const modes = {
  default: 'Theo mặc định', on: 'Hiển thị', 'name-only': 'Chỉ hiện tên',
  'user-invocable-only': 'Chỉ gọi thủ công', off: 'Tắt',
};
const origins = { personal: 'Cá nhân', project: 'Dự án', plugin: 'Plugin', observed: 'Từ log hoặc cấu hình' };
const pluginScopes = { user: 'Cá nhân', personal: 'Cá nhân', project: 'Dự án', local: 'Cục bộ', managed: 'Tổ chức', inline: 'Môi trường' };

function skillSource(item) {
  if (!item.plugin) return [origins[item.scope], item.description].filter(Boolean).join(' · ');
  return ['Plugin ' + item.plugin, item.version, pluginScopes[item.pluginScope],
    item.kind === 'command' && 'Lệnh', item.description].filter(Boolean).join(' · ');
}

const demoCatalog = {
  skills: [
    { name: 'code-review', scope: 'personal', kind: 'skill', description: 'Rà soát thay đổi trước khi hợp nhất.', uses: 2, mode: 'default' },
    { name: 'release-check', scope: 'project', kind: 'skill', description: 'Kiểm tra test và các bước chuẩn bị phát hành.', uses: 1, mode: 'name-only' },
    { name: 'docs', scope: 'personal', kind: 'command', description: 'Cập nhật tài liệu dự án.', uses: 0, mode: 'user-invocable-only' },
  ],
  tools: [
    { name: 'Read', uses: 12 }, { name: 'Edit', uses: 4 }, { name: 'Bash', uses: 3 },
    { name: 'mcp__github__get_pull_request', uses: 1 }, { name: 'WebFetch', uses: 0, personalDeny: true },
  ],
  mcpServers: ['github'], warnings: [],
};

export default function Library({ source, sessions, activeSession, demo, catalogReady, initialTab = 'skills' }) {
  const [sessionId, setSessionId] = useState(activeSession && activeSession !== 'demo' ? activeSession : '');
  const [tab, setTab] = useState(initialTab);
  const [pluginsOnly, setPluginsOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  const [feedback, setFeedback] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loadedKey, setLoadedKey] = useState('');
  const sourceKey = source?.configDir || '';
  const key = sourceKey + '\n' + sessionId;
  const display = demo ? demoCatalog : loadedKey === key ? data : null;
  const bridge = window.orbitCatalog;
  const canEdit = !demo && Boolean(bridge && source && display?.writableSettings);

  useEffect(() => {
    if (demo || !catalogReady) return;
    const controller = new AbortController();
    setError('');
    const endpoint = '/api/catalog' + (sessionId ? '?session=' + encodeURIComponent(sessionId) : '');
    getJson(endpoint, controller.signal).then((value) => {
      if (!controller.signal.aborted) {
        setData(value);
        setLoadedKey(key);
      }
    }).catch((problem) => {
      if (!controller.signal.aborted) setError(problem.message);
    });
    return () => controller.abort();
  }, [demo, catalogReady, key, sessionId, refresh]);

  async function save(kind, name, value) {
    setSaving(name);
    setError('');
    setFeedback('');
    try {
      const result = await bridge.save(sourceKey, { kind, name, value });
      if (result.error) throw new Error(result.error);
      setData((previous) => ({
        ...previous,
        ...(kind === 'skill' ? { skills: previous.skills.map((skill) => skill.name === name ? { ...skill, mode: value } : skill) } :
          { tools: previous.tools.map((tool) => tool.name === name ? { ...tool, personalDeny: value } : tool) }),
      }));
      setFeedback('Đã lưu cấu hình cá nhân.');
      setRefresh((previous) => previous + 1);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setSaving('');
    }
  }

  const q = query.toLowerCase().trim();
  const records = display?.[tab] || [];
  const pluginCount = tab === 'skills' ? records.filter((item) => item.plugin).length : 0;
  const filtered = records.filter((item) => (!pluginsOnly || !pluginCount || item.plugin) &&
    [item.name, item.plugin, item.description].join(' ').toLowerCase().includes(q.replace(/^\//, '')));
  const usageLabel = demo || sessionId ? 'Trong session' : 'Nguồn cấu hình';
  return <>
    <div className="page-heading library-heading">
      <div><div className="run-code"><Layers size={14} /> WORKSPACE</div>
        <h1>Skills &amp; Tools</h1>
        <p>Xem skill, công cụ và quy tắc Claude Code ở nguồn đang dùng.</p>
      </div>
      {!demo && <label className="select-wrap library-session">
        <select aria-label="Session của Skills & Tools" value={sessionId} disabled={Boolean(saving)}
          onChange={(event) => { setSessionId(event.target.value); setFeedback(''); }}>
          <option value="">Cấu hình cá nhân</option>
          {sessions.map((item) => <option value={item.id} key={item.id}>{item.title || item.project} · {item.sessionId.slice(0, 8)}</option>)}
        </select><ChevronDown size={14} />
      </label>}
    </div>
    {display && <div className="panel library-source">
      <span className="section-icon"><Layers size={16} /></span>
      <div><strong>{demo ? 'Dữ liệu mẫu' : 'Cấu hình cá nhân · áp dụng cho mọi dự án'}</strong>
        {display.settingsPath && <code>{display.settingsPath}</code>}
        {display.cwd && <small>Project của session · {display.cwd}</small>}
      </div>
      {canEdit && <span className="source-origin">Có thể chỉnh sửa</span>}
    </div>}
    <section className="panel library-panel" aria-label="Danh mục Claude Code">
      <div className="library-toolbar">
        <div className="observer-tabs" aria-label="Loại tài nguyên">
          <button type="button" aria-pressed={tab === 'skills'} onClick={() => { setTab('skills'); setQuery(''); }}><BookOpen size={15} />Skills</button>
          <button type="button" aria-pressed={tab === 'tools'} onClick={() => { setTab('tools'); setQuery(''); }}><Wrench size={15} />Tools</button>
        </div>
        {pluginCount > 0 && <button type="button" className="button secondary plugin-filter"
          aria-pressed={pluginsOnly} onClick={() => setPluginsOnly(!pluginsOnly)}>Chỉ plugin · {pluginCount}</button>}
        <label className="directory-search"><Search size={14} /><input type="search" aria-label="Tìm skill hoặc tool"
          placeholder={tab === 'skills' ? 'Tìm skill hoặc plugin…' : 'Tìm tool…'} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        {!demo && <button type="button" className="icon-button" aria-label="Quét lại Skills & Tools" disabled={Boolean(saving)}
          onClick={() => setRefresh((previous) => previous + 1)}><RefreshCw size={15} /></button>}
      </div>
      {error && <p className="library-notice error" role="alert">{error}</p>}
      {feedback && <p className="library-notice" role="status">{feedback}</p>}
      {display?.warnings.map((warning) => <p key={warning} className="library-notice error">{warning}</p>)}
      {!display ? <p className="no-events">{error ? 'Thử quét lại nguồn Claude Code.' : 'Đang quét cấu hình Claude Code…'}</p> : <>
        <div className="library-columns"><span>{tab === 'skills' ? 'Skill' : 'Công cụ'}</span><span>{usageLabel}</span><span>Cấu hình cá nhân</span></div>
        {filtered.map((item) => <div className="library-row" key={item.name}>
          <div className="library-name">
            <strong>{item.name}</strong>
            <small>{tab === 'skills' ? skillSource(item) :
              item.projectDeny ? 'Có quy tắc chặn ở project' : item.name.startsWith('mcp__') ? 'MCP tool' : ''}</small>
            {item.projectMode && <small>Project · {modes[item.projectMode] || item.projectMode}</small>}
          </div>
          <span className="library-uses">{demo || sessionId ? item.uses + ' lần gọi' : '—'}</span>
          <div className="library-action">
            {item.plugin ? <span title="Bật hoặc tắt plugin bằng /plugin trong Claude Code">Quản lý qua /plugin</span> :
              tab === 'skills' ? canEdit && item.kind === 'skill' && item.scope !== 'observed' ? <label className="select-wrap">
              <select value={item.mode} aria-label={'Hiển thị skill ' + item.name} disabled={Boolean(saving)}
                onChange={(event) => save('skill', item.name, event.target.value)}>
                {Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select><ChevronDown size={13} />
            </label> : <span>{modes[item.mode]}</span> : canEdit ? <button type="button" className="button secondary"
              disabled={Boolean(saving)} aria-label={(item.personalDeny ? 'Gỡ chặn ' : 'Chặn ') + item.name}
              onClick={() => save('tool', item.name, !item.personalDeny)}>
              {item.personalDeny ? 'Gỡ chặn' : 'Chặn'}
            </button> : <span>{item.personalDeny ? 'Đã chặn' : '—'}</span>}
          </div>
        </div>)}
        {!filtered.length && <p className="no-events">Không tìm thấy {tab === 'skills' ? 'skill' : 'tool'} phù hợp.</p>}
        {tab === 'tools' && display.mcpServers.length > 0 && <div className="library-mcp">
          <strong>MCP trong project</strong><span>{display.mcpServers.join(' · ')}</span>
        </div>}
      </>}
    </section>
  </>;
}
