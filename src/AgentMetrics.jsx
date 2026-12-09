import React from 'react';
import { promptTokens } from '../server/usage.mjs';
import { contextCapacity } from '../server/usage-alerts.mjs';

const full = new Intl.NumberFormat('vi-VN');

function elapsedBetween(start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return null;
  const seconds = Math.floor((end - start) / 1_000);
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours ? `${hours}g ${minutes}p` : minutes ? `${minutes}p ${seconds % 60}s` : `${seconds}s`;
}

export default function AgentMetrics({ agent, usage, context, limits, now, compact, id }) {
  const end = agent.status === 'active' ? now : Math.min(agent.lastAt, now);
  const duration = elapsedBetween(agent.startedAt, end);
  const toolTime = agent.status === 'active' ? elapsedBetween(agent.current?.startedAt, now) : null;
  const tokens = usage ? promptTokens(usage) + usage.output : null;
  const prompt = context?.tokens;
  const limit = contextCapacity(context, limits);
  const contextPercent = prompt != null && limit ? `${Math.floor(prompt / limit * 100)}%` : null;
  const rows = [
    ['Token', tokens == null ? '—' : full.format(tokens)],
    ['Context', contextPercent || (prompt == null ? '—' : full.format(prompt))],
    ['Thời lượng', duration || '—'],
    ...(toolTime != null ? [['Tool hiện tại', toolTime]] : []),
    ...(!compact && usage?.requests ? [['Lần gọi model', full.format(usage.requests)]] : []),
  ];
  return <span id={id} className={compact ? 'office-activity-metrics' : 'agent-metrics'} role="group" aria-label="Chỉ số agent">
    {rows.map(([label, value]) => <span key={label} className="agent-metric"
      title={label === 'Thời lượng' ? 'Từ khi agent bắt đầu đến hiện tại hoặc sự kiện cuối trong log' : undefined}>
      <span>{label}</span><strong>{value}</strong>
    </span>)}
  </span>;
}
