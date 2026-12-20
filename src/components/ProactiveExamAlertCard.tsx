import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  HelpCircle,
  Play,
  Sparkles,
} from 'lucide-react';
import { formatISTDate, formatISTDateTime, formatISTTime12 } from '../core/dateParser';
import type { ProactiveExamPrompt } from '../core/examEngine';

interface ProactiveExamAlertCardProps {
  prompt: ProactiveExamPrompt;
  onOpenPdf: () => void;
  onStartRevision: () => void;
  onQuizMe: () => void;
  onSchedule60Min: () => void;
  onSnooze: () => void;
  onCorrectDate: () => void;
  onDone: () => void;
  onDisableReminder: () => void;
}

export const ProactiveExamAlertCard: React.FC<ProactiveExamAlertCardProps> = ({
  prompt,
  onOpenPdf,
  onStartRevision,
  onQuizMe,
  onSchedule60Min,
  onSnooze,
  onCorrectDate,
  onDone,
  onDisableReminder,
}) => {
  const [showProvenance, setShowProvenance] = useState(false);

  const fullDateLabel = `${formatISTDate(prompt.exam.dateISO)}${
    prompt.exam.startTime ? ` · ${formatISTTime12(prompt.exam.startTime)} IST` : ' · Time not set'
  }`;

  return (
    <section
      aria-label="Proactive exam reminder"
      data-testid="proactive-exam-alert"
      className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-0.5 sm:gap-x-2">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="font-semibold text-[var(--na-wine)]">
              {prompt.isConflicting ? 'Schedule Conflict Detected' : 'Proactive Study Reminder'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{fullDateLabel}</span>
          </div>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <span>
            {prompt.exam.confirmationState === 'confirmed' ? 'Confirmed source: ' : 'Unconfirmed source: '}
            {prompt.exam.sourceLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowProvenance((s) => !s)}
          className="min-h-[36px] px-2.5 rounded-lg hover:bg-[var(--na-surface-muted)] inline-flex items-center gap-1.5 font-medium text-[var(--na-violet)] transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Why Nightangle suggested this</span>
        </button>
      </div>

      <p className="mt-2.5 text-[15px] leading-relaxed font-medium text-[#1C1426] dark:text-[#F4EFF9]">
        {prompt.message}
      </p>

      {prompt.note && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--na-surface-muted)] px-3.5 py-2.5 text-xs">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-0.5 sm:gap-x-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[var(--na-wine)] shrink-0" />
              <span className="font-semibold text-[#1C1426] dark:text-[#F4EFF9]">{prompt.note.fileName}</span>
            </div>
            {(prompt.note.verifiedSection || prompt.note.pageRange) && (
              <div className="flex flex-wrap items-center gap-x-2 pl-6 sm:pl-0">
                {prompt.note.verifiedSection && <span>{prompt.note.verifiedSection}</span>}
                {prompt.note.verifiedSection && prompt.note.pageRange && <span aria-hidden="true">·</span>}
                {prompt.note.pageRange && <span className="tabular-nums">{prompt.note.pageRange}</span>}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenPdf}
            className="min-h-[36px] px-3 rounded-lg bg-[var(--na-surface)] border border-[var(--na-border)] font-medium hover:bg-purple-50 dark:hover:bg-purple-950/40 transition-colors"
          >
            {prompt.note.verifiedStatus === 'missing' ? 'Locate file' : 'Open PDF'}
          </button>
        </div>
      )}

      {prompt.isConflicting && prompt.exam.conflicts && (
        <div className="mt-3 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4" />
            <span>Conflicting records found — reminders paused until confirmed:</span>
          </div>
          {prompt.exam.conflicts.map((c, idx) => (
            <div key={idx} className="text-amber-800 dark:text-amber-300">
              {c.sourceLabel}: {formatISTDate(c.dateISO)} {c.startTime ? formatISTTime12(c.startTime) : ''} — “{c.excerpt}”
            </div>
          ))}
        </div>
      )}

      {showProvenance && (
        <div
          data-testid="provenance-drawer"
          className="mt-3 rounded-2xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] p-3.5 text-xs space-y-1.5"
        >
          <div className="font-semibold text-[#1C1426] dark:text-[#F4EFF9]">Source & Verification Provenance</div>
          <div>Source ID: <span className="font-mono">{prompt.exam.sourceId}</span> ({prompt.exam.sourceType})</div>
          <div>Exact excerpt: “{prompt.exam.excerpt}”</div>
          <div className="tabular-nums">Last verified: {formatISTDateTime(prompt.exam.lastVerifiedAtISO)}</div>
          <div className="pt-1 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onCorrectDate}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--na-border)] bg-[var(--na-surface)] font-medium"
            >
              Correct source / date
            </button>
            <button
              type="button"
              onClick={onDisableReminder}
              className="px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-medium"
            >
              Turn off this reminder
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onStartRevision}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium inline-flex items-center gap-1.5 hover:opacity-95 transition-opacity"
        >
          <Play className="w-4 h-4" />
          <span>Start revision</span>
        </button>
        <button
          type="button"
          onClick={onQuizMe}
          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] text-sm font-medium inline-flex items-center gap-1.5 hover:opacity-90"
        >
          <Sparkles className="w-4 h-4 text-[var(--na-violet)]" />
          <span>Quiz me</span>
        </button>
        {!prompt.isConflicting && (
          <button
            type="button"
            onClick={onSchedule60Min}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[var(--na-surface-muted)]"
          >
            <CalendarPlus className="w-4 h-4" />
            <span>Schedule 60 min</span>
          </button>
        )}
        <button
          type="button"
          onClick={onSnooze}
          className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[var(--na-surface-muted)]"
        >
          <Clock className="w-4 h-4" />
          <span>Snooze</span>
        </button>
        <button
          type="button"
          onClick={onCorrectDate}
          className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[var(--na-surface-muted)]"
        >
          <Edit3 className="w-4 h-4" />
          <span>Correct date</span>
        </button>
        <button
          type="button"
          onClick={onDone}
          className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[var(--na-surface-muted)]"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>Done</span>
        </button>
      </div>
    </section>
  );
};
