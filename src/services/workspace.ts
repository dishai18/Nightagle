import { getAccessToken, getVerifiedOwnerEmail } from './auth';
import { parseGoogleApiError } from './sheetsDb';
import { prioritizeEmail } from '../core/mailAndSecurity';
import type { CalendarEventItem, MailAlert, TaskItem } from '../core/types';

export class WorkspaceApiError extends Error {
  status: number;
  needsReauth: boolean;
  quotaExceeded: boolean;
  isApiDisabled: boolean;
  enableUrl?: string;
  serviceName?: string;
  constructor(
    message: string,
    status: number,
    extra: { isApiDisabled?: boolean; enableUrl?: string; serviceName?: string } = {}
  ) {
    super(message);
    this.status = status;
    this.needsReauth = status === 401;
    this.quotaExceeded = status === 429 || /quota|rateLimitExceeded/i.test(message);
    this.isApiDisabled = Boolean(extra.isApiDisabled);
    this.enableUrl = extra.enableUrl;
    this.serviceName = extra.serviceName;
  }
}

async function wsFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  if (!token) {
    throw new WorkspaceApiError('Google Workspace session expired. Reconnect with Google to continue.', 401);
  }
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, {
    ...init,
    headers,
    signal: init.signal ?? AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const parsed = parseGoogleApiError(res.status, errText);
    throw new WorkspaceApiError(parsed.message, res.status, {
      isApiDisabled: parsed.isApiDisabled,
      enableUrl: parsed.enableUrl,
      serviceName: parsed.serviceName,
    });
  }
  if (res.status === 204) return {} as T;
  return (await res.json()) as T;
}

function decodeBase64Url(input: string): string {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

interface GmailMessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailMessagePart[];
}

function extractPlainTextFromGmailPayload(payload?: GmailMessagePart): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (payload.parts) {
    for (const part of payload.parts) {
      const found = extractPlainTextFromGmailPayload(part);
      if (found) return found;
    }
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).replace(/<[^>]+>/g, ' ');
  }
  return '';
}

export function buildSafeGmailComposeUrl(params: {
  to: string;
  subject: string;
  body: string;
}): string {
  const emailMatch = params.to.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const toAddr = emailMatch ? emailMatch[0] : '';
  const query = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: toAddr,
    su: params.subject.startsWith('Re:') ? params.subject : `Re: ${params.subject}`,
    body: params.body,
  });
  return `https://mail.google.com/mail/?${query.toString()}`;
}

