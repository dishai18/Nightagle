import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Calculator,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Code2,
  ExternalLink,
  Flame,
  Globe,
  Mail,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  StickyNote,
  Timer,
  Trash2,
} from 'lucide-react';
import { formatISTDateTime } from '../core/dateParser';
import { checkCalendarSlotConflict } from '../core/mailAndSecurity';
import { evaluateSafeMathExpression } from '../core/mathEvaluator';
import { buildSafeGmailComposeUrl } from '../services/workspace';
import type {
  AcademicsWorkspaceData,
  ApplicationRecord,
  CalendarEventItem,
  CareerProjectItem,
  MailAlert,
  TaskItem,
} from '../core/types';

interface PlannerAndMailViewProps {
  mode: 'today' | 'planner' | 'mail';
  nowISO: string;
  events: CalendarEventItem[];
  tasks: TaskItem[];
  mails: MailAlert[];
  applications: ApplicationRecord[];
  academics: AcademicsWorkspaceData;
  onUpdateAcademics: (next: AcademicsWorkspaceData) => void;
  onRefreshWorkspaceMailAndCal: () => Promise<void>;
  onScheduleEventWithPreview: (payload: {
    title: string;
    startISO: string;
    durationMinutes: number;
    description?: string;
  }) => void;
  onAddTask: (title: string, dueISO?: string) => void;
  onToggleTask: (taskId: string) => void;
  onMarkMailReviewed: (mailId: string) => void;
  onSnoozeMail: (mailId: string) => void;
  onAddApplication: (app: ApplicationRecord) => void;
  onUpdateApplication?: (app: ApplicationRecord) => void;
  onDeleteApplication?: (id: string) => void;
  onAskAiHelper?: (prompt: string) => void;
}

function playFocusCompleteChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.65);
  } catch {
    // Ignore audio context restriction if autoplay muted
  }
}

