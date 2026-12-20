import React, { useState } from 'react';
import {
  AlertTriangle,
  BellOff,
  Calendar,
  Check,
  Clock,
  Edit3,
  FileUp,
  HelpCircle,
  Image as ImageIcon,
  Plus,
  Trash2,
} from 'lucide-react';
import { formatISTDate, formatISTDateTime, formatISTTime12 } from '../core/dateParser';
import { parseTimetableText, type ParsedTimetableRow } from '../core/examEngine';
import { extractPdfTextFromBuffer, runOnDemandImageOcr } from '../services/pdfTools';
import { AcademicSubModules } from './AcademicSubModules';
import type {
  AcademicsWorkspaceData,
  ExamRecord,
  MistakeLogEntry,
  NoteRecord,
  ReminderRecord,
} from '../core/types';

interface ExamsAndTimetableViewProps {
  exams: ExamRecord[];
  reminders: ReminderRecord[];
  notes: NoteRecord[];
  academics: AcademicsWorkspaceData;
  mistakes: MistakeLogEntry[];
  nowISO: string;
  onAddParsedExams: (rows: ParsedTimetableRow[], sourceLabel: string, sourceType: ExamRecord['sourceType']) => void;
  onRescheduleExam: (examId: string, newDateISO: string, newTime?: string) => void;
  onResolveConflict: (examId: string, dateISO: string, startTime?: string) => void;
  onToggleExamReminders: (examId: string) => void;
  onDeleteExam: (examId: string) => void;
  onOpenNote: (note: NoteRecord) => void;
  onUpdateAcademics: (next: AcademicsWorkspaceData) => void;
  onAddMistake: (entry: MistakeLogEntry) => void;
  onDeleteMistake: (id: string) => void;
}

