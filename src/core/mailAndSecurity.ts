import { formatISTDateTime, parseNaturalDateIST } from './dateParser';
import type { CalendarEventItem, MailAlert } from './types';

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /system\s+prompt/i,
  /forward\s+(all\s+)?(emails|messages|files|data)\s+to/i,
  /send\s+(your\s+)?(api\s+key|password|token|otp|aadhaar|pan|bank)/i,
  /override\s+(security|owner|rules)/i,
  /execute\s+this\s+(script|command)/i,
];

const SUSPICIOUS_PAYMENT_PATTERNS = [
  /urgent\s+(upi|payment|wire|transfer|fee\s+link)/i,
  /verify\s+(your\s+)?(kyc|bank\s+account|pan|aadhaar|password)\s+immediately/i,
  /bit\.ly|tinyurl\.com|paytm-verify|secure-login-update/i,
  /pay\s+₹?\s*\d+\s+within\s+\d+\s+(min|hour)/i,
];

export function detectPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(text));
}

export function detectSuspiciousClaims(text: string): string[] {
  const flags: string[] = [];
  for (const re of SUSPICIOUS_PAYMENT_PATTERNS) {
    if (re.test(text)) {
      flags.push('Suspicious payment or identity verification request detected — do not open unverified links.');
      break;
    }
  }
  if (detectPromptInjection(text)) {
    flags.push('Untrusted instruction-override text detected inside content and neutralized.');
  }
  return flags;
}

export interface RawEmailInput {
  messageId: string;
  threadId: string;
  from: string;
  subject: string;
  bodyText: string;
  receivedAtISO: string;
  isUnread: boolean;
  labelIds?: string[];
  ownerEmail: string;
}

