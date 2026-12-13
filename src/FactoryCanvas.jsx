import React, { useEffect, useRef, useState } from 'react';
import { Background, Controls, Handle, MarkerType, Position, ReactFlow } from '@xyflow/react';
import { Bot, Braces, ChartColumn, ClipboardCheck, FileText, FlaskConical, LayoutGrid, ListTree, Network, ShieldCheck } from 'lucide-react';
import { destination, linkTo, outcomes, previewRoute, unreachable } from '../server/factory-routes.mjs';
import { machineType } from './factory-art.js';
import '@xyflow/react/dist/style.css';

const icons = [FileText, ListTree, ClipboardCheck, Braces, FlaskConical, ChartColumn];
const hues = ['#6bded5', '#b9a4ff', '#ffc475', '#8eceff', '#ffa9cb', '#d0ee93'];
const ports = { onSuccess: ['Đạt', '#a9e789'], onFailure: ['Lỗi', '#ff9388'] };
const reverse = (index) => Math.floor(index / 3) % 2;
const place = (i) => ({ x: (reverse(i) ? 2 - i % 3 : i % 3) * 300, y: Math.floor(i / 3) * 165 });

function Station({ data }) {
  const { row: { step, status, label }, index, chosen } = data;
  const type = machineType(step, index);
  const Icon = step.gate ? ShieldCheck : step.agent || step.role ? Bot : icons[type];
  const input = reverse(index) ? Position.Right : Position.Left;
  const output = reverse(index) ? Position.Left : Position.Right;
  return <div className="canvas-node" data-status={status} data-chosen={chosen} style={{ '--hue': hues[type] }}>
    {index > 0 && <Handle type="target" position={input} title={'Vào trạm ' + (index + 1)} />}
    <div className="node-top"><span><Icon size={18} /></span><b>{String(index + 1).padStart(2, '0')}</b>
      <strong title={step.name}>{step.name || 'Trạm mới'}</strong></div>
    <div className="node-agent">{step.agent || (step.skill ? '/' + step.skill : 'Chỉ prompt')}</div>
    <div className="node-status">{step.gate?.autoFix && !status ? 'Auto Fix & Verify' : step.gate && !status ? 'Quality Gate' : status ? label : !index ? 'Bắt đầu' : step.history === 'keep' ? 'Giữ lịch sử' : 'Session mới'}</div>
    {outcomes.map((key, i) => <Handle key={key} type="source" id={key} position={output}
      aria-label={ports[key][0] + ' tại trạm ' + (index + 1)} title={ports[key][0] + ' · Kéo đến trạm tiếp theo'}
      style={{ top: i ? '74%' : '36%', background: ports[key][1] }} />)}
  </div>;
}

const nodeTypes = { station: Station };
const fitOptions = { padding: .16, maxZoom: 1.15 };

