import test from 'node:test';
import assert from 'node:assert/strict';
import { formatISTDateTime, parseNaturalDateIST } from './dateParser';
import {
  evaluateProactiveTomorrowExamAlert,
  generateSpacedRemindersForExam,
  mergeOrUpdateExam,
  parseTimetableText,
} from './examEngine';
import {
  checkCalendarSlotConflict,
  escapeSheetFormulaCell,
  prioritizeEmail,
  validateSafeHttpsUrl,
} from './mailAndSecurity';
import { buildGroundedQuizFromNote, matchNotesForSubject } from './notesMatcher';
import { createSandboxFixtures, SANDBOX_SIMULATED_NOW_ISO } from './sandboxData';
import { extractInteractionText, parseSseBuffer } from './aiStream';
import { filterAndSortChats, mergeChatThreads } from './chatHistory';
import type { QuietHoursConfig } from './types';

const DEFAULT_QUIET: QuietHoursConfig = {
  enabled: true,
  startHHMM: '22:30',
  endHHMM: '07:00',
  allowUrgentExceptions: true,
};

test('Monday 7 PM IST exam story generates exact proactive alert and picks SE Important Topics over Detailed and OS', () => {
  const fx = createSandboxFixtures();
  const alert = evaluateProactiveTomorrowExamAlert(
    fx.exams,
    fx.notes,
    fx.calendarEvents,
    fx.simulatedNowISO,
    DEFAULT_QUIET
  );
  assert.ok(alert);
  assert.equal(alert.isConflicting, false);
  assert.equal(alert.freeMinutes, 60);
  assert.equal(alert.note?.fileName, 'SE Important Topics.pdf');
  assert.equal(
    alert.message,
    'Hey! Your Software Engineering exam is tomorrow at 10 AM. You have an hour free tonight. Start with SE Important Topics, then spend 20 minutes testing yourself. Want me to fit that into your evening?'
  );
});

test('Moving exam from Tuesday to Friday cancels obsolete Tuesday tomorrow reminder', () => {
  const fx = createSandboxFixtures();
  const initialReminders = generateSpacedRemindersForExam(
    fx.exams[0],
    [],
    fx.notes,
    fx.simulatedNowISO
  );
  assert.ok(initialReminders.some((r) => r.status === 'pending' && r.occurrence === '2026-12-15'));

  const movedExam = {
    ...fx.exams[0],
    dateISO: '2026-12-18', // Friday
    lastVerifiedAtISO: '2026-12-14T19:30:00+05:30',
  };
  const merged = mergeOrUpdateExam(fx.exams, movedExam, { officialCorrection: true });
  assert.equal(merged.status, 'updated');

  const updatedReminders = generateSpacedRemindersForExam(
    merged.exams[0],
    initialReminders,
    fx.notes,
    '2026-12-14T19:30:00+05:30'
  );
  const oldActive = updatedReminders.filter(
    (r) => r.occurrence === '2026-12-15' && r.status !== 'cancelled'
  );
  assert.equal(oldActive.length, 0);

  // Also ensure Monday evening proactive check no longer emits tomorrow Tuesday alert
  const postMoveAlert = evaluateProactiveTomorrowExamAlert(
    merged.exams,
    fx.notes,
    fx.calendarEvents,
    '2026-12-14T19:30:00+05:30',
    DEFAULT_QUIET
  );
  assert.equal(postMoveAlert, null);
});

test('Conflicting evidence flags exam as contested and pauses reminders', () => {
  const fx = createSandboxFixtures();
  const initialReminders = generateSpacedRemindersForExam(
    fx.exams[0],
    [],
    fx.notes,
    fx.simulatedNowISO
  );
  const conflictingNotice = {
    ...fx.exams[0],
    sourceId: 'gmail_unverified_forward',
    sourceType: 'gmail' as const,
    sourceLabel: 'Student Group Forward',
    dateISO: '2026-12-17',
    excerpt: 'Heard SE exam shifted to 17 Dec',
  };
  const merged = mergeOrUpdateExam(fx.exams, conflictingNotice);
  assert.equal(merged.status, 'contested');
  assert.equal(merged.exams[0].confirmationState, 'contested');

  const afterConflict = generateSpacedRemindersForExam(
    merged.exams[0],
    initialReminders,
    fx.notes,
    fx.simulatedNowISO
  );
  assert.ok(afterConflict.every((r) => r.status === 'paused_conflict' || r.status === 'cancelled'));

  const alert = evaluateProactiveTomorrowExamAlert(
    merged.exams,
    fx.notes,
    fx.calendarEvents,
    fx.simulatedNowISO,
    DEFAULT_QUIET
  );
  assert.ok(alert);
  assert.equal(alert.isConflicting, true);
  assert.match(alert.message, /conflicting dates/i);
});

