import React, { useState } from 'react';
import { ChartNoAxesCombined, ChevronDown } from 'lucide-react';
import { promptTokens } from '../server/usage.mjs';
import { contextCapacity, contextThresholds, referenceLimits, tokenThresholds } from '../server/usage-alerts.mjs';

const full = new Intl.NumberFormat('vi-VN');

function Readout({ label, count }) {
  return <div className="usage-number">
    <span>{label}</span><strong>{count == null ? '—' : full.format(count)}</strong>
  </div>;
}

export default function Usage({ usage, agents, settings, setSettings }) {
  const [contextAgent, setContextAgent] = useState('claude');
  const { limits } = settings;
  const total = usage?.total;
  const contexts = usage?.context || {};
  const activeId = Object.hasOwn(contexts, contextAgent) ? contextAgent : Object.hasOwn(contexts, 'claude') ? 'claude' : Object.keys(contexts)[0];
  const context = contexts[activeId];
  const modelKey = context?.model || 'default';
  const reference = Object.hasOwn(limits, modelKey) ? limits[modelKey] : null;
  const limit = contextCapacity(context, limits);
  const ratio = limit && context?.tokens != null ? Math.floor(context.tokens * 100 / limit) : null;
  const names = new Map(agents.map((agent) => [agent.id, agent.name]));
  const title = (id) => names.get(id) || id;
  const breakdown = [...(usage?.agents || [])].sort((a, b) => (promptTokens(b) + b.output) - (promptTokens(a) + a.output));

  function saveLimit(value) {
    setSettings((previous) => ({ ...previous, limits: { ...previous.limits, [modelKey]: Number(value) || null } }));
  }

  return <section className="panel usage-panel" aria-label="Token và context">
    <div className="panel-heading usage-heading">
      <span className="section-icon"><ChartNoAxesCombined size={17} /></span>
      <div><h2>Token &amp; Context</h2>
        <p>{total?.requests ? full.format(total.requests) + ' lần gọi model đã ghi usage' : 'Chưa có usage trong log tại mốc này'}</p>
      </div>
      {total?.requests > 0 && <div className="usage-total" title={full.format(promptTokens(total) + total.output) + ' token'}>
        <strong>{full.format(promptTokens(total) + total.output)}</strong><span>token ghi nhận</span>
      </div>}
    </div>
    <div className="usage-row">
      <Readout label="Input mới" count={total?.requests ? total.input : null} />
      <Readout label="Output" count={total?.requests ? total.output : null} />
      <Readout label="Đọc cache" count={total?.requests ? total.cacheRead : null} />
      <Readout label="Ghi cache" count={total?.requests ? total.cacheWrite : null} />
      <div className="context-box">
        <div className="context-heading">
          <span>Context của lần gọi gần nhất</span>
          {Object.keys(contexts).length > 1 && <label className="select-wrap">
            <select aria-label="Agent của context" value={activeId || ''} onChange={(event) => setContextAgent(event.target.value)}>
              {Object.keys(contexts).map((id) => <option key={id} value={id}>{title(id)}</option>)}
            </select><ChevronDown size={12} />
          </label>}
        </div>
        <div className="context-values">
          <strong>
            {context?.tokens == null ? '—' : full.format(context.tokens)}
          </strong>
          {limit && context?.tokens != null && <span>/ {full.format(limit)} token</span>}
          {ratio != null && <span className="context-percent">{ratio}%</span>}
        </div>
        {ratio != null && <div className={'context-bar' + (ratio >= settings.contextPercent ? ' over-threshold' : '')} role="meter" aria-label="Mức dùng context" aria-valuemin={0}
          aria-valuemax={100} aria-valuenow={Math.min(ratio, 100)} aria-valuetext={ratio + '%'}>
          <i style={{ width: Math.min(ratio, 100) + '%' }} />
        </div>}
        {context?.compactedAt != null ? <p>Context vừa được compact. Đang chờ số liệu của lần gọi kế tiếp.</p> :
          context?.tokens != null && (context.limit ? <p>Giới hạn ghi trong log · {context.model || title(activeId)}</p> :
            <label className="context-reference">Giới hạn tham chiếu
              <span className="select-wrap">
                <select value={reference || ''} aria-label="Giới hạn context tham chiếu"
                  onChange={(event) => saveLimit(event.target.value)}>
                  <option value="">Chưa có trong log</option>
                  {referenceLimits.map((value) =>
                    <option key={value} value={value}>{full.format(value)} token</option>)}
                </select><ChevronDown size={12} />
              </span>
            </label>)}
      </div>
    </div>
    <details className="usage-breakdown usage-alert-settings">
      <summary>Ngưỡng cảnh báo <span>{settings.contextPercent}% context · {full.format(settings.tokens)} token/agent</span></summary>
      <div className="usage-alert-fields">
        <label>Context
          <span className="select-wrap"><select aria-label="Ngưỡng cảnh báo context" value={settings.contextPercent}
            onChange={(event) => { const contextPercent = Number(event.target.value); setSettings((previous) => ({ ...previous, contextPercent })); }}>
            {contextThresholds.map((value) => <option key={value} value={value}>{value}%</option>)}
          </select><ChevronDown size={13} /></span>
        </label>
        <label>Token mỗi agent
          <span className="select-wrap"><select aria-label="Ngưỡng cảnh báo token" value={settings.tokens}
            onChange={(event) => { const tokens = Number(event.target.value); setSettings((previous) => ({ ...previous, tokens })); }}>
            {tokenThresholds.map((value) => <option key={value} value={value}>{full.format(value)} token</option>)}
          </select><ChevronDown size={13} /></span>
        </label>
        <p>Áp dụng cho mọi session. Ngưỡng token tính cả input, output và cache ghi nhận trong session.</p>
      </div>
    </details>
    {breakdown.length > 0 && <details className="usage-breakdown">
      <summary>Theo agent <span>{breakdown.length} · {usage.compactions} lần compact</span></summary>
      <div className="usage-agent-scroll">
        <table className="usage-table">
          <thead><tr><th>Agent</th><th>Lần gọi</th><th>Input mới</th><th>Output</th><th>Đọc cache</th><th>Ghi cache</th></tr></thead>
          <tbody>{breakdown.map((item) => <tr key={item.id}>
            <th scope="row">{title(item.id)}</th><td>{full.format(item.requests)}</td><td>{full.format(item.input)}</td>
            <td>{full.format(item.output)}</td><td>{full.format(item.cacheRead)}</td><td>{full.format(item.cacheWrite)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>}
  </section>;
}
