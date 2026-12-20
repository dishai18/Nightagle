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
  isPrivateOrReservedIp,
  prioritizeEmail,
  validateSafeHttpsUrl,
} from './mailAndSecurity';
import {
  answerQuestionFromNote,
  buildFlashcardsFromNote,
  buildGroundedQuizFromNote,
  buildRevisionSheetFromNote,
  matchNotesForSubject,
} from './notesMatcher';
import { createSandboxAcademicsData, createSandboxFixtures, SANDBOX_SIMULATED_NOW_ISO } from './sandboxData';
import { extractInteractionText, parseSseBuffer } from './aiStream';
import { filterAndSortChats, generateSmartChatTitle, mergeChatThreads } from './chatHistory';
import { evaluateSafeMathExpression } from './mathEvaluator';
import { highlightCodeToHtml, injectMathHtmlMarkers } from './markdownRich';
import {
  detectMemoryDuplicateOrConflict,
  isSensitiveMemoryCandidate,
  validateAndParseBackupJson,
} from './memoryEngine';
import { buildDotProactiveBriefing, isWithinQuietHoursIST } from './proactiveEngine';
import { computeBcaAttendanceSummary, computeSscAnalytics } from './sscAndAcademic';
import type { MemoryItem, QuietHoursConfig } from './types';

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
      from: 'owner@example.edu',
      subject: '[Nightangle-Alert] Reminder: SE Exam',
      bodyText: 'X-Nightangle-Generated: true',
      receivedAtISO: SANDBOX_SIMULATED_NOW_ISO,
      isUnread: true,
      ownerEmail: 'owner@example.edu',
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

test('CSP-safe math evaluator handles expressions accurately and rejects code injection', () => {
  const r1 = evaluateSafeMathExpression('sqrt(144) + 8');
  assert.equal(r1.ok, true);
  assert.equal(r1.value, 20);
  const r2 = evaluateSafeMathExpression('pow(2, 5) - 2');
  assert.equal(r2.ok, true);
  assert.equal(r2.value, 30);
  const r3 = evaluateSafeMathExpression('(10 + 5) * 2 / 3');
  assert.equal(r3.ok, true);
  assert.equal(r3.value, 10);
  assert.equal(evaluateSafeMathExpression('process.exit(1)').ok, false);
  assert.equal(evaluateSafeMathExpression('window.alert(1)').ok, false);
});

test('Syntax highlighter escapes HTML/XSS and math injector renders safe markers', () => {
  const html = highlightCodeToHtml('const x = "<script>alert(1)</script>";', 'ts');
  assert.equal(html.includes('<script>'), false);
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('na-tok-keyword'));

  const { processed, mathBlocks } = injectMathHtmlMarkers('Formula: $E = mc^2$ and $$\\frac{1}{2}$$ and $50');
  assert.ok(processed.includes('NAMATHINLINE'));
  assert.ok(processed.includes('NAMATHBLOCK'));
  assert.ok(processed.includes('$50'));
  assert.equal(mathBlocks.size, 2);
});

test('Memory engine blocks sensitive secrets, detects numeric contradictions, and validates backups', () => {
  assert.equal(isSensitiveMemoryCandidate('My API key is AIzaSyD891234567890abcdef12345').sensitive, true);
  assert.equal(isSensitiveMemoryCandidate('My OTP is 492011').sensitive, true);
  assert.equal(isSensitiveMemoryCandidate('Targeting 145 marks in SSC CHSL').sensitive, false);

  const existing: MemoryItem[] = [
    {
      id: 'm1',
      key: 'k1',
      content: 'My SSC CHSL mock target score is 135',
      category: 'goal',
      source: 'User',
      confidence: 'high',
      status: 'active',
      createdAtISO: '2026-12-01T10:00:00Z',
      updatedAtISO: '2026-12-01T10:00:00Z',
    },
  ];
  const dup = detectMemoryDuplicateOrConflict(existing, 'My SSC CHSL mock target score is 135', 'goal');
  assert.ok(dup.duplicate);
  const conflict = detectMemoryDuplicateOrConflict(existing, 'My SSC CHSL mock target score is 150', 'goal');
  assert.ok(conflict.contradiction);

  const backup = validateAndParseBackupJson(
    JSON.stringify({
      memories: [
        ...existing,
        { id: 'bad', key: 'bad', content: 'password is secret123', category: 'fact', source: 'x', confidence: 'low', status: 'active', createdAtISO: '', updatedAtISO: '' },
      ],
      chats: [],
    })
  );
  assert.equal(backup.valid, true);
  assert.equal(backup.memories.length, 1);
});