test('Context-aware notes matching isolates SE vs OS and handles missing PDFs', () => {
  const fx = createSandboxFixtures();
  const seMatches = matchNotesForSubject(fx.notes, 'SE', { course: 'BCA', semester: 'Sem 5' });
  assert.equal(seMatches.length, 2);
  assert.equal(seMatches[0].note.fileName, 'SE Important Topics.pdf');
  assert.equal(seMatches[1].note.fileName, 'SE Detailed Notes.pdf');

  const osMatches = matchNotesForSubject(fx.notes, 'OS');
  assert.equal(osMatches.length, 1);
  assert.equal(osMatches[0].note.fileName, 'OS Notes.pdf');

  const missingNote = { ...fx.notes[0], verifiedStatus: 'missing' as const, extractedText: '' };
  const quiz = buildGroundedQuizFromNote(missingNote);
  assert.equal(quiz.questions.length, 0);
  assert.match(quiz.uncoveredNotice, /will not invent/i);
});

test('Date parser supports Hindi/Hinglish and preserves date-only without defaulting to midnight', () => {
  const kalShaam = parseNaturalDateIST('Kal shaam 6 baje DBMS viva', SANDBOX_SIMULATED_NOW_ISO);
  assert.ok(kalShaam);
  assert.equal(kalShaam.dateISO, '2026-12-15');
  assert.equal(kalShaam.time24, '18:00');
  assert.equal(kalShaam.isDateOnly, false);

  const parso = parseNaturalDateIST('Parso subah 10 baje practical', SANDBOX_SIMULATED_NOW_ISO);
  assert.ok(parso);
  assert.equal(parso.dateISO, '2026-12-16');
  assert.equal(parso.time24, '10:00');

  const agleMon = parseNaturalDateIST('Agle Monday Computer Networks', SANDBOX_SIMULATED_NOW_ISO);
  assert.ok(agleMon);
  assert.equal(agleMon.dateISO, '2026-12-21');
  assert.equal(agleMon.isDateOnly, true);

  const rows = parseTimetableText('18 Dec 2026 Operating Systems Exam', SANDBOX_SIMULATED_NOW_ISO);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].isDateOnly, true);
  assert.equal(rows[0].startTime, undefined);
  assert.match(formatISTDateTime(rows[0].dateISO), /time not set/i);
});

test('Email triage keeps already-read interview mail, filters promotions, prevents loops, and flags prompt injection', () => {
  const fx = createSandboxFixtures();
  const interview = fx.mails.find((m) => m.messageId === 'sb_msg_interview_read');
  const promo = fx.mails.find((m) => m.messageId === 'sb_msg_promo');
  const malicious = fx.mails.find((m) => m.messageId === 'sb_msg_malicious');

  assert.equal(interview?.priority, 'urgent');
  assert.equal(interview?.category, 'recruiter');
  assert.equal(promo?.priority, 'ignored');
  assert.equal(malicious?.promptInjectionDetected, true);
  assert.ok((malicious?.suspiciousFlags.length || 0) > 0);

  const selfLoop = prioritizeEmail(
    {
      messageId: 'loop1',
      threadId: 'th_loop',
      from: 'dishasharma6391@gmail.com',
      subject: '[Nightangle-Alert] Reminder: SE Exam',
      bodyText: 'X-Nightangle-Generated: true',
      receivedAtISO: SANDBOX_SIMULATED_NOW_ISO,
      isUnread: true,
      ownerEmail: 'dishasharma6391@gmail.com',
    },
    SANDBOX_SIMULATED_NOW_ISO
  );
  assert.equal(selfLoop.priority, 'ignored');
  assert.equal(selfLoop.category, 'nightangle_loop');
});

test('Repeated reminder generation deduplicates and Calendar conflict suggests 2 alternatives', () => {
  const fx = createSandboxFixtures();
  const first = generateSpacedRemindersForExam(fx.exams[0], [], fx.notes, fx.simulatedNowISO);
  const second = generateSpacedRemindersForExam(fx.exams[0], first, fx.notes, fx.simulatedNowISO);
  assert.equal(first.length, second.length);

  const conflict = checkCalendarSlotConflict(
    fx.calendarEvents,
    '2026-12-14T20:30:00+05:30',
    45
  );
  assert.equal(conflict.hasConflict, true);
  assert.equal(conflict.conflictingEvents[0].title, 'Family Dinner & Break');
  assert.equal(conflict.alternatives.length, 2);
});

