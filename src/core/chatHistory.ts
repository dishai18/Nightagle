import type { ChatThread } from './types';

export function filterAndSortChats(
  chats: ChatThread[],
  query: string,
  options: { includeArchived?: boolean; onlyArchived?: boolean } = {}
): ChatThread[] {
  const q = query.trim().toLowerCase();
  const filtered = chats.filter((c) => {
    const isArchived = Boolean(c.archived);
    if (options.onlyArchived && !isArchived) return false;
    if (!options.onlyArchived && !options.includeArchived && isArchived) return false;
    if (!q) return true;
    return (
      c.title.toLowerCase().includes(q) ||
      c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  });

  return filtered.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAtISO.localeCompare(a.updatedAtISO);
  });
}

export function generateSmartChatTitle(firstPrompt: string): string {
  const cleaned = firstPrompt
    .replace(/^remember\s+(this|that)\s*[:,-]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'New conversation';

  // Common concise academic/planning topic extraction
  if (/what should i do next/i.test(cleaned)) return 'Next Action & Priorities';
  if (/\bssc\b|\bchsl\b/i.test(cleaned)) return 'SSC CHSL Prep & Strategy';
  if (/\bbca\b|\bviva\b|\bpractical\b/i.test(cleaned)) {
    const short = cleaned.slice(0, 38).trim();
    return short.length < cleaned.length ? `${short}…` : short;
  }

  const withoutFiller = cleaned
    .replace(/^(hey\s+nightangle|hi|hello|can you|please|explain|tell me about)\s+/i, '')
    .trim();
  const target = withoutFiller || cleaned;
  const words = target.split(' ').slice(0, 6).join(' ');
  const capitalized = words.charAt(0).toUpperCase() + words.slice(1);
  return capitalized.length > 40 ? `${capitalized.slice(0, 39)}…` : capitalized;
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
