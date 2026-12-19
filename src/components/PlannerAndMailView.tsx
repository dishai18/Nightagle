import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Calculator,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  ExternalLink,
  Globe,
  Mail,
  Play,
  Pause,
  Plus,
  RotateCcw,
  ShieldAlert,
  Timer,
} from 'lucide-react';
import { formatISTDateTime } from '../core/dateParser';
import { checkCalendarSlotConflict } from '../core/mailAndSecurity';
import type {
  ApplicationRecord,
  CalendarEventItem,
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
}

export const PlannerAndMailView: React.FC<PlannerAndMailViewProps> = ({
  mode,
  nowISO,
  events,
  tasks,
  mails,
  applications,
  onRefreshWorkspaceMailAndCal,
  onScheduleEventWithPreview,
  onAddTask,
  onToggleTask,
  onMarkMailReviewed,
  onSnoozeMail,
  onAddApplication,
}) => {
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventStart, setNewEventStart] = useState(nowISO.slice(0, 16));
  const [newEventDur, setNewEventDur] = useState(60);
  const [conflictCheckResult, setConflictCheckResult] = useState<ReturnType<typeof checkCalendarSlotConflict> | null>(null);

  // Built-in local study utilities: Focus Timer, Calculator, Time-zone converter
  const [timerSec, setTimerSec] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [calcInput, setCalcInput] = useState('140 / 200 * 100');
  const [calcOutput, setCalcOutput] = useState('70');
  const [tzHourIST, setTzHourIST] = useState('19:00');
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const evalSafeMath = (expr: string) => {
    const cleaned = expr.replace(/[^0-9+\-*/().%\s]/g, '');
    try {
      const fn = new Function(`"use strict"; return (${cleaned});`);
      const val = fn();
      setCalcOutput(typeof val === 'number' && Number.isFinite(val) ? String(Number(val.toFixed(4))) : 'Invalid');
    } catch {
      setCalcOutput('Invalid');
    }
  };

  const computeTimeZones = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return { utc: '--:--', pst: '--:--' };
    const totalMin = h * 60 + m;
    const fmt = (mins: number) => {
      const wrapped = ((mins % 1440) + 1440) % 1440;
      return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
    };
    return {
      utc: fmt(totalMin - 330),
      pst: fmt(totalMin - 330 - 480),
    };
  };

  const tzOut = computeTimeZones(tzHourIST);
  const prioritizedMails = mails.filter((m) => m.priority !== 'ignored');

  if (mode === 'mail') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Prioritized Mail & Applications</h2>
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
              Read-only Gmail scan includes already-read important notices, ignores promotions/OTPs, and never marks mail read on review.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefreshWorkspaceMailAndCal()}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] text-sm font-medium inline-flex items-center gap-2"
          >
            <Mail className="w-4 h-4 text-[var(--na-wine)]" />
            <span>Sync Gmail Now</span>
          </button>
        </div>

        <div className="space-y-3">
          {prioritizedMails.length === 0 ? (
            <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-6 text-sm text-[#6B5B7B] dark:text-[#BBAAD0]">
              No urgent notices right now. Connect Gmail or run the Sandbox test to inspect prioritized interview and notice alerts.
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

        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-[var(--na-wine)]" />
            <h3 className="font-display text-base font-semibold">Internship & Job Application Tracker</h3>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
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
            <button
              type="button"
              onClick={() => {
                if (!company.trim() || !role.trim()) return;
                onAddApplication({
                  id: `app_${Date.now()}`,
                  company: company.trim(),
                  role: role.trim(),
                  stage: 'applied',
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
                  <th className="py-2 pr-3">Company</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Stage</th>
                  <th className="py-2">Interview / Follow-up (IST)</th>
                </tr>
              </thead>
              <tbody>
                {applications.map((a) => (
                  <tr key={a.id} className="border-b border-[var(--na-border)] last:border-0">
                    <td className="py-2.5 pr-3 font-medium">{a.company}</td>
                    <td className="py-2.5 pr-3">{a.role}</td>
                    <td className="py-2.5 pr-3 capitalize">{a.stage}</td>
                    <td className="py-2.5 tabular-nums">{a.interviewDateIST || a.nextFollowUpIST || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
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

      {/* Built-in local study utilities: Focus timer, Calculator, Time-zone converter */}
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
            <span>Quick Calculator</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={calcInput}
              onChange={(e) => {
                setCalcInput(e.target.value);
                evalSafeMath(e.target.value);
              }}
              aria-label="Calculator expression"
              className="flex-1 min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3 text-sm font-mono"
            />
          </div>
          <div className="text-sm font-mono tabular-nums">= {calcOutput}</div>
        </div>

        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Globe className="w-4 h-4 text-[var(--na-wine)]" />
            <span>IST Time-Zone Converter</span>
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
            <div>US Pacific (PST): {tzOut.pst}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