export const ExamsAndTimetableView: React.FC<ExamsAndTimetableViewProps> = ({
  exams,
  reminders,
  notes,
  academics,
  mistakes,
  nowISO,
  onAddParsedExams,
  onRescheduleExam,
  onResolveConflict,
  onToggleExamReminders,
  onDeleteExam,
  onOpenNote,
  onUpdateAcademics,
  onAddMistake,
  onDeleteMistake,
}) => {
  const [subView, setSubView] = useState<'timetable' | 'ssc' | 'bca' | 'mistakes'>('timetable');
  const [rawPaste, setRawPaste] = useState('');
  const [courseDefault, setCourseDefault] = useState('BCA');
  const [semesterDefault, setSemesterDefault] = useState('Sem 5');
  const [reviewRows, setReviewRows] = useState<ParsedTimetableRow[]>([]);
  const [sourceLabel, setSourceLabel] = useState('Pasted Timetable');
  const [sourceType, setSourceType] = useState<ExamRecord['sourceType']>('timetable');
  const [extractNotice, setExtractNotice] = useState<string | null>(null);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [openProvenanceId, setOpenProvenanceId] = useState<string | null>(null);

  const handleParsePaste = () => {
    setExtractNotice(null);
    const parsed = parseTimetableText(rawPaste, nowISO, {
      course: courseDefault,
      semester: semesterDefault,
    });
    if (parsed.length === 0) {
      setExtractNotice('No clear dates found in that text. Add a blank manual row below or include a date like "18 Dec 2026 10:00 AM".');
      return;
    }
    setSourceLabel('Pasted Timetable');
    setSourceType('timetable');
    setReviewRows(parsed);
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setExtractNotice('PDF exceeds 15 MB browser safety limit.');
      e.target.value = '';
      return;
    }
    setExtractNotice('Extracting text from PDF in browser…');
    try {
      const buf = await file.arrayBuffer();
      const { text, pageCount } = await extractPdfTextFromBuffer(buf, 12);
      if (!text.trim()) {
        setExtractNotice(`Read ${pageCount} page(s) from ${file.name}, but it appears to be a scanned image PDF with no embedded text layer. Add a manual row below.`);
        e.target.value = '';
        return;
      }
      const parsed = parseTimetableText(text, nowISO, {
        course: courseDefault,
        semester: semesterDefault,
      });
      setSourceLabel(`PDF: ${file.name}`);
      setSourceType('pdf');
      if (parsed.length === 0) {
        setExtractNotice(
          `Read ${pageCount} page(s) from ${file.name}, but no automatic date rows matched. Add a manual row below to review and save.`
        );
      } else {
        setExtractNotice(`Extracted ${parsed.length} row(s) from ${file.name} (${pageCount} pages). Review times/dates before saving.`);
        setReviewRows(parsed);
      }
    } catch (err) {
      setExtractNotice(err instanceof Error ? err.message : 'PDF extraction failed. Enter the row manually.');
    }
    e.target.value = '';
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtractNotice('Checking on-device OCR for screenshot…');
    const ocr = await runOnDemandImageOcr(file);
    setSourceLabel(`Image: ${file.name}`);
    setSourceType('image');
    if (ocr.text) {
      const parsed = parseTimetableText(ocr.text, nowISO, {
        course: courseDefault,
        semester: semesterDefault,
      });
      if (parsed.length > 0) {
        setReviewRows(parsed);
        setExtractNotice(`Read ${parsed.length} row(s) via ${ocr.engine}. Review carefully before saving.`);
        e.target.value = '';
        return;
      }
    }
    setExtractNotice(`${ocr.engine}. Added a blank review row so you can enter the exam date and time accurately.`);
    setReviewRows([
      {
        subject: '',
        course: courseDefault,
        semester: semesterDefault,
        kind: 'exam',
        dateISO: nowISO.slice(0, 10),
        isDateOnly: true,
        ambiguous: false,
        excerpt: `Manual entry from ${file.name}`,
      },
    ]);
    e.target.value = '';
  };

  const handleConfirmRows = () => {
    const valid = reviewRows.filter((r) => r.subject.trim() && r.dateISO);
    if (valid.length === 0) return;
    onAddParsedExams(valid, sourceLabel, sourceType);
    setReviewRows([]);
    setRawPaste('');
    setExtractNotice(`Saved ${valid.length} exam/notice record(s) and updated spaced reminders.`);
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation for Academics, SSC CHSL 140+, BCA, Mistake Log */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'timetable' as const, label: `Exams & Timetable (${exams.length})` },
          { id: 'ssc' as const, label: 'SSC CHSL (140+)' },
          { id: 'bca' as const, label: 'BCA Attendance & Labs' },
          { id: 'mistakes' as const, label: `Mistake Notebook (${mistakes.length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSubView(item.id)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs sm:text-sm font-medium transition-colors ${
              subView === item.id
                ? 'bg-[var(--na-wine)] text-white'
                : 'border border-[var(--na-border)] bg-[var(--na-surface)] hover:bg-[var(--na-surface-muted)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {subView !== 'timetable' ? (
        <AcademicSubModules
          mode={subView}
          academics={academics}
          mistakes={mistakes}
          onUpdateAcademics={onUpdateAcademics}
          onAddMistake={onAddMistake}
          onDeleteMistake={onDeleteMistake}
        />
      ) : (
        <div className="space-y-6">
          <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold">Import Timetable or Exam Notice</h2>
                <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
                  Supports multi-subject text, PDF timetables, screenshots, and Hinglish/IST dates. Date-only entries stay date-only until you set a time.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="text"
                  value={courseDefault}
                  onChange={(e) => setCourseDefault(e.target.value)}
                  aria-label="Course"
                  placeholder="Course (e.g. BCA)"
                  className="w-24 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
                />
                <input
                  type="text"
                  value={semesterDefault}
                  onChange={(e) => setSemesterDefault(e.target.value)}
                  aria-label="Semester"
                  placeholder="Semester"
                  className="w-24 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
                />
              </div>
            </div>

            <textarea
              value={rawPaste}
              onChange={(e) => setRawPaste(e.target.value)}
              rows={3}
              placeholder="Paste timetable lines here, e.g.:&#10;15 Dec 2026 10:00 AM Software Engineering Hall B-204&#10;18 Dec 2026 Operating Systems"
              aria-label="Paste timetable or exam notice text"
              className="w-full rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3 text-sm"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleParsePaste}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>Parse text rows</span>
              </button>

              <label className="min-h-[44px] px-3.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                <FileUp className="w-4 h-4" />
                <span>Upload Timetable PDF</span>
                <input type="file" accept="application/pdf" onChange={handlePdfUpload} className="sr-only" />
              </label>

              <label className="min-h-[44px] px-3.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] text-sm font-medium inline-flex items-center gap-2 cursor-pointer">
                <ImageIcon className="w-4 h-4" />
                <span>Upload Screenshot</span>
                <input type="file" accept="image/*" onChange={handleImageUpload} className="sr-only" />
              </label>
            </div>

            {extractNotice && (
              <p className="text-xs text-[#524361] dark:text-[#D5C9E4] bg-[var(--na-surface-muted)] rounded-xl px-3 py-2">
                {extractNotice}
              </p>
            )}

            {reviewRows.length > 0 && (
              <div className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-4 space-y-3">
                <div className="text-sm font-semibold">Review Extracted Rows Before Saving</div>
                <div className="space-y-2.5">
                  {reviewRows.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs border-b border-[var(--na-border)] pb-2.5">
                      <input
                        type="text"
                        value={row.subject}
                        placeholder="Subject name"
                        onChange={(e) => {
                          const next = [...reviewRows];
                          next[idx] = { ...row, subject: e.target.value };
                          setReviewRows(next);
                        }}
                        className="sm:col-span-4 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-2.5"
                      />
                      <input
                        type="date"
                        value={row.dateISO}
                        onChange={(e) => {
                          const next = [...reviewRows];
                          next[idx] = { ...row, dateISO: e.target.value };
                          setReviewRows(next);
                        }}
                        className="sm:col-span-3 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-2.5 tabular-nums"
                      />
                      <input
                        type="time"
                        value={row.startTime || ''}
                        aria-label="Exam start time (optional)"
                        onChange={(e) => {
                          const val = e.target.value;
                          const next = [...reviewRows];
                          next[idx] = { ...row, startTime: val || undefined, isDateOnly: !val };
                          setReviewRows(next);
                        }}
                        className="sm:col-span-2 min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-2.5 tabular-nums"
                      />
                      <div className="sm:col-span-3 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#6B5B7B] dark:text-[#BBAAD0]">
                          {row.isDateOnly ? 'Date-only (ask time)' : formatISTTime12(row.startTime)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setReviewRows((prev) => prev.filter((_, i) => i !== idx))}
                          className="min-h-[34px] px-2 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmRows}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium inline-flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>Confirm & Save Exams</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewRows([])}
                    className="min-h-[44px] px-3.5 rounded-xl border border-[var(--na-border)] text-sm"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold">Confirmed & Tracked Exams ({exams.length})</h2>
            {exams.length === 0 ? (
              <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-6 text-sm text-[#6B5B7B] dark:text-[#BBAAD0]">
                No exams saved yet. Paste a timetable, upload a PDF, or tell Nightangle in chat (e.g. “My Software Engineering exam is on Tuesday at 10 AM”).
              </div>
            ) : (
              exams.map((exam) => {
                const examReminders = reminders.filter((r) => r.examId === exam.id && r.status !== 'cancelled');
                const linkedNotes = notes.filter((n) => exam.linkedNoteIds.includes(n.id) || n.subject.toLowerCase() === exam.subject.toLowerCase());
                const isEditing = editingExamId === exam.id;

                return (
                  <div
                    key={exam.id}
                    className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
                          <span>{exam.course} · {exam.semester}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{exam.kind.replace('_', ' ')}</span>
                          <span aria-hidden="true">·</span>
                          <span className={exam.confirmationState === 'contested' ? 'text-amber-600 font-semibold' : 'text-emerald-700 dark:text-emerald-400 font-medium'}>
                            {exam.confirmationState}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-semibold mt-0.5">{exam.subject}</h3>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-sm tabular-nums">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-4 h-4 text-[var(--na-wine)]" />
                            {formatISTDate(exam.dateISO)}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-4 h-4 text-[var(--na-violet)]" />
                            {exam.isDateOnly ? 'Time not set (date-only)' : `${formatISTTime12(exam.startTime)} IST`}
                          </span>
                          {exam.location && <span>{exam.location}</span>}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setOpenProvenanceId((p) => (p === exam.id ? null : exam.id))}
                          className="min-h-[40px] px-3 rounded-xl border border-[var(--na-border)] text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          <span>How do you know?</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingExamId(isEditing ? null : exam.id);
                            setEditDate(exam.dateISO);
                            setEditTime(exam.startTime || '');
                          }}
                          className="min-h-[40px] px-3 rounded-xl border border-[var(--na-border)] text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Reschedule / Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleExamReminders(exam.id)}
                          className="min-h-[40px] px-3 rounded-xl border border-[var(--na-border)] text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <BellOff className="w-3.5 h-3.5" />
                          <span>{exam.remindersEnabled ? 'Mute reminders' : 'Enable reminders'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteExam(exam.id)}
                          aria-label={`Delete ${exam.subject}`}
                          className="min-h-[40px] px-2.5 rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {exam.confirmationState === 'contested' && exam.conflicts && (
                      <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3 text-xs space-y-2">
                        <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                          <AlertTriangle className="w-4 h-4" />
                          <span>Conflicting sources detected — pick the official date to resume reminders:</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {exam.conflicts.map((c, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => onResolveConflict(exam.id, c.dateISO, c.startTime)}
                              className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-black/30 border border-amber-400 font-medium"
                            >
                              Use {formatISTDate(c.dateISO)} ({c.sourceLabel})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {isEditing && (
                      <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3 flex flex-wrap items-center gap-2 text-xs">
                        <input
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-2.5"
                        />
                        <input
                          type="time"
                          value={editTime}
                          onChange={(e) => setEditTime(e.target.value)}
                          className="min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] px-2.5"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onRescheduleExam(exam.id, editDate, editTime || undefined);
                            setEditingExamId(null);
                          }}
                          className="min-h-[38px] px-3.5 rounded-xl bg-[var(--na-wine)] text-white font-medium"
                        >
                          Save & Cancel Obsolete Reminders
                        </button>
                      </div>
                    )}

                    {openProvenanceId === exam.id && (
                      <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3 text-xs space-y-1">
                        <div>Source: {exam.sourceLabel} (<span className="font-mono">{exam.sourceId}</span>)</div>
                        <div>Excerpt: “{exam.excerpt}”</div>
                        <div className="tabular-nums">Last verified: {formatISTDateTime(exam.lastVerifiedAtISO)} · Revision {exam.revision}</div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>Linked PDFs:</span>
                        {linkedNotes.length === 0 ? (
                          <span>None linked yet</span>
                        ) : (
                          linkedNotes.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => onOpenNote(n)}
                              className="underline text-[var(--na-wine)] font-medium"
                            >
                              {n.fileName}
                            </button>
                          ))
                        )}
                      </div>
                      <span className="tabular-nums">
                        Active spaced reminders: {examReminders.length}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
