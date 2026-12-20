import type { BcaSubjectTracker, SscChapterProgress, SscMockLog, SscSubject } from './types';

export interface SscAnalyticsSummary {
  latestScore: number | null;
  bestScore: number | null;
  averageScore: number | null;
  averageAccuracyPct: number | null;
  targetGap: number; // positive means marks needed to hit 140
  completionPct: number;
  strongTopics: string[];
  weakTopics: string[];
  subjectBreakdown: Array<{ subject: SscSubject; done: number; total: number; avgAcc: number | null }>;
}

const SSC_SUBJECTS: SscSubject[] = ['Quant', 'Reasoning', 'English', 'General Awareness'];

export function computeSscAnalytics(
  chapters: SscChapterProgress[],
  mocks: SscMockLog[],
  targetScore = 140
): SscAnalyticsSummary {
  const sortedMocks = [...mocks].sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  const latestScore = sortedMocks.length > 0 ? sortedMocks[sortedMocks.length - 1].score : null;
  const bestScore = sortedMocks.length > 0 ? Math.max(...sortedMocks.map((m) => m.score)) : null;
  const averageScore =
    sortedMocks.length > 0
      ? Number((sortedMocks.reduce((acc, m) => acc + m.score, 0) / sortedMocks.length).toFixed(1))
      : null;

  const accValues = sortedMocks
    .filter((m) => m.attempted > 0)
    .map((m) => (m.correct / m.attempted) * 100);
  const averageAccuracyPct =
    accValues.length > 0
      ? Number((accValues.reduce((a, b) => a + b, 0) / accValues.length).toFixed(1))
      : null;

  const targetGap = latestScore !== null ? Number(Math.max(0, targetScore - latestScore).toFixed(1)) : targetScore;
  const completedCount = chapters.filter((c) => c.completed).length;
  const completionPct = chapters.length > 0 ? Math.round((completedCount / chapters.length) * 100) : 0;

  const weakMap = new Map<string, number>();
  for (const m of sortedMocks) {
    for (const w of m.weakTopics) {
      weakMap.set(w, (weakMap.get(w) || 0) + 1);
    }
  }
  for (const ch of chapters) {
    if (typeof ch.accuracyPct === 'number' && ch.accuracyPct < 65) {
      weakMap.set(ch.topic, (weakMap.get(ch.topic) || 0) + 1);
    }
  }

  const weakTopics = [...weakMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .slice(0, 6);

  const strongTopics = chapters
    .filter((c) => c.completed && (c.accuracyPct ?? 80) >= 80)
    .map((c) => `${c.subject}: ${c.topic}`)
    .slice(0, 6);

  const subjectBreakdown = SSC_SUBJECTS.map((subj) => {
    const subChapters = chapters.filter((c) => c.subject === subj);
    const done = subChapters.filter((c) => c.completed).length;
    const withAcc = subChapters.filter((c) => typeof c.accuracyPct === 'number');
    const avgAcc =
      withAcc.length > 0
        ? Math.round(withAcc.reduce((s, c) => s + (c.accuracyPct || 0), 0) / withAcc.length)
        : null;
    return { subject: subj, done, total: subChapters.length, avgAcc };
  });

  return {
    latestScore,
    bestScore,
    averageScore,
    averageAccuracyPct,
    targetGap,
    completionPct,
    strongTopics,
    weakTopics,
    subjectBreakdown,
  };
}

export function computeBcaAttendanceSummary(subjects: BcaSubjectTracker[]): {
  overallPct: number | null;
  lowAttendanceSubjects: Array<{ subject: string; pct: number }>;
  pendingWorkCount: number;
} {
  let totalAttended = 0;
  let totalClasses = 0;
  const lowAttendanceSubjects: Array<{ subject: string; pct: number }> = [];
  let pendingWorkCount = 0;

  for (const s of subjects) {
    totalAttended += s.attendedClasses;
    totalClasses += s.totalClasses;
    if (s.totalClasses > 0) {
      const pct = Math.round((s.attendedClasses / s.totalClasses) * 100);
      if (pct < 75) lowAttendanceSubjects.push({ subject: s.subject, pct });
    }
    if (!s.assignmentDone) pendingWorkCount++;
    if (!s.practicalDone) pendingWorkCount++;
  }

  return {
    overallPct: totalClasses > 0 ? Math.round((totalAttended / totalClasses) * 100) : null,
    lowAttendanceSubjects,
    pendingWorkCount,
  };
}
