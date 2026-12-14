import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, FolderOpen, X } from 'lucide-react';
import SdlcTestComparison from './SdlcTestComparison';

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

export function ItemPreview({ listing, item, close, read, loadReport, ArtifactDisplay }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return <dialog className="dialog sdlc-reader" ref={dialog} onClose={close} aria-label="Xem nhanh work item">
    <div className="sdlc-panel-heading"><h2>{item.replaceAll('/', ' / ')}</h2>
      <button className="icon-button" aria-label="Đóng tài liệu" onClick={() => dialog.current.close()}><X size={16}/></button></div>
    <Reader {...{listing, item, read, loadReport, ArtifactDisplay}}/>
  </dialog>;
}
