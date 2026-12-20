import { getAccessToken } from './auth';
import { escapeSheetFormulaCell } from '../core/mailAndSecurity';
import type {
  AcademicsWorkspaceData,
  ActionHistoryItem,
  ApplicationRecord,
  BackgroundWorkerStatus,
  ChatThread,
  CustomPluginShortcut,
  ExamRecord,
  MailAlert,
  MemoryItem,
  MistakeLogEntry,
  NoteRecord,
  OwnerProfile,
  ReminderRecord,
} from '../core/types';

export interface NightangleVaultSnapshot {
  profile: OwnerProfile;
  exams: ExamRecord[];
  reminders: ReminderRecord[];
  notes: NoteRecord[];
  memories: MemoryItem[];
  chats: ChatThread[];
  applications: ApplicationRecord[];
  alerts: MailAlert[];
  customPlugins: CustomPluginShortcut[];
  history: ActionHistoryItem[];
  mistakes: MistakeLogEntry[];
  workerStatus: BackgroundWorkerStatus;
  academicsData?: AcademicsWorkspaceData;
  updatedAtISO: string;
}

const VAULT_TITLE = 'Nightangle Private Vault';
const SHEET_TABS = [
  'Meta',
  'Exams',
  'Reminders',
  'Notes',
  'Memory',
  'Chats',
  'Applications',
  'Alerts',
  'Plugins',
  'History',
  'WorkerStatus',
] as const;

export interface ParsedGoogleApiError {
  status: number;
  message: string;
  isApiDisabled: boolean;
  serviceName?: string;
  projectId?: string;
  enableUrl?: string;
}

export function parseGoogleApiError(status: number, rawBody: string): ParsedGoogleApiError {
  let rawMessage = '';
  let enableUrl: string | undefined;
  let isApiDisabled = false;
  let projectId: string | undefined;
  let serviceName: string | undefined;

  try {
    const parsed = JSON.parse(rawBody) as {
      error?: {
        message?: string;
        errors?: Array<{ reason?: string; message?: string }>;
        details?: Array<{ metadata?: { activationUrl?: string; consumer?: string; service?: string } }>;
      };
    };
    rawMessage = parsed.error?.message || '';
    const reasons = (parsed.error?.errors || []).map((e) => e.reason || '');
    isApiDisabled =
      status === 403 &&
      (reasons.includes('accessNotConfigured') ||
        /has not been used in project .* before or it is disabled/i.test(rawMessage));

    const detailMeta = parsed.error?.details?.find((d) => d.metadata?.activationUrl)?.metadata;
    if (detailMeta?.activationUrl && /^https:\/\/console\./i.test(detailMeta.activationUrl)) {
      enableUrl = detailMeta.activationUrl;
    }
  } catch {
    rawMessage = rawBody.slice(0, 200);
  }

  if (!enableUrl) {
    const urlMatch = rawMessage.match(/https:\/\/console\.(?:developers|cloud)\.google\.com\/[^\s"'`]+/i);
    if (urlMatch) enableUrl = urlMatch[0];
  }

  if (isApiDisabled) {
    const projMatch = rawMessage.match(/project\s+(\d+)/i);
    if (projMatch) projectId = projMatch[1];
    const svcMatch = rawMessage.match(/^(.+?)\s+has not been used in project/i);
    if (svcMatch) serviceName = svcMatch[1].trim();
  }

  const friendlyMessage = isApiDisabled
    ? `${serviceName || 'A Google Workspace API'} is not enabled yet in Google Cloud project ${projectId || 'for this app'}. Enable it (free) in Cloud Console, then click Retry.`
    : rawMessage || `Google Workspace API error (${status})`;

  return {
    status,
    message: friendlyMessage,
    isApiDisabled,
    serviceName,
    projectId,
    enableUrl,
  };
}

export class GoogleWorkspaceApiError extends Error {
  status: number;
  isApiDisabled: boolean;
  serviceName?: string;
  projectId?: string;
  enableUrl?: string;

  constructor(parsed: ParsedGoogleApiError) {
    super(parsed.message);
    this.name = 'GoogleWorkspaceApiError';
    this.status = parsed.status;
    this.isApiDisabled = parsed.isApiDisabled;
    this.serviceName = parsed.serviceName;
    this.projectId = parsed.projectId;
    this.enableUrl = parsed.enableUrl;
  }
}

async function gFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  if (!token) throw new Error('Workspace authorization missing');
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new GoogleWorkspaceApiError(parseGoogleApiError(res.status, txt));
  }
  return (await res.json()) as T;
}

