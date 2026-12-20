import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderOpen,
  Pin,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { matchNotesForSubject } from '../core/notesMatcher';
import { extractPdfTextFromBuffer, generateStudyNotePdfBlob } from '../services/pdfTools';
import { listDriveFoldersAndPdfs, uploadPdfToDrive, verifyDriveFileAccess } from '../services/workspace';
import { getAccessToken } from '../services/auth';
import type { ExamRecord, NoteCategory, NoteRecord } from '../core/types';

interface NotesLibraryViewProps {
  notes: NoteRecord[];
  exams: ExamRecord[];
  onAddNote: (note: NoteRecord, linkToExamId?: string) => void;
  onUpdateNote: (note: NoteRecord) => void;
  onDeleteNote?: (noteId: string) => void;
  onOpenNoteModal: (note: NoteRecord) => void;
  onGenerateQuizFromNote: (note: NoteRecord) => void;
}

export const NotesLibraryView: React.FC<NotesLibraryViewProps> = ({
  notes,
  exams,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onOpenNoteModal,
  onGenerateQuizFromNote,
}) => {
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newCategory, setNewCategory] = useState<NoteCategory>('important_topics');
  const [newBody, setNewBody] = useState('');
  const [linkExamId, setLinkExamId] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [driveFiles, setDriveFiles] = useState<Array<{ id: string; name: string; webViewLink?: string; isFolder: boolean }>>([]);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editCategory, setEditCategory] = useState<NoteCategory>('important_topics');

  const displayedNotes = useMemo(() => {
    if (!query.trim()) {
      return [...notes].sort((a, b) => {
        const rank = (c: NoteCategory) => (c === 'pinned' ? 3 : c === 'important_topics' ? 2 : 1);
        return rank(b.category) - rank(a.category);
      });
    }
    return matchNotesForSubject(notes, query).map((m) => m.note);
  }, [notes, query]);

  const handleUploadLocalPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setStatusMsg('Only valid PDF files are accepted here.');
      e.target.value = '';
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setStatusMsg('PDF exceeds 15 MB browser limit. Split large textbooks or link directly from Google Drive.');
      e.target.value = '';
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const { text, pageCount } = await extractPdfTextFromBuffer(buf, 15);
      const blobUrl = URL.createObjectURL(file);
      const now = new Date().toISOString();
      const subjectGuess = file.name.replace(/\.pdf$/i, '').replace(/notes|important|topics|detailed/gi, '').trim() || 'General';
      const note: NoteRecord = {
        id: `note_${Date.now()}`,
        title: file.name.replace(/\.pdf$/i, ''),
        subject: subjectGuess,
        aliases: [],
        category: /important/i.test(file.name) ? 'important_topics' : 'detailed_notes',
        fileName: file.name,
        mimeType: 'application/pdf',
        localBlobUrl: blobUrl,
        verifiedStatus: 'verified',
        pageRange: `1-${pageCount} pp.`,
        extractedText: text,
        lastVerifiedAtISO: now,
        updatedAtISO: now,
      };
      onAddNote(note);
      setStatusMsg(
        text.trim()
          ? `Imported ${file.name} (${pageCount} pages) with extracted study text.`
          : `Imported ${file.name} (${pageCount} pages). No embedded text layer detected (scanned image PDF) — viewer works, and you can paste key points if you want quiz/flashcards.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not read PDF file.');
    }
    e.target.value = '';
  };

  const handleBrowseDrive = async () => {
    if (!getAccessToken()) {
      setStatusMsg('Sign in with Google Workspace to browse your private Drive folders.');
      return;
    }
    try {
      const items = await listDriveFoldersAndPdfs();
      setDriveFiles(items);
      setStatusMsg(`Found ${items.length} file(s)/folder(s) in your Drive.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to list Drive files.');
    }
  };

  const handleVerifyOrLocate = async (note: NoteRecord) => {
    if (!note.fileId || !getAccessToken()) {
      setStatusMsg(`File "${note.fileName}" is local/sandbox or Drive is disconnected. Upload a local PDF or sign in to Drive to relocate.`);
      return;
    }
    const res = await verifyDriveFileAccess(note.fileId);
    if (res.accessible) {
      onUpdateNote({
        ...note,
        verifiedStatus: 'verified',
        driveUrl: res.webViewLink || note.driveUrl,
        lastVerifiedAtISO: new Date().toISOString(),
      });
      setStatusMsg(`Verified access to ${res.name || note.fileName}.`);
    } else {
      onUpdateNote({ ...note, verifiedStatus: 'missing' });
      setStatusMsg(`Access expired or file moved for ${note.fileName}. Use Locate file or upload a fresh copy.`);
    }
  };

  const handleCreateAndExportPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newSubject.trim() || !newBody.trim()) return;
    const fileName = `${newTitle.trim().replace(/\s+/g, ' ')}.pdf`;
    const blob = await generateStudyNotePdfBlob({
      title: newTitle.trim(),
      subject: newSubject.trim(),
      bodyText: newBody.trim(),
    });
    const localBlobUrl = URL.createObjectURL(blob);
    let fileId: string | undefined;
    let driveUrl: string | undefined;

    if (getAccessToken()) {
      try {
        const uploaded = await uploadPdfToDrive({ fileName, pdfBlob: blob });
        fileId = uploaded.id;
        driveUrl = uploaded.webViewLink;
        setStatusMsg(`Exported real PDF "${uploaded.name}" to your Google Drive and linked it.`);
      } catch (err) {
        setStatusMsg(err instanceof Error ? `${err.message} — saved locally for download.` : 'Saved local PDF.');
      }
    } else {
      const a = document.createElement('a');
      a.href = localBlobUrl;
      a.download = fileName;
      a.click();
      setStatusMsg(`Generated and downloaded real PDF "${fileName}".`);
    }

    const now = new Date().toISOString();
    onAddNote(
      {
        id: `note_${Date.now()}`,
        title: newTitle.trim(),
        subject: newSubject.trim(),
        aliases: [],
        category: newCategory,
        fileId,
        fileName,
        mimeType: 'application/pdf',
        driveUrl,
        localBlobUrl,
        verifiedStatus: 'verified',
        extractedText: newBody.trim(),
        lastVerifiedAtISO: now,
        updatedAtISO: now,
      },
      linkExamId || undefined
    );

    setCreating(false);
    setNewTitle('');
    setNewSubject('');
    setNewBody('');
    setLinkExamId('');
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Notes, Flashcards & PDF Library</h2>
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
              Ranks Pinned → Important Topics → Detailed Notes. Open any note for Quiz, Flashcards, Revision Sheet, and grounded Q&A.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="min-h-[44px] px-3.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Add PDF</span>
              <input type="file" accept="application/pdf" onChange={handleUploadLocalPdf} className="sr-only" />
            </label>
            <button
              type="button"
              onClick={handleBrowseDrive}
              className="min-h-[44px] px-3.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] text-sm font-medium inline-flex items-center gap-2"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Browse Drive</span>
            </button>
            <button
              type="button"
              onClick={() => setCreating((c) => !c)}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium inline-flex items-center gap-2"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>New PDF Note</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6B5B7B]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes by subject, alias (e.g. SE, OS), or topic…"
            aria-label="Search notes library"
            className="w-full min-h-[44px] pl-10 pr-4 rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] text-sm"
          />
        </div>

        {statusMsg && (
          <p className="text-xs bg-[var(--na-surface-muted)] rounded-xl px-3 py-2 text-[#423452] dark:text-[#D5C9E4]">
            {statusMsg}
          </p>
        )}

        {driveFiles.length > 0 && (
          <div className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3 space-y-2 text-xs">
            <div className="font-semibold">Your Google Drive Files (click to link):</div>
            <div className="max-h-40 overflow-y-auto space-y-1">
              {driveFiles.map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-2 py-1 border-b border-[var(--na-border)] last:border-0">
                  <span className="truncate">{f.isFolder ? '📁 ' : '📄 '}{f.name}</span>
                  {!f.isFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        const now = new Date().toISOString();
                        onAddNote({
                          id: `drive_${f.id}`,
                          title: f.name.replace(/\.pdf$/i, ''),
                          subject: f.name.split(' ')[0] || 'Study',
                          aliases: [],
                          category: /important/i.test(f.name) ? 'important_topics' : 'detailed_notes',
                          fileId: f.id,
                          fileName: f.name,
                          mimeType: 'application/pdf',
                          driveUrl: f.webViewLink,
                          verifiedStatus: 'verified',
                          extractedText: '',
                          lastVerifiedAtISO: now,
                          updatedAtISO: now,
                        });
                        setStatusMsg(`Linked "${f.name}" from Drive.`);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--na-wine)] text-white font-medium shrink-0"
                    >
                      Link Note
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {creating && (
          <form onSubmit={handleCreateAndExportPdf} className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-4 space-y-3">
            <div className="font-semibold text-sm">Create Note → Export Real PDF → Save & Link to Exam</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Note title (e.g. DBMS Quick Revision)"
                className="min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-3"
              />
              <input
                type="text"
                required
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="Subject (e.g. DBMS)"
                className="min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-3"
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as NoteCategory)}
                className="min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-3"
              >
                <option value="pinned">Pinned</option>
                <option value="important_topics">Important Topics</option>
                <option value="detailed_notes">Detailed Notes</option>
                <option value="summary">Summary</option>
              </select>
            </div>
            <textarea
              required
              rows={4}
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              placeholder="Write your revision summary, formulas, or Term: Definition pairs for auto-flashcards…"
              className="w-full rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] p-3 text-sm"
            />
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={linkExamId}
                onChange={(e) => setLinkExamId(e.target.value)}
                className="min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-3 text-sm"
              >
                <option value="">Optional: link to an exam…</option>
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.subject} ({ex.dateISO})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium"
              >
                Export PDF & Save
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {displayedNotes.map((note) => {
          const isEditing = editingNoteId === note.id;
          return (
            <div key={note.id} className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-4 flex flex-col justify-between gap-3">
              {isEditing ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onUpdateNote({
                      ...note,
                      title: editTitle.trim() || note.title,
                      subject: editSubject.trim() || note.subject,
                      category: editCategory,
                      updatedAtISO: new Date().toISOString(),
                    });
                    setEditingNoteId(null);
                  }}
                  className="space-y-2 text-xs"
                >
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="Title"
                    className="w-full min-h-[36px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={editSubject}
                      onChange={(e) => setEditSubject(e.target.value)}
                      placeholder="Subject"
                      className="min-h-[36px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
                    />
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value as NoteCategory)}
                      className="min-h-[36px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
                    >
                      <option value="pinned">Pinned</option>
                      <option value="important_topics">Important Topics</option>
                      <option value="detailed_notes">Detailed Notes</option>
                      <option value="summary">Summary</option>
                      <option value="practice">Practice</option>
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" className="min-h-[34px] px-3 rounded-lg bg-[var(--na-wine)] text-white font-medium inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                    <button type="button" onClick={() => setEditingNoteId(null)} className="min-h-[34px] px-3 rounded-lg border border-[var(--na-border)]">
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
                    <span>{note.subject} · {note.category.replace('_', ' ')}</span>
                    <span className={note.verifiedStatus === 'verified' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600'}>
                      {note.verifiedStatus === 'verified' ? 'Verified' : 'Locate needed'}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-semibold mt-1 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[var(--na-wine)] shrink-0" />
                    <span className="truncate">{note.fileName}</span>
                  </h3>
                  {(note.verifiedSection || note.pageRange) && (
                    <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] mt-1">
                      {[note.verifiedSection, note.pageRange].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenNoteModal(note)}
                  className="min-h-[38px] px-3 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => onGenerateQuizFromNote(note)}
                  className="min-h-[38px] px-3 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--na-violet)]" />
                  <span>Quiz / Flashcards</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNote({
                      ...note,
                      category: note.category === 'pinned' ? 'important_topics' : 'pinned',
                    })
                  }
                  className="min-h-[38px] px-2.5 rounded-xl border border-[var(--na-border)] text-xs inline-flex items-center gap-1"
                >
                  <Pin className="w-3.5 h-3.5" />
                  <span>{note.category === 'pinned' ? 'Unpin' : 'Pin'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingNoteId(note.id);
                    setEditTitle(note.title);
                    setEditSubject(note.subject);
                    setEditCategory(note.category);
                  }}
                  aria-label={`Edit ${note.fileName}`}
                  className="min-h-[38px] px-2.5 rounded-xl border border-[var(--na-border)] text-xs inline-flex items-center gap-1"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleVerifyOrLocate(note)}
                  className="min-h-[38px] px-2.5 rounded-xl border border-[var(--na-border)] text-xs inline-flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{note.verifiedStatus === 'missing' ? 'Locate' : 'Verify'}</span>
                </button>
                {onDeleteNote && (
                  <button
                    type="button"
                    onClick={() => onDeleteNote(note.id)}
                    aria-label={`Delete note ${note.fileName}`}
                    className="min-h-[38px] px-2.5 rounded-xl border border-[var(--na-border)] text-rose-600 text-xs inline-flex items-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