export default function FactoryCanvas({ line, selected, select, update, busy, title }) {
  const [drag, setDrag] = useState(null);
  const [edge, setEdge] = useState(null);
  const api = useRef(null);
  const stage = useRef(null);
  const [scenario, setScenario] = useState('');
  const editable = Boolean(update) && !busy;
  const steps = line.map((row) => row.step);
  const missing = unreachable(steps);
  const preview = scenario && update ? previewRoute(steps, Number(scenario)) : null;
  const visible = preview ? line.map((row, index) => {
    const status = preview.find((entry) => entry.index === index)?.status || 'skipped';
    return { ...row, status, label: { skipped: 'Bỏ qua', failed: 'Lỗi giả lập', passed: 'Đạt giả lập' }[status] };
  }) : line;
  const nodes = visible.map((row, index) => ({
    id: String(index), type: 'station', data: { row, index, chosen: selected === index },
    position: drag?.id === String(index) ? drag.position : row.step.position || place(index),
    ariaLabel: 'Trạm ' + (index + 1) + ' · ' + row.step.name,
  }));
  const edges = visible.flatMap(({ step, status }, index) => outcomes.flatMap((key) => {
    const target = destination(step[key], index, steps.length);
    if (target === null) return [];
    const color = ports[key][1];
    const id = index + '-' + key;
    const taken = status === (key === 'onSuccess' ? 'passed' : 'failed');
    return [{ id, source: String(index), sourceHandle: key, target: String(target),
      type: reverse(index) === reverse(target) ? 'default' : 'smoothstep', pathOptions: { borderRadius: 14, offset: 38 },
      animated: taken && line[target].status === 'running',
      style: { stroke: color, strokeWidth: edge === id ? 4 : 2, opacity: (!update || preview) && !taken ? .22 : 1 },
      markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 } }];
  }));
  const chosenEdge = edges.find((entry) => entry.id === edge);
  const fit = () => requestAnimationFrame(() => api.current?.fitView(fitOptions));
  useEffect(() => { fit(); setEdge(null); setScenario(''); }, [line.length]);
  useEffect(() => {
    const observer = new ResizeObserver(fit);
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);
  const change = (index, fields) => {
    update(steps.map((row, i) => i === index ? { ...row, ...fields } : row), index);
    setEdge(null);
  };
  return <section className="panel factory-graph" aria-label="Sơ đồ dây chuyền">
    <header className="factory-bar">
      <Network size={16} /><h2>{title}</h2>
      <span className="graph-legend"><i />Thành công<i />Lỗi</span>
      {update && <button className="button secondary" type="button" disabled={busy} onClick={() => {
        update(steps.map(({ position, ...row }) => row), selected); fit();
      }}><LayoutGrid size={13} /> Xếp lại</button>}
    </header>
    <div className="graph-stage" ref={stage}>
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} colorMode="dark" fitView fitViewOptions={fitOptions}
        onInit={(instance) => { api.current = instance; }} minZoom={.18} maxZoom={1.7}
        nodesDraggable={editable} nodesConnectable={editable} elementsSelectable={false} deleteKeyCode={null}
        onNodeClick={(_, node) => { select(Number(node.id)); setEdge(null); }}
        onNodeDrag={(_, node) => setDrag({ id: node.id, position: node.position })}
        onNodeDragStop={(_, node) => {
          setDrag(null);
          if (editable) change(Number(node.id), { position: node.position });
        }}
        onPaneClick={() => setEdge(null)}
        onEdgeClick={(_, entry) => { if (editable) { setEdge(entry.id); select(Number(entry.source)); } }}
        isValidConnection={({ source, target }) => Number(target) > Number(source)}
        onConnect={({ source, sourceHandle, target }) => {
          if (editable) change(Number(source), { [sourceHandle]: linkTo(Number(target)) });
        }}>
        <Background gap={18} color="#414758" size={1.2} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
    {update && <footer>
      <select aria-label="Giả lập nhánh" value={scenario} onChange={(event) => setScenario(event.target.value)}>
        <option value="">Giả lập nhánh…</option>
        <option value="-1">Tất cả thành công</option>
        {steps.map((step, index) => <option key={index} value={index}>Lỗi tại {index + 1} · {step.name}</option>)}
      </select>
      {preview && <span role="status">Không gọi Claude · {preview.map(({ index }) => index + 1).join(' → ')}
        {Number(scenario) >= 0 && !preview.some((row) => row.status === 'failed') && ' · Không đi qua trạm giả lập lỗi'}</span>}
      {chosenEdge ? <><span>Trạm {Number(chosenEdge.source) + 1} · {ports[chosenEdge.sourceHandle][0]} → Trạm {Number(chosenEdge.target) + 1}</span>
        <button type="button" className="button secondary" disabled={busy}
          onClick={() => change(Number(chosenEdge.source), { [chosenEdge.sourceHandle]: 'stop' })}>Ngắt liên kết</button></> :
        !preview && <span>Kéo chấm xanh hoặc đỏ vào chấm trắng của trạm có số lớn hơn. Bấm dây để ngắt.</span>}
      {!!missing.length && <strong>Chưa có đường tới trạm {missing.join(', ')}.</strong>}
    </footer>}
  </section>;
}
