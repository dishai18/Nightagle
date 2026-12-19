import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, FileText, X, XCircle } from 'lucide-react';
import { buildGroundedQuizFromNote } from '../core/notesMatcher';
import { generateStudyNotePdfBlob } from '../services/pdfTools';
import type { MistakeLogEntry, NoteRecord } from '../core/types';

interface PdfViewerModalProps {
  note: NoteRecord | null;
  onClose: () => void;
}

export const PdfViewerModal: React.FC<PdfViewerModalProps> = ({ note, onClose }) => {
  if (!note) return null;

  const handleDownloadRealPdf = () => {
    const blob = generateStudyNotePdfBlob({
      title: note.title,
      subject: note.subject,
      course: note.course,
      semester: note.semester,
      bodyText: note.extractedText || `${note.fileName}\n${note.verifiedSection || ''}`,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = note.fileName.endsWith('.pdf') ? note.fileName : `${note.fileName}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`PDF Viewer: ${note.fileName}`}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 sm:p-6 shadow-xl max-h-[88vh] flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
              {note.subject} {note.verifiedSection ? `· ${note.verifiedSection}` : ''} {note.pageRange ? `· ${note.pageRange}` : ''}
            </div>
            <h2 className="font-display text-lg font-semibold flex items-center gap-2 mt-0.5">
              <FileText className="w-4 h-4 text-[var(--na-wine)]" />
              <span>{note.fileName}</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PDF viewer"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[var(--na-surface-muted)] inline-flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {note.localBlobUrl ? (
          <iframe
            src={note.localBlobUrl}
            title={note.fileName}
            className="w-full h-80 rounded-2xl border border-[var(--na-border)]"
          />
        ) : (
          <div className="flex-1 overflow-y-auto rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-4 text-sm whitespace-pre-wrap leading-relaxed">
            {note.extractedText || 'No extracted text available for this file yet.'}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {note.driveUrl && (
              <a
                href={note.driveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium inline-flex items-center gap-2"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Open original in Google Drive</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleDownloadRealPdf}
              className="min-h-[42px] px-4 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] text-sm font-medium inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Download PDF copy</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--na-border)] text-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

interface QuizModalProps {
  note: NoteRecord | null;
  onClose: () => void;
  onLogMistake: (entry: MistakeLogEntry) => void;
}

export const GroundedQuizModal: React.FC<QuizModalProps> = ({ note, onClose, onLogMistake }) => {
  const quiz = useMemo(() => (note ? buildGroundedQuizFromNote(note) : null), [note]);
  const [answers, setAnswers] = useState<Record<string, number>>({});

  if (!note || !quiz) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Self-Quiz: ${note.fileName}`}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-xl rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 sm:p-6 shadow-xl max-h-[88vh] flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold">Grounded 20-Minute Quiz · {note.subject}</h2>
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] mt-0.5">{quiz.uncoveredNotice}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quiz"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[var(--na-surface-muted)] inline-flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4">
          {quiz.questions.length === 0 ? (
            <p className="text-sm">{quiz.uncoveredNotice}</p>
          ) : (
            quiz.questions.map((q, qIdx) => {
              const picked = answers[q.id];
              return (
                <div key={q.id} className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-4 space-y-2.5 text-sm">
                  <div className="font-medium">
                    {qIdx + 1}. {q.question}
                  </div>
                  <div className="text-[11px] text-[#6B5B7B] dark:text-[#BBAAD0]">Citation: {q.sourceCitation}</div>
                  <div className="space-y-1.5">
                    {q.options.map((opt, optIdx) => {
                      const isPicked = picked === optIdx;
                      const isCorrect = optIdx === q.correctIndex;
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => {
                            setAnswers((prev) => ({ ...prev, [q.id]: optIdx }));
                            if (optIdx !== q.correctIndex) {
                              onLogMistake({
                                id: `err_${Date.now()}_${qIdx}`,
                                subject: note.subject,
                                topic: note.verifiedSection || note.title,
                                question: q.question,
                                userAnswer: opt,
                                correctAnswer: q.options[q.correctIndex],
                                noteReference: q.sourceCitation,
                                createdAtISO: new Date().toISOString(),
                              });
                            }
                          }}
                          className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                            isPicked
                              ? isCorrect
                                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
                                : 'border-rose-500 bg-rose-50 dark:bg-rose-950/30'
                              : 'border-[var(--na-border)] bg-[var(--na-surface)]'
                          }`}
                        >
                          <span>{opt}</span>
                          {isPicked && (isCorrect ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <XCircle className="w-4 h-4 text-rose-600 shrink-0" />)}
                        </button>
                      );
                    })}
                  </div>
                  {picked !== undefined && (
                    <div className="text-xs text-[#524361] dark:text-[#D5C9E4] pt-1">
                      {q.explanation}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