test('Dot proactive engine generates agenda, honors quiet hours, and explains nudges', () => {
  const fx = createSandboxFixtures();
  const academics = createSandboxAcademicsData();
  const briefing = buildDotProactiveBriefing({
    nowISO: fx.simulatedNowISO,
    profile: {
      ownerEmail: 'maya@example.edu',
      preferredName: 'Maya',
      language: 'en',
      timezone: 'Asia/Kolkata',
      activeProfiles: ['bca', 'ssc_chsl', 'coding_internships'],
      usualStudyHours: '7-10 PM',
      commitments: '',
      commute: '',
      examGoals: 'SSC 140+',
      proactivity: 'proactive',
      quietHours: DEFAULT_QUIET,
      dailyAlertLimit: 6,
      onboardingCompleted: true,
      onboardingStep: 0,
    },
    exams: fx.exams,
    notes: fx.notes,
    tasks: [{ id: 't1', title: 'Revise SE Unit 3', status: 'needsAction' }],
    calendarEvents: fx.calendarEvents,
    mails: fx.mails,
    applications: fx.applications,
    sscMocks: academics.sscMocks,
  });
  assert.ok(briefing.morningAgenda.length >= 1);
  assert.ok(briefing.nudges.length >= 1);
  assert.ok(briefing.nudges[0].whyReason.length > 10);
  assert.equal(isWithinQuietHoursIST('2026-12-14T23:15:00+05:30', {
    ownerEmail: '', preferredName: '', language: 'en', timezone: 'Asia/Kolkata',
    activeProfiles: [], usualStudyHours: '', commitments: '', commute: '', examGoals: '',
    proactivity: 'balanced', quietHours: DEFAULT_QUIET, dailyAlertLimit: 5, onboardingCompleted: true, onboardingStep: 0,
  }), true);
});

test('SSC CHSL & BCA analytics + Study Studio grounded helpers + SSRF IPv6/IPv4 + chat archiving', () => {
  const academics = createSandboxAcademicsData();
  const ssc = computeSscAnalytics(academics.sscChapters, academics.sscMocks, 140);
  assert.equal(ssc.latestScore, 138);
  assert.equal(ssc.targetGap, 2);
  assert.ok(ssc.weakTopics.length > 0);

  const bca = computeBcaAttendanceSummary(academics.bcaSubjects);
  assert.ok(bca.overallPct !== null);
  assert.ok(bca.lowAttendanceSubjects.some((s) => s.subject.includes('Operating Systems')));

  const fx = createSandboxFixtures();
  const cards = buildFlashcardsFromNote(fx.notes[0]);
  assert.ok(cards.length > 0);
  const sheet = buildRevisionSheetFromNote(fx.notes[0]);
  assert.ok(sheet.keyPoints.length > 0);
  const ans = answerQuestionFromNote(fx.notes[1], 'What is Black-Box testing?');
  assert.equal(ans.covered, true);
  const uncovered = answerQuestionFromNote(fx.notes[0], 'What is quantum cryptography?');
  assert.equal(uncovered.covered, false);

  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('fd12:3456:789a::1'), true);
  assert.equal(isPrivateOrReservedIp('100.64.0.1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);

  assert.match(generateSmartChatTitle('please explain normal forms in dbms sql'), /^Explain normal forms/);
  const archivedChats = [
    { id: 'a1', title: 'Archived', pinned: false, archived: true, temporary: false, createdAtISO: '2026-12-14T10:00:00Z', updatedAtISO: '2026-12-14T10:00:00Z', messages: [] },
    { id: 'a2', title: 'Active', pinned: false, archived: false, temporary: false, createdAtISO: '2026-12-14T11:00:00Z', updatedAtISO: '2026-12-14T11:00:00Z', messages: [] },
  ];
  assert.deepEqual(filterAndSortChats(archivedChats, '').map((c) => c.id), ['a2']);
  assert.deepEqual(filterAndSortChats(archivedChats, '', { includeArchived: true, onlyArchived: true }).map((c) => c.id), ['a1']);
});


