import React, { useMemo, useState } from 'react';
import { BookMarked, Check, Download, Edit3, Plus, Search, ShieldAlert, Trash2, Upload, UserCheck, X } from 'lucide-react';
import { formatISTDateTime } from '../core/dateParser';
import {
  detectMemoryDuplicateOrConflict,
  filterMemories,
  isSensitiveMemoryCandidate,
  validateAndParseBackupJson,
  type BackupSelection,
  type ParsedBackupImport,
} from '../core/memoryEngine';
import type { LanguageMode, MemoryItem, OwnerProfile, ProactivityLevel, StudyProfileId } from '../core/types';

interface MemoryAndProfileViewProps {
  profile: OwnerProfile;
  memories: MemoryItem[];
  onUpdateProfile: (next: OwnerProfile) => void;
  onAddMemory: (item: Omit<MemoryItem, 'id' | 'createdAtISO' | 'updatedAtISO'>) => void;
  onEditMemory: (id: string, content: string, category: MemoryItem['category']) => void;
  onApproveMemory: (id: string) => void;
  onDeleteMemory: (id: string) => void;
  onImportBackup: (parsed: ParsedBackupImport, selection: BackupSelection) => void;
  buildExportSnapshotJson: (selection: BackupSelection) => string;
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
  onEditMemory,
  onApproveMemory,
  onDeleteMemory,
  onImportBackup,
  buildExportSnapshotJson,
}) => {
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryCat, setNewMemoryCat] = useState<MemoryItem['category']>('fact');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MemoryItem['category'] | 'superseded'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editCat, setEditCat] = useState<MemoryItem['category']>('fact');
  const [conflictPrompt, setConflictPrompt] = useState<{
    candidate: string;
    category: MemoryItem['category'];
    existing: MemoryItem;
    kind: 'duplicate' | 'contradiction';
  } | null>(null);
  const [importPreview, setImportPreview] = useState<ParsedBackupImport | null>(null);
  const [backupSel, setBackupSel] = useState<BackupSelection>({
    chats: true,
    memories: true,
    tasks: true,
    academics: true,
    profile: true,
  });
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
      ...memories
        .filter((m) => m.status !== 'superseded')
        .map(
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
    const jsonStr = buildExportSnapshotJson(backupSel);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nightangle-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMsg('Exported selected backup sections cleanly.');
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setStatusMsg('Backup file exceeds 10 MB limit.');
      e.target.value = '';
      return;
    }
    try {
      const txt = await file.text();
      const parsed = validateAndParseBackupJson(txt);
      if (!parsed.valid) {
        setStatusMsg(parsed.error || 'Invalid backup JSON.');
      } else {
        setImportPreview(parsed);
        setStatusMsg(null);
      }
    } catch {
      setStatusMsg('Could not read JSON backup file.');
    }
    e.target.value = '';
  };

  const submitMemoryCandidate = (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = newMemoryText.trim();
    if (!candidate) return;

    const sens = isSensitiveMemoryCandidate(candidate);
    if (sens.sensitive) {
      setStatusMsg(sens.reason || 'Sensitive details cannot be stored in memory.');
      return;
    }

    const check = detectMemoryDuplicateOrConflict(memories, candidate, newMemoryCat);
    if (check.duplicate) {
      setStatusMsg(`Already remembered: "${check.duplicate.content}"`);
      return;
    }
    if (check.contradiction) {
      setConflictPrompt({
        candidate,
        category: newMemoryCat,
        existing: check.contradiction,
        kind: 'contradiction',
      });
      return;
    }

    onAddMemory({
      key: `manual_${Date.now()}`,
      content: candidate,
      category: newMemoryCat,
      source: 'User Remember This',
      confidence: 'high',
      status: 'active',
    });
    setNewMemoryText('');
    setStatusMsg('Saved to long-term memory.');
  };

  const suggestedMemories = memories.filter((m) => m.status === 'suggested');
  const visibleMemories = useMemo(
    () => filterMemories(memories, searchQuery, categoryFilter).filter((m) => m.status !== 'suggested'),
    [memories, searchQuery, categoryFilter]
  );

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
            <span className="text-xs font-medium">Session Auto-Lock Window</span>
            <select
              value={String(profile.sessionTimeoutHours ?? 10)}
              onChange={(e) => onUpdateProfile({ ...profile, sessionTimeoutHours: Number(e.target.value) || 10 })}
              className="w-full min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            >
              <option value="4">4 hours</option>
              <option value="10">10 hours (Default)</option>
              <option value="24">24 hours</option>
            </select>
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
              <span>Import Backup JSON</span>
              <input type="file" accept="application/json" onChange={handleFileSelect} className="sr-only" />
            </label>
          </div>
        </div>

        {/* Selective Backup Scope */}
        <div className="rounded-2xl bg-[var(--na-surface-muted)] px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <span className="font-medium text-[#524361] dark:text-[#D5C9E4]">Include in Export / Import:</span>
          {(['memories', 'chats', 'tasks', 'academics', 'profile'] as Array<keyof BackupSelection>).map((key) => (
            <label key={key} className="inline-flex items-center gap-1.5 capitalize cursor-pointer">
              <input
                type="checkbox"
                checked={backupSel[key]}
                onChange={(e) => setBackupSel((prev) => ({ ...prev, [key]: e.target.checked }))}
              />
              <span>{key}</span>
            </label>
          ))}
        </div>

        {statusMsg && (
          <p className="text-xs rounded-xl bg-[var(--na-surface-muted)] px-3 py-2 text-[var(--na-wine)] font-medium">
            {statusMsg}
          </p>
        )}

        {conflictPrompt && (
          <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/75 dark:bg-amber-950/30 p-3.5 text-xs space-y-2">
            <div className="font-semibold flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Possible contradiction with an older memory:</span>
            </div>
            <div>Older: “{conflictPrompt.existing.content}”</div>
            <div>Newer: “{conflictPrompt.candidate}”</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onEditMemory(conflictPrompt.existing.id, conflictPrompt.candidate, conflictPrompt.category);
                  setConflictPrompt(null);
                  setNewMemoryText('');
                  setStatusMsg('Updated existing memory with newer confirmed information.');
                }}
                className="px-3 py-1.5 rounded-lg bg-[var(--na-wine)] text-white font-medium"
              >
                Replace older memory
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddMemory({
                    key: `manual_${Date.now()}`,
                    content: conflictPrompt.candidate,
                    category: conflictPrompt.category,
                    source: 'User Remember This',
                    confidence: 'high',
                    status: 'active',
                  });
                  setConflictPrompt(null);
                  setNewMemoryText('');
                }}
                className="px-3 py-1.5 rounded-lg border border-[var(--na-border)] bg-[var(--na-surface)]"
              >
                Keep both
              </button>
              <button
                type="button"
                onClick={() => setConflictPrompt(null)}
                className="px-3 py-1.5 rounded-lg border border-[var(--na-border)]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {importPreview && (
          <div className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] p-3 text-xs space-y-2">
            <div>
              Ready to restore: {importPreview.memories.length} memories, {importPreview.chats.length} chat(s),{' '}
              {importPreview.tasks.length} task(s), {importPreview.exams.length} exam(s). Temporary & sensitive rows excluded.
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onImportBackup(importPreview, backupSel);
                  setImportPreview(null);
                  setStatusMsg('Restored selected backup data without duplicates.');
                }}
                className="px-3 py-1.5 rounded-lg bg-[var(--na-wine)] text-white font-medium"
              >
                Confirm Restore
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

        <form onSubmit={submitMemoryCandidate} className="flex flex-wrap gap-2">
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
            placeholder="Remember this… (sensitive IDs, passwords & OTPs are blocked)"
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

        {/* Search & Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B5B7B]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search memories…"
              aria-label="Search memories"
              className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] text-xs"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | MemoryItem['category'] | 'superseded')}
            aria-label="Filter memory category"
            className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3 text-xs"
          >
            <option value="all">All active</option>
            <option value="preference">Preferences</option>
            <option value="fact">Facts</option>
            <option value="goal">Goals</option>
            <option value="commitment">Commitments</option>
          </select>
        </div>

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
          {visibleMemories.length === 0 ? (
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
              No matching saved memories. Use “Remember” above or approve helpful suggestions from chat.
            </p>
          ) : (
            visibleMemories.map((m) => (
              <div key={m.id} className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                {editingId === m.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!editText.trim()) return;
                      if (isSensitiveMemoryCandidate(editText).sensitive) {
                        setStatusMsg('Sensitive credentials/IDs are blocked.');
                        return;
                      }
                      onEditMemory(m.id, editText.trim(), editCat);
                      setEditingId(null);
                    }}
                    className="flex-1 flex flex-wrap items-center gap-2"
                  >
                    <select
                      value={editCat}
                      onChange={(e) => setEditCat(e.target.value as MemoryItem['category'])}
                      className="min-h-[36px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-2 text-xs"
                    >
                      <option value="preference">Preference</option>
                      <option value="fact">Fact</option>
                      <option value="goal">Goal</option>
                      <option value="commitment">Commitment</option>
                    </select>
                    <input
                      type="text"
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      className="flex-1 min-w-[180px] min-h-[36px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-2.5 text-xs"
                    />
                    <button type="submit" className="min-h-[36px] px-3 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium">
                      Save
                    </button>
                    <button type="button" onClick={() => setEditingId(null)} className="min-h-[36px] px-2 rounded-xl border border-[var(--na-border)] text-xs">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <div>{m.content}</div>
                      <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums">
                        {m.category} · {m.source} · {m.confidence} · {formatISTDateTime(m.updatedAtISO)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(m.id);
                          setEditText(m.content);
                          setEditCat(m.category);
                        }}
                        aria-label={`Edit memory ${m.content}`}
                        className="min-h-[36px] px-2.5 rounded-xl border border-[var(--na-border)] text-xs inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMemory(m.id)}
                        aria-label={`Forget memory ${m.content}`}
                        className="min-h-[36px] px-2.5 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Forget</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
