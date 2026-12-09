const pageSize = 32;
const cache = new WeakMap();
const metadata = /^<(?:local-command[\w-]*|command[\w-]*|system-reminder|task-notification|teammate-message)(?:[\s>])/i;

function textBlocks(content) {
  if (typeof content === 'string') return [content];
  if (!Array.isArray(content)) return [];
  return content.filter((part) => part?.type === 'text' && typeof part.text === 'string').map((part) => part.text);
}

function visibleBlocks(event) {
  const { type, message } = event;
  if (!message || event.isSidechain || event.isMeta || (type !== 'user' && type !== 'assistant')) return [];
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
  for (const block of blocks) {
    const matching = target.findIndex((seen) => seen.startsWith(block) || block.startsWith(seen));
    if (matching < 0) target.push(block);
    else if (block.length > target[matching].length) target[matching] = block;
  }
}

function conversation(records) {
  if (cache.has(records)) return cache.get(records);

  const entries = new Map();
  for (const [index, event] of records.entries()) {
    const { type, message } = event;
    const time = Date.parse(event.timestamp);
    if (!Number.isFinite(time)) continue;
    const blocks = visibleBlocks(event);
    if (!blocks.length) continue;
    const key = type === 'assistant' && message.id ? message.id : event.uuid || index;
    const id = type + ':' + key;
    const existing = entries.get(id);
    if (existing && type === 'assistant') {
      mergeBlocks(existing.blocks, blocks);
    } else if (!existing) {
      entries.set(id, { id, role: type, time, blocks });
    }
  }
  const messages = [...entries.values()].map(({ blocks, ...entry }) => ({ ...entry, text: blocks.join('\n\n') }));
  const positions = new Map(messages.map((item, index) => [item.id, index]));
  const result = { messages, positions };
  if (Object.isFrozen(records)) cache.set(records, result);
  return result;
}

export function conversationPage(records, { before, after } = {}) {
  const { messages, positions } = conversation(records);
  const position = positions.get(before || after);
  const reset = Boolean((before || after) && position === undefined);
  let start = Math.max(0, messages.length - pageSize);
  let end = messages.length;
  if (before && !reset) {
    end = position;
    start = Math.max(0, end - pageSize);
  } else if (after && !reset) {
    start = position;
    end = Math.min(messages.length, start + pageSize);
  }
  return { messages: messages.slice(start, end), hasOlder: start > 0, hasNewer: end < messages.length, reset };
}
