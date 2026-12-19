const IST_OFFSET_MINUTES = 330; // +05:30

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS: Record<string, number> = {
  january: 0, jan: 0,
  february: 1, feb: 1,
  march: 2, mar: 2,
  april: 3, apr: 3,
  may: 4,
  june: 5, jun: 5,
  july: 6, jul: 6,
  august: 7, aug: 7,
  september: 8, sep: 8, sept: 8,
  october: 9, oct: 9,
  november: 10, nov: 10,
  december: 11, dec: 11,
};

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, ravivar: 0,
  monday: 1, mon: 1, somvar: 1,
  tuesday: 2, tue: 2, mangalvar: 2,
  wednesday: 3, wed: 3, budhvar: 3,
  thursday: 4, thu: 4, thurs: 4, guruvar: 4,
  friday: 5, fri: 5, shukravar: 5,
  saturday: 6, sat: 6, shanivar: 6,
};

export interface ParsedDateResult {
  dateISO: string; // YYYY-MM-DD in IST
  time24?: string; // HH:mm
  isDateOnly: boolean;
  ambiguous: boolean;
  ambiguityReason?: string;
  displayIST: string;
}

export function toISTParts(isoOrDate: string | Date): {
  year: number;
  month: number; // 0-11
  day: number;
  weekday: number; // 0-6
  hour: number;
  minute: number;
} {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  const shifted = new Date(d.getTime() + IST_OFFSET_MINUTES * 60_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

export function makeISTDateISO(year: number, month0: number, day: number): string {
  const m = String(month0 + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function istDateTimeToISO(dateISO: string, time24 = '09:00'): string {
  return `${dateISO}T${time24}:00+05:30`;
}

export function formatISTDate(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  if (!y || !m || !d) return dateISO;
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
}

export function formatISTTime12(time24?: string): string {
  if (!time24) return '';
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const m = Number(mStr || '0');
  if (Number.isNaN(h)) return time24;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatISTDateTime(isoOrDateISO: string, time24?: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDateISO)) {
    const base = formatISTDate(isoOrDateISO);
    return time24 ? `${base}, ${formatISTTime12(time24)} IST` : `${base} (time not set)`;
  }
  const p = toISTParts(isoOrDateISO);
  const dateStr = formatISTDate(makeISTDateISO(p.year, p.month, p.day));
  const t24 = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  return `${dateStr}, ${formatISTTime12(t24)} IST`;
}

function addDaysToDateISO(dateISO: string, deltaDays: number): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return makeISTDateISO(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
}

export function extractTime24FromText(text: string): {
  time24?: string;
  ambiguous: boolean;
  reason?: string;
} {
  const lower = text.toLowerCase();

  // Check Hinglish time-of-day qualifiers like "shaam 6 baje", "subah 10 baje", "raat 9:30 baje"
  const hinglishMatch = lower.match(
    /\b(subah|morning|dopahar|afternoon|shaam|evening|raat|night)\s+(?:ke\s+)?(\d{1,2})(?::(\d{2}))?\s*(?:baje)?\b/
  );
  if (hinglishMatch) {
    const periodWord = hinglishMatch[1];
    let hour = Number(hinglishMatch[2]);
    const minute = Number(hinglishMatch[3] || '0');
    if (hour >= 1 && hour <= 12 && minute < 60) {
      if (['shaam', 'evening', 'raat', 'night', 'dopahar', 'afternoon'].includes(periodWord)) {
        if (hour < 12 && !(periodWord === 'dopahar' && hour === 12)) {
          hour += 12;
        }
      } else if (['subah', 'morning'].includes(periodWord) && hour === 12) {
        hour = 0;
      }
      return {
        time24: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
        ambiguous: false,
      };
    }
  }

  // Standard 12-hour AM/PM
  const ampmMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)\b/);
  if (ampmMatch) {
    let hour = Number(ampmMatch[1]);
    const minute = Number(ampmMatch[2] || '0');
    const isPM = ampmMatch[3].startsWith('p');
    if (hour >= 1 && hour <= 12 && minute < 60) {
      if (isPM && hour < 12) hour += 12;
      if (!isPM && hour === 12) hour = 0;
      return {
        time24: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
        ambiguous: false,
      };
    }
  }

  // Explicit 24-hour HH:MM (e.g., 14:30)
  const h24Match = lower.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (h24Match) {
    const hour = Number(h24Match[1]);
    const minute = Number(h24Match[2]);
    const isAmbiguous = hour >= 1 && hour <= 11 && !/\b0\d:/.test(h24Match[0]);
    return {
      time24: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      ambiguous: isAmbiguous,
      reason: isAmbiguous ? `Is ${h24Match[0]} AM or PM?` : undefined,
    };
  }

  // Bare "6 baje" or "at 7" without AM/PM/subah/shaam -> ambiguous!
  const bareBaje = lower.match(/\b(\d{1,2})\s*baje\b/);
  if (bareBaje) {
    const hour = Number(bareBaje[1]);
    if (hour >= 1 && hour <= 12) {
      return {
        time24: `${String(hour).padStart(2, '0')}:00`,
        ambiguous: true,
        reason: `Is ${hour} baje in the morning (AM) or evening (PM)?`,
      };
    }
  }

  return { ambiguous: false };
}

export function parseNaturalDateIST(
  input: string,
  referenceNowISO: string
): ParsedDateResult | null {
  const text = input.trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  const ref = toISTParts(referenceNowISO);
  const todayISO = makeISTDateISO(ref.year, ref.month, ref.day);
  const timeInfo = extractTime24FromText(text);

  let dateISO: string | null = null;
  let ambiguous = timeInfo.ambiguous;
  let ambiguityReason = timeInfo.reason;

  // 1. Relative Hindi/Hinglish/English words
  if (/\b(today|aaj)\b/.test(lower)) {
    dateISO = todayISO;
  } else if (/\b(tomorrow|kal)\b/.test(lower)) {
    dateISO = addDaysToDateISO(todayISO, 1);
  } else if (/\b(parso|day after tomorrow)\b/.test(lower)) {
    dateISO = addDaysToDateISO(todayISO, 2);
  } else {
    // 2. "agle Monday" / "next Tuesday" / bare weekday
    const weekdayMatch = lower.match(
      /\b(?:(agle|next|coming|this)\s+)?(monday|mon|tuesday|tue|wednesday|wed|thursday|thu|thurs|friday|fri|saturday|sat|sunday|sun|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|ravivar)\b/
    );
    if (weekdayMatch) {
      const qualifier = weekdayMatch[1];
      const targetDay = WEEKDAYS[weekdayMatch[2]];
      let diff = (targetDay - ref.weekday + 7) % 7;
      if (diff === 0 || qualifier === 'agle' || qualifier === 'next') {
        if (diff === 0) diff = 7;
        else if (qualifier === 'agle' || qualifier === 'next') {
          // If today is Monday and user says "agle Monday", +7; if today is Wed and "next Mon", next occurrence
        }
      }
      dateISO = addDaysToDateISO(todayISO, diff);
      if (!qualifier) {
        ambiguous = true;
        ambiguityReason = ambiguityReason || `Confirm if you mean upcoming ${formatISTDate(dateISO)}.`;
      }
    }
  }

  // 3. Explicit DD MMM YYYY or DD MMM
  if (!dateISO) {
    const dmyMonthName = lower.match(
      /\b(\d{1,2})\s+(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)(?:\s+(\d{4}))?\b/
    );
    if (dmyMonthName) {
      const day = Number(dmyMonthName[1]);
      const month0 = FULL_MONTHS[dmyMonthName[2]];
      const explicitYear = dmyMonthName[3] ? Number(dmyMonthName[3]) : null;
      const year = explicitYear ?? ref.year;
      if (day >= 1 && day <= 31 && month0 !== undefined) {
        dateISO = makeISTDateISO(year, month0, day);
        if (!explicitYear) {
          if (dateISO < todayISO) {
            dateISO = makeISTDateISO(ref.year + 1, month0, day);
          }
          ambiguous = true;
          ambiguityReason = ambiguityReason || `Year not specified — confirming ${formatISTDate(dateISO)}.`;
        }
      }
    }
  }

  // 4. Explicit YYYY-MM-DD
  if (!dateISO) {
    const isoMatch = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (isoMatch) {
      dateISO = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
  }

  // 5. DD/MM/YYYY or DD-MM-YYYY
  if (!dateISO) {
    const slashMatch = text.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
    if (slashMatch) {
      const p1 = Number(slashMatch[1]);
      const p2 = Number(slashMatch[2]);
      let year = slashMatch[3] ? Number(slashMatch[3]) : ref.year;
      if (year < 100) year += 2000;
      if (p1 >= 1 && p1 <= 31 && p2 >= 1 && p2 <= 12) {
        dateISO = makeISTDateISO(year, p2 - 1, p1);
        if (!slashMatch[3] || (p1 <= 12 && p2 <= 12 && p1 !== p2)) {
          ambiguous = true;
          ambiguityReason = ambiguityReason || `Interpreted as DD/MM (${formatISTDate(dateISO)}).`;
        }
      }
    }
  }

  if (!dateISO) return null;

  const isDateOnly = !timeInfo.time24;
  return {
    dateISO,
    time24: timeInfo.time24,
    isDateOnly,
    ambiguous,
    ambiguityReason,
    displayIST: formatISTDateTime(dateISO, timeInfo.time24),
  };
}
