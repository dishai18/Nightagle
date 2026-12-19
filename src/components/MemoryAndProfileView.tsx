import React, { useState } from 'react';
import { BookMarked, Check, Download, Plus, Trash2, Upload, UserCheck } from 'lucide-react';
import { formatISTDateTime } from '../core/dateParser';
import type { LanguageMode, MemoryItem, OwnerProfile, ProactivityLevel, StudyProfileId } from '../core/types';

interface MemoryAndProfileViewProps {
  profile: OwnerProfile;
  memories: MemoryItem[];
  onUpdateProfile: (next: OwnerProfile) => void;
  onAddMemory: (item: Omit<MemoryItem, 'id' | 'createdAtISO' | 'updatedAtISO'>) => void;
  onApproveMemory: (id: string) => void;
  onDeleteMemory: (id: string) => void;
  onImportMemories: (items: MemoryItem[]) => void;
  exportSnapshotJson: string;
}

const PROFILE_OPTIONS: Array<{ id: StudyProfileId; label: string; summary: string }> = [
  { id: 'bca', label: 'BCA Student', summary: 'Semester subjects, practicals, attendance, assignments & marks' },
  { id: 'ssc_chsl', label: 'SSC CHSL (140+ Target)', summary: 'Quant, Reasoning, English, GS mocks & mistake log' },
  { id: 'coding_internships', label: 'Coding & Internships', summary: 'DSA, projects, applications, recruiter follow-ups' },
  { id: 'class5_tutoring', label: 'Class 5 Tutoring', summary: 'Teaching hours, lesson prep & commute buffer' },
];

