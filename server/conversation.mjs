import { createHash } from 'node:crypto';

const pageSize = 32;
const cache = new WeakMap();
const metadata = /^<(?:local-command[\w-]*|command[\w-]*|system-reminder|task-notification|teammate-message)(?:[\s>])/i;

function textBlocks(content) {
  if (typeof content === 'string') return [content];
  if (!Array.isArray(content)) return [];
  return content.filter((part) => part?.type === 'text' && typeof part.text === 'string').map((part) => part.text);
}

export function visibleBlocks(event, includeSidechain = false) {
  const { type, message } = event;
  if (!message || (!includeSidechain && event.isSidechain) || event.isMeta || event.isApiErrorMessage || (type !== 'user' && type !== 'assistant')) return [];
  return textBlocks(message.content).map((text) => (
    type === 'user' ? text.replace(/<system-reminder(?:\s[^>]*)?>[\s\S]*?<\/system-reminder>/gi, '') : text
  )).filter((text) => text.trim() && (type !== 'user' || !metadata.test(text.trimStart())));
}

export function firstConversationPrompt(records) {
  for (const event of records) {
    if (event.type !== 'user') continue;
    const blocks = visibleBlocks(event);
    if (blocks.length) return blocks.join('\n\n');
  }
  return '';
}

function mergeBlocks(target, blocks) {
  let changed = false;
  for (const block of blocks) {
    const matching = target.findIndex((seen) => seen.startsWith(block) || block.startsWith(seen));
    if (matching < 0) {
      target.push(block);
      changed = true;
    } else if (block.length > target[matching].length) {
      target[matching] = block;
      changed = true;
    }
  }
  return changed;
}

export function conversationId(event, index) {
  const key = event.type === 'assistant' && event.message?.id ? event.message.id : event.uuid || index;
  return event.type + ':' + key;
}

function conversation(records) {
  if (cache.has(records)) return cache.get(records);

  const entries = new Map();
  for (const [index, event] of records.entries()) {
    const { type } = event;
    const time = Date.parse(event.timestamp);
    if (!Number.isFinite(time)) continue;
    const blocks = visibleBlocks(event);
    if (!blocks.length) continue;
    const id = conversationId(event, index);
    const existing = entries.get(id);
    if (existing && type === 'assistant') {
      if (mergeBlocks(existing.blocks, blocks)) existing.updatedAt = Math.max(existing.updatedAt, time);
    } else if (!existing) {
      entries.set(id, { id, role: type, time, updatedAt: time, blocks });
    }
  }
  const messages = [...entries.values()].map(({ blocks, ...entry }) => {
    const text = blocks.join('\n\n');
    const revision = entry.role === 'assistant' ? createHash('sha256').update(text).digest('hex').slice(0, 16) : undefined;
    return { ...entry, text, revision };
  });
  const positions = new Map(messages.map((item, index) => [item.id, index]));
  const result = { messages, positions };
  if (Object.isFrozen(records)) cache.set(records, result);
  return result;
}

export function latestClaudeReply(records) {
  return conversation(records).messages.reduce((latest, item) => {
    if (item.role !== 'assistant' || (latest && latest.updatedAt > item.updatedAt)) return latest;
    return item;
  }, null);
}

export function replayConversation(records, includeSidechain = false) {
  const messages = new Map();
  const ordered = [...records.entries()].sort((a, b) =>
    (Date.parse(a[1].timestamp) || 0) - (Date.parse(b[1].timestamp) || 0));
  for (const [index, event] of ordered) {
    const time = Date.parse(event.timestamp);
    const blocks = visibleBlocks(event, includeSidechain);
    if (!Number.isFinite(time) || !blocks.length) continue;
    const id = conversationId(event, index);
    const previous = messages.get(id);
    if (previous) {
      if (event.type === 'assistant' && mergeBlocks(previous.blocks, blocks)) {
        previous.versions.push({ time, text: previous.blocks.join('\n\n') });
      }
    } else {
      messages.set(id, { id, role: event.type, time, blocks, versions: [{ time, text: blocks.join('\n\n') }] });
    }
  }
  return [...messages.values()].map(({ blocks, ...message }) => message);
}

export function conversationPage(records, { before, after, around } = {}) {
  const { messages, positions } = conversation(records);
  const cursor = before || after || around;
  const position = positions.get(cursor);
  const reset = Boolean(cursor && position === undefined);
  let start = Math.max(0, messages.length - pageSize);
  let end = messages.length;
  if (before && !reset) {
    end = position;
    start = Math.max(0, end - pageSize);
  } else if (after && !reset) {
    start = position;
    end = Math.min(messages.length, start + pageSize);
  } else if (around && !reset) {
    start = Math.max(0, Math.min(position - Math.floor(pageSize / 2), messages.length - pageSize));
    end = Math.min(messages.length, start + pageSize);
  }
  return { messages: messages.slice(start, end), hasOlder: start > 0, hasNewer: end < messages.length, reset };
}
