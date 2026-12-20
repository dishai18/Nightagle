import type {
  AcademicsWorkspaceData,
  ActionHistoryItem,
  ApplicationRecord,
  ChatThread,
  CustomPluginShortcut,
  ExamRecord,
  MemoryItem,
  MistakeLogEntry,
  NoteRecord,
  OwnerProfile,
  ReminderRecord,
  TaskItem,
} from './types';

const SENSITIVE_MEMORY_PATTERNS = [
  /\b\d{4}\s*\d{4}\s*\d{4}\b/, // Aadhaar-like 12 digit
  /\b[A-Z]{5}\d{4}[A-Z]\b/i, // PAN-like
  /\b(?:password|passcode|pin|otp|cvv|secret\s*key|api\s*key|bearer\s+token)\b/i,
  /AIza[0-9A-Za-z\-_]{20,}/,
  /ya29\.[0-9A-Za-z\-_]+/,
  /\b(?:\d[ -]*?){13,16}\b/, // payment card-like sequence
];

export function isSensitiveMemoryCandidate(text: string): { sensitive: boolean; reason?: string } {
  for (const re of SENSITIVE_MEMORY_PATTERNS) {
    if (re.test(text)) {
      return {
        sensitive: true,
        reason: 'Blocked saving sensitive credential, OTP, card, or national ID string into long-term memory.',
      };
    }
  }
  return { sensitive: false };
}