export const MemoryAndProfileView: React.FC<MemoryAndProfileViewProps> = ({
  profile,
  memories,
  onUpdateProfile,
  onAddMemory,
  onApproveMemory,
  onDeleteMemory,
  onImportMemories,
  exportSnapshotJson,
}) => {
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryCat, setNewMemoryCat] = useState<MemoryItem['category']>('fact');
  const [importPreview, setImportPreview] = useState<{ items: MemoryItem[]; duplicates: number } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const toggleStudyProfile = (id: StudyProfileId) => {
    const exists = profile.activeProfiles.includes(id);
    const nextProfiles = exists
      ? profile.activeProfiles.filter((p) => p !== id)
      : [...profile.activeProfiles, id];
    onUpdateProfile({ ...profile, activeProfiles: nextProfiles });
  };

  const handleExportMarkdown = () => {
    const lines = [
      `# Nightangle Memory Export (${new Date().toISOString().slice(0, 10)})`,
      '',
      `Preferred Name: ${profile.preferredName || 'Not set'}`,
      `Language: ${profile.language}`,
      `Timezone: ${profile.timezone}`,
      '',
      '## Saved Memories',
      ...memories.map(
        (m) => `- [${m.category} · ${m.confidence}] ${m.content} _(Source: ${m.source}, ${formatISTDateTime(m.updatedAtISO)})_`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nightangle-memories-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportJson = () => {
    const blob = new Blob([exportSnapshotJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nightangle-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt) as { memories?: MemoryItem[] } | MemoryItem[];
      const candidateList = Array.isArray(parsed) ? parsed : parsed.memories || [];
      const existingContents = new Set(memories.map((m) => m.content.trim().toLowerCase()));
      const fresh = candidateList.filter(
        (m) => m && typeof m.content === 'string' && !existingContents.has(m.content.trim().toLowerCase())
      );
      setImportPreview({
        items: fresh,
        duplicates: candidateList.length - fresh.length,
      });
    } catch {
      setStatusMsg('Could not parse JSON backup file.');
    }
    e.target.value = '';
  };

  const suggestedMemories = memories.filter((m) => m.status === 'suggested');
  const activeMemories = memories.filter((m) => m.status === 'active');

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-[var(--na-wine)]" />
          <h2 className="font-display text-lg font-semibold">Profile & Study Modes</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {PROFILE_OPTIONS.map((opt) => {
            const active = profile.activeProfiles.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => toggleStudyProfile(opt.id)}
                className={`text-left p-3.5 rounded-2xl border transition-colors ${
                  active
                    ? 'border-[var(--na-wine)] bg-[var(--na-blush)]'
                    : 'border-[var(--na-border)] bg-[var(--na-canvas)]'
                }`}
              >
                <div className="font-display text-sm font-semibold flex items-center justify-between">
                  <span>{opt.label}</span>
                  <span className="text-xs text-[var(--na-wine)]">{active ? 'Active' : 'Off'}</span>
                </div>
                <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] mt-1">{opt.summary}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
          <label className="space-y-1">
            <span className="text-xs font-medium">What should I call you?</span>
            <input
              type="text"
              value={profile.preferredName}
              onChange={(e) => onUpdateProfile({ ...profile, preferredName: e.target.value })}
              placeholder="Your name"
              className="w-full min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium">Preferred Language</span>
            <select
              value={profile.language}
              onChange={(e) => onUpdateProfile({ ...profile, language: e.target.value as LanguageMode })}
              className="w-full min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            >
              <option value="en">English</option>
              <option value="hinglish">Hinglish (Natural)</option>
              <option value="hi">Hindi</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium">Proactivity</span>
            <select
              value={profile.proactivity}
              onChange={(e) => onUpdateProfile({ ...profile, proactivity: e.target.value as ProactivityLevel })}
              className="w-full min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            >
              <option value="gentle">Gentle (minimal nudges)</option>
              <option value="balanced">Balanced (recommended)</option>
              <option value="proactive">Proactive (daily & exam slots)</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium">Usual Study Hours</span>
            <input
              type="text"
              value={profile.usualStudyHours}
              onChange={(e) => onUpdateProfile({ ...profile, usualStudyHours: e.target.value })}
              placeholder="e.g. 7:00 PM - 10:30 PM"
              className="w-full min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium">Commitments / Tutoring / Commute</span>
            <input
              type="text"
              value={profile.commitments}
              onChange={(e) => onUpdateProfile({ ...profile, commitments: e.target.value })}
              placeholder="e.g. Class 5 tutoring 4-5 PM"
              className="w-full min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium">Exam & Career Goals</span>
            <input
              type="text"
              value={profile.examGoals}
              onChange={(e) => onUpdateProfile({ ...profile, examGoals: e.target.value })}
              placeholder="e.g. SSC CHSL 140+, BCA Sem 5, Internships"
              className="w-full min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            />
          </label>
        </div>
      </div>

      <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookMarked className="w-4 h-4 text-[var(--na-violet)]" />
            <h2 className="font-display text-lg font-semibold">Editable Long-Term Memory</h2>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="min-h-[38px] px-3 rounded-xl border border-[var(--na-border)] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Markdown</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[38px] px-3 rounded-xl border border-[var(--na-border)] inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Backup JSON</span>
            </button>
            <label className="min-h-[38px] px-3 rounded-xl border border-[var(--na-border)] inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Import JSON</span>
              <input type="file" accept="application/json" onChange={handleFileSelect} className="sr-only" />
            </label>
          </div>
        </div>

        {statusMsg && <p className="text-xs text-[var(--na-wine)]">{statusMsg}</p>}

        {importPreview && (
          <div className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] p-3 text-xs space-y-2">
            <div>
              Preview: {importPreview.items.length} new memory item(s) ready to import ({importPreview.duplicates} duplicate(s) skipped).
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onImportMemories(importPreview.items);
                  setImportPreview(null);
                  setStatusMsg('Imported verified memories.');
                }}
                className="px-3 py-1.5 rounded-lg bg-[var(--na-wine)] text-white font-medium"
              >
                Confirm Import
              </button>
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="px-3 py-1.5 rounded-lg border border-[var(--na-border)]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newMemoryText.trim()) return;
            onAddMemory({
              key: `manual_${Date.now()}`,
              content: newMemoryText.trim(),
              category: newMemoryCat,
              source: 'User Remember This',
              confidence: 'high',
              status: 'active',
            });
            setNewMemoryText('');
          }}
          className="flex flex-wrap gap-2"
        >
          <select
            value={newMemoryCat}
            onChange={(e) => setNewMemoryCat(e.target.value as MemoryItem['category'])}
            aria-label="Memory category"
            className="min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3 text-sm"
          >
            <option value="preference">Preference</option>
            <option value="fact">Fact</option>
            <option value="goal">Goal</option>
            <option value="commitment">Commitment</option>
          </select>
          <input
            type="text"
            value={newMemoryText}
            onChange={(e) => setNewMemoryText(e.target.value)}
            placeholder="Remember this… (e.g. Never schedule study during 4–5 PM tutoring)"
            className="flex-1 min-w-[220px] min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3 text-sm"
          />
          <button
            type="submit"
            className="min-h-[42px] px-4 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Remember</span>
          </button>
        </form>

        {suggestedMemories.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--na-violet)]">Review Suggested Memories</h3>
            {suggestedMemories.map((m) => (
              <div key={m.id} className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <div>{m.content}</div>
                  <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
                    {m.category} · {m.source} · {m.confidence} confidence
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onApproveMemory(m.id)}
                    className="min-h-[36px] px-3 rounded-lg bg-[var(--na-wine)] text-white text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteMemory(m.id)}
                    className="min-h-[36px] px-3 rounded-lg border border-[var(--na-border)] text-xs"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2">
          {activeMemories.length === 0 ? (
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
              No saved memories yet. Use “Remember” above or say “Remember this…” in chat.
            </p>
          ) : (
            activeMemories.map((m) => (
              <div key={m.id} className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3 flex items-center justify-between gap-3 text-sm">
                <div>
                  <div>{m.content}</div>
                  <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums">
                    {m.category} · {m.source} · {m.confidence} · {formatISTDateTime(m.updatedAtISO)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteMemory(m.id)}
                  aria-label={`Forget memory ${m.content}`}
                  className="min-h-[38px] px-2.5 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Forget</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