async function ensureSheetTabs(spreadsheetId: string): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  tabs: string[];
}> {
  const meta = await gFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,sheets.properties.title`);
  const existingTabs = (meta.sheets || []).map((s) => s.properties?.title || '').filter(Boolean);

  const missingTabs = SHEET_TABS.filter((t) => !existingTabs.includes(t));
  if (missingTabs.length > 0) {
    await gFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: missingTabs.map((title) => ({ addSheet: { properties: { title } } })),
      }),
    });
  }

  return {
    spreadsheetId,
    spreadsheetUrl: meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
    tabs: [...new Set([...existingTabs, ...missingTabs])],
  };
}

export async function findOrCreateVaultSpreadsheet(knownSheetId?: string): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  tabs: string[];
}> {
  if (knownSheetId) {
    try {
      return await ensureSheetTabs(knownSheetId);
    } catch (err) {
      // If cached sheet ID was deleted (404), fall through to Drive search
      if (err instanceof GoogleWorkspaceApiError && err.status !== 404) {
        throw err;
      }
    }
  }

  // Search Drive for app-managed Nightangle Private Vault
  const q = encodeURIComponent(
    `name = '${VAULT_TITLE}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`
  );
  const search = await gFetch<{ files?: Array<{ id: string; webViewLink?: string }> }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,webViewLink)&pageSize=5`
  );

  if (search.files && search.files.length > 0) {
    const id = search.files[0].id;
    return await ensureSheetTabs(id);
  }

  // Create new private owner-only workbook
  const created = await gFetch<{ spreadsheetId: string; spreadsheetUrl: string }>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        properties: {
          title: VAULT_TITLE,
          timeZone: 'Asia/Kolkata',
        },
        sheets: SHEET_TABS.map((title) => ({ properties: { title } })),
      }),
    }
  );

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
    tabs: [...SHEET_TABS],
  };
}

function serializeRows<T extends object>(headers: string[], items: T[]): string[][] {
  const rows: string[][] = [headers];
  for (const item of items) {
    const rec = item as Record<string, unknown>;
    rows.push(
      headers.map((h) => {
        const val = rec[h];
        const str = typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val ?? '');
        return escapeSheetFormulaCell(str);
      })
    );
  }
  return rows;
}

export async function syncVaultToGoogleSheet(
  spreadsheetId: string,
  snapshot: NightangleVaultSnapshot
): Promise<void> {
  // Never store secrets or raw Gmail bodies in spreadsheet cells
  const safeAlerts = snapshot.alerts.map((a) => ({
    id: a.id,
    messageId: a.messageId,
    threadId: a.threadId,
    priority: a.priority,
    category: a.category,
    whoContacted: a.whoContacted,
    whatChanged: a.whatChanged,
    dueIST: a.dueIST,
    reviewed: String(a.reviewed),
    snoozedUntilISO: a.snoozedUntilISO || '',
    originalUrl: a.originalUrl,
  }));

  const valueRanges = [
    {
      range: 'Meta!A1:C5',
      values: [
        ['key', 'value', 'updatedAtISO'],
        ['profile', escapeSheetFormulaCell(JSON.stringify(snapshot.profile)), snapshot.updatedAtISO],
        ['mistakes', escapeSheetFormulaCell(JSON.stringify(snapshot.mistakes)), snapshot.updatedAtISO],
        ['workerStatus', escapeSheetFormulaCell(JSON.stringify(snapshot.workerStatus)), snapshot.updatedAtISO],
        ['academicsData', escapeSheetFormulaCell(JSON.stringify(snapshot.academicsData || {})), snapshot.updatedAtISO],
      ],
    },
    {
      range: 'Exams!A1',
      values: serializeRows(
        [
          'id',
          'subject',
          'course',
          'semester',
          'kind',
          'dateISO',
          'startTime',
          'endTime',
          'isDateOnly',
          'location',
          'sourceId',
          'sourceType',
          'sourceLabel',
          'excerpt',
          'confirmationState',
          'linkedNoteIds',
          'remindersEnabled',
          'revision',
          'calendarEventId',
          'lastVerifiedAtISO',
        ],
        snapshot.exams
      ),
    },
    {
      range: 'Reminders!A1',
      values: serializeRows(
        [
          'id',
          'examId',
          'subject',
          'windowType',
          'scheduledAtISO',
          'title',
          'message',
          'suggestedNoteId',
          'suggestedNoteName',
          'dedupKey',
          'status',
          'snoozedUntilISO',
          'sourceId',
          'occurrence',
          'revision',
          'channelsDelivered',
          'updatedAtISO',
        ],
        snapshot.reminders
      ),
    },
    {
      range: 'Notes!A1',
      values: serializeRows(
        [
          'id',
          'title',
          'subject',
          'course',
          'semester',
          'unit',
          'category',
          'fileId',
          'fileName',
          'driveUrl',
          'verifiedStatus',
          'verifiedSection',
          'pageRange',
          'lastVerifiedAtISO',
          'updatedAtISO',
        ],
        snapshot.notes
      ),
    },
    {
      range: 'Memory!A1',
      values: serializeRows(
        ['id', 'key', 'content', 'category', 'source', 'confidence', 'status', 'createdAtISO', 'updatedAtISO'],
        snapshot.memories
      ),
    },
    {
      range: 'Chats!A1',
      values: serializeRows(
        ['id', 'title', 'pinned', 'archived', 'temporary', 'messages', 'createdAtISO', 'updatedAtISO'],
        snapshot.chats
          .filter((c) => !c.temporary)
          .slice(0, 60)
          .map((c) => {
            let msgs = c.messages;
            while (msgs.length > 2 && JSON.stringify(msgs).length > 45_000) {
              msgs = msgs.slice(1);
            }
            return { ...c, messages: msgs };
          })
      ),
    },
    {
      range: 'Applications!A1',
      values: serializeRows(
        ['id', 'company', 'role', 'stage', 'interviewDateIST', 'nextFollowUpIST', 'sourceEmailId', 'notes', 'updatedAtISO'],
        snapshot.applications
      ),
    },
    {
      range: 'Alerts!A1',
      values: serializeRows(
        ['id', 'messageId', 'threadId', 'priority', 'category', 'whoContacted', 'whatChanged', 'dueIST', 'reviewed', 'snoozedUntilISO', 'originalUrl'],
        safeAlerts
      ),
    },
    {
      range: 'Plugins!A1',
      values: serializeRows(
        ['id', 'name', 'kind', 'description', 'url', 'enabled', 'status', 'lastCheckedAtISO'],
        snapshot.customPlugins
      ),
    },
    {
      range: 'History!A1',
      values: serializeRows(
        ['id', 'timestampISO', 'actionType', 'summary', 'undoable', 'undone'],
        snapshot.history.slice(0, 100)
      ),
    },
  ];

  // Clear then write atomically via values:batchClear + batchUpdate
  await gFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ranges: SHEET_TABS.filter((t) => t !== 'WorkerStatus').map((t) => `${t}!A1:Z500`),
    }),
  });

  await gFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      valueInputOption: 'RAW',
      data: valueRanges,
    }),
  });
}

function unescapeSheetValue(val: string): string {
  return val.startsWith("'") ? val.slice(1) : val;
}

function parseRows<T>(rows: string[][] | undefined, jsonFields: string[] = []): T[] {
  if (!rows || rows.length < 2) return [];
  const headers = rows[0];
  const out: T[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((c) => !c)) continue;
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      const raw = unescapeSheetValue(row[c] ?? '');
      if (jsonFields.includes(key)) {
        try {
          obj[key] = raw ? JSON.parse(raw) : [];
        } catch {
          obj[key] = [];
        }
      } else if (raw === 'true') {
        obj[key] = true;
      } else if (raw === 'false') {
        obj[key] = false;
      } else if ((key === 'revision') && raw !== '' && !Number.isNaN(Number(raw))) {
        obj[key] = Number(raw);
      } else {
        obj[key] = raw;
      }
    }
    out.push(obj as T);
  }
  return out;
}

export async function loadVaultFromGoogleSheet(
  spreadsheetId: string
): Promise<Partial<NightangleVaultSnapshot> | null> {
  const ranges = [
    'Meta!A1:C10',
    'Exams!A1:Z200',
    'Reminders!A1:Z300',
    'Notes!A1:Z200',
    'Memory!A1:Z200',
    'Chats!A1:Z100',
    'Applications!A1:Z100',
    'Plugins!A1:Z100',
    'History!A1:Z120',
    'WorkerStatus!A1:D10',
  ];
  const q = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const res = await gFetch<{
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${q}`);

  const vr = res.valueRanges || [];
  const metaRows = vr[0]?.values || [];
  if (metaRows.length < 2 && (vr[1]?.values?.length || 0) < 2) {
    return null; // Fresh empty vault
  }

  let profile: OwnerProfile | undefined;
  let mistakes: MistakeLogEntry[] | undefined;
  let workerStatus: BackgroundWorkerStatus | undefined;
  let academicsData: AcademicsWorkspaceData | undefined;

  for (const row of metaRows.slice(1)) {
    const k = unescapeSheetValue(row[0] || '');
    const v = unescapeSheetValue(row[1] || '');
    if (!v) continue;
    try {
      if (k === 'profile') profile = JSON.parse(v) as OwnerProfile;
      if (k === 'mistakes') mistakes = JSON.parse(v) as MistakeLogEntry[];
      if (k === 'workerStatus') workerStatus = JSON.parse(v) as BackgroundWorkerStatus;
      if (k === 'academicsData') academicsData = JSON.parse(v) as AcademicsWorkspaceData;
    } catch {
      // Ignore malformed row
    }
  }

  // Merge live status written by Google Apps Script WorkerStatus tab if newer
  const wsRows = vr[9]?.values || [];
  if (wsRows.length >= 2) {
    const lastRow = wsRows[wsRows.length - 1];
    const scriptScanISO = unescapeSheetValue(lastRow[0] || '');
    const scriptStatus = unescapeSheetValue(lastRow[1] || '');
    if (scriptScanISO && workerStatus) {
      if (!workerStatus.lastSuccessfulScanISO || scriptScanISO > workerStatus.lastSuccessfulScanISO) {
        workerStatus.lastSuccessfulScanISO = scriptScanISO;
        workerStatus.lastScanStatus = scriptStatus === 'rate_limited' ? 'rate_limited' : scriptStatus === 'error' ? 'error' : 'ok';
      }
    }
  }

  return {
    profile,
    mistakes,
    workerStatus,
    academicsData,
    exams: parseRows<ExamRecord>(vr[1]?.values, ['linkedNoteIds', 'aliases', 'conflicts', 'uncoveredTopics']),
    reminders: parseRows<ReminderRecord>(vr[2]?.values, ['channelsDelivered']),
    notes: parseRows<NoteRecord>(vr[3]?.values, ['aliases']).map((n) => ({
      ...n,
      aliases: Array.isArray(n.aliases) ? n.aliases : [],
      extractedText: n.extractedText || '',
    })),
    memories: parseRows<MemoryItem>(vr[4]?.values),
    chats: parseRows<ChatThread>(vr[5]?.values, ['messages']),
    applications: parseRows<ApplicationRecord>(vr[6]?.values),
    customPlugins: parseRows<CustomPluginShortcut>(vr[7]?.values, ['openApiSpecSummary']),
    history: parseRows<ActionHistoryItem>(vr[8]?.values),
  };
}