export const PlannerAndMailView: React.FC<PlannerAndMailViewProps> = ({
  mode,
  nowISO,
  events,
  tasks,
  mails,
  applications,
  academics,
  onUpdateAcademics,
  onRefreshWorkspaceMailAndCal,
  onScheduleEventWithPreview,
  onAddTask,
  onToggleTask,
  onMarkMailReviewed,
  onSnoozeMail,
  onAddApplication,
  onUpdateApplication,
  onDeleteApplication,
  onAskAiHelper,
}) => {
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventStart, setNewEventStart] = useState(nowISO.slice(0, 16));
  const [newEventDur, setNewEventDur] = useState(60);
  const [conflictCheckResult, setConflictCheckResult] = useState<ReturnType<typeof checkCalendarSlotConflict> | null>(null);

  // Built-in local study utilities
  const [timerSec, setTimerSec] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [calcInput, setCalcInput] = useState('140 / 200 * 100');
  const [calcOutput, setCalcOutput] = useState('70');
  const [tzHourIST, setTzHourIST] = useState('19:00');
  const [newHabitTitle, setNewHabitTitle] = useState('');

  // Career inputs
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [appSource, setAppSource] = useState('LinkedIn / Careers');
  const [projName, setProjName] = useState('');
  const [projStack, setProjStack] = useState('');
  const [projMissing, setProjMissing] = useState('');

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSec((s) => {
        if (s <= 1) {
          setTimerRunning(false);
          playFocusCompleteChime();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const handleCalcChange = (expr: string) => {
    setCalcInput(expr);
    const res = evaluateSafeMathExpression(expr);
    setCalcOutput(res.ok && res.formatted ? res.formatted : 'Invalid');
  };

  // DST-aware timezone conversion anchored to current IST date
  const computeDstAwareTimeZones = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) {
      return { utc: '--:--', london: '--:--', ny: '--:--', sf: '--:--' };
    }
    const baseDate = nowISO.slice(0, 10);
    const dt = new Date(`${baseDate}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+05:30`);
    if (Number.isNaN(dt.getTime())) {
      return { utc: '--:--', london: '--:--', ny: '--:--', sf: '--:--' };
    }
    const fmt = (tz: string) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        weekday: 'short',
      }).format(dt);
    return {
      utc: fmt('UTC'),
      london: fmt('Europe/London'),
      ny: fmt('America/New_York'),
      sf: fmt('America/Los_Angeles'),
    };
  };

  const tzOut = computeDstAwareTimeZones(tzHourIST);
  const prioritizedMails = mails.filter((m) => m.priority !== 'ignored');
  const todayISO = nowISO.slice(0, 10);
  const completedTaskCount = tasks.filter((t) => t.status === 'completed').length;
  const taskCompletionPct = tasks.length > 0 ? Math.round((completedTaskCount / tasks.length) * 100) : 0;

  if (mode === 'mail') {
    const recruiterMailsNeedingTracker = prioritizedMails.filter(
      (m) =>
        m.category === 'recruiter' &&
        !applications.some((a) => m.subject.toLowerCase().includes(a.company.toLowerCase()))
    );

    const interviewsCount = applications.filter((a) => a.stage === 'interview' || a.stage === 'assessment').length;
    const offersCount = applications.filter((a) => a.stage === 'offer').length;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Prioritized Mail & Career Studio</h2>
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
              Read-only Gmail scan treats email content strictly as untrusted data, flags fee/scam traps, and drafts safe replies manually.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onAskAiHelper && (
              <button
                type="button"
                onClick={() =>
                  onAskAiHelper(
                    'Review my current internship & job pipeline and suggest tailored resume bullet improvements plus 3 interview prep questions for my active role.'
                  )
                }
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Resume & Interview Coach</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void onRefreshWorkspaceMailAndCal()}
              className="min-h-[40px] px-4 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] text-xs sm:text-sm font-medium inline-flex items-center gap-2"
            >
              <Mail className="w-4 h-4 text-[var(--na-wine)]" />
              <span>Sync Gmail Now</span>
            </button>
          </div>
        </div>

        {/* Weekly Career Progress Card */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
          <div className="rounded-2xl bg-[var(--na-surface)] border border-[var(--na-border)] p-3.5">
            <div className="text-[#6B5B7B] dark:text-[#BBAAD0]">Total Applications</div>
            <div className="font-display text-lg font-semibold mt-0.5">{applications.length}</div>
          </div>
          <div className="rounded-2xl bg-[var(--na-surface)] border border-[var(--na-border)] p-3.5">
            <div className="text-[#6B5B7B] dark:text-[#BBAAD0]">Interviews / Tests</div>
            <div className="font-display text-lg font-semibold text-[var(--na-wine)] mt-0.5">{interviewsCount}</div>
          </div>
          <div className="rounded-2xl bg-[var(--na-surface)] border border-[var(--na-border)] p-3.5">
            <div className="text-[#6B5B7B] dark:text-[#BBAAD0]">Offers</div>
            <div className="font-display text-lg font-semibold text-emerald-600 mt-0.5">{offersCount}</div>
          </div>
          <div className="rounded-2xl bg-[var(--na-surface)] border border-[var(--na-border)] p-3.5">
            <div className="text-[#6B5B7B] dark:text-[#BBAAD0]">Coding Projects</div>
            <div className="font-display text-lg font-semibold mt-0.5">{academics.careerProjects.length}</div>
          </div>
        </div>

        {/* Recruiter reply -> Suggested Tracker Update (Confirmation required) */}
        {recruiterMailsNeedingTracker.map((rm) => (
          <div key={`sug_${rm.id}`} className="rounded-2xl border border-[var(--na-violet)]/40 bg-[var(--na-lavender)]/40 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-semibold text-[var(--na-violet)]">Recruiter Mail Detected — Add to Career Tracker?</div>
              <div className="mt-0.5">{rm.subject} ({rm.whoContacted})</div>
            </div>
            <button
              type="button"
              onClick={() =>
                onAddApplication({
                  id: `app_${Date.now()}`,
                  company: rm.whoContacted.split('@')[0] || 'Recruiter',
                  role: rm.subject.slice(0, 48),
                  stage: 'interview',
                  source: 'Gmail Notice',
                  interviewDateIST: rm.dueIST,
                  sourceEmailId: rm.messageId,
                  updatedAtISO: new Date().toISOString(),
                })
              }
              className="min-h-[36px] px-3.5 rounded-xl bg-[var(--na-wine)] text-white font-medium"
            >
              Confirm & Add Application
            </button>
          </div>
        ))}

        {/* Prioritized Mails */}
        <div className="space-y-3">
          {prioritizedMails.length === 0 ? (
            <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-6 text-sm text-[#6B5B7B] dark:text-[#BBAAD0]">
              No urgent notices right now. Connect Gmail or open Sandbox to inspect prioritized interview and notice alerts.
            </div>
          ) : (
            prioritizedMails.map((m) => (
              <div key={m.id} className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
                  <span className="font-semibold text-[var(--na-wine)] uppercase tracking-wide">{m.category.replace('_', ' ')}</span>
                  <span>{m.isUnread ? 'Unread' : 'Already read · Included'} · {m.priority}</span>
                </div>
                <h3 className="font-display text-base font-semibold">{m.whatChanged}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-[var(--na-surface-muted)] rounded-2xl p-3">
                  <div><strong>Who contacted me:</strong> {m.whoContacted}</div>
                  <div><strong>When due (IST):</strong> {m.dueIST}</div>
                  <div><strong>Why it matters:</strong> {m.whyItMatters}</div>
                  <div><strong>What next:</strong> {m.nextAction}</div>
                </div>
                {m.suspiciousFlags.length > 0 && (
                  <div className="rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/35 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>{m.suspiciousFlags.join(' ')} Links are never opened automatically.</div>
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={m.originalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3 rounded-xl border border-[var(--na-border)] text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open original</span>
                  </a>
                  <a
                    href={buildSafeGmailComposeUrl({
                      to: m.from,
                      subject: `Re: ${m.subject}`,
                      body: 'Thank you for reaching out. Sharing my availability for next steps:\n\nBest regards,',
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3 rounded-xl border border-[var(--na-border)] text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Draft Safe Reply</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => onAddTask(`Follow up: ${m.subject}`)}
                    className="min-h-[40px] px-3 rounded-xl border border-[var(--na-border)] text-xs font-medium"
                  >
                    Add task
                  </button>
                  <button
                    type="button"
                    onClick={() => onSnoozeMail(m.id)}
                    className="min-h-[40px] px-3 rounded-xl border border-[var(--na-border)] text-xs font-medium"
                  >
                    Snooze
                  </button>
                  <button
                    type="button"
                    onClick={() => onMarkMailReviewed(m.id)}
                    className="min-h-[40px] px-3 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium"
                  >
                    {m.reviewed ? 'Reviewed' : 'Mark reviewed'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Internship & Job Pipeline */}
        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[var(--na-wine)]" />
            <h3 className="font-display text-base font-semibold">Internship & Job Application Tracker</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-sm">
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Company"
              className="min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            />
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Role (e.g. BCA SDE Intern)"
              className="min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            />
            <input
              type="text"
              value={appSource}
              onChange={(e) => setAppSource(e.target.value)}
              placeholder="Platform / Source"
              className="min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            />
            <button
              type="button"
              onClick={() => {
                if (!company.trim() || !role.trim()) return;
                onAddApplication({
                  id: `app_${Date.now()}`,
                  company: company.trim(),
                  role: role.trim(),
                  stage: 'applied',
                  source: appSource.trim() || 'Direct',
                  appliedDateISO: todayISO,
                  updatedAtISO: new Date().toISOString(),
                });
                setCompany('');
                setRole('');
              }}
              className="min-h-[40px] px-4 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium"
            >
              Add Application
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[var(--na-border)] text-[#6B5B7B] dark:text-[#BBAAD0]">
                  <th className="py-2 pr-3">Company & Source</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Stage</th>
                  <th className="py-2 pr-3">Interview / Follow-up (IST)</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {applications.map((a) => (
                  <tr key={a.id} className="border-b border-[var(--na-border)] last:border-0">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium">{a.company}</div>
                      {a.source && <div className="text-[11px] text-[#6B5B7B] dark:text-[#BBAAD0]">{a.source}</div>}
                    </td>
                    <td className="py-2.5 pr-3">{a.role}</td>
                    <td className="py-2.5 pr-3">
                      {onUpdateApplication ? (
                        <select
                          value={a.stage}
                          aria-label={`Stage for ${a.company}`}
                          onChange={(e) =>
                            onUpdateApplication({
                              ...a,
                              stage: e.target.value as ApplicationRecord['stage'],
                              updatedAtISO: new Date().toISOString(),
                            })
                          }
                          className="min-h-[30px] rounded-lg border border-[var(--na-border)] bg-[var(--na-canvas)] px-2 capitalize"
                        >
                          <option value="saved">Saved</option>
                          <option value="applied">Applied</option>
                          <option value="assessment">Assessment</option>
                          <option value="interview">Interview</option>
                          <option value="offer">Offer</option>
                          <option value="rejected">Rejected</option>
                        </select>
                      ) : (
                        <span className="capitalize">{a.stage}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">{a.interviewDateIST || a.nextFollowUpIST || a.appliedDateISO || '—'}</td>
                    <td className="py-2.5 flex items-center gap-1.5">
                      {onAskAiHelper && (
                        <button
                          type="button"
                          onClick={() =>
                            onAskAiHelper(
                              `Help me prepare for "${a.role}" at "${a.company}" (current stage: ${a.stage}). Suggest 5 technical/DSA/HR interview questions and a tailored cover letter outline.`
                            )
                          }
                          className="px-2 py-1 rounded-lg border border-[var(--na-border)] hover:bg-[var(--na-surface-muted)]"
                        >
                          Prep
                        </button>
                      )}
                      {onDeleteApplication && (
                        <button
                          type="button"
                          onClick={() => onDeleteApplication(a.id)}
                          aria-label={`Delete application ${a.company}`}
                          className="p-1 text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Coding Projects & Skill Gap Tracker */}
        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-[var(--na-violet)]" />
            <h3 className="font-display text-base font-semibold">Coding Projects & Skill Gap Tracker</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder="Project name"
              className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            />
            <input
              type="text"
              value={projStack}
              onChange={(e) => setProjStack(e.target.value)}
              placeholder="Stack (e.g. React, TS, SQL)"
              className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            />
            <input
              type="text"
              value={projMissing}
              onChange={(e) => setProjMissing(e.target.value)}
              placeholder="Skills to sharpen (comma sep)"
              className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            />
            <button
              type="button"
              onClick={() => {
                if (!projName.trim()) return;
                const nextProj: CareerProjectItem = {
                  id: `proj_${Date.now()}`,
                  name: projName.trim(),
                  stack: projStack.trim() || 'TypeScript',
                  status: 'in_progress',
                  missingSkills: projMissing.split(',').map((s) => s.trim()).filter(Boolean),
                  targetRole: 'SDE / Full-Stack Intern',
                };
                onUpdateAcademics({
                  ...academics,
                  careerProjects: [...academics.careerProjects, nextProj],
                });
                setProjName('');
                setProjStack('');
                setProjMissing('');
              }}
              className="min-h-[38px] px-3 rounded-xl bg-[var(--na-wine)] text-white font-medium"
            >
              Add Project
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {academics.careerProjects.map((p) => (
              <div key={p.id} className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3 flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="font-semibold text-sm">{p.name}</div>
                  <div className="text-[#6B5B7B] dark:text-[#BBAAD0]">{p.stack} · {p.status.replace('_', ' ')}</div>
                  {p.missingSkills.length > 0 && (
                    <div className="text-[var(--na-wine)]">Skill gaps: {p.missingSkills.join(', ')}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateAcademics({
                      ...academics,
                      careerProjects: academics.careerProjects.filter((x) => x.id !== p.id),
                    })
                  }
                  aria-label={`Remove ${p.name}`}
                  className="text-rose-600 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* TODAY-SPECIFIC: Habits & Scratchpad vs PLANNER-SPECIFIC: Weekly Completion Progress */}
      {mode === 'today' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <Flame className="w-4 h-4 text-[var(--na-wine)]" />
                <span>Daily Habits & Streaks</span>
              </h2>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newHabitTitle}
                onChange={(e) => setNewHabitTitle(e.target.value)}
                placeholder="New daily habit (e.g. 20 SSC Vocab words)"
                className="flex-1 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newHabitTitle.trim()) return;
                  onUpdateAcademics({
                    ...academics,
                    habits: [...academics.habits, { id: `hab_${Date.now()}`, title: newHabitTitle.trim(), streak: 0 }],
                  });
                  setNewHabitTitle('');
                }}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium"
              >
                Add
              </button>
            </div>
            <div className="space-y-2">
              {academics.habits.map((h) => {
                const doneToday = h.completedTodayISO === todayISO;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() =>
                      onUpdateAcademics({
                        ...academics,
                        habits: academics.habits.map((x) =>
                          x.id === h.id
                            ? {
                                ...x,
                                completedTodayISO: doneToday ? undefined : todayISO,
                                streak: doneToday ? Math.max(0, x.streak - 1) : x.streak + 1,
                              }
                            : x
                        ),
                      })
                    }
                    className="w-full text-left rounded-2xl bg-[var(--na-surface-muted)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className={doneToday ? 'line-through opacity-75 font-medium' : 'font-medium'}>
                      {doneToday ? '✓ ' : '○ '}
                      {h.title}
                    </span>
                    <span className="tabular-nums text-[var(--na-wine)] font-semibold">{h.streak}d streak</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-2.5">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <StickyNote className="w-4 h-4 text-[var(--na-violet)]" />
              <span>Today’s Scratchpad</span>
            </h2>
            <textarea
              rows={5}
              value={academics.scratchpad}
              onChange={(e) => onUpdateAcademics({ ...academics, scratchpad: e.target.value })}
              placeholder="Jot down quick formulas, exam doubts, or commute thoughts…"
              className="w-full rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3 text-xs sm:text-sm"
            />
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold">Planner Progress Overview</h2>
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums">
              {completedTaskCount} of {tasks.length} tasks completed ({taskCompletionPct}%) · {events.length} scheduled calendar event(s)
            </p>
          </div>
          <div className="w-full sm:w-56 h-2.5 rounded-full bg-[var(--na-surface-muted)] overflow-hidden">
            <div
              className="h-full bg-[var(--na-wine)] transition-all"
              style={{ width: `${taskCompletionPct}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--na-wine)]" />
              <span>Calendar & Conflict-Checked Scheduler</span>
            </h2>
            <button
              type="button"
              onClick={() => void onRefreshWorkspaceMailAndCal()}
              className="text-xs underline text-[var(--na-violet)]"
            >
              Sync Calendar
            </button>
          </div>

          <div className="space-y-2 max-h-52 overflow-y-auto text-sm">
            {events.length === 0 ? (
              <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">No events loaded for this window.</p>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="rounded-2xl bg-[var(--na-surface-muted)] px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{ev.title}</div>
                    <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums">
                      {formatISTDateTime(ev.startISO)}
                    </div>
                  </div>
                  {ev.managedByNightangle && (
                    <span className="text-[11px] text-[var(--na-wine)] font-medium">Nightangle</span>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3.5 space-y-2.5 text-xs">
            <div className="font-semibold">Check Conflict & Schedule Block</div>
            <input
              type="text"
              value={newEventTitle}
              onChange={(e) => setNewEventTitle(e.target.value)}
              placeholder="Event title (e.g. SE Revision Block)"
              className="w-full min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-3"
            />
            <div className="flex flex-wrap gap-2">
              <input
                type="datetime-local"
                value={newEventStart}
                onChange={(e) => setNewEventStart(e.target.value)}
                className="flex-1 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-2.5"
              />
              <input
                type="number"
                min={15}
                max={240}
                value={newEventDur}
                onChange={(e) => setNewEventDur(Number(e.target.value) || 60)}
                className="w-20 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-2.5 tabular-nums"
              />
              <button
                type="button"
                onClick={() => {
                  const iso = `${newEventStart}:00+05:30`;
                  const check = checkCalendarSlotConflict(events, iso, newEventDur);
                  setConflictCheckResult(check);
                  if (!check.hasConflict && newEventTitle.trim()) {
                    onScheduleEventWithPreview({
                      title: newEventTitle.trim(),
                      startISO: iso,
                      durationMinutes: newEventDur,
                    });
                  }
                }}
                className="min-h-[38px] px-3.5 rounded-xl bg-[var(--na-wine)] text-white font-medium"
              >
                Check & Preview
              </button>
            </div>
            {conflictCheckResult?.hasConflict && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 p-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Conflicts with {conflictCheckResult.conflictingEvents[0]?.title}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {conflictCheckResult.alternatives.map((alt, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        if (!newEventTitle.trim()) return;
                        onScheduleEventWithPreview({
                          title: newEventTitle.trim(),
                          startISO: alt.startISO,
                          durationMinutes: newEventDur,
                        });
                        setConflictCheckResult(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-black/30 border border-amber-400 font-medium"
                    >
                      Use {alt.labelIST}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
          <h2 className="font-display text-base font-semibold flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-[var(--na-violet)]" />
            <span>Tasks & Study Checklist</span>
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTaskTitle.trim()) return;
              onAddTask(newTaskTitle.trim());
              setNewTaskTitle('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add a task (e.g. Solve 25 SSC Quant PYQs)…"
              className="flex-1 min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3 text-sm"
            />
            <button
              type="submit"
              aria-label="Add task"
              className="min-h-[42px] px-4 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium inline-flex items-center gap-1"
            >
              <Plus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </form>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {tasks.length === 0 ? (
              <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">No tasks yet.</p>
            ) : (
              tasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onToggleTask(t.id)}
                  className="w-full text-left min-h-[44px] rounded-2xl bg-[var(--na-surface-muted)] px-3.5 py-2 flex items-center gap-3 text-sm"
                >
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                      t.status === 'completed'
                        ? 'bg-[var(--na-wine)] border-[var(--na-wine)] text-white'
                        : 'border-[var(--na-border)] bg-[var(--na-surface)]'
                    }`}
                  >
                    {t.status === 'completed' && <Check className="w-3.5 h-3.5" />}
                  </span>
                  <span className={t.status === 'completed' ? 'line-through opacity-60' : ''}>{t.title}</span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Built-in CSP-Safe Utilities: Focus timer, Scientific Calculator, DST-aware Timezone Converter */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Timer className="w-4 h-4 text-[var(--na-wine)]" />
            <span>Focus Timer</span>
          </div>
          <div className="font-mono text-3xl font-semibold tabular-nums">
            {String(Math.floor(timerSec / 60)).padStart(2, '0')}:{String(timerSec % 60).padStart(2, '0')}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{timerRunning ? 'Pause' : 'Start 25m'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setTimerSec(25 * 60);
              }}
              className="min-h-[40px] px-3 rounded-xl border border-[var(--na-border)] text-xs inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Calculator className="w-4 h-4 text-[var(--na-violet)]" />
            <span>Scientific Calculator (Safe)</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={calcInput}
              onChange={(e) => handleCalcChange(e.target.value)}
              placeholder="e.g. sqrt(144) + 2^3"
              aria-label="Calculator expression"
              className="flex-1 min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3 text-sm font-mono"
            />
          </div>
          <div className="text-sm font-mono tabular-nums">= {calcOutput}</div>
          <div className="text-[11px] text-[#6B5B7B] dark:text-[#BBAAD0]">
            Supports sqrt, pow, sin, cos, log, abs, pi, ^
          </div>
        </div>

        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Globe className="w-4 h-4 text-[var(--na-wine)]" />
            <span>DST-Aware Timezone Converter</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <Clock className="w-3.5 h-3.5" />
            <span>IST:</span>
            <input
              type="time"
              value={tzHourIST}
              onChange={(e) => setTzHourIST(e.target.value)}
              className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
            />
          </div>
          <div className="text-xs font-mono tabular-nums space-y-0.5">
            <div>UTC: {tzOut.utc}</div>
            <div>London: {tzOut.london}</div>
            <div>New York: {tzOut.ny}</div>
            <div>San Francisco: {tzOut.sf}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