function normalizeTokens(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

export function detectMemoryDuplicateOrConflict(
  existing: MemoryItem[],
  candidateContent: string,
  candidateCategory: MemoryItem['category']
): {
  duplicate?: MemoryItem;
  contradiction?: MemoryItem;
} {
  const clean = candidateContent.trim().toLowerCase();
  const candTokens = normalizeTokens(clean);

  for (const item of existing) {
    if (item.status === 'superseded') continue;
    const itemLower = item.content.trim().toLowerCase();
    if (itemLower === clean) {
      return { duplicate: item };
    }
    if (item.category !== candidateCategory) continue;

    // Check high overlap with differing numbers/times (likely updated target or study hours)
    const itemTokens = normalizeTokens(itemLower);
    let overlap = 0;
    for (const t of candTokens) {
      if (itemTokens.has(t)) overlap++;
    }
    const unionSize = new Set([...candTokens, ...itemTokens]).size || 1;
    const jaccard = overlap / unionSize;

    const candNums = clean.match(/\d+(?::\d+)?/g)?.join(',') || '';
    const itemNums = itemLower.match(/\d+(?::\d+)?/g)?.join(',') || '';
    if (jaccard >= 0.45 && candNums && itemNums && candNums !== itemNums) {
      return { contradiction: item };
    }
    if (jaccard >= 0.85) {
      return { duplicate: item };
    }
  }

  return {};
}

export function filterMemories(
  memories: MemoryItem[],
  query: string,
  categoryFilter: 'all' | MemoryItem['category'] | 'superseded' = 'all'
): MemoryItem[] {
  const q = query.trim().toLowerCase();
  return memories
    .filter((m) => {
      if (categoryFilter === 'superseded') return m.status === 'superseded';
      if (m.status === 'superseded') return false;
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        m.content.toLowerCase().includes(q) ||
        m.source.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => b.updatedAtISO.localeCompare(a.updatedAtISO));
}

export function extractSafeMemorySuggestion(userText: string, nowISO: string): MemoryItem | null {
  const trimmed = userText.trim();
  if (trimmed.length < 12 || trimmed.length > 220) return null;
  if (isSensitiveMemoryCandidate(trimmed).sensitive) return null;

  let category: MemoryItem['category'] | null = null;
  if (/\b(i prefer|my study hours|i study best|please explain|always reply in)\b/i.test(trimmed)) {
    category = 'preference';
  } else if (/\b(my target is|i want to score|targeting \d+|preparing for ssc|aiming for)\b/i.test(trimmed)) {
    category = 'goal';
  } else if (/\b(i teach|tutoring|commute|my college timing|every day at)\b/i.test(trimmed)) {
    category = 'commitment';
  }

  if (!category) return null;

  return {
    id: `mem_sug_${Date.now()}`,
    key: `auto_${category}_${Date.now()}`,
    content: trimmed,
    category,
    source: 'Suggested from chat',
    confidence: 'medium',
    status: 'suggested',
    createdAtISO: nowISO,
    updatedAtISO: nowISO,
  };
}

export function buildMemoryPromptSummary(memories: MemoryItem[], maxItems = 8): string {
  const active = memories
    .filter((m) => m.status === 'active')
    .sort((a, b) => b.updatedAtISO.localeCompare(a.updatedAtISO))
    .slice(0, maxItems);
  if (active.length === 0) return '';
  return active.map((m) => `- [${m.category}] ${m.content}`).join('\n');
}

export interface BackupSelection {
  chats: boolean;
  memories: boolean;
  tasks: boolean;
  academics: boolean;
  profile: boolean;
}

export interface ParsedBackupImport {
  valid: boolean;
  error?: string;
  memories: MemoryItem[];
  chats: ChatThread[];
  tasks: TaskItem[];
  exams: ExamRecord[];
  notes: NoteRecord[];
  reminders: ReminderRecord[];
  applications: ApplicationRecord[];
  mistakes: MistakeLogEntry[];
  customPlugins: CustomPluginShortcut[];
  history: ActionHistoryItem[];
  academicsData?: AcademicsWorkspaceData;
  profile?: OwnerProfile;
}

export function validateAndParseBackupJson(rawText: string): ParsedBackupImport {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return {
        valid: false,
        error: 'Backup JSON must be an object or memory array.',
        memories: [],
        chats: [],
        tasks: [],
        exams: [],
        notes: [],
        reminders: [],
        applications: [],
        mistakes: [],
        customPlugins: [],
        history: [],
      };
    }

    if (Array.isArray(parsed)) {
      const mems = parsed.filter(
        (m): m is MemoryItem =>
          Boolean(m && typeof m === 'object' && typeof (m as MemoryItem).content === 'string' && !isSensitiveMemoryCandidate((m as MemoryItem).content).sensitive)
      );
      return {
        valid: true,
        memories: mems,
        chats: [],
        tasks: [],
        exams: [],
        notes: [],
        reminders: [],
        applications: [],
        mistakes: [],
        customPlugins: [],
        history: [],
      };
    }

    const safeArr = <T>(k: string): T[] => (Array.isArray(parsed[k]) ? (parsed[k] as T[]) : []);
    const memories = safeArr<MemoryItem>('memories').filter(
      (m) => m && typeof m.content === 'string' && !isSensitiveMemoryCandidate(m.content).sensitive
    );

    return {
      valid: true,
      memories,
      chats: safeArr<ChatThread>('chats').filter((c) => c && !c.temporary && Array.isArray(c.messages)),
      tasks: safeArr<TaskItem>('tasks'),
      exams: safeArr<ExamRecord>('exams'),
      notes: safeArr<NoteRecord>('notes'),
      reminders: safeArr<ReminderRecord>('reminders'),
      applications: safeArr<ApplicationRecord>('applications'),
      mistakes: safeArr<MistakeLogEntry>('mistakes'),
      customPlugins: safeArr<CustomPluginShortcut>('customPlugins'),
      history: safeArr<ActionHistoryItem>('history'),
      academicsData: parsed.academicsData as AcademicsWorkspaceData | undefined,
      profile: parsed.profile as OwnerProfile | undefined,
    };
  } catch {
    return {
      valid: false,
      error: 'Could not parse backup JSON file.',
      memories: [],
      chats: [],
      tasks: [],
      exams: [],
      notes: [],
      reminders: [],
      applications: [],
      mistakes: [],
      customPlugins: [],
      history: [],
    };
  }
}
