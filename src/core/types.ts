export type LanguageMode = 'en' | 'hi' | 'hinglish';
export type ProactivityLevel = 'gentle' | 'balanced' | 'proactive';
export type StudyProfileId = 'bca' | 'ssc_chsl' | 'coding_internships' | 'class5_tutoring';

export interface QuietHoursConfig {
  enabled: boolean;
  startHHMM: string; // e.g. "22:30"
  endHHMM: string;   // e.g. "07:00"
  allowUrgentExceptions: boolean;
}

export interface OwnerProfile {
  ownerEmail: string;
  preferredName: string;
  language: LanguageMode;
  timezone: string; // Default Asia/Kolkata
  activeProfiles: StudyProfileId[];
  usualStudyHours: string;
  commitments: string;
  commute: string;
  examGoals: string;
  collegeCourse?: string;
  semester?: string;
  weakTopics?: string;
  teachingHours?: string;
  proactivity: ProactivityLevel;
  quietHours: QuietHoursConfig;
  dailyAlertLimit: number;
  onboardingCompleted: boolean;
  onboardingStep: number;
  sessionTimeoutHours?: number;
}

export type ExamConfirmationState =
  | 'confirmed'
  | 'unconfirmed'
  | 'contested'
  | 'cancelled'
  | 'completed';

export type NoticeKind = 'exam' | 'application_deadline' | 'result' | 'old_notice' | 'practical';

export interface ExamConflictEvidence {
  sourceId: string;
  sourceLabel: string;
  dateISO: string;
  startTime?: string;
  excerpt: string;
  recordedAtISO: string;
}

export interface ExamRecord {
  id: string;
  course: string;
  semester: string;
  subject: string;
  aliases: string[];
  kind: NoticeKind;
  dateISO: string; // YYYY-MM-DD in IST
  startTime?: string; // HH:mm 24h internal
  endTime?: string;   // HH:mm 24h internal
  isDateOnly: boolean;
  location?: string;
  sourceId: string;
  sourceType: 'chat' | 'timetable' | 'gmail' | 'calendar' | 'pdf' | 'image';
  sourceLabel: string;
  excerpt: string;
  lastVerifiedAtISO: string;
  confirmationState: ExamConfirmationState;
  linkedNoteIds: string[];
  remindersEnabled: boolean;
  revision: number;
  calendarEventId?: string;
  conflicts?: ExamConflictEvidence[];
  uncoveredTopics?: string[];
}

export type ReminderWindowType = '7d' | '3d' | '1d' | 'custom' | 'evening_slot';
export type ReminderStatus =
  | 'pending'
  | 'delivered'
  | 'snoozed'
  | 'done'
  | 'cancelled'
  | 'paused_conflict';

export interface ReminderRecord {
  id: string;
  examId: string;
  subject: string;
  windowType: ReminderWindowType;
  scheduledAtISO: string;
  title: string;
  message: string;
  suggestedNoteId?: string;
  suggestedNoteName?: string;
  suggestedSection?: string;
  freeMinutesAvailable?: number;
  dedupKey: string;
  status: ReminderStatus;
  snoozedUntilISO?: string;
  sourceId: string;
  sourceLabel: string;
  excerpt: string;
  occurrence: string; // exam dateISO
  revision: number;
  channelsDelivered: Array<'timeline' | 'calendar' | 'email' | 'push'>;
  createdAtISO: string;
  updatedAtISO: string;
}

export type NoteCategory = 'pinned' | 'important_topics' | 'detailed_notes' | 'summary' | 'practice';

export interface NoteRecord {
  id: string;
  title: string;
  subject: string;
  aliases: string[];
  course?: string;
  semester?: string;
  unit?: string;
  category: NoteCategory;
  fileId?: string;
  fileName: string;
  mimeType: string;
  driveUrl?: string;
  localBlobUrl?: string;
  verifiedStatus: 'verified' | 'missing' | 'unlinked';
  verifiedSection?: string;
  pageRange?: string;
  extractedText: string;
  lastVerifiedAtISO: string;
  updatedAtISO: string;
}

export interface MemoryItem {
  id: string;
  key: string;
  content: string;
  category: 'preference' | 'fact' | 'goal' | 'commitment';
  source: string;
  confidence: 'high' | 'medium' | 'low';
  status: 'active' | 'suggested' | 'superseded';
  createdAtISO: string;
  updatedAtISO: string;
}

export interface MailAlert {
  id: string;
  messageId: string;
  threadId: string;
  from: string;
  subject: string;
  receivedAtISO: string;
  isUnread: boolean;
  priority: 'urgent' | 'high' | 'normal' | 'ignored';
  category: 'exam_notice' | 'college' | 'recruiter' | 'scholarship' | 'security' | 'promotion' | 'otp' | 'nightangle_loop';
  whoContacted: string;
  whatChanged: string;
  dueIST: string;
  whyItMatters: string;
  nextAction: string;
  suspiciousFlags: string[];
  promptInjectionDetected: boolean;
  reviewed: boolean;
  snoozedUntilISO?: string;
  originalUrl: string;
  snippet: string;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  startISO: string;
  endISO: string;
  calendarId: string;
  calendarName?: string;
  location?: string;
  description?: string;
  attendees?: string[];
  managedByNightangle?: boolean;
  examId?: string;
  htmlLink?: string;
}