export async function fetchPrioritizedGmailAlerts(
  referenceNowISO: string,
  maxResults = 15
): Promise<MailAlert[]> {
  const ownerEmail = getVerifiedOwnerEmail() || 'owner@private.local';
  const listRes = await wsFetch<{ messages?: Array<{ id: string; threadId: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&q=${encodeURIComponent(
      'newer_than:14d -in:spam -in:trash'
    )}`
  );
  const refs = listRes.messages || [];
  const alerts: MailAlert[] = [];

  for (const ref of refs.slice(0, 12)) {
    const msg = await wsFetch<{
      id: string;
      threadId: string;
      labelIds?: string[];
      internalDate?: string;
      snippet?: string;
      payload?: GmailMessagePart & { headers?: Array<{ name: string; value: string }> };
    }>(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`);

    const headers = msg.payload?.headers || [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

    const from = getHeader('From') || 'Unknown sender';
    const subject = getHeader('Subject') || '(No subject)';
    const bodyText = extractPlainTextFromGmailPayload(msg.payload) || msg.snippet || '';
    const receivedAtISO = msg.internalDate
      ? new Date(Number(msg.internalDate)).toISOString()
      : referenceNowISO;

    const alert = prioritizeEmail(
      {
        messageId: msg.id,
        threadId: msg.threadId,
        from,
        subject,
        bodyText,
        receivedAtISO,
        isUnread: Boolean(msg.labelIds?.includes('UNREAD')),
        labelIds: msg.labelIds,
        ownerEmail,
      },
      referenceNowISO
    );

    if (alert.category !== 'nightangle_loop') {
      alerts.push(alert);
    }
  }

  return alerts;
}

export async function listUserCalendars(): Promise<Array<{ id: string; summary: string; primary?: boolean }>> {
  const res = await wsFetch<{ items?: Array<{ id: string; summary: string; primary?: boolean }> }>(
    'https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader'
  );
  return res.items || [{ id: 'primary', summary: 'Primary Calendar', primary: true }];
}

export async function listUpcomingCalendarEvents(
  timeMinISO: string,
  timeMaxISO: string,
  calendarId = 'primary'
): Promise<CalendarEventItem[]> {
  const params = new URLSearchParams({
    timeMin: new Date(timeMinISO).toISOString(),
    timeMax: new Date(timeMaxISO).toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '40',
  });
  const res = await wsFetch<{
    items?: Array<{
      id: string;
      summary?: string;
      description?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
      attendees?: Array<{ email?: string }>;
      extendedProperties?: { private?: { nightangleManaged?: string; examId?: string } };
    }>;
  }>(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`);

  return (res.items || []).map((item) => ({
    id: item.id,
    title: item.summary || 'Untitled event',
    startISO: item.start?.dateTime || (item.start?.date ? `${item.start.date}T00:00:00+05:30` : timeMinISO),
    endISO: item.end?.dateTime || (item.end?.date ? `${item.end.date}T23:59:00+05:30` : timeMinISO),
    calendarId,
    location: item.location,
    description: item.description,
    attendees: item.attendees?.map((a) => a.email || '').filter(Boolean),
    managedByNightangle: item.extendedProperties?.private?.nightangleManaged === 'true',
    examId: item.extendedProperties?.private?.examId,
    htmlLink: item.htmlLink,
  }));
}

export async function createOrUpdateCalendarEventVerified(params: {
  calendarId?: string;
  existingEventId?: string;
  title: string;
  startISO: string;
  endISO: string;
  description?: string;
  location?: string;
  examId?: string;
  reminderMinutes?: number[];
}): Promise<CalendarEventItem> {
  const calId = params.calendarId || 'primary';
  const body = {
    summary: params.title,
    description: params.description || 'Managed by Nightangle',
    location: params.location || undefined,
    start: { dateTime: new Date(params.startISO).toISOString(), timeZone: 'Asia/Kolkata' },
    end: { dateTime: new Date(params.endISO).toISOString(), timeZone: 'Asia/Kolkata' },
    reminders: params.reminderMinutes
      ? {
          useDefault: false,
          overrides: params.reminderMinutes.map((m) => ({ method: 'popup', minutes: m })),
        }
      : { useDefault: true },
    extendedProperties: {
      private: {
        nightangleManaged: 'true',
        ...(params.examId ? { examId: params.examId } : {}),
      },
    },
  };

  const url = params.existingEventId
    ? `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(
        params.existingEventId
      )}`
    : `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events`;

  const created = await wsFetch<{ id: string; htmlLink?: string }>(url, {
    method: params.existingEventId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const verified = await wsFetch<{
    id: string;
    summary?: string;
    start?: { dateTime?: string };
    end?: { dateTime?: string };
    htmlLink?: string;
  }>(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(
      created.id
    )}`
  );

  return {
    id: verified.id,
    title: verified.summary || params.title,
    startISO: verified.start?.dateTime || params.startISO,
    endISO: verified.end?.dateTime || params.endISO,
    calendarId: calId,
    managedByNightangle: true,
    examId: params.examId,
    htmlLink: verified.htmlLink || created.htmlLink,
  };
}

export async function listDriveFoldersAndPdfs(folderId?: string): Promise<
  Array<{
    id: string;
    name: string;
    mimeType: string;
    webViewLink?: string;
    modifiedTime?: string;
    isFolder: boolean;
  }>
> {
  const qParts = ['trashed = false'];
  if (folderId) {
    qParts.push(`'${folderId.replace(/'/g, '')}' in parents`);
  } else {
    qParts.push(
      "(mimeType = 'application/vnd.google-apps.folder' or mimeType = 'application/pdf' or mimeType = 'application/vnd.google-apps.document')"
    );
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    pageSize: '40',
    fields: 'files(id,name,mimeType,webViewLink,modifiedTime)',
    orderBy: 'folder,modifiedTime desc',
  });
  const res = await wsFetch<{
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      webViewLink?: string;
      modifiedTime?: string;
    }>;
  }>(`https://www.googleapis.com/drive/v3/files?${params.toString()}`);

  return (res.files || []).map((f) => ({
    ...f,
    isFolder: f.mimeType === 'application/vnd.google-apps.folder',
  }));
}

