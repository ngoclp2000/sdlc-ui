import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronRight, FolderOpen, RefreshCw, X } from 'lucide-react';
import { localRequest } from './api';
import SdlcTestComparison from './SdlcTestComparison';
import { ItemList, NoItems, Welcome } from './SdlcStart';

export function SourceControl({ source, openSource }) {
  return source && <button className="sdlc-source" type="button" onClick={openSource} title={source.configDir}
    aria-label="Đổi thư mục Claude Code">
    <FolderOpen size={15}/> Claude Code <code><bdi dir="ltr">{source.configDir}</bdi></code><ChevronRight size={14}/>
  </button>;
}

function Reader({ listing, item, read, loadReport, ArtifactDisplay }) {
  const [tab, change] = useState('docs');
  const [path, select] = useState('');
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const reports = listing.reports.filter((row) => row.kind !== 'directory');
  const files = tab === 'docs' ? listing.documents : tab === 'results' ? reports : [];
  const current = files.find((row) => row.path === path) || files.find((row) => row.kind === 'spec') || files[0];
  useEffect(() => {
    let live = true;
    setError('');
    setFile(null);
    if (current) read(item, current.path).then((value) => { if (live) setFile(value); })
      .catch((failure) => { if (live) setError(failure.message); });
    return () => { live = false; };
  }, [item, current?.path, read]);
  return <>
    <div className="sdlc-tabs" role="group" aria-label="Xem tài liệu và kiểm thử">
      {[['docs', 'Tài liệu', listing.documents.length], ['results', 'Kết quả', reports.length],
        ...(loadReport ? [['compare','So sánh testcase']] : [])].map(([key, name, count]) =>
        <button key={key} aria-pressed={tab === key} onClick={() => { change(key); select(''); }}>{name}
          {count != null && <small>{count}</small>}</button>)}
    </div>
    {tab === 'compare' ? <SdlcTestComparison item={item} reports={reports.filter((row) => /\.json$/i.test(row.name))} loadReport={loadReport}/> :
      !current ? <p className="sdlc-empty">{tab === 'docs' ? 'Chưa có tài liệu cho work item này.' : 'Chưa có báo cáo dạng văn bản trong thư mục report.'}</p> :
        <>
          <div className="sdlc-files">{files.map((row) => <button key={row.path} title={row.path}
            aria-pressed={row === current} onClick={() => select(row.path)}><span><strong>{row.name}</strong>
              {row.group && <small>{row.group}</small>}</span></button>)}</div>
          {error ? <p role="alert" className="sdlc-feedback">{error}</p> :
            file?.path === current.path ? <ArtifactDisplay file={file}/> : <p className="sdlc-empty" role="status">Đang mở tệp…</p>}
        </>}
  </>;
}

export function ItemPreview({ listing, item, close, read, ArtifactDisplay }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return <dialog className="dialog sdlc-reader" ref={dialog} onClose={close} aria-label="Xem nhanh work item">
    <div className="sdlc-panel-heading"><h2>{item.replaceAll('/', ' / ')}</h2>
      <button className="icon-button" aria-label="Đóng tài liệu" onClick={() => dialog.current.close()}><X size={16}/></button></div>
    <Reader {...{listing, item, read, ArtifactDisplay}}/>
  </dialog>;
}

const WebItem = React.memo(function WebItem({ project, item, ArtifactDisplay }) {
  const [listing, show] = useState(null);
  const [error, fail] = useState('');
  const request = (action, path) => localRequest('checkout', { action, project, item, path });
  useEffect(() => {
    let live = true;
    request('list').then((value) => { if (live) show(value); }).catch((problem) => { if (live) fail(problem.message); });
    return () => { live = false; };
  }, [project, item]);
  return <section className="panel sdlc-reader">
    <div className="sdlc-panel-heading"><h2>{item.replaceAll('/', ' / ')}{listing?.title && ' · ' + listing.title}</h2>
      {listing?.link && <a href={listing.link} target="_blank" rel="noreferrer">TFS <ArrowUpRight size={14}/></a>}</div>
    {error ? <p className="sdlc-feedback" role="alert">{error}</p> : listing ?
      <Reader {...{listing, item, ArtifactDisplay}} read={(_, path) => request('read', path)}
        loadReport={(_, path) => request('testReport', path)}/> : <p role="status" className="sdlc-empty">Đang đọc tài liệu…</p>}
  </section>;
});

export function WebCheckout({ catalog, openSource, CheckoutDialog, ArtifactDisplay, webSelection }) {
  const [project, setProject] = useState(webSelection.current.project);
  const [items, setItems] = useState(webSelection.current.items || []);
  const [chosen, choose] = useState(webSelection.current.chosen || '');
  const [query, search] = useState(webSelection.current.query || '');
  const [filter, setFilter] = useState(webSelection.current.filter || {});
  useEffect(() => {
    webSelection.current = { project, items, chosen, query, filter };
  }, [project, items, chosen, query, filter, webSelection]);
  const [editing, edit] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [revision, bump] = useState(0);
  const reader = useRef(null);
  const connect = () => { fail(''); edit(true); };
  async function scan(fields) {
    wait(true);
    fail('');
    try {
      const next = await localRequest('checkout', { action: 'scan', project: fields });
      setProject(next.entry);
      setItems(next.items);
      choose(!editing && next.items.some((row) => row.key === chosen) ? chosen : next.items[0]?.key || '');
      if (editing) { search(''); setFilter({}); }
      bump((n) => n + 1);
      edit(false);
    } catch (problem) { fail(problem.message); }
    finally { wait(false); }
  }
  const refresh = () => scan(project);
  return <div className="sdlc" aria-label="Luồng SDLC">
    <header className="sdlc-header launch-header">
      <div><h1>Luồng SDLC</h1>{project && <p><FolderOpen size={14}/>{project.root}</p>}</div>
      <div className="sdlc-header-controls">
        <SourceControl source={catalog.source} openSource={openSource}/>
        {project && <>
          <button className="icon-button" disabled={busy} onClick={refresh} aria-label="Làm mới work items"><RefreshCw size={15}/></button>
          <button className="button secondary" disabled={busy} onClick={connect}>Đổi checkout</button>
        </>}
      </div>
    </header>
    {editing && <CheckoutDialog entry={project} save={scan} close={() => { edit(false); fail(''); }} busy={busy} error={error}/>}
    {!editing && error && <p className="sdlc-feedback" role="alert">{error}</p>}
    {!project ? <Welcome web connect={connect}/> : <div className="launch">
      <p className="web-access">Chế độ chỉ đọc · Dùng Orbit Desktop để thiết kế luồng và chạy Claude Code.</p>
      {!items.length ? <NoItems entry={project} edit={connect} refresh={refresh} busy={busy}/> :
        <div className="web-checkout">
          <section className="panel launch-body"><h2>Work items</h2>
            <ItemList key={project.root + project.specs} {...{items, busy, query, search, chosen, filter, setFilter}} clearChoice={choose} select={(row) => {
              choose(row.key);
              if (window.matchMedia('(max-width: 960px)').matches) reader.current.scrollIntoView({ block:'start' });
            }}/>
          </section>
          <div ref={reader}>{chosen ? <WebItem key={revision + chosen} item={chosen} {...{project, ArtifactDisplay}}/> :
            <p className="sdlc-empty">Chọn work item để đọc tài liệu và xem kết quả.</p>}</div>
        </div>}
    </div>}
  </div>;
}
