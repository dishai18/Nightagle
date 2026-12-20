import { formatISTDate, toISTParts } from './dateParser';
import { computeFreeMinutesTonight, evaluateProactiveTomorrowExamAlert } from './examEngine';
import type {
  ApplicationRecord,
  CalendarEventItem,
  ExamRecord,
  MailAlert,
  NoteRecord,
  OwnerProfile,
  SscMockLog,
  TaskItem,
} from './types';

export interface DotProactiveNudge {
  id: string;
  kind: 'morning_agenda' | 'evening_review' | 'exam_prep' | 'task_followup' | 'interview' | 'ssc_focus';
  title: string;
  message: string;
  whyReason: string;
  certainty: 'confirmed' | 'inferred';
  suggestedActionLabel?: string;
}

export interface DotBriefingSummary {
  phase: 'morning' | 'afternoon' | 'evening' | 'quiet_hours';
  headline: string;
  withinQuietHours: boolean;
  morningAgenda: string[];
  eveningReview: string[];
  weeklySummary: {
    completedTasks: number;
    openTasks: number;
    upcomingExamsCount: number;
    activeInterviewsCount: number;
    latestMockScore?: number;
  };
  nudges: DotProactiveNudge[];
}

function parseMinutesHHMM(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function isWithinQuietHoursIST(nowISO: string, profile: OwnerProfile): boolean {
  if (!profile.quietHours.enabled) return false;
  const parts = toISTParts(nowISO);
  const nowMin = parts.hour * 60 + parts.minute;
  const startMin = parseMinutesHHMM(profile.quietHours.startHHMM);
  const endMin = parseMinutesHHMM(profile.quietHours.endHHMM);
  if (startMin > endMin) {
    return nowMin >= startMin || nowMin < endMin;
  }
  return nowMin >= startMin && nowMin < endMin;
}

export function buildDotProactiveBriefing(params: {
  nowISO: string;
  profile: OwnerProfile;
  exams: ExamRecord[];
  notes: NoteRecord[];
  tasks: TaskItem[];
  calendarEvents: CalendarEventItem[];
  mails: MailAlert[];
  applications: ApplicationRecord[];
  sscMocks?: SscMockLog[];
}): DotBriefingSummary {
  const { nowISO, profile, exams, notes, tasks, calendarEvents, mails, applications, sscMocks = [] } = params;
  const parts = toISTParts(nowISO);
  const todayISO = `${parts.year}-${String(parts.month + 1).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
  const quiet = isWithinQuietHoursIST(nowISO, profile);

  const phase: DotBriefingSummary['phase'] = quiet
    ? 'quiet_hours'
    : parts.hour < 12
    ? 'morning'
    : parts.hour < 17
    ? 'afternoon'
    : 'evening';

  const openTasks = tasks.filter((t) => t.status === 'needsAction');
  const completedTasks = tasks.filter((t) => t.status === 'completed');
  const upcomingExams = exams
    .filter((e) => e.dateISO >= todayISO && e.confirmationState !== 'cancelled' && e.confirmationState !== 'completed')
    .sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  const activeInterviews = applications.filter((a) => a.stage === 'interview' || a.stage === 'assessment');
  const urgentMail = mails.filter((m) => m.priority === 'urgent' && !m.reviewed);
  const slot = computeFreeMinutesTonight(calendarEvents, nowISO, profile.quietHours);

  const morningAgenda: string[] = [];
  if (upcomingExams[0]) {
    morningAgenda.push(
      `Next exam: ${upcomingExams[0].subject} on ${formatISTDate(upcomingExams[0].dateISO)} (${upcomingExams[0].confirmationState}).`
    );
  }
  if (openTasks.length > 0) {
    morningAgenda.push(`Top task today: ${openTasks[0].title} (${openTasks.length} open total).`);
  } else {
    morningAgenda.push('No overdue tasks queued — pick one deep study block.');
  }
  if (activeInterviews[0]) {
    morningAgenda.push(
      `Career milestone: ${activeInterviews[0].company} (${activeInterviews[0].role})${activeInterviews[0].interviewDateIST ? ` · ${activeInterviews[0].interviewDateIST}` : ''}.`
    );
  }
  if (slot.freeMinutes >= 25) {
    morningAgenda.push(`Available unbooked study slot before quiet hours: ${slot.freeMinutes} min.`);
  }

  const eveningReview: string[] = [
    `Completed ${completedTasks.length} task(s); ${openTasks.length} remaining for tomorrow.`,
    urgentMail.length > 0
      ? `${urgentMail.length} urgent email notice(s) still awaiting review.`
      : 'Inbox priority queue is clean.',
  ];
  if (openTasks.length > 0 && slot.freeMinutes >= 25) {
    eveningReview.push(`Realistic completion plan: wrap "${openTasks[0].title}" in a ${Math.min(45, slot.freeMinutes)}-min sprint before ${profile.quietHours.startHHMM} IST.`);
  }

  const nudges: DotProactiveNudge[] = [];
  const tomorrowExamAlert = evaluateProactiveTomorrowExamAlert(
    exams,
    notes,
    calendarEvents,
    nowISO,
    profile.quietHours
  );
  if (tomorrowExamAlert) {
    nudges.push({
      id: `nudge_exam_${tomorrowExamAlert.exam.id}`,
      kind: 'exam_prep',
      title: `Tomorrow: ${tomorrowExamAlert.exam.subject}`,
      message: tomorrowExamAlert.message,
      whyReason: `Generated from verified exam record (${tomorrowExamAlert.exam.sourceLabel}) + ${tomorrowExamAlert.freeMinutes} min free calendar window.`,
      certainty: tomorrowExamAlert.isConflicting ? 'inferred' : 'confirmed',
      suggestedActionLabel: 'Open Study Plan',
    });
  }

  if (activeInterviews[0]) {
    nudges.push({
      id: `nudge_int_${activeInterviews[0].id}`,
      kind: 'interview',
      title: `Upcoming ${activeInterviews[0].stage}: ${activeInterviews[0].company}`,
      message: `Prepare core projects & interview talking points for ${activeInterviews[0].role}${activeInterviews[0].interviewDateIST ? ` (${activeInterviews[0].interviewDateIST})` : ''}.`,
      whyReason: `Active ${activeInterviews[0].stage} stage in your Career Application Tracker.`,
      certainty: activeInterviews[0].interviewDateIST ? 'confirmed' : 'inferred',
      suggestedActionLabel: 'Prep Interview',
    });
  }

  if (openTasks.length > 0) {
    nudges.push({
      id: `nudge_task_${openTasks[0].id}`,
      kind: 'task_followup',
      title: 'Unfinished Priority Task',
      message: `"${openTasks[0].title}" is still open. Split into a 25-minute Pomodoro block so it does not pile up.`,
      whyReason: 'Uncompleted item in your task checklist matched against today’s available gap.',
      certainty: 'confirmed',
      suggestedActionLabel: 'Start 25m Focus',
    });
  }

  if (profile.activeProfiles.includes('ssc_chsl') && sscMocks.length > 0) {
    const latest = sscMocks[sscMocks.length - 1];
    if (latest.score < 140 && latest.weakTopics.length > 0) {
      nudges.push({
        id: 'nudge_ssc_weak',
        kind: 'ssc_focus',
        title: `SSC CHSL Gap: ${(140 - latest.score).toFixed(1)} marks to 140+`,
        message: `Latest mock (${latest.score}/200) flagged ${latest.weakTopics.slice(0, 2).join(' & ')}. Spend 30 minutes drilling those two chapters.`,
        whyReason: `Derived from your recorded mock score "${latest.title}" (${latest.dateISO}).`,
        certainty: 'confirmed',
      });
    }
  }

  const maxNudges =
    quiet && !profile.quietHours.allowUrgentExceptions
      ? 0
      : profile.proactivity === 'gentle'
      ? 1
      : profile.proactivity === 'balanced'
      ? Math.min(2, profile.dailyAlertLimit)
      : Math.min(4, profile.dailyAlertLimit);

  const headline = quiet
    ? 'Quiet hours active — only urgent exceptions surface.'
    : phase === 'morning'
    ? `Morning Briefing (${formatISTDate(todayISO)})`
    : phase === 'evening'
    ? `Evening Progress Review (${formatISTDate(todayISO)})`
    : `Today’s Study & Priority Pulse`;

  const latestMock = sscMocks.length > 0 ? sscMocks[sscMocks.length - 1].score : undefined;

  return {
    phase,
    headline,
    withinQuietHours: quiet,
    morningAgenda,
    eveningReview,
    weeklySummary: {
      completedTasks: completedTasks.length,
      openTasks: openTasks.length,
      upcomingExamsCount: upcomingExams.length,
      activeInterviewsCount: activeInterviews.length,
      latestMockScore: latestMock,
    },
    nudges: nudges.slice(0, maxNudges),
  };
}