export async function verifyDriveFileAccess(fileId: string): Promise<{
  accessible: boolean;
  name?: string;
  webViewLink?: string;
  mimeType?: string;
}> {
  try {
    const file = await wsFetch<{
      id: string;
      name: string;
      mimeType: string;
      webViewLink?: string;
      trashed?: boolean;
    }>(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        fileId
      )}?fields=id,name,mimeType,webViewLink,trashed`
    );
    if (file.trashed) return { accessible: false };
    return {
      accessible: true,
      name: file.name,
      webViewLink: file.webViewLink,
      mimeType: file.mimeType,
    };
  } catch {
    return { accessible: false };
  }
}

export async function downloadDriveFileBytes(fileId: string): Promise<ArrayBuffer> {
  const token = getAccessToken();
  if (!token) throw new WorkspaceApiError('Google Drive authorization expired.', 401);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) }
  );
  if (!res.ok) throw new WorkspaceApiError(`Unable to download Drive file (${res.status})`, res.status);
  return res.arrayBuffer();
}

export async function uploadPdfToDrive(params: {
  fileName: string;
  pdfBlob: Blob;
  folderId?: string;
}): Promise<{ id: string; name: string; webViewLink: string }> {
  const token = getAccessToken();
  if (!token) throw new WorkspaceApiError('Google Drive authorization expired.', 401);

  const metadata: Record<string, unknown> = {
    name: params.fileName.endsWith('.pdf') ? params.fileName : `${params.fileName}.pdf`,
    mimeType: 'application/pdf',
  };
  if (params.folderId) {
    metadata.parents = [params.folderId];
  }

  const boundary = `nightangle_${Date.now()}`;
  const metaPart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`;
  const endPart = `\r\n--${boundary}--`;

  const bodyBlob = new Blob([metaPart, params.pdfBlob, endPart]);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: bodyBlob,
      signal: AbortSignal.timeout(25_000),
    }
  );
  if (!res.ok) {
    throw new WorkspaceApiError(`Drive upload failed (${res.status})`, res.status);
  }
  const uploaded = (await res.json()) as { id: string; name: string; webViewLink?: string };
  return {
    id: uploaded.id,
    name: uploaded.name,
    webViewLink: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
  };
}

export async function readGoogleDocText(documentId: string): Promise<{ title: string; text: string }> {
  const doc = await wsFetch<{
    title?: string;
    body?: {
      content?: Array<{
        paragraph?: { elements?: Array<{ textRun?: { content?: string } }> };
      }>;
    };
  }>(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`);

  const chunks: string[] = [];
  for (const el of doc.body?.content || []) {
    for (const run of el.paragraph?.elements || []) {
      if (run.textRun?.content) chunks.push(run.textRun.content);
    }
  }
  return { title: doc.title || 'Google Doc', text: chunks.join('') };
}

export async function listGoogleTasks(): Promise<TaskItem[]> {
  const res = await wsFetch<{
    items?: Array<{ id: string; title?: string; notes?: string; due?: string; status?: 'needsAction' | 'completed' }>;
  }>('https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=true&maxResults=40');

  return (res.items || []).map((t) => ({
    id: t.id,
    title: t.title || 'Untitled task',
    notes: t.notes,
    dueISO: t.due,
    status: t.status === 'completed' ? 'completed' : 'needsAction',
    listId: '@default',
  }));
}

export async function createGoogleTask(task: { title: string; notes?: string; dueISO?: string }): Promise<TaskItem> {
  const created = await wsFetch<{
    id: string;
    title: string;
    notes?: string;
    due?: string;
    status: 'needsAction' | 'completed';
  }>('https://tasks.googleapis.com/tasks/v1/lists/@default/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: task.title,
      notes: task.notes,
      due: task.dueISO ? new Date(task.dueISO).toISOString() : undefined,
    }),
  });
  return {
    id: created.id,
    title: created.title,
    notes: created.notes,
    dueISO: created.due,
    status: created.status,
    listId: '@default',
  };
}

export async function toggleGoogleTaskStatus(taskId: string, completed: boolean): Promise<TaskItem> {
  const updated = await wsFetch<{
    id: string;
    title: string;
    notes?: string;
    due?: string;
    status: 'needsAction' | 'completed';
  }>(`https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: completed ? 'completed' : 'needsAction' }),
  });
  return {
    id: updated.id,
    title: updated.title,
    notes: updated.notes,
    dueISO: updated.due,
    status: updated.status,
    listId: '@default',
  };
}
