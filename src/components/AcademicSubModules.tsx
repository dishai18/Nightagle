import React, { useMemo, useState } from 'react';
import { AlertTriangle, BookOpenCheck, Check, Plus, Target, Trash2, TrendingUp } from 'lucide-react';
import { computeBcaAttendanceSummary, computeSscAnalytics } from '../core/sscAndAcademic';
import type {
  AcademicsWorkspaceData,
  BcaSubjectTracker,
  MistakeLogEntry,
  SscChapterProgress,
  SscMockLog,
  SscSubject,
} from '../core/types';

interface AcademicSubModulesProps {
  mode: 'ssc' | 'bca' | 'mistakes';
  academics: AcademicsWorkspaceData;
  mistakes: MistakeLogEntry[];
  onUpdateAcademics: (next: AcademicsWorkspaceData) => void;
  onAddMistake: (entry: MistakeLogEntry) => void;
  onDeleteMistake: (id: string) => void;
}

export const AcademicSubModules: React.FC<AcademicSubModulesProps> = ({
  mode,
  academics,
  mistakes,
  onUpdateAcademics,
  onAddMistake,
  onDeleteMistake,
}) => {
  // SSC inputs
  const [chSubj, setChSubj] = useState<SscSubject>('Quant');
  const [chTopic, setChTopic] = useState('');
  const [chAcc, setChAcc] = useState('78');

  const [mockTitle, setMockTitle] = useState('');
  const [mockScore, setMockScore] = useState('128');
  const [mockAttempted, setMockAttempted] = useState('78');
  const [mockCorrect, setMockCorrect] = useState('67');
  const [mockTime, setMockTime] = useState('56');
  const [mockWeak, setMockWeak] = useState('');

  // BCA inputs
  const [bcaSubj, setBcaSubj] = useState('');
  const [bcaSem, setBcaSem] = useState('Sem 5');
  const [bcaAttended, setBcaAttended] = useState('18');
  const [bcaTotal, setBcaTotal] = useState('22');

  // Mistake form
  const [errSubject, setErrSubject] = useState('SSC Quant');
  const [errTopic, setErrTopic] = useState('');
  const [errQuestion, setErrQuestion] = useState('');
  const [errYours, setErrYours] = useState('');
  const [errRight, setErrRight] = useState('');

  const sscSummary = useMemo(
    () => computeSscAnalytics(academics.sscChapters, academics.sscMocks, 140),
    [academics.sscChapters, academics.sscMocks]
  );

  const bcaSummary = useMemo(
    () => computeBcaAttendanceSummary(academics.bcaSubjects),
    [academics.bcaSubjects]
  );

  if (mode === 'ssc') {
    const handleAddChapter = (e: React.FormEvent) => {
      e.preventDefault();
      if (!chTopic.trim()) return;
      const item: SscChapterProgress = {
        id: `ssc_ch_${Date.now()}`,
        subject: chSubj,
        topic: chTopic.trim(),
        completed: false,
        accuracyPct: Number(chAcc) || undefined,
      };
      onUpdateAcademics({
        ...academics,
        sscChapters: [item, ...academics.sscChapters],
      });
      setChTopic('');
    };

    const handleAddMock = (e: React.FormEvent) => {
      e.preventDefault();
      const score = Number(mockScore);
      const attempted = Number(mockAttempted) || 0;
      const correct = Number(mockCorrect) || 0;
      if (Number.isNaN(score)) return;
      const entry: SscMockLog = {
        id: `ssc_mock_${Date.now()}`,
        title: mockTitle.trim() || `Full Tier-1 Mock #${academics.sscMocks.length + 1}`,
        dateISO: new Date().toISOString().slice(0, 10),
        score,
        attempted,
        correct,
        wrong: Math.max(0, attempted - correct),
        timeMinutes: Number(mockTime) || 60,
        weakTopics: mockWeak
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      onUpdateAcademics({
        ...academics,
        sscMocks: [...academics.sscMocks, entry],
      });
      setMockTitle('');
      setMockWeak('');
    };

    return (
      <div className="space-y-5">
        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold flex items-center gap-2">
                <Target className="w-5 h-5 text-[var(--na-wine)]" />
                <span>SSC CHSL 140+ Strategy Tracker</span>
              </h2>
              <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
                Tracks Quant, Reasoning, English & General Awareness syllabus completion, mock accuracy, and 140+ cutoff gap.
              </p>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">Target 140+ Gap</div>
              <div className="font-display text-xl font-semibold text-[var(--na-wine)]">
                {sscSummary.latestScore === null
                  ? 'No mock yet'
                  : sscSummary.targetGap === 0
                  ? `Target Cleared (${sscSummary.latestScore}/200)`
                  : `-${sscSummary.targetGap} marks (${sscSummary.latestScore}/200)`}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
            <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3">
              <div className="text-[#6B5B7B] dark:text-[#BBAAD0]">Best Score</div>
              <div className="font-display text-base font-semibold mt-0.5">{sscSummary.bestScore ?? '—'} / 200</div>
            </div>
            <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3">
              <div className="text-[#6B5B7B] dark:text-[#BBAAD0]">Average Score</div>
              <div className="font-display text-base font-semibold mt-0.5">{sscSummary.averageScore ?? '—'}</div>
            </div>
            <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3">
              <div className="text-[#6B5B7B] dark:text-[#BBAAD0]">Accuracy</div>
              <div className="font-display text-base font-semibold mt-0.5">
                {sscSummary.averageAccuracyPct !== null ? `${sscSummary.averageAccuracyPct}%` : '—'}
              </div>
            </div>
            <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3">
              <div className="text-[#6B5B7B] dark:text-[#BBAAD0]">Syllabus Covered</div>
              <div className="font-display text-base font-semibold mt-0.5">{sscSummary.completionPct}%</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
            {sscSummary.subjectBreakdown.map((b) => (
              <div key={b.subject} className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3 space-y-1">
                <div className="font-semibold">{b.subject}</div>
                <div className="tabular-nums text-[#6B5B7B] dark:text-[#BBAAD0]">
                  {b.done}/{b.total} chapters {b.avgAcc !== null ? `· ${b.avgAcc}% acc` : ''}
                </div>
              </div>
            ))}
          </div>

          {(sscSummary.weakTopics.length > 0 || sscSummary.strongTopics.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-900 p-3">
                <div className="font-semibold text-rose-800 dark:text-rose-200 mb-1">Weak Topics Needing Revision</div>
                <div className="text-rose-900 dark:text-rose-100">
                  {sscSummary.weakTopics.length > 0 ? sscSummary.weakTopics.join(' · ') : 'None flagged yet'}
                </div>
              </div>
              <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900 p-3">
                <div className="font-semibold text-emerald-800 dark:text-emerald-200 mb-1">Strong Scoring Areas</div>
                <div className="text-emerald-900 dark:text-emerald-100">
                  {sscSummary.strongTopics.length > 0 ? sscSummary.strongTopics.join(' · ') : 'Mark chapters >=80% accuracy'}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Log Mock Test */}
        <form onSubmit={handleAddMock} className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-3 text-xs">
          <div className="font-display text-sm font-semibold flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[var(--na-violet)]" />
            <span>Log Mock Test Score</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
            <input
              type="text"
              value={mockTitle}
              onChange={(e) => setMockTitle(e.target.value)}
              placeholder="Mock name"
              className="col-span-2 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
            />
            <input
              type="number"
              step="0.5"
              value={mockScore}
              onChange={(e) => setMockScore(e.target.value)}
              aria-label="Mock score out of 200"
              placeholder="Score /200"
              className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5 tabular-nums"
            />
            <input
              type="number"
              value={mockAttempted}
              onChange={(e) => setMockAttempted(e.target.value)}
              aria-label="Attempted questions"
              placeholder="Attempted"
              className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5 tabular-nums"
            />
            <input
              type="number"
              value={mockCorrect}
              onChange={(e) => setMockCorrect(e.target.value)}
              aria-label="Correct answers"
              placeholder="Correct"
              className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5 tabular-nums"
            />
            <input
              type="number"
              value={mockTime}
              onChange={(e) => setMockTime(e.target.value)}
              aria-label="Minutes taken"
              placeholder="Min"
              className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5 tabular-nums"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={mockWeak}
              onChange={(e) => setMockWeak(e.target.value)}
              placeholder="Weak topics (comma separated, e.g. Trigonometry, Cloze Test)"
              className="flex-1 min-w-[200px] min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
            />
            <button type="submit" className="min-h-[38px] px-4 rounded-xl bg-[var(--na-wine)] text-white font-medium">
              Save Mock
            </button>
          </div>
        </form>

        {/* Chapter Syllabus Tracker */}
        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-3 text-xs">
          <div className="font-display text-sm font-semibold">Subject-Wise Chapter Tracker</div>
          <form onSubmit={handleAddChapter} className="flex flex-wrap gap-2">
            <select
              value={chSubj}
              onChange={(e) => setChSubj(e.target.value as SscSubject)}
              aria-label="SSC Subject"
              className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
            >
              <option value="Quant">Quant</option>
              <option value="Reasoning">Reasoning</option>
              <option value="English">English</option>
              <option value="General Awareness">General Awareness</option>
            </select>
            <input
              type="text"
              value={chTopic}
              onChange={(e) => setChTopic(e.target.value)}
              placeholder="Chapter (e.g. Mensuration, Idioms, Polity)"
              className="flex-1 min-w-[180px] min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
            />
            <input
              type="number"
              min={0}
              max={100}
              value={chAcc}
              onChange={(e) => setChAcc(e.target.value)}
              aria-label="Chapter accuracy percentage"
              placeholder="Acc %"
              className="w-20 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5 tabular-nums"
            />
            <button type="submit" className="min-h-[38px] px-3.5 rounded-xl bg-[var(--na-wine)] text-white font-medium inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Topic</span>
            </button>
          </form>

          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {academics.sscChapters.map((ch) => (
              <div key={ch.id} className="rounded-xl bg-[var(--na-surface-muted)] px-3 py-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAcademics({
                      ...academics,
                      sscChapters: academics.sscChapters.map((x) =>
                        x.id === ch.id ? { ...x, completed: !x.completed } : x
                      ),
                    })
                  }
                  className="flex items-center gap-2.5 text-left"
                >
                  <span className={`w-4 h-4 rounded border flex items-center justify-center ${ch.completed ? 'bg-[var(--na-wine)] border-[var(--na-wine)] text-white' : 'border-[var(--na-border)]'}`}>
                    {ch.completed && <Check className="w-3 h-3" />}
                  </span>
                  <span className={ch.completed ? 'line-through opacity-70' : 'font-medium'}>
                    [{ch.subject}] {ch.topic}
                  </span>
                </button>
                <div className="flex items-center gap-2 tabular-nums">
                  {typeof ch.accuracyPct === 'number' && <span>{ch.accuracyPct}% acc</span>}
                  <button
                    type="button"
                    aria-label={`Remove ${ch.topic}`}
                    onClick={() =>
                      onUpdateAcademics({
                        ...academics,
                        sscChapters: academics.sscChapters.filter((x) => x.id !== ch.id),
                      })
                    }
                    className="text-rose-600 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'bca') {
    const handleAddBca = (e: React.FormEvent) => {
      e.preventDefault();
      if (!bcaSubj.trim()) return;
      const item: BcaSubjectTracker = {
        id: `bca_${Date.now()}`,
        semester: bcaSem.trim() || 'Sem 5',
        subject: bcaSubj.trim(),
        attendedClasses: Number(bcaAttended) || 0,
        totalClasses: Number(bcaTotal) || 0,
        assignmentDone: false,
        practicalDone: false,
      };
      onUpdateAcademics({
        ...academics,
        bcaSubjects: [...academics.bcaSubjects, item],
      });
      setBcaSubj('');
    };

    return (
      <div className="space-y-4">
        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold">BCA Semester, Attendance & Practicals</h2>
              <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
                Overall attendance: {bcaSummary.overallPct !== null ? `${bcaSummary.overallPct}%` : '—'} · Pending submissions: {bcaSummary.pendingWorkCount}
              </p>
            </div>
          </div>

          {bcaSummary.lowAttendanceSubjects.length > 0 && (
            <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs flex items-start gap-2 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Attendance below 75% in: {bcaSummary.lowAttendanceSubjects.map((s) => `${s.subject} (${s.pct}%)`).join(', ')}.
              </span>
            </div>
          )}

          <form onSubmit={handleAddBca} className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            <input
              type="text"
              value={bcaSem}
              onChange={(e) => setBcaSem(e.target.value)}
              placeholder="Semester"
              className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
            />
            <input
              type="text"
              value={bcaSubj}
              onChange={(e) => setBcaSubj(e.target.value)}
              placeholder="BCA Subject"
              className="col-span-2 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                value={bcaAttended}
                onChange={(e) => setBcaAttended(e.target.value)}
                aria-label="Classes attended"
                className="w-full min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2 tabular-nums"
              />
              <input
                type="number"
                value={bcaTotal}
                onChange={(e) => setBcaTotal(e.target.value)}
                aria-label="Total classes"
                className="w-full min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2 tabular-nums"
              />
            </div>
            <button type="submit" className="min-h-[38px] px-3 rounded-xl bg-[var(--na-wine)] text-white font-medium">
              Add Subject
            </button>
          </form>

          <div className="space-y-2">
            {academics.bcaSubjects.map((s) => {
              const pct = s.totalClasses > 0 ? Math.round((s.attendedClasses / s.totalClasses) * 100) : 100;
              return (
                <div key={s.id} className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-sm">{s.subject} ({s.semester})</div>
                    <div className="tabular-nums text-[#6B5B7B] dark:text-[#BBAAD0]">
                      Attendance: {s.attendedClasses}/{s.totalClasses} ({pct}%) {s.internalMarks ? `· Internal: ${s.internalMarks}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAcademics({
                          ...academics,
                          bcaSubjects: academics.bcaSubjects.map((x) =>
                            x.id === s.id
                              ? { ...x, attendedClasses: x.attendedClasses + 1, totalClasses: x.totalClasses + 1 }
                              : x
                          ),
                        })
                      }
                      className="min-h-[34px] px-2.5 rounded-lg border border-[var(--na-border)] bg-[var(--na-surface)]"
                    >
                      +1 Attended
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAcademics({
                          ...academics,
                          bcaSubjects: academics.bcaSubjects.map((x) =>
                            x.id === s.id ? { ...x, assignmentDone: !x.assignmentDone } : x
                          ),
                        })
                      }
                      className={`min-h-[34px] px-2.5 rounded-lg border ${s.assignmentDone ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400' : 'border-[var(--na-border)]'}`}
                    >
                      {s.assignmentDone ? 'Assignment Done' : 'Assignment Open'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAcademics({
                          ...academics,
                          bcaSubjects: academics.bcaSubjects.map((x) =>
                            x.id === s.id ? { ...x, practicalDone: !x.practicalDone } : x
                          ),
                        })
                      }
                      className={`min-h-[34px] px-2.5 rounded-lg border ${s.practicalDone ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400' : 'border-[var(--na-border)]'}`}
                    >
                      {s.practicalDone ? 'Practical Done' : 'Practical Open'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Mistake notebook mode
  const handleAddMistakeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!errQuestion.trim() || !errRight.trim()) return;
    onAddMistake({
      id: `err_${Date.now()}`,
      subject: errSubject.trim() || 'General',
      topic: errTopic.trim() || 'Revision',
      question: errQuestion.trim(),
      userAnswer: errYours.trim() || 'Skipped',
      correctAnswer: errRight.trim(),
      noteReference: 'Manual Mistake Entry',
      createdAtISO: new Date().toISOString(),
    });
    setErrQuestion('');
    setErrYours('');
    setErrRight('');
  };

  return (
    <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
      <div className="flex items-center gap-2">
        <BookOpenCheck className="w-5 h-5 text-[var(--na-wine)]" />
        <h2 className="font-display text-lg font-semibold">Mistake Notebook & Revision Queue ({mistakes.length})</h2>
      </div>

      <form onSubmit={handleAddMistakeSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <input
          type="text"
          value={errSubject}
          onChange={(e) => setErrSubject(e.target.value)}
          placeholder="Subject (e.g. SSC Quant / DBMS)"
          className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
        />
        <input
          type="text"
          value={errTopic}
          onChange={(e) => setErrTopic(e.target.value)}
          placeholder="Topic (e.g. Profit & Loss / Normalization)"
          className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
        />
        <input
          type="text"
          value={errQuestion}
          onChange={(e) => setErrQuestion(e.target.value)}
          placeholder="Question / concept you missed"
          className="sm:col-span-2 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
        />
        <input
          type="text"
          value={errYours}
          onChange={(e) => setErrYours(e.target.value)}
          placeholder="Your wrong answer / trap"
          className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
        />
        <input
          type="text"
          value={errRight}
          onChange={(e) => setErrRight(e.target.value)}
          placeholder="Correct method / answer"
          className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
        />
        <button type="submit" className="sm:col-span-2 min-h-[40px] rounded-xl bg-[var(--na-wine)] text-white font-medium">
          Log Mistake for Revision
        </button>
      </form>

      <div className="space-y-2 max-h-80 overflow-y-auto">
        {mistakes.length === 0 ? (
          <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
            Wrong answers during Note Self-Quizzes or manual entries appear here automatically.
          </p>
        ) : (
          mistakes.map((m) => (
            <div key={m.id} className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--na-wine)]">{m.subject} · {m.topic}</span>
                <button type="button" onClick={() => onDeleteMistake(m.id)} aria-label="Remove mistake" className="text-rose-600 p-1">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="font-medium">{m.question}</div>
              <div className="text-rose-700 dark:text-rose-300">Yours: {m.userAnswer}</div>
              <div className="text-emerald-700 dark:text-emerald-300">Correct: {m.correctAnswer}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
