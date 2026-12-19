import type { ChatThread } from './types';

export function filterAndSortChats(chats: ChatThread[], query: string): ChatThread[] {
  const q = query.trim().toLowerCase();
  const filtered = !q
    ? [...chats]
    : chats.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.messages.some((m) => m.content.toLowerCase().includes(q))
      );

  return filtered.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAtISO.localeCompare(a.updatedAtISO);
  });
}

export function mergeChatThreads(localChats: ChatThread[], remoteChats: ChatThread[]): ChatThread[] {
  const byId = new Map<string, ChatThread>();

  for (const chat of [...remoteChats, ...localChats]) {
    if (!chat || chat.temporary) continue;
    const existing = byId.get(chat.id);
    if (!existing) {
      byId.set(chat.id, chat);
      continue;
    }
    const existingScore = `${existing.updatedAtISO}_${String(existing.messages.length).padStart(5, '0')}`;
    const incomingScore = `${chat.updatedAtISO}_${String(chat.messages.length).padStart(5, '0')}`;
    if (incomingScore > existingScore) {
      byId.set(chat.id, chat);
    }
  }

  return [...byId.values()].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAtISO.localeCompare(a.updatedAtISO);
  });
}

export function formatChatHistoryDate(iso: string, nowISO = new Date().toISOString()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dayKey = fmt.format(d);
  const nowDate = new Date(nowISO);
  const todayKey = fmt.format(nowDate);
  if (dayKey === todayKey) {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  }
  const yesterdayKey = fmt.format(new Date(nowDate.getTime() - 86_400_000));
  if (dayKey === yesterdayKey) return 'Yesterday';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
  }).format(d);
}
