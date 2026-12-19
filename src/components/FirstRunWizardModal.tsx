import React, { useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import type { LanguageMode, OwnerProfile, ProactivityLevel, StudyProfileId } from '../core/types';

interface FirstRunWizardModalProps {
  open: boolean;
  profile: OwnerProfile;
  onSaveProfile: (next: OwnerProfile) => void;
  onClose: () => void;
}

export const FirstRunWizardModal: React.FC<FirstRunWizardModalProps> = ({
  open,
  profile,
  onSaveProfile,
  onClose,
}) => {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<OwnerProfile>(profile);

  if (!open) return null;

  const steps = [
    {
      title: 'What should I call you?',
      body: (
        <div className="space-y-3">
          <input
            type="text"
            value={draft.preferredName}
            onChange={(e) => setDraft({ ...draft, preferredName: e.target.value })}
            placeholder="Your preferred name…"
            className="w-full min-h-[44px] rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3.5 text-sm"
          />
          <select
            value={draft.language}
            onChange={(e) => setDraft({ ...draft, language: e.target.value as LanguageMode })}
            aria-label="Preferred language"
            className="w-full min-h-[44px] rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3.5 text-sm"
          >
            <option value="en">English</option>
            <option value="hinglish">Hinglish (Natural mix)</option>
            <option value="hi">Hindi</option>
          </select>
        </div>
      ),
    },
    {
      title: 'Which study or work tracks fit right now?',
      body: (
        <div className="grid grid-cols-1 gap-2">
          {(
            [
              ['bca', 'BCA Student'],
              ['ssc_chsl', 'SSC CHSL Prep (140+ Target)'],
              ['coding_internships', 'Coding & Internships'],
              ['class5_tutoring', 'Class 5 Tutoring'],
            ] as Array<[StudyProfileId, string]>
          ).map(([id, label]) => {
            const active = draft.activeProfiles.includes(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    activeProfiles: active
                      ? draft.activeProfiles.filter((x) => x !== id)
                      : [...draft.activeProfiles, id],
                  })
                }
                className={`min-h-[44px] px-3.5 rounded-2xl border text-left text-sm flex items-center justify-between ${
                  active ? 'border-[var(--na-wine)] bg-[var(--na-blush)]' : 'border-[var(--na-border)]'
                }`}
              >
                <span>{label}</span>
                <span className="text-xs">{active ? 'Selected' : 'Select'}</span>
              </button>
            );
          })}
        </div>
      ),
    },
    {
      title: 'Usual study hours, commitments & commute',
      body: (
        <div className="space-y-2.5 text-sm">
          <input
            type="text"
            value={draft.usualStudyHours}
            onChange={(e) => setDraft({ ...draft, usualStudyHours: e.target.value })}
            placeholder="Usual study hours (e.g. 7 PM – 10:30 PM IST)"
            className="w-full min-h-[44px] rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3.5"
          />
          <input
            type="text"
            value={draft.commitments}
            onChange={(e) => setDraft({ ...draft, commitments: e.target.value })}
            placeholder="Commitments & commute (e.g. Class 5 tutoring 4–5 PM)"
            className="w-full min-h-[44px] rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3.5"
          />
          <input
            type="text"
            value={draft.examGoals}
            onChange={(e) => setDraft({ ...draft, examGoals: e.target.value })}
            placeholder="Exam goals (e.g. Sem 5 exams + SSC CHSL 140+)"
            className="w-full min-h-[44px] rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3.5"
          />
        </div>
      ),
    },
    {
      title: 'Quiet hours & proactivity',
      body: (
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-xs">
              <span>Quiet Start</span>
              <input
                type="time"
                value={draft.quietHours.startHHMM}
                onChange={(e) =>
                  setDraft({ ...draft, quietHours: { ...draft.quietHours, startHHMM: e.target.value } })
                }
                className="w-full min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span>Quiet End</span>
              <input
                type="time"
                value={draft.quietHours.endHHMM}
                onChange={(e) =>
                  setDraft({ ...draft, quietHours: { ...draft.quietHours, endHHMM: e.target.value } })
                }
                className="w-full min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
              />
            </label>
          </div>
          <select
            value={draft.proactivity}
            onChange={(e) => setDraft({ ...draft, proactivity: e.target.value as ProactivityLevel })}
            aria-label="How proactive Nightangle should be"
            className="w-full min-h-[44px] rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3.5"
          >
            <option value="gentle">Gentle nudges</option>
            <option value="balanced">Balanced (recommended)</option>
            <option value="proactive">Proactive evening & agenda prompts</option>
          </select>
        </div>
      ),
    },
  ];

  const isLast = step === steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Get to know me setup"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-6 space-y-5 shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums">
            Step {step + 1} of {steps.length} · Asia/Kolkata · DD MMM YYYY
          </span>
          <button
            type="button"
            onClick={() => {
              onSaveProfile({ ...draft, onboardingCompleted: true });
              onClose();
            }}
            aria-label="Skip setup"
            className="min-h-[38px] px-2.5 rounded-lg text-xs inline-flex items-center gap-1 hover:bg-[var(--na-surface-muted)]"
          >
            <span>Skip</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <h2 className="font-display text-xl font-semibold">{steps[step].title}</h2>
        <div>{steps[step].body}</div>

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="min-h-[44px] px-4 rounded-xl border border-[var(--na-border)] text-sm disabled:opacity-40"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => {
              if (!isLast) {
                setStep((s) => s + 1);
              } else {
                onSaveProfile({ ...draft, onboardingCompleted: true });
                onClose();
              }
            }}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium inline-flex items-center gap-2"
          >
            <span>{isLast ? 'Finish' : 'Next'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
