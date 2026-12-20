import type { NoteRecord } from './types';

export interface RankedNoteMatch {
  note: NoteRecord;
  score: number;
  reason: string;
}

const KNOWN_ALIASES: Record<string, string[]> = {
  'software engineering': ['se', 'soft eng', 'swe'],
  'operating systems': ['os', 'op sys'],
  'database management systems': ['dbms', 'database'],
  'data structures': ['ds', 'dsa'],
  'computer networks': ['cn', 'networks'],
};

function tokenize(str: string): string[] {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function matchNotesForSubject(
  notes: NoteRecord[],
  queryOrSubject: string,
  context: { course?: string; semester?: string; unit?: string } = {}
): RankedNoteMatch[] {
  const qLower = queryOrSubject.trim().toLowerCase();
  const qTokens = tokenize(qLower);

  const results: RankedNoteMatch[] = [];

  for (const note of notes) {
    const subjLower = note.subject.toLowerCase();
    const titleLower = `${note.title} ${note.fileName}`.toLowerCase();
    const textLower = note.extractedText.toLowerCase();

    let score = 0;
    const reasons: string[] = [];

    // Context-aware alias check: "SE" matches "Software Engineering" only if note's subject or aliases match
    const knownAliasesForNote = KNOWN_ALIASES[subjLower] || [];
    const allNoteAliases = new Set([
      subjLower,
      ...note.aliases.map((a) => a.toLowerCase()),
      ...knownAliasesForNote,
    ]);

    const exactSubjectHit =
      subjLower === qLower ||
      allNoteAliases.has(qLower) ||
      (qTokens.length === 1 && allNoteAliases.has(qTokens[0]));

    if (exactSubjectHit) {
      score += 100;
      reasons.push(`Exact subject match (${note.subject})`);
    } else {
      // Partial token overlap must NOT match unrelated subjects (e.g. SE must not match OS Notes)
      const subjTokens = new Set(tokenize(`${note.subject} ${note.aliases.join(' ')}`));
      let overlap = 0;
      for (const t of qTokens) {
        if (t.length >= 2 && subjTokens.has(t)) overlap++;
      }
      if (overlap > 0) {
        score += overlap * 35;
        reasons.push('Subject keyword match');
      } else if (titleLower.includes(qLower) && qLower.length >= 3) {
        score += 40;
        reasons.push('Filename match');
      } else if (textLower.includes(qLower) && qLower.length >= 4) {
        score += 20;
        reasons.push('Document text match');
      }
    }

    if (score === 0) continue;

    // Category ranking: pinned > important_topics > detailed_notes > summary > practice
    if (note.category === 'pinned') {
      score += 60;
      reasons.push('Pinned note');
    } else if (note.category === 'important_topics') {
      score += 45;
      reasons.push('Important topics');
    } else if (note.category === 'detailed_notes') {
      score += 20;
      reasons.push('Detailed notes');
    } else if (note.category === 'summary') {
      score += 15;
    }

    if (context.semester && note.semester && note.semester.toLowerCase() === context.semester.toLowerCase()) {
      score += 12;
    }
    if (context.course && note.course && note.course.toLowerCase() === context.course.toLowerCase()) {
      score += 10;
    }
    if (context.unit && note.unit && note.unit.toLowerCase() === context.unit.toLowerCase()) {
      score += 15;
    }

    // Verified file access gets slight priority over missing files, though missing files still surface with Locate file
    if (note.verifiedStatus === 'verified') score += 5;

    results.push({
      note,
      score,
      reason: reasons.join(' · '),
    });
  }

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.note.updatedAtISO.localeCompare(a.note.updatedAtISO);
  });
}

export interface GroundedQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  sourceCitation: string;
}