export interface TaskItem {
  id: string;
  title: string;
  notes?: string;
  dueISO?: string;
  status: 'needsAction' | 'completed';
  listId?: string;
  examId?: string;
  priority?: 'high' | 'medium' | 'low';
}

export interface ApplicationRecord {
  id: string;
  company: string;
  role: string;
  stage: 'applied' | 'assessment' | 'interview' | 'offer' | 'rejected' | 'saved';
  source?: string;
  appliedDateISO?: string;
  interviewDateIST?: string;
  nextFollowUpIST?: string;
  sourceEmailId?: string;
  notes?: string;
  updatedAtISO: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAtISO: string;
  editedAtISO?: string;
  providerUsed?: string;
  modelUsed?: string;
  privacySummary?: string;
  attachedExamId?: string;
  attachedNoteId?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  pinned: boolean;
  archived?: boolean;
  temporary: boolean;
  messages: ChatMessage[];
  createdAtISO: string;
  updatedAtISO: string;
}

export interface CustomPluginShortcut {
  id: string;
  name: string;
  kind: 'shortcut' | 'openapi';
  description: string;
  url: string;
  enabled: boolean;
  status: 'connected' | 'shortcut_only' | 'awaiting_auth' | 'disabled' | 'error';
  lastCheckedAtISO?: string;
  lastError?: string;
  openApiSpecSummary?: {
    title: string;
    host: string;
    selectedOperations: Array<{
      operationId: string;
      method: string;
      path: string;
      summary: string;
      readOnly: boolean;
    }>;
    secretEnvKey?: string;
  };
}

export interface ActionHistoryItem {
  id: string;
  timestampISO: string;
  actionType: string;
  summary: string;
  undoable: boolean;
  undone?: boolean;
  payload?: Record<string, unknown>;
}

export interface SecurityLogEntry {
  id: string;
  timestampISO: string;
  eventType:
    | 'auth_success'
    | 'auth_denied'
    | 'auth_signout'
    | 'session_expired'
    | 'ai_context_approved'
    | 'ai_context_cancelled'
    | 'memory_sensitive_blocked'
    | 'connector_toggled'
    | 'plugin_test'
    | 'backup_export'
    | 'backup_import'
    | 'prompt_injection_blocked';
  detail: string;
  severity: 'info' | 'warning' | 'alert';
}

export interface BackgroundWorkerStatus {
  sheetId?: string;
  sheetUrl?: string;
  optedIn: boolean;
  paused: boolean;
  lastSuccessfulScanISO?: string;
  nextExpectedCheckISO?: string;
  lastScanStatus: 'idle' | 'ok' | 'rate_limited' | 'error' | 'awaiting_setup';
  lastError?: string;
  channels: {
    inAppTimeline: boolean;
    calendarReminders: boolean;
    ownerEmailDigest: boolean;
    browserPush: boolean;
  };
}

export interface AIProviderConfig {
  activeProvider: 'gemini_flash' | 'cloudflare_workers_ai' | 'local_organizer_only';
  geminiModel: string;
  cloudflareModel: string;
  reviewContextBeforeSending: boolean;
  allowGenericAiHelp: boolean;
  lastSuccessISO?: string;
  lastQuotaStatus: 'ok' | 'rate_limited' | 'error' | 'untested';
}

export interface MistakeLogEntry {
  id: string;
  subject: string;
  topic: string;
  question: string;
  userAnswer: string;
  correctAnswer: string;
  noteReference: string;
  createdAtISO: string;
}

export type SscSubject = 'Quant' | 'Reasoning' | 'English' | 'General Awareness';

export interface SscChapterProgress {
  id: string;
  subject: SscSubject;
  topic: string;
  completed: boolean;
  accuracyPct?: number;
  notes?: string;
}

export interface SscMockLog {
  id: string;
  title: string;
  dateISO: string;
  score: number; // out of 200
  attempted: number;
  correct: number;
  wrong: number;
  timeMinutes: number;
  weakTopics: string[];
}

export interface BcaSubjectTracker {
  id: string;
  semester: string;
  subject: string;
  attendedClasses: number;
  totalClasses: number;
  assignmentDone: boolean;
  practicalDone: boolean;
  internalMarks?: string;
}

export interface DailyHabitItem {
  id: string;
  title: string;
  streak: number;
  completedTodayISO?: string;
}

export interface CareerProjectItem {
  id: string;
  name: string;
  stack: string;
  status: 'planned' | 'in_progress' | 'completed';
  missingSkills: string[];
  targetRole: string;
}

export interface AcademicsWorkspaceData {
  sscChapters: SscChapterProgress[];
  sscMocks: SscMockLog[];
  bcaSubjects: BcaSubjectTracker[];
  habits: DailyHabitItem[];
  careerProjects: CareerProjectItem[];
  scratchpad: string;
}
