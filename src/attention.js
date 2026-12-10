export const preferencesKey = 'orbit.session-attention.v1';

export function readAttentionPreferences() {
  try {
    const value = JSON.parse(localStorage.getItem(preferencesKey));
    return {
      pinned: Array.isArray(value?.pinned) ? value.pinned.filter((id) => typeof id === 'string') : [],
      seen: value?.seen && typeof value.seen === 'object' ? value.seen : {},
    };
  } catch {
    return { pinned: [], seen: {} };
  }
}

export function isNewReply(notice, seen) {
  if (!seen) return true;
  if (notice.messageId === seen.id) return notice.revision !== seen.revision;
  return notice.time >= seen.time;
}

export function prioritizeSessions(sessions, preferences) {
  const pinnedOrder = new Map(preferences.pinned.map((id, index) => [id, index]));
  return sessions.map((session) => {
    const notices = (session.attention || []).filter((notice) =>
      notice.kind !== 'reply' || isNewReply(notice, preferences.seen[session.id]));
    return { session, notices, pinned: pinnedOrder.has(session.id) };
  }).sort((a, b) => {
    const waiting = Number(b.notices[0]?.kind === 'waiting') - Number(a.notices[0]?.kind === 'waiting');
    if (waiting) return waiting;
    const priority = Number(b.pinned) - Number(a.pinned);
    if (priority) return priority;
    if (a.pinned && b.pinned) return pinnedOrder.get(a.session.id) - pinnedOrder.get(b.session.id);
    return (b.notices[0]?.time || 0) - (a.notices[0]?.time || 0) || b.session.updatedAt - a.session.updatedAt;
  });
}