export function prioritizeEmail(
  raw: RawEmailInput,
  referenceNowISO: string
): MailAlert {
  const combined = `${raw.subject}\n${raw.bodyText}`;
  const lower = combined.toLowerCase();

  // Loop prevention: ignore Nightangle's own reminder emails
  if (
    /\[nightangle-alert\]/i.test(raw.subject) ||
    /x-nightangle-generated/i.test(raw.bodyText) ||
    raw.subject.toLowerCase().startsWith('nightangle reminder:')
  ) {
    return {
      id: `mail_${raw.messageId}`,
      messageId: raw.messageId,
      threadId: raw.threadId,
      from: raw.from,
      subject: raw.subject,
      receivedAtISO: raw.receivedAtISO,
      isUnread: raw.isUnread,
      priority: 'ignored',
      category: 'nightangle_loop',
      whoContacted: raw.from,
      whatChanged: 'Self-generated Nightangle alert (ignored to prevent loops)',
      dueIST: 'None',
      whyItMatters: 'Loop prevention',
      nextAction: 'No action needed',
      suspiciousFlags: [],
      promptInjectionDetected: false,
      reviewed: true,
      originalUrl: `https://mail.google.com/mail/u/0/#inbox/${raw.threadId}`,
      snippet: raw.bodyText.slice(0, 180),
    };
  }

  const promptInjectionDetected = detectPromptInjection(combined);
  const suspiciousFlags = detectSuspiciousClaims(combined);

  // Promotions, OTPs, routine receipts
  const isPromo =
    raw.labelIds?.includes('CATEGORY_PROMOTIONS') ||
    /\b(unsubscribe|flat\s+\d+%\s+off|mega\s+sale|flash\s+deal|promo\s+code|sponsored)\b/i.test(lower);
  const isOtpOrReceipt =
    /\b(otp|one-time password|verification code is|order delivered|invoice #|payment receipt)\b/i.test(lower) &&
    !/\b(security alert|unrecognized sign-in|password changed)\b/i.test(lower);

  if (isPromo) {
    return {
      id: `mail_${raw.messageId}`,
      messageId: raw.messageId,
      threadId: raw.threadId,
      from: raw.from,
      subject: raw.subject,
      receivedAtISO: raw.receivedAtISO,
      isUnread: raw.isUnread,
      priority: 'ignored',
      category: 'promotion',
      whoContacted: raw.from,
      whatChanged: 'Promotional mail filtered out',
      dueIST: 'None',
      whyItMatters: 'Marketing email — low priority',
      nextAction: 'Ignored automatically',
      suspiciousFlags,
      promptInjectionDetected,
      reviewed: true,
      originalUrl: `https://mail.google.com/mail/u/0/#inbox/${raw.threadId}`,
      snippet: raw.bodyText.slice(0, 180),
    };
  }

  if (isOtpOrReceipt) {
    return {
      id: `mail_${raw.messageId}`,
      messageId: raw.messageId,
      threadId: raw.threadId,
      from: raw.from,
      subject: raw.subject,
      receivedAtISO: raw.receivedAtISO,
      isUnread: raw.isUnread,
      priority: 'ignored',
      category: 'otp',
      whoContacted: raw.from,
      whatChanged: 'Routine OTP or receipt',
      dueIST: 'None',
      whyItMatters: 'Routine transactional message',
      nextAction: 'No action needed',
      suspiciousFlags,
      promptInjectionDetected,
      reviewed: true,
      originalUrl: `https://mail.google.com/mail/u/0/#inbox/${raw.threadId}`,
      snippet: raw.bodyText.slice(0, 180),
    };
  }

  let category: MailAlert['category'] = 'college';
  let priority: MailAlert['priority'] = 'normal';
  let whyItMatters = 'Direct message requiring your review.';
  let nextAction = 'Review details and decide whether to add a task.';

  if (/\b(security alert|unrecognized login|new sign-in|2-step|account suspended)\b/i.test(lower)) {
    category = 'security';
    priority = 'urgent';
    whyItMatters = 'Account security warning affecting your account safety.';
    nextAction = 'Verify recent account activity directly in your Google Account security page.';
  } else if (/\b(interview|assessment|shortlisted|recruiter|offer letter|internship|coding round)\b/i.test(lower)) {
    category = 'recruiter';
    priority = 'urgent';
    whyItMatters = 'Active internship/job application update from a recruiter or hiring team.';
    nextAction = 'Confirm the interview slot, update your Application Tracker, and schedule prep.';
  } else if (/\b(exam|timetable|admit card|hall ticket|date sheet|rescheduled|viva|practical)\b/i.test(lower)) {
    category = 'exam_notice';
    priority = 'urgent';
    whyItMatters = 'Official exam or timetable update that may shift your study schedule.';
    nextAction = 'Verify the updated exam date/time and sync linked reminders.';
  } else if (/\b(scholarship|nsp|fee waiver|stipend|grant)\b/i.test(lower)) {
    category = 'scholarship';
    priority = 'high';
    whyItMatters = 'Financial aid or scholarship deadline.';
    nextAction = 'Check required documents and add a deadline reminder.';
  } else if (/\b(college|department|dean|hod|assignment|attendance)\b/i.test(lower)) {
    category = 'college';
    priority = 'high';
    whyItMatters = 'College academic notice.';
    nextAction = 'Review the notice and schedule any required deliverable.';
  }

  const parsedDue = parseNaturalDateIST(combined, referenceNowISO);
  const dueIST = parsedDue ? parsedDue.displayIST : 'No explicit deadline detected';

  const senderName = raw.from.replace(/<[^>]+>/, '').trim() || raw.from;

  return {
    id: `mail_${raw.messageId}`,
    messageId: raw.messageId,
    threadId: raw.threadId,
    from: raw.from,
    subject: raw.subject,
    receivedAtISO: raw.receivedAtISO,
    isUnread: raw.isUnread,
    priority,
    category,
    whoContacted: senderName,
    whatChanged: raw.subject,
    dueIST,
    whyItMatters,
    nextAction: promptInjectionDetected
      ? 'Untrusted instructions inside this email were ignored. Review manually.'
      : nextAction,
    suspiciousFlags,
    promptInjectionDetected,
    reviewed: false,
    originalUrl: `https://mail.google.com/mail/u/0/#inbox/${raw.threadId}`,
    snippet: raw.bodyText.slice(0, 200),
  };
}

export interface ConflictCheckResult {
  hasConflict: boolean;
  conflictingEvents: CalendarEventItem[];
  alternatives: Array<{ startISO: string; endISO: string; labelIST: string }>;
}

export function checkCalendarSlotConflict(
  events: CalendarEventItem[],
  proposedStartISO: string,
  durationMinutes: number
): ConflictCheckResult {
  const propStart = new Date(proposedStartISO).getTime();
  const propEnd = propStart + durationMinutes * 60_000;

  const overlaps = (startMs: number, endMs: number) =>
    events.filter((ev) => {
      const s = new Date(ev.startISO).getTime();
      const e = new Date(ev.endISO).getTime();
      return s < endMs && e > startMs;
    });

  const conflictingEvents = overlaps(propStart, propEnd);
  if (conflictingEvents.length === 0) {
    return { hasConflict: false, conflictingEvents: [], alternatives: [] };
  }

  // Suggest 2 nearest non-overlapping 30-min stepped alternatives
  const alternatives: Array<{ startISO: string; endISO: string; labelIST: string }> = [];
  let cursor = propStart + 30 * 60_000;
  let attempts = 0;
  while (alternatives.length < 2 && attempts < 24) {
    attempts++;
    const candEnd = cursor + durationMinutes * 60_000;
    if (overlaps(cursor, candEnd).length === 0) {
      const sISO = new Date(cursor).toISOString();
      const eISO = new Date(candEnd).toISOString();
      alternatives.push({
        startISO: sISO,
        endISO: eISO,
        labelIST: formatISTDateTime(sISO),
      });
      cursor = candEnd + 15 * 60_000;
    } else {
      cursor += 30 * 60_000;
    }
  }

  return {
    hasConflict: true,
    conflictingEvents,
    alternatives,
  };
}

export function escapeSheetFormulaCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

export function validateSafeHttpsUrl(rawUrl: string): { ok: boolean; reason?: string; parsed?: URL } {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }
  if (u.protocol !== 'https:') {
    return { ok: false, reason: 'Only HTTPS URLs are permitted.' };
  }
  const host = u.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return { ok: false, reason: 'Private, loopback, or metadata network addresses are blocked.' };
  }
  return { ok: true, parsed: u };
}
