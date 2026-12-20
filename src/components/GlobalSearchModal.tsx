import React, { useMemo, useState } from 'react';
import { BookMarked, Briefcase, Calendar, FileText, MessageSquare, Search, CheckSquare, X } from 'lucide-react';
import type {
  ApplicationRecord,
  ChatThread,
  ExamRecord,
  MemoryItem,
  NoteRecord,
  TaskItem,
} from '../core/types';

export interface SearchHit {
  id: string;
  kind: 'chat' | 'note' | 'exam' | 'task' | 'application' | 'memory';
  title: string;
  subtitle: string;
  targetId: string;
}

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  chats: ChatThread[];
  notes: NoteRecord[];
  exams: ExamRecord[];
  tasks: TaskItem[];
  applications: ApplicationRecord[];
  memories: MemoryItem[];
  onNavigateHit: (hit: SearchHit) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  onClose,
  chats,
  notes,
  exams,
  tasks,
  applications,
  memories,
  onNavigateHit,
}) => {
  const [query, setQuery] = useState('');

  const hits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    const out: SearchHit[] = [];

    for (const c of chats) {
      if (c.archived) continue;
      const bodyMatch = c.messages.some((m) => m.content.toLowerCase().includes(q));
      if (!q || c.title.toLowerCase().includes(q) || bodyMatch) {
        out.push({
          id: `hit_chat_${c.id}`,
          kind: 'chat',
          title: c.title,
          subtitle: `Chat · ${c.messages.length} msg(s)`,
          targetId: c.id,
        });
      }
    }

    for (const n of notes) {
      if (!q || `${n.title} ${n.subject} ${n.fileName} ${n.extractedText}`.toLowerCase().includes(q)) {
        out.push({
          id: `hit_note_${n.id}`,
          kind: 'note',
          title: n.fileName,
          subtitle: `PDF Note · ${n.subject}`,
          targetId: n.id,
        });
      }
    }

    for (const ex of exams) {
      if (!q || `${ex.subject} ${ex.course} ${ex.dateISO}`.toLowerCase().includes(q)) {
        out.push({
          id: `hit_exam_${ex.id}`,
          kind: 'exam',
          title: ex.subject,
          subtitle: `Exam · ${ex.dateISO} (${ex.confirmationState})`,
          targetId: ex.id,
        });
      }
    }

    for (const t of tasks) {
      if (!q || t.title.toLowerCase().includes(q)) {
        out.push({
          id: `hit_task_${t.id}`,
          kind: 'task',
          title: t.title,
          subtitle: `Task · ${t.status === 'completed' ? 'Completed' : 'Open'}`,
          targetId: t.id,
        });
      }
    }

    for (const a of applications) {
      if (!q || `${a.company} ${a.role} ${a.stage}`.toLowerCase().includes(q)) {
        out.push({
          id: `hit_app_${a.id}`,
          kind: 'application',
          title: `${a.company} — ${a.role}`,
          subtitle: `Career · ${a.stage}`,
          targetId: a.id,
        });
      }
    }

    for (const m of memories) {
      if (m.status === 'active' && (!q || m.content.toLowerCase().includes(q))) {
        out.push({
          id: `hit_mem_${m.id}`,
          kind: 'memory',
          title: m.content,
          subtitle: `Memory · ${m.category}`,
          targetId: m.id,
        });
      }
    }

    return out.slice(0, 24);
  }, [query, chats, notes, exams, tasks, applications, memories]);

  if (!open) return null;

  const iconForKind = (kind: SearchHit['kind']) => {
    switch (kind) {
      case 'chat':
        return <MessageSquare className="w-4 h-4 text-[var(--na-wine)] shrink-0" />;
      case 'note':
        return <FileText className="w-4 h-4 text-[var(--na-violet)] shrink-0" />;
      case 'exam':
        return <Calendar className="w-4 h-4 text-[var(--na-wine)] shrink-0" />;
      case 'task':
        return <CheckSquare className="w-4 h-4 text-[var(--na-violet)] shrink-0" />;
      case 'application':
        return <Briefcase className="w-4 h-4 text-[var(--na-wine)] shrink-0" />;
      case 'memory':
        return <BookMarked className="w-4 h-4 text-[var(--na-violet)] shrink-0" />;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global workspace search"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-start justify-center p-3 sm:pt-16"
    >
      <div className="w-full max-w-xl rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[80dvh]">
        <div className="p-3.5 sm:p-4 border-b border-[var(--na-border)] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#6B5B7B] shrink-0" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats, PDFs, exams, tasks, applications, memories…"
            aria-label="Search across Nightangle"
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close global search"
            className="min-h-[34px] min-w-[34px] rounded-xl inline-flex items-center justify-center hover:bg-[var(--na-surface-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {hits.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#6B5B7B] dark:text-[#BBAAD0]">
              No matching records found.
            </div>
          ) : (
            hits.map((hit) => (
              <button
                key={hit.id}
                type="button"
                onClick={() => {
                  onNavigateHit(hit);
                  onClose();
                }}
                className="w-full text-left px-3 py-2.5 rounded-2xl hover:bg-[var(--na-surface-muted)] flex items-center gap-3 transition-colors"
              >
                {iconForKind(hit.kind)}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{hit.title}</div>
                  <div className="text-[11px] text-[#6B5B7B] dark:text-[#BBAAD0] truncate">{hit.subtitle}</div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