test('Sheet formula injection escaping and SSRF URL validation block unsafe inputs', () => {
  assert.equal(escapeSheetFormulaCell('=CMD("calc")'), '\'=CMD("calc")');
  assert.equal(escapeSheetFormulaCell('+1+1'), '\'+1+1');
  assert.equal(escapeSheetFormulaCell('Software Engineering'), 'Software Engineering');

  assert.equal(validateSafeHttpsUrl('http://example.com').ok, false);
  assert.equal(validateSafeHttpsUrl('https://127.0.0.1/admin').ok, false);
  assert.equal(validateSafeHttpsUrl('https://169.254.169.254/latest').ok, false);
  assert.equal(validateSafeHttpsUrl('https://192.168.1.5/api').ok, false);
  assert.equal(validateSafeHttpsUrl('https://api.github.com/user').ok, true);
});

test('extractInteractionText reads output_text or falls back cleanly to model_output steps', () => {
  assert.equal(extractInteractionText({ output_text: 'Direct output' }), 'Direct output');
  assert.equal(
    extractInteractionText({
      steps: [
        { type: 'thought', content: [{ type: 'text', text: 'internal reasoning' }] },
        { type: 'model_output', content: [{ type: 'text', text: 'Part 1 ' }] },
        { type: 'model_output', content: [{ type: 'text', text: 'Part 2' }] },
      ],
    }),
    'Part 1 Part 2'
  );
  assert.equal(extractInteractionText({}), '');
});

test('parseSseBuffer parses complete events and retains split trailing chunk remainder', () => {
  const chunk1 = 'data: {"type":"status","phase":"thinking"}\n\ndata: {"type":"delta","text":"Hel';
  const r1 = parseSseBuffer(chunk1);
  assert.equal(r1.events.length, 1);
  assert.equal(r1.events[0].type, 'status');
  assert.equal(r1.remainder, 'data: {"type":"delta","text":"Hel');

  const chunk2 = r1.remainder + 'lo!"}\n\ndata: {"type":"done","text":"Hello!"}\n\n';
  const r2 = parseSseBuffer(chunk2);
  assert.equal(r2.events.length, 2);
  assert.equal(r2.events[0].text, 'Hello!');
  assert.equal(r2.events[1].type, 'done');
  assert.equal(r2.remainder, '');
});

test('filterAndSortChats searches titles and message contents and sorts pinned first', () => {
  const chats = [
    {
      id: 'c1',
      title: 'General Study',
      pinned: false,
      temporary: false,
      createdAtISO: '2026-12-14T10:00:00Z',
      updatedAtISO: '2026-12-14T12:00:00Z',
      messages: [{ id: 'm1', role: 'user' as const, content: 'Explain Cyclomatic Complexity', createdAtISO: '2026-12-14T12:00:00Z' }],
    },
    {
      id: 'c2',
      title: 'SSC Prep',
      pinned: true,
      temporary: false,
      createdAtISO: '2026-12-14T08:00:00Z',
      updatedAtISO: '2026-12-14T09:00:00Z',
      messages: [],
    },
    {
      id: 'c3',
      title: 'DBMS Revision',
      pinned: false,
      temporary: false,
      createdAtISO: '2026-12-14T13:00:00Z',
      updatedAtISO: '2026-12-14T13:00:00Z',
      messages: [],
    },
  ];
  const allSorted = filterAndSortChats(chats, '');
  assert.deepEqual(allSorted.map((c) => c.id), ['c2', 'c3', 'c1']);

  const byMsgContent = filterAndSortChats(chats, 'cyclomatic');
  assert.deepEqual(byMsgContent.map((c) => c.id), ['c1']);
});

test('mergeChatThreads preserves newer threads across local and remote stores and excludes temporary chats', () => {
  const local = [
    {
      id: 'c1',
      title: 'Local Newer',
      pinned: false,
      temporary: false,
      createdAtISO: '2026-12-14T10:00:00Z',
      updatedAtISO: '2026-12-14T15:00:00Z',
      messages: [{ id: 'm1', role: 'user' as const, content: 'hi', createdAtISO: '2026-12-14T15:00:00Z' }],
    },
    {
      id: 'tmp1',
      title: 'Temp',
      pinned: false,
      temporary: true,
      createdAtISO: '2026-12-14T16:00:00Z',
      updatedAtISO: '2026-12-14T16:00:00Z',
      messages: [],
    },
  ];
  const remote = [
    {
      id: 'c1',
      title: 'Remote Older',
      pinned: false,
      temporary: false,
      createdAtISO: '2026-12-14T10:00:00Z',
      updatedAtISO: '2026-12-14T12:00:00Z',
      messages: [],
    },
    {
      id: 'c2',
      title: 'Remote Only',
      pinned: true,
      temporary: false,
      createdAtISO: '2026-12-14T11:00:00Z',
      updatedAtISO: '2026-12-14T11:00:00Z',
      messages: [],
    },
  ];
  const merged = mergeChatThreads(local, remote);
  assert.deepEqual(merged.map((c) => c.id), ['c2', 'c1']);
  assert.equal(merged.find((c) => c.id === 'c1')?.title, 'Local Newer');
});