export function buildGroundedQuizFromNote(note: NoteRecord): {
  questions: GroundedQuizQuestion[];
  uncoveredNotice: string;
} {
  const lines = note.extractedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 15);

  const citation = `${note.fileName}${note.verifiedSection ? ` (${note.verifiedSection})` : ''}${note.pageRange ? `, ${note.pageRange}` : ''}`;

  if (lines.length === 0) {
    return {
      questions: [],
      uncoveredNotice: `No extracted text found inside ${note.fileName}. Open or re-verify the PDF first—Nightangle will not invent syllabus questions.`,
    };
  }

  const placeCorrectOption = (
    correctOption: string,
    distractors: string[],
    questionIndex: number
  ): { options: string[]; correctIndex: number } => {
    const slot = (questionIndex * 3 + 1) % 4;
    const options = [...distractors];
    options.splice(slot, 0, correctOption);
    return { options, correctIndex: slot };
  };

  const questions: GroundedQuizQuestion[] = [];
  for (let i = 0; i < Math.min(3, lines.length); i++) {
    const fact = lines[i];
    const colonParts = fact.split(':');
    if (colonParts.length >= 2 && colonParts[0].length < 48) {
      const term = colonParts[0].replace(/^[-*•\d.]+\s*/, '').trim();
      const definition = colonParts.slice(1).join(':').trim();
      const arranged = placeCorrectOption(
        definition,
        [
          'A hardware interrupt mechanism unrelated to this unit',
          'A deprecated 1970s batch scheduling register',
          'Not covered in this note section',
        ],
        i
      );
      questions.push({
        id: `q_${note.id}_${i}`,
        question: `According to ${note.fileName}, what best describes "${term}"?`,
        options: arranged.options,
        correctIndex: arranged.correctIndex,
        explanation: `Source excerpt: "${fact}"`,
        sourceCitation: citation,
      });
    } else {
      const arranged = placeCorrectOption(
        fact,
        [
          'None of the syllabus concepts apply to practical viva questions',
          'Unverified external claim not present in your notes',
          'Skip this topic as officially removed',
        ],
        i
      );
      questions.push({
        id: `q_${note.id}_${i}`,
        question: `Which statement appears in your verified ${note.subject} material (${citation})?`,
        options: arranged.options,
        correctIndex: arranged.correctIndex,
        explanation: `Verified directly from ${citation}.`,
        sourceCitation: citation,
      });
    }
  }

  return {
    questions,
    uncoveredNotice: `Questions are drawn only from the ${lines.length} verified line(s) extracted from ${note.fileName}. Any other chapters remain uncovered until linked.`,
  };
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  citation: string;
}

export function buildFlashcardsFromNote(note: NoteRecord): FlashcardItem[] {
  const citation = `${note.fileName}${note.verifiedSection ? ` (${note.verifiedSection})` : ''}`;
  const lines = note.extractedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 10);

  if (lines.length === 0) return [];

  const cards: FlashcardItem[] = [];
  for (let i = 0; i < Math.min(8, lines.length); i++) {
    const raw = lines[i].replace(/^[-*•\d.]+\s*/, '').trim();
    const colonIdx = raw.indexOf(':');
    if (colonIdx > 2 && colonIdx < 52) {
      cards.push({
        id: `fc_${note.id}_${i}`,
        front: raw.slice(0, colonIdx).trim(),
        back: raw.slice(colonIdx + 1).trim(),
        citation,
      });
    } else {
      const dashParts = raw.split(/\s+[-–—]\s+/);
      if (dashParts.length >= 2 && dashParts[0].length < 52) {
        cards.push({
          id: `fc_${note.id}_${i}`,
          front: dashParts[0].trim(),
          back: dashParts.slice(1).join(' — ').trim(),
          citation,
        });
      } else {
        cards.push({
          id: `fc_${note.id}_${i}`,
          front: `${note.subject} Key Point #${i + 1}`,
          back: raw,
          citation,
        });
      }
    }
  }
  return cards;
}

export interface RevisionSheetSummary {
  title: string;
  subject: string;
  citation: string;
  keyPoints: string[];
  emptyReason?: string;
}

export function buildRevisionSheetFromNote(note: NoteRecord): RevisionSheetSummary {
  const citation = `${note.fileName}${note.verifiedSection ? ` (${note.verifiedSection})` : ''}${note.pageRange ? `, ${note.pageRange}` : ''}`;
  const lines = note.extractedText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•\d.]+\s*/, '').trim())
    .filter((l) => l.length > 8);

  if (lines.length === 0) {
    return {
      title: note.title,
      subject: note.subject,
      citation,
      keyPoints: [],
      emptyReason: `No extractable text stored for "${note.fileName}". If it is a scanned image PDF, OCR/manual summary paste is required before Nightangle can build a grounded revision sheet.`,
    };
  }

  return {
    title: note.title,
    subject: note.subject,
    citation,
    keyPoints: lines.slice(0, 14),
  };
}

export function answerQuestionFromNote(note: NoteRecord, question: string): {
  matchedLines: string[];
  citation: string;
  covered: boolean;
} {
  const citation = `${note.fileName}${note.verifiedSection ? ` (${note.verifiedSection})` : ''}`;
  const tokens = tokenize(question).filter((t) => t.length >= 3);
  const lines = note.extractedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 8);

  if (lines.length === 0 || tokens.length === 0) {
    return { matchedLines: [], citation, covered: false };
  }

  const scored = lines
    .map((line) => {
      const lower = line.toLowerCase();
      let hits = 0;
      for (const tok of tokens) {
        if (lower.includes(tok)) hits++;
      }
      return { line, hits };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 4)
    .map((x) => x.line);

  return {
    matchedLines: scored,
    citation,
    covered: scored.length > 0,
  };
}

