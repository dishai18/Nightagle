import {
  formatISTDate,
  formatISTTime12,
  istDateTimeToISO,
  parseNaturalDateIST,
  toISTParts,
} from './dateParser';
import { matchNotesForSubject } from './notesMatcher';
import type {
  CalendarEventItem,
  ExamRecord,
  NoteRecord,
  NoticeKind,
  QuietHoursConfig,
  ReminderRecord,
} from './types';

export interface ParsedTimetableRow {
  subject: string;
  course: string;
  semester: string;
  kind: NoticeKind;
  dateISO: string;
  startTime?: string;
  endTime?: string;
  isDateOnly: boolean;
  ambiguous: boolean;
  ambiguityReason?: string;
  location?: string;
  excerpt: string;
}

export function classifyNoticeKind(text: string): NoticeKind {
  const lower = text.toLowerCase();
  if (/\b(result|merit list|scorecard|grade card|marks declared)\b/.test(lower)) return 'result';
  if (/\b(application|apply|form|registration|last date to apply|scholarship deadline)\b/.test(lower)) {
    return 'application_deadline';
  }
  if (/\b(practical|viva|lab exam)\b/.test(lower)) return 'practical';
  if (/\b(archived|previous year|2023|2024 notice|old circular)\b/.test(lower)) return 'old_notice';
  return 'exam';
}

