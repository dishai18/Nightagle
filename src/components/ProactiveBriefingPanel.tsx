import React, { useState } from 'react';
import { Bell, CalendarCheck2, HelpCircle, Moon, Sparkles, Sun, X } from 'lucide-react';
import type { DotBriefingSummary, DotProactiveNudge } from '../core/proactiveEngine';

interface ProactiveBriefingPanelProps {
  briefing: DotBriefingSummary;
  onActionNudge: (nudge: DotProactiveNudge) => void;
  onDismissNudge: (id: string) => void;
  onOpenWeeklyPlanInChat: () => void;
}

export const ProactiveBriefingPanel: React.FC<ProactiveBriefingPanelProps> = ({
  briefing,
  onActionNudge,
  onDismissNudge,
  onOpenWeeklyPlanInChat,
}) => {
  const [expandedWhyId, setExpandedWhyId] = useState<string | null>(null);
  const [showAgendaDrawer, setShowAgendaDrawer] = useState(false);

  const PhaseIcon = briefing.phase === 'morning' ? Sun : briefing.phase === 'evening' ? Moon : Sparkles;

  return (
    <section
      aria-label="Dot proactive companion briefing"
      className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-4 sm:p-5 space-y-3.5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-2xl bg-[var(--na-blush)] flex items-center justify-center shrink-0">
            <PhaseIcon className="w-4 h-4 text-[var(--na-wine)]" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-semibold truncate">{briefing.headline}</h2>
            <p className="text-[11px] text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums">
              {briefing.weeklySummary.completedTasks} done · {briefing.weeklySummary.openTasks} open ·{' '}
              {briefing.weeklySummary.upcomingExamsCount} exam(s) · {briefing.weeklySummary.activeInterviewsCount} interview(s)
              {briefing.weeklySummary.latestMockScore !== undefined ? ` · SSC Mock ${briefing.weeklySummary.latestMockScore}/200` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowAgendaDrawer((s) => !s)}
            className="min-h-[34px] px-3 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] text-xs font-medium inline-flex items-center gap-1.5"
          >
            <CalendarCheck2 className="w-3.5 h-3.5 text-[var(--na-violet)]" />
            <span>{showAgendaDrawer ? 'Hide Agenda' : 'Morning & Evening Brief'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenWeeklyPlanInChat}
            className="min-h-[34px] px-3 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium"
          >
            Ask for Weekly Plan
          </button>
        </div>
      </div>

      {showAgendaDrawer && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3.5 space-y-1.5">
            <div className="font-semibold text-[var(--na-wine)]">Morning Agenda</div>
            <ul className="space-y-1 list-disc pl-4 text-[#423452] dark:text-[#D5C9E4]">
              {briefing.morningAgenda.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3.5 space-y-1.5">
            <div className="font-semibold text-[var(--na-violet)]">Evening Review & Realism Check</div>
            <ul className="space-y-1 list-disc pl-4 text-[#423452] dark:text-[#D5C9E4]">
              {briefing.eveningReview.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {briefing.nudges.length > 0 && (
        <div className="space-y-2">
          {briefing.nudges.map((n) => (
            <div
              key={n.id}
              className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3.5 space-y-2 text-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Bell className="w-4 h-4 text-[var(--na-wine)] shrink-0" />
                  <span className="font-medium text-sm">{n.title}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--na-surface-muted)] text-[#524361] dark:text-[#D5C9E4]">
                    {n.certainty === 'confirmed' ? 'Confirmed' : 'Inferred'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setExpandedWhyId((curr) => (curr === n.id ? null : n.id))}
                    className="min-h-[30px] px-2 rounded-lg text-xs text-[var(--na-violet)] hover:bg-[var(--na-surface-muted)] inline-flex items-center gap-1"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Why?</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissNudge(n.id)}
                    aria-label={`Dismiss ${n.title}`}
                    className="min-h-[30px] min-w-[30px] rounded-lg hover:bg-[var(--na-surface-muted)] inline-flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-[#423452] dark:text-[#D5C9E4]">{n.message}</p>
              {expandedWhyId === n.id && (
                <div className="rounded-xl bg-[var(--na-surface-muted)] px-3 py-2 text-xs text-[#524361] dark:text-[#D5C9E4]">
                  <strong>Why Nightangle generated this:</strong> {n.whyReason}
                </div>
              )}
              {n.suggestedActionLabel && (
                <div>
                  <button
                    type="button"
                    onClick={() => onActionNudge(n)}
                    className="min-h-[34px] px-3 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium"
                  >
                    {n.suggestedActionLabel}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