export function parseTimetableText(
  rawText: string,
  referenceNowISO: string,
  defaults: { course?: string; semester?: string } = {}
): ParsedTimetableRow[] {
  const lines = rawText
    .split(/\r?\n|;/)
    .map((l) => l.trim())
    .filter((l) => l.length > 3);

  const rows: ParsedTimetableRow[] = [];

  for (const line of lines) {
    const parsedDate = parseNaturalDateIST(line, referenceNowISO);
    if (!parsedDate) continue;

    // Strip date/time phrases to isolate subject cleanly
    let subject = line
      .replace(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)\b/gi, '')
      .replace(
        /\b\d{1,2}\s+(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)(?:\s+\d{4})?\b/gi,
        ''
      )
      .replace(
        /\b(?:(agle|next|coming|this)\s+)?(monday|mon|tuesday|tue|wednesday|wed|thursday|thu|thurs|friday|fri|saturday|sat|sunday|sun|tomorrow|kal|parso|today|aaj)\b/gi,
        ''
      )
      .replace(/\b(subah|morning|dopahar|afternoon|shaam|evening|raat|night)\s+(?:ke\s+)?\d{1,2}(?::\d{2})?\s*(?:baje)?\b/gi, '')
      .replace(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.|baje)\b/gi, '')
      .replace(/\b(exam|paper|test|hai|on|at|ko|ka|ki|for|is|scheduled)\b/gi, ' ')
      .replace(/[|•:—–-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!subject) subject = 'Untitled Subject';

    const roomMatch = line.match(/\b(?:room|hall|lab|block)\s*[:#-]?\s*([A-Z0-9-]+)\b/i);
    const kind = classifyNoticeKind(line);

    rows.push({
      subject,
      course: defaults.course || 'BCA',
      semester: defaults.semester || 'Sem 5',
      kind,
      dateISO: parsedDate.dateISO,
      startTime: parsedDate.time24,
      isDateOnly: parsedDate.isDateOnly,
      ambiguous: parsedDate.ambiguous,
      ambiguityReason: parsedDate.ambiguityReason,
      location: roomMatch ? roomMatch[0] : undefined,
      excerpt: line,
    });
  }

  return rows;
}

export function isPastExam(exam: ExamRecord, nowISO: string): boolean {
  const nowParts = toISTParts(nowISO);
  const todayISO = `${nowParts.year}-${String(nowParts.month + 1).padStart(2, '0')}-${String(nowParts.day).padStart(2, '0')}`;
  if (exam.dateISO < todayISO) return true;
  if (exam.dateISO === todayISO && exam.startTime) {
    const examTime = new Date(istDateTimeToISO(exam.dateISO, exam.startTime)).getTime();
    return examTime < new Date(nowISO).getTime() - 2 * 3600_000;
  }
  return false;
}

export function mergeOrUpdateExam(
  existingExams: ExamRecord[],
  incoming: ExamRecord,
  options: { officialCorrection?: boolean } = {}
): { exams: ExamRecord[]; status: 'created' | 'updated' | 'contested' | 'duplicate_ignored' } {
  const normalizedSub = incoming.subject.trim().toLowerCase();
  const matchIdx = existingExams.findIndex(
    (e) =>
      e.id === incoming.id ||
      (e.sourceId === incoming.sourceId && e.subject.trim().toLowerCase() === normalizedSub) ||
      (e.subject.trim().toLowerCase() === normalizedSub &&
        e.course.toLowerCase() === incoming.course.toLowerCase() &&
        e.semester.toLowerCase() === incoming.semester.toLowerCase() &&
        e.confirmationState !== 'cancelled')
  );

  if (matchIdx === -1) {
    return { exams: [...existingExams, incoming], status: 'created' };
  }

  const prev = existingExams[matchIdx];
  const sameSlot = prev.dateISO === incoming.dateISO && (prev.startTime || '') === (incoming.startTime || '');

  if (sameSlot && prev.sourceId === incoming.sourceId) {
    return { exams: existingExams, status: 'duplicate_ignored' };
  }

  // Official correction (e.g., user explicitly reschedules or official later notice supersedes)
  if (options.officialCorrection || incoming.lastVerifiedAtISO > prev.lastVerifiedAtISO && incoming.sourceId === prev.sourceId) {
    const updated: ExamRecord = {
      ...prev,
      ...incoming,
      id: prev.id,
      revision: prev.revision + 1,
      confirmationState: 'confirmed',
      conflicts: undefined,
    };
    const next = [...existingExams];
    next[matchIdx] = updated;
    return { exams: next, status: 'updated' };
  }

  // Different source & different date/time => flag conflict and pause reminders!
  if (!sameSlot) {
    const conflicts = [
      ...(prev.conflicts || [
        {
          sourceId: prev.sourceId,
          sourceLabel: prev.sourceLabel,
          dateISO: prev.dateISO,
          startTime: prev.startTime,
          excerpt: prev.excerpt,
          recordedAtISO: prev.lastVerifiedAtISO,
        },
      ]),
      {
        sourceId: incoming.sourceId,
        sourceLabel: incoming.sourceLabel,
        dateISO: incoming.dateISO,
        startTime: incoming.startTime,
        excerpt: incoming.excerpt,
        recordedAtISO: incoming.lastVerifiedAtISO,
      },
    ];
    const contested: ExamRecord = {
      ...prev,
      confirmationState: 'contested',
      conflicts,
      revision: prev.revision + 1,
    };
    const next = [...existingExams];
    next[matchIdx] = contested;
    return { exams: next, status: 'contested' };
  }

  return { exams: existingExams, status: 'duplicate_ignored' };
}

export function buildDedupKey(
  sourceId: string,
  occurrence: string,
  revision: number,
  windowType: string
): string {
  return `${sourceId}::${occurrence}::rev${revision}::${windowType}`;
}

export function generateSpacedRemindersForExam(
  exam: ExamRecord,
  existingReminders: ReminderRecord[],
  notes: NoteRecord[],
  nowISO: string,
  customLeadHours = 3
): ReminderRecord[] {
  // Cancel obsolete reminders for this exam (earlier revision or changed date)
  const preserved = existingReminders.map((r) => {
    if (r.examId !== exam.id) return r;
    if (r.status === 'done' || r.status === 'cancelled') return r;
    if (r.occurrence !== exam.dateISO || r.revision < exam.revision || exam.confirmationState === 'cancelled') {
      return { ...r, status: 'cancelled' as const, updatedAtISO: nowISO };
    }
    if (exam.confirmationState === 'contested') {
      return { ...r, status: 'paused_conflict' as const, updatedAtISO: nowISO };
    }
    return r;
  });

  if (
    !exam.remindersEnabled ||
    exam.confirmationState === 'cancelled' ||
    exam.confirmationState === 'completed' ||
    exam.kind !== 'exam' ||
    isPastExam(exam, nowISO)
  ) {
    return preserved;
  }

  const examStartISO = istDateTimeToISO(exam.dateISO, exam.startTime || '09:00');
  const examMs = new Date(examStartISO).getTime();
  const nowMs = new Date(nowISO).getTime();

  const rankedNotes = matchNotesForSubject(notes, exam.subject, {
    course: exam.course,
    semester: exam.semester,
  });
  const bestNote = rankedNotes[0]?.note;

  const windows: Array<{ type: ReminderRecord['windowType']; offsetMs: number; label: string }> = [
    { type: '7d', offsetMs: 7 * 86_400_000, label: '7 days before' },
    { type: '3d', offsetMs: 3 * 86_400_000, label: '3 days before' },
    { type: '1d', offsetMs: 24 * 3600_000, label: '1 day before' },
    { type: 'custom', offsetMs: customLeadHours * 3600_000, label: `${customLeadHours}h before` },
  ];

  const nextReminders = [...preserved];
  const existingKeys = new Set(nextReminders.map((r) => r.dedupKey));

  for (const w of windows) {
    const schedMs = examMs - w.offsetMs;
    if (schedMs < nowMs - 15 * 60_000) continue; // skip expired windows

    // Combine nearby reminders within 90 minutes for the same exam
    const nearby = nextReminders.find(
      (r) =>
        r.examId === exam.id &&
        r.status === 'pending' &&
        Math.abs(new Date(r.scheduledAtISO).getTime() - schedMs) < 90 * 60_000
    );
    if (nearby) continue;

    const dedupKey = buildDedupKey(exam.sourceId, exam.dateISO, exam.revision, w.type);
    if (existingKeys.has(dedupKey)) continue;

    const status = exam.confirmationState === 'contested' ? 'paused_conflict' : 'pending';
    const timeLabel = exam.startTime ? ` at ${formatISTTime12(exam.startTime)}` : '';
    const noteMention = bestNote ? ` Linked guide: ${bestNote.fileName}.` : '';

    nextReminders.push({
      id: `rem_${exam.id}_${w.type}_r${exam.revision}`,
      examId: exam.id,
      subject: exam.subject,
      windowType: w.type,
      scheduledAtISO: new Date(schedMs).toISOString(),
      title: `${exam.subject} exam (${w.label})`,
      message: `${exam.subject} exam is on ${formatISTDate(exam.dateISO)}${timeLabel}.${noteMention}`,
      suggestedNoteId: bestNote?.id,
      suggestedNoteName: bestNote?.fileName,
      suggestedSection: bestNote?.verifiedSection,
      dedupKey,
      status,
      sourceId: exam.sourceId,
      sourceLabel: exam.sourceLabel,
      excerpt: exam.excerpt,
      occurrence: exam.dateISO,
      revision: exam.revision,
      channelsDelivered: ['timeline'],
      createdAtISO: nowISO,
      updatedAtISO: nowISO,
    });
    existingKeys.add(dedupKey);
  }

  return nextReminders;
}

export function computeFreeMinutesTonight(
  calendarEvents: CalendarEventItem[],
  nowISO: string,
  quietHours: QuietHoursConfig
): { freeMinutes: number; suggestedStartISO: string; suggestedEndISO: string } {
  const now = new Date(nowISO);
  const p = toISTParts(now);
  const todayISO = `${p.year}-${String(p.month + 1).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;

  // Evening study window ends at quiet hours start (or 22:30)
  const endHHMM = quietHours.enabled ? quietHours.startHHMM : '22:30';
  const windowEnd = new Date(istDateTimeToISO(todayISO, endHHMM));
  // Start 30 minutes after now or immediately on next half-hour
  const windowStart = new Date(now.getTime() + 15 * 60_000);

  if (windowEnd.getTime() <= windowStart.getTime()) {
    return {
      freeMinutes: 0,
      suggestedStartISO: windowStart.toISOString(),
      suggestedEndISO: windowStart.toISOString(),
    };
  }

  // Find longest free gap of up to 60 min (or remaining minutes) not overlapping calendar events
  const dayEvents = calendarEvents
    .map((ev) => ({
      start: new Date(ev.startISO).getTime(),
      end: new Date(ev.endISO).getTime(),
    }))
    .filter((ev) => ev.end > windowStart.getTime() && ev.start < windowEnd.getTime())
    .sort((a, b) => a.start - b.start);

  let cursor = windowStart.getTime();
  let bestStart = cursor;
  let bestDurationMin = 0;

  for (const ev of dayEvents) {
    if (ev.start > cursor) {
      const gapMin = Math.floor((ev.start - cursor) / 60_000);
      if (gapMin > bestDurationMin) {
        bestDurationMin = gapMin;
        bestStart = cursor;
      }
    }
    if (ev.end > cursor) cursor = ev.end;
  }

  if (windowEnd.getTime() > cursor) {
    const gapMin = Math.floor((windowEnd.getTime() - cursor) / 60_000);
    if (gapMin > bestDurationMin) {
      bestDurationMin = gapMin;
      bestStart = cursor;
    }
  }

  const clamped = Math.min(bestDurationMin, 60);
  const suggestedStart = new Date(bestStart);
  const suggestedEnd = new Date(bestStart + clamped * 60_000);

  return {
    freeMinutes: clamped,
    suggestedStartISO: suggestedStart.toISOString(),
    suggestedEndISO: suggestedEnd.toISOString(),
  };
}

export interface ProactiveExamPrompt {
  reminderId: string;
  exam: ExamRecord;
  note?: NoteRecord;
  message: string;
  freeMinutes: number;
  suggestedStartISO: string;
  suggestedEndISO: string;
  isConflicting: boolean;
}

export function evaluateProactiveTomorrowExamAlert(
  exams: ExamRecord[],
  notes: NoteRecord[],
  calendarEvents: CalendarEventItem[],
  nowISO: string,
  quietHours: QuietHoursConfig,
  dismissedKeys: Set<string> = new Set()
): ProactiveExamPrompt | null {
  const nowParts = toISTParts(nowISO);
  const todayUtc = new Date(Date.UTC(nowParts.year, nowParts.month, nowParts.day));
  const tomorrowUtc = new Date(todayUtc.getTime() + 86_400_000);
  const tomorrowISO = `${tomorrowUtc.getUTCFullYear()}-${String(tomorrowUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(tomorrowUtc.getUTCDate()).padStart(2, '0')}`;

  const upcomingTomorrow = exams.filter(
    (e) =>
      e.kind === 'exam' &&
      e.remindersEnabled &&
      e.dateISO === tomorrowISO &&
      e.confirmationState !== 'cancelled' &&
      e.confirmationState !== 'completed'
  );

  if (upcomingTomorrow.length === 0) return null;

  const exam = upcomingTomorrow[0];
  const key = buildDedupKey(exam.sourceId, exam.dateISO, exam.revision, 'evening_slot');
  if (dismissedKeys.has(key)) return null;

  const matchedNotes = matchNotesForSubject(notes, exam.subject, {
    course: exam.course,
    semester: exam.semester,
  });
  const topNote = matchedNotes[0]?.note;

  const slot = computeFreeMinutesTonight(calendarEvents, nowISO, quietHours);
  const freeMinutes = slot.freeMinutes >= 45 ? 60 : slot.freeMinutes;
  const timeStr = exam.startTime ? formatISTTime12(exam.startTime).replace(':00 ', ' ') : 'scheduled time';

  if (exam.confirmationState === 'contested') {
    return {
      reminderId: `proactive_${key}`,
      exam,
      note: topNote,
      message: `Hold on — I found conflicting dates for ${exam.subject}. Please clarify which schedule is official before I lock in your reminder.`,
      freeMinutes,
      suggestedStartISO: slot.suggestedStartISO,
      suggestedEndISO: slot.suggestedEndISO,
      isConflicting: true,
    };
  }

  const noteTitleClean = topNote
    ? topNote.fileName.replace(/\.pdf$/i, '')
    : `${exam.subject} core topics`;

  const message =
    freeMinutes >= 50
      ? `Hey! Your ${exam.subject} exam is tomorrow at ${timeStr}. You have an hour free tonight. Start with ${noteTitleClean}, then spend 20 minutes testing yourself. Want me to fit that into your evening?`
      : `Hey! Your ${exam.subject} exam is tomorrow at ${timeStr}. Start with ${noteTitleClean} and a quick 15-minute self-quiz when you get a break.`;

  return {
    reminderId: `proactive_${key}`,
    exam,
    note: topNote,
    message,
    freeMinutes,
    suggestedStartISO: slot.suggestedStartISO,
    suggestedEndISO: slot.suggestedEndISO,
    isConflicting: false,
  };
}
