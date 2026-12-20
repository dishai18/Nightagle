import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Edit3,
  FileText,
  FlaskConical,
  History,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Paperclip,
  Phone,
  Pin,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  Square,
  Sun,
  Trash2,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { parseSseBuffer } from './core/aiStream';
import { filterAndSortChats, formatChatHistoryDate, generateSmartChatTitle, mergeChatThreads } from './core/chatHistory';
import { formatISTDate, formatISTDateTime, formatISTTime12, parseNaturalDateIST } from './core/dateParser';
import {
  computeFreeMinutesTonight,
  evaluateProactiveTomorrowExamAlert,
  generateSpacedRemindersForExam,
  mergeOrUpdateExam,
  type ParsedTimetableRow,
} from './core/examEngine';
import { checkCalendarSlotConflict } from './core/mailAndSecurity';
import {
  buildMemoryPromptSummary,
  detectMemoryDuplicateOrConflict,
  extractSafeMemorySuggestion,
  isSensitiveMemoryCandidate,
  type BackupSelection,
  type ParsedBackupImport,
} from './core/memoryEngine';
import { matchNotesForSubject } from './core/notesMatcher';
import { buildDotProactiveBriefing } from './core/proactiveEngine';
import {
  SANDBOX_FICTIONAL_EMAIL,
  SANDBOX_SIMULATED_NOW_ISO,
  createSandboxAcademicsData,
  createSandboxFixtures,
} from './core/sandboxData';
import type {
  AIProviderConfig,
  AcademicsWorkspaceData,
  ActionHistoryItem,
  ApplicationRecord,
  BackgroundWorkerStatus,
  CalendarEventItem,
  ChatMessage,
  ChatThread,
  CustomPluginShortcut,
  ExamRecord,
  MailAlert,
  MemoryItem,
  MistakeLogEntry,
  NoteRecord,
  OwnerProfile,
  ReminderRecord,
  SecurityLogEntry,
  TaskItem,
} from './core/types';
import {
  authHeaders,
  clearPrivateClientCaches,
  getAccessToken,
  getVerifiedOwnerEmail,
  googleSignIn,
  initAuth,
  isSessionExpired,
  logoutOwner,
  touchSessionActivity,
} from './services/auth';
import {
  GoogleWorkspaceApiError,
  findOrCreateVaultSpreadsheet,
  loadVaultFromGoogleSheet,
  syncVaultToGoogleSheet,
  type NightangleVaultSnapshot,
} from './services/sheetsDb';
import {
  WorkspaceApiError,
  createGoogleTask,
  createOrUpdateCalendarEventVerified,
  fetchPrioritizedGmailAlerts,
  listGoogleTasks,
  listUpcomingCalendarEvents,
  toggleGoogleTaskStatus,
} from './services/workspace';
import { SignedOutScreen } from './components/SignedOutScreen';
import { ProactiveExamAlertCard } from './components/ProactiveExamAlertCard';
import { ProactiveBriefingPanel } from './components/ProactiveBriefingPanel';
import { NightangleLogo } from './components/NightangleLogo';
import type { SearchHit } from './components/GlobalSearchModal';
import type { WorkspaceConnectorKey, WorkspaceConnectorState } from './components/PluginsAndSettingsView';

const MarkdownRenderer = lazy(() =>
  import('./components/MarkdownRenderer').then((m) => ({ default: m.MarkdownRenderer }))
);
const VoiceCallModal = lazy(() =>
  import('./components/VoiceCallModal').then((m) => ({ default: m.VoiceCallModal }))
);
const FirstRunWizardModal = lazy(() =>
  import('./components/FirstRunWizardModal').then((m) => ({ default: m.FirstRunWizardModal }))
);
const ChatHistoryModal = lazy(() =>
  import('./components/ChatHistoryModal').then((m) => ({ default: m.ChatHistoryModal }))
);
const PdfViewerModal = lazy(() =>
  import('./components/PdfAndQuizModals').then((m) => ({ default: m.PdfViewerModal }))
);
const GroundedQuizModal = lazy(() =>
  import('./components/PdfAndQuizModals').then((m) => ({ default: m.GroundedQuizModal }))
);
const GlobalSearchModal = lazy(() =>
  import('./components/GlobalSearchModal').then((m) => ({ default: m.GlobalSearchModal }))
);

const ExamsAndTimetableView = lazy(() =>
  import('./components/ExamsAndTimetableView').then((m) => ({ default: m.ExamsAndTimetableView }))
);
const NotesLibraryView = lazy(() =>
  import('./components/NotesLibraryView').then((m) => ({ default: m.NotesLibraryView }))
);
const PlannerAndMailView = lazy(() =>
  import('./components/PlannerAndMailView').then((m) => ({ default: m.PlannerAndMailView }))
);
const MemoryAndProfileView = lazy(() =>
  import('./components/MemoryAndProfileView').then((m) => ({ default: m.MemoryAndProfileView }))
);
const PluginsAndSettingsView = lazy(() =>
  import('./components/PluginsAndSettingsView').then((m) => ({ default: m.PluginsAndSettingsView }))
);

type ActiveView =
  | 'chat'
  | 'today'
  | 'planner'
  | 'exams'
  | 'notes'
  | 'mail'
  | 'memory'
  | 'plugins'
  | 'settings';

function createBlankProfile(): OwnerProfile {
  return {
    ownerEmail: '',
    preferredName: '',
    language: 'en',
    timezone: 'Asia/Kolkata',
    activeProfiles: ['bca', 'ssc_chsl', 'coding_internships'],
    usualStudyHours: '',
    commitments: '',
    commute: '',
    examGoals: '',
    proactivity: 'balanced',
    quietHours: {
      enabled: true,
      startHHMM: '22:30',
      endHHMM: '07:00',
      allowUrgentExceptions: true,
    },
    dailyAlertLimit: 6,
    onboardingCompleted: false,
    onboardingStep: 0,
    sessionTimeoutHours: 10,
  };
}

function createBlankAcademicsData(): AcademicsWorkspaceData {
  return {
    sscChapters: [],
    sscMocks: [],
    bcaSubjects: [],
    habits: [],
    careerProjects: [],
    scratchpad: '',
  };
}

function createInitialThread(): ChatThread {
  const now = new Date().toISOString();
  return {
    id: `chat_${Date.now()}`,
    title: 'New conversation',
    pinned: false,
    archived: false,
    temporary: false,
    messages: [],
    createdAtISO: now,
    updatedAtISO: now,
  };
}

export interface NightangleWorkspaceProps {
  initialMode?: 'sandbox' | 'authenticated';
  onExitToLanding?: () => void;
}

export default function NightangleWorkspace({
  initialMode,
  onExitToLanding,
}: NightangleWorkspaceProps = {}) {
  // Theme state synced cleanly with document.documentElement
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('na_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('na_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode]);

  // Prevent search indexing of private dashboards and sandbox sessions
  useEffect(() => {
    const robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robotsMeta) return;
    const prev = robotsMeta.content;
    robotsMeta.content = 'noindex, nofollow';
    return () => {
      robotsMeta.content = prev || 'index, follow';
    };
  }, []);

  // Auth & Sandbox mode
  const [isCheckingAuth, setIsCheckingAuth] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(() => initialMode !== 'authenticated');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [sandboxMode, setSandboxMode] = useState<boolean>(() => {
    if (initialMode === 'sandbox') return true;
    if (initialMode === 'authenticated') return false;
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('autostart') === '1';
    }
    return false;
  });

  // Stable clock ticker (prevents recomputing briefings on every keystroke)
  const [simulatedNowISO, setSimulatedNowISO] = useState<string>(SANDBOX_SIMULATED_NOW_ISO);
  const [liveNowISO, setLiveNowISO] = useState<string>(() => new Date().toISOString());
  useEffect(() => {
    if (sandboxMode) return;
    const id = window.setInterval(() => setLiveNowISO(new Date().toISOString()), 60_000);
    return () => window.clearInterval(id);
  }, [sandboxMode]);
  const effectiveNowISO = sandboxMode ? simulatedNowISO : liveNowISO;

  // Online status
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  // Navigation & UI panels
  const [activeView, setActiveView] = useState<ActiveView>('chat');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [bellFilter, setBellFilter] = useState<'all' | 'unread' | 'exams' | 'mail'>('all');
  const [composerMenuOpen, setComposerMenuOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [activePdfNote, setActivePdfNote] = useState<NoteRecord | null>(null);
  const [activeQuizNote, setActiveQuizNote] = useState<NoteRecord | null>(null);
  const [chatSearch, setChatSearch] = useState('');
  const [chatHistoryOpen, setChatHistoryOpen] = useState(false);

  // Pending confirmation modals
  const [pendingSchedule, setPendingSchedule] = useState<{
    title: string;
    startISO: string;
    durationMinutes: number;
    description?: string;
    examId?: string;
    existingEventId?: string;
  } | null>(null);
  const [pendingContextPreview, setPendingContextPreview] = useState<{
    prompt: string;
    threadId: string;
    userAlreadyAppended?: boolean;
  } | null>(null);

  // Core app state
  const [profile, setProfile] = useState<OwnerProfile>(createBlankProfile);
  const [academicsData, setAcademicsData] = useState<AcademicsWorkspaceData>(createBlankAcademicsData);
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [chats, setChats] = useState<ChatThread[]>([createInitialThread()]);
  const [activeChatId, setActiveChatId] = useState<string>(() => chats[0]?.id || '');
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [mails, setMails] = useState<MailAlert[]>([]);
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [customPlugins, setCustomPlugins] = useState<CustomPluginShortcut[]>([]);
  const [history, setHistory] = useState<ActionHistoryItem[]>([]);
  const [securityLogs, setSecurityLogs] = useState<SecurityLogEntry[]>([]);
  const [mistakes, setMistakes] = useState<MistakeLogEntry[]>([]);
  const [dismissedProactiveKeys, setDismissedProactiveKeys] = useState<Set<string>>(new Set());
  const [dismissedNudgeIds, setDismissedNudgeIds] = useState<string[]>([]);
  const [disconnectedConnectors, setDisconnectedConnectors] = useState<WorkspaceConnectorKey[]>([]);
  const [offlineWriteQueue, setOfflineWriteQueue] = useState<
    Array<{ id: string; kind: 'add_task'; payload: { title: string; dueISO?: string } }>
  >([]);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [memorySuggestionBanner, setMemorySuggestionBanner] = useState<MemoryItem | null>(null);
  const [renderWarmNotice, setRenderWarmNotice] = useState<string | null>(null);
  const [workerStatus, setWorkerStatus] = useState<BackgroundWorkerStatus>({
    optedIn: false,
    paused: false,
    lastScanStatus: 'awaiting_setup',
    channels: {
      inAppTimeline: true,
      calendarReminders: true,
      ownerEmailDigest: false,
      browserPush: false,
    },
  });
  const [aiConfig, setAiConfig] = useState<AIProviderConfig>({
    activeProvider: 'gemini_flash',
    geminiModel: 'gemini-3.5-flash-lite',
    cloudflareModel: '@cf/meta/llama-3.1-8b-instruct-fast',
    reviewContextBeforeSending: true,
    allowGenericAiHelp: true,
    lastQuotaStatus: 'ok',
  });

  // Chat composer & streaming state
  const [composerText, setComposerText] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingState, setStreamingState] = useState<{
    threadId: string;
    text: string;
    phase: 'thinking' | 'streaming';
  } | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');
  const [isDictating, setIsDictating] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    message: string;
    tone: 'info' | 'warning';
    enableUrls?: Array<{ label: string; url: string }>;
  } | null>(null);
  const [connectorStates, setConnectorStates] = useState<Partial<Record<WorkspaceConnectorKey, WorkspaceConnectorState>>>({});
  const abortControllerRef = useRef<AbortController | null>(null);
  const dictationRef = useRef<{ stop: () => void } | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const logSecurityEvent = useCallback(
    (eventType: SecurityLogEntry['eventType'], detail: string, severity: SecurityLogEntry['severity'] = 'info') => {
      setSecurityLogs((prev) => [
        {
          id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestampISO: new Date().toISOString(),
          eventType,
          detail,
          severity,
        },
        ...prev.slice(0, 80),
      ]);
    },
    []
  );

  // Ctrl+K / Cmd+K global search shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Graceful backend cold-start indicator if /api/health takes >2.5s
  useEffect(() => {
    let settled = false;
    const slowTimer = window.setTimeout(() => {
      if (!settled) setRenderWarmNotice('Waking backend service… workspace features load automatically.');
    }, 2500);
    fetch('/api/health')
      .then(() => {
        settled = true;
        window.clearTimeout(slowTimer);
        setRenderWarmNotice(null);
      })
      .catch(() => {
        settled = true;
        window.clearTimeout(slowTimer);
        setRenderWarmNotice(null);
      });
    return () => window.clearTimeout(slowTimer);
  }, []);

  const logHistory = useCallback((actionType: string, summary: string, undoable = false, payload?: Record<string, unknown>) => {
    setHistory((prev) => [
      {
        id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestampISO: new Date().toISOString(),
        actionType,
        summary,
        undoable,
        payload,
      },
      ...prev.slice(0, 80),
    ]);
  }, []);

  // Load Sandbox synthetic fixtures cleanly (isolated from real owner vault)
  const enterSandboxMode = useCallback(() => {
    const fx = createSandboxFixtures();
    const initialReminders = generateSpacedRemindersForExam(
      fx.exams[0],
      [],
      fx.notes,
      fx.simulatedNowISO
    );
    const introThread: ChatThread = {
      id: 'sandbox_chat_1',
      title: 'Monday Evening Study Check',
      pinned: true,
      temporary: false,
      createdAtISO: fx.simulatedNowISO,
      updatedAtISO: fx.simulatedNowISO,
      messages: [
        {
          id: 'sb_m_welcome',
          role: 'assistant',
          createdAtISO: fx.simulatedNowISO,
          providerUsed: 'local_organizer',
          content:
            'Hey! Simulated clock is set to **Monday, 14 Dec 2026 at 7:00 PM IST** (synthetic test fixtures only). Your **Software Engineering** exam is tomorrow at **10:00 AM**, and I matched `SE Important Topics.pdf` above `SE Detailed Notes.pdf` while keeping `OS Notes.pdf` separate. Ask me anything, test scheduling, or tap **How do you know?** on the reminder above.',
        },
      ],
    };

    setSandboxMode(true);
    setNeedsAuth(false);
    setIsCheckingAuth(false);
    setSimulatedNowISO(fx.simulatedNowISO);
    setProfile({
      ...createBlankProfile(),
      ownerEmail: SANDBOX_FICTIONAL_EMAIL,
      preferredName: 'Maya (Sandbox)',
      usualStudyHours: '7:00 PM – 10:30 PM',
      commitments: 'Class 5 tutoring 4:00 PM – 5:00 PM',
      examGoals: 'BCA Sem 5 + SSC CHSL 140+ Target',
      onboardingCompleted: true,
    });
    setAcademicsData(createSandboxAcademicsData());
    setExams(fx.exams);
    setNotes(fx.notes);
    setReminders(initialReminders);
    setCalendarEvents(fx.calendarEvents);
    setMails(fx.mails);
    setApplications(fx.applications);
    setTasks([
      { id: 'sb_t1', title: 'Review SE Important Topics pp. 4-9', status: 'needsAction', examId: fx.exams[0].id, priority: 'high' },
      { id: 'sb_t2', title: 'Confirm Northstar Tech interview slot (17 Dec 4 PM)', status: 'needsAction', priority: 'medium' },
    ]);
    setMemories([
      {
        id: 'sb_mem_1',
        key: 'goal_ssc',
        content: 'Targeting 140+ in SSC CHSL alongside BCA Sem 5 exams.',
        category: 'goal',
        source: 'Synthetic Sandbox',
        confidence: 'high',
        status: 'active',
        createdAtISO: fx.simulatedNowISO,
        updatedAtISO: fx.simulatedNowISO,
      },
    ]);
    setChats([introThread]);
    setActiveChatId(introThread.id);
    setDismissedProactiveKeys(new Set());
  }, []);

  useEffect(() => {
    if (sandboxMode) {
      enterSandboxMode();
    }
  }, [sandboxMode, enterSandboxMode]);

  // Real Google Workspace sync after verified owner sign-in
  const syncRealWorkspaceOnSignIn = useCallback(async () => {
    setSyncNotice({ message: 'Connecting Nightangle Private Vault & Workspace…', tone: 'info' });
    const nextConnectors: Partial<Record<WorkspaceConnectorKey, WorkspaceConnectorState>> = {};
    const enableLinks = new Map<string, string>();
    const disabledServices: string[] = [];

    const recordServiceError = (
      key: WorkspaceConnectorKey,
      fallbackLabel: string,
      err: unknown
    ) => {
      if (err instanceof GoogleWorkspaceApiError || err instanceof WorkspaceApiError) {
        if (err.isApiDisabled) {
          nextConnectors[key] = { status: 'disabled', enableUrl: err.enableUrl };
          const label = err.serviceName || fallbackLabel;
          disabledServices.push(label);
          if (err.enableUrl) enableLinks.set(label, err.enableUrl);
          return;
        }
      }
      nextConnectors[key] = { status: 'error' };
    };

    let knownSheetId: string | undefined;
    try {
      knownSheetId = localStorage.getItem('nightangle_vault_sheet_id_v1') || undefined;
    } catch {
      knownSheetId = undefined;
    }

    const vaultPromise = (async () => {
      const vault = await findOrCreateVaultSpreadsheet(knownSheetId);
      try {
        localStorage.setItem('nightangle_vault_sheet_id_v1', vault.spreadsheetId);
      } catch {
        // Ignore storage errors
      }
      setWorkerStatus((prev) => ({
        ...prev,
        sheetId: vault.spreadsheetId,
        sheetUrl: vault.spreadsheetUrl,
      }));
      const loaded = await loadVaultFromGoogleSheet(vault.spreadsheetId);
      if (loaded) {
        if (loaded.profile) setProfile(loaded.profile);
        if (loaded.exams) setExams(loaded.exams);
        if (loaded.reminders) setReminders(loaded.reminders);
        if (loaded.notes) setNotes(loaded.notes);
        if (loaded.memories) setMemories(loaded.memories);
        if (loaded.chats && loaded.chats.length > 0) {
          setChats((prev) => mergeChatThreads(prev.filter((c) => c.messages.length > 0), loaded.chats!));
          setActiveChatId((prevId) => {
            const existsInRemote = loaded.chats!.some((c) => c.id === prevId);
            return existsInRemote ? prevId : loaded.chats![0].id;
          });
        }
        if (loaded.applications) setApplications(loaded.applications);
        if (loaded.customPlugins) setCustomPlugins(loaded.customPlugins);
        if (loaded.history) setHistory(loaded.history);
        if (loaded.mistakes) setMistakes(loaded.mistakes);
        if (loaded.academicsData) {
          setAcademicsData((prev) => ({
            sscChapters: loaded.academicsData?.sscChapters || prev.sscChapters,
            sscMocks: loaded.academicsData?.sscMocks || prev.sscMocks,
            bcaSubjects: loaded.academicsData?.bcaSubjects || prev.bcaSubjects,
            habits: loaded.academicsData?.habits || prev.habits,
            careerProjects: loaded.academicsData?.careerProjects || prev.careerProjects,
            scratchpad: loaded.academicsData?.scratchpad || prev.scratchpad,
          }));
        }
        if (loaded.workerStatus) {
          setWorkerStatus({ ...loaded.workerStatus, sheetId: vault.spreadsheetId, sheetUrl: vault.spreadsheetUrl });
        }
      } else {
        setWizardOpen(true);
      }
      nextConnectors.drive = { status: 'connected' };
      nextConnectors.sheets = { status: 'connected' };
    })();

    const now = new Date();
    const weekLater = new Date(now.getTime() + 10 * 86_400_000);

    const [vaultRes, mailRes, calRes, taskRes] = await Promise.allSettled([
      vaultPromise,
      fetchPrioritizedGmailAlerts(now.toISOString()),
      listUpcomingCalendarEvents(now.toISOString(), weekLater.toISOString()),
      listGoogleTasks(),
    ]);

    if (vaultRes.status === 'rejected') {
      recordServiceError('drive', 'Google Drive API', vaultRes.reason);
      // If Drive API failed, Sheets API status may still differ or also be disabled
      if (
        (vaultRes.reason instanceof GoogleWorkspaceApiError || vaultRes.reason instanceof WorkspaceApiError) &&
        /sheets/i.test(vaultRes.reason.serviceName || '')
      ) {
        recordServiceError('sheets', 'Google Sheets API', vaultRes.reason);
      } else {
        nextConnectors.sheets = { status: knownSheetId ? 'error' : 'disabled' };
      }
    }

    if (mailRes.status === 'fulfilled') {
      setMails(mailRes.value);
      nextConnectors.gmail = { status: 'connected' };
    } else {
      recordServiceError('gmail', 'Gmail API', mailRes.reason);
    }

    if (calRes.status === 'fulfilled') {
      setCalendarEvents(calRes.value);
      nextConnectors.calendar = { status: 'connected' };
    } else {
      recordServiceError('calendar', 'Google Calendar API', calRes.reason);
    }

    if (taskRes.status === 'fulfilled') {
      setTasks(taskRes.value);
      nextConnectors.tasks = { status: 'connected' };
    } else {
      recordServiceError('tasks', 'Google Tasks API', taskRes.reason);
    }

    setConnectorStates(nextConnectors);

    if (disabledServices.length > 0) {
      const uniqueNames = [...new Set(disabledServices)];
      setSyncNotice({
        tone: 'warning',
        message: `${uniqueNames.join(', ')} ${uniqueNames.length === 1 ? 'is' : 'are'} disabled in your Google Cloud project (free to enable). Enable it in Cloud Console, then click Retry.`,
        enableUrls: [...enableLinks.entries()].map(([label, url]) => ({ label, url })),
      });
    } else if (vaultRes.status === 'rejected' || mailRes.status === 'rejected' || calRes.status === 'rejected' || taskRes.status === 'rejected') {
      setSyncNotice({
        tone: 'warning',
        message: 'Partial Google Workspace sync — check Plugins for service status.',
      });
    } else {
      setSyncNotice({
        tone: 'info',
        message: 'Synced with Google Workspace & Nightangle Private Vault.',
      });
    }
  }, []);

  const initialAuthSyncedRef = useRef(false);
  useEffect(() => {
    if (initialMode === 'authenticated' && !sandboxMode && !initialAuthSyncedRef.current && getAccessToken()) {
      initialAuthSyncedRef.current = true;
      void syncRealWorkspaceOnSignIn();
    }
  }, [initialMode, sandboxMode, syncRealWorkspaceOnSignIn]);

  // Firebase Auth listener & Session expiry monitor
  useEffect(() => {
    if (sandboxMode) return;
    const unsub = initAuth(
      () => {
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        logSecurityEvent('auth_success', 'Verified Google owner session initialized.');
      },
      (deniedReason) => {
        if (deniedReason) {
          setAuthNotice(deniedReason);
          logSecurityEvent('auth_denied', deniedReason, 'alert');
        }
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsub;
  }, [sandboxMode, logSecurityEvent]);

  useEffect(() => {
    if (sandboxMode || needsAuth) return;
    const interval = window.setInterval(() => {
      if (isSessionExpired(profile.sessionTimeoutHours)) {
        logSecurityEvent('session_expired', 'Owner session auto-locked after inactivity/max window.', 'warning');
        void logoutOwner().then(() => {
          clearPrivateClientCaches();
          setNeedsAuth(true);
          setAuthNotice('Your private session expired for security. Sign in again to continue.');
        });
      }
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [sandboxMode, needsAuth, profile.sessionTimeoutHours, logSecurityEvent]);

  // Replay offline write queue once connectivity returns
  useEffect(() => {
    if (!isOnline || sandboxMode || needsAuth || !getAccessToken() || offlineWriteQueue.length === 0) return;
    const pending = [...offlineWriteQueue];
    setOfflineWriteQueue([]);
    pending.forEach((op) => {
      if (op.kind === 'add_task') {
        void createGoogleTask(op.payload).then((created) => {
          setTasks((prev) => [created, ...prev.filter((t) => !t.id.startsWith('offline_'))]);
        });
      }
    });
  }, [isOnline, sandboxMode, needsAuth, offlineWriteQueue]);

  // Hydrate owner's saved chat history & academics from private browser cache upon verified sign-in
  useEffect(() => {
    if (sandboxMode || needsAuth) return;
    const verifiedEmail = getVerifiedOwnerEmail();
    if (!verifiedEmail) return;
    try {
      const raw = localStorage.getItem('nightangle_offline_cache_v1');
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        ownerEmail?: string;
        chats?: ChatThread[];
        activeChatId?: string;
        academicsData?: AcademicsWorkspaceData;
      };
      if (parsed.ownerEmail !== verifiedEmail) return;
      if (Array.isArray(parsed.chats) && parsed.chats.length > 0) {
        setChats((prev) => mergeChatThreads(prev.filter((c) => c.messages.length > 0), parsed.chats!));
        if (parsed.activeChatId && parsed.chats.some((c) => c.id === parsed.activeChatId)) {
          setActiveChatId(parsed.activeChatId);
        } else {
          setActiveChatId(parsed.chats[0].id);
        }
      }
      if (parsed.academicsData) {
        setAcademicsData(parsed.academicsData);
      }
    } catch {
      // Ignore corrupt cache
    }
  }, [sandboxMode, needsAuth]);

  // Persist signed-in owner's non-temporary chats & academics locally so history survives refreshes
  useEffect(() => {
    if (sandboxMode || needsAuth) return;
    const verifiedEmail = getVerifiedOwnerEmail();
    if (!verifiedEmail) return;
    const persistent = chats.filter((c) => !c.temporary);
    try {
      localStorage.setItem(
        'nightangle_offline_cache_v1',
        JSON.stringify({
          ownerEmail: verifiedEmail,
          chats: persistent.slice(0, 60),
          activeChatId,
          academicsData,
          updatedAtISO: new Date().toISOString(),
        })
      );
    } catch {
      // Ignore quota errors
    }
  }, [sandboxMode, needsAuth, chats, activeChatId, academicsData]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      await googleSignIn();
      touchSessionActivity();
      setSandboxMode(false);
      setNeedsAuth(false);
      await syncRealWorkspaceOnSignIn();
    } catch (err) {
      setAuthNotice(err instanceof Error ? err.message : 'Google Sign-In was cancelled or rejected.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    logSecurityEvent('auth_signout', 'Owner signed out and cleared local cached private data.');
    await logoutOwner();
    clearPrivateClientCaches();
    setSandboxMode(false);
    setExams([]);
    setNotes([]);
    setMails([]);
    setMemories([]);
    setCalendarEvents([]);
    setTasks([]);
    setAcademicsData(createBlankAcademicsData());
    setChats([createInitialThread()]);
    setNeedsAuth(true);
    onExitToLanding?.();
  };

  // Debounced background sync to Nightangle Private Vault Google Sheet (only when signed in & online)
  const snapshot: NightangleVaultSnapshot = useMemo(
    () => ({
      profile,
      exams,
      reminders,
      notes,
      memories,
      chats,
      applications,
      alerts: mails,
      customPlugins,
      history,
      mistakes,
      workerStatus,
      academicsData,
      updatedAtISO: new Date().toISOString(),
    }),
    [profile, exams, reminders, notes, memories, chats, applications, mails, customPlugins, history, mistakes, workerStatus, academicsData]
  );

  useEffect(() => {
    if (sandboxMode || needsAuth || !isOnline || !workerStatus.sheetId || !getAccessToken()) return;
    const t = setTimeout(() => {
      void syncVaultToGoogleSheet(workerStatus.sheetId!, snapshot).catch(() => {
        // Ignore transient sync error; next edit or manual sync retries
      });
    }, 2200);
    return () => clearTimeout(t);
  }, [sandboxMode, needsAuth, isOnline, workerStatus.sheetId, snapshot]);

  // Proactive tomorrow exam alert + Dot companion briefing evaluation
  const proactiveAlert = useMemo(
    () =>
      evaluateProactiveTomorrowExamAlert(
        exams,
        notes,
        calendarEvents,
        effectiveNowISO,
        profile.quietHours,
        dismissedProactiveKeys
      ),
    [exams, notes, calendarEvents, effectiveNowISO, profile.quietHours, dismissedProactiveKeys]
  );

  const dotBriefing = useMemo(
    () =>
      buildDotProactiveBriefing({
        nowISO: effectiveNowISO,
        profile,
        exams,
        notes,
        tasks,
        calendarEvents,
        mails,
        applications,
        sscMocks: academicsData.sscMocks,
      }),
    [effectiveNowISO, profile, exams, notes, tasks, calendarEvents, mails, applications, academicsData.sscMocks]
  );

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || chats[0],
    [chats, activeChatId]
  );

  const unreadBellCount = useMemo(() => {
    const dueRems = reminders.filter((r) => r.status === 'pending' || r.status === 'paused_conflict').length;
    const unrevMails = mails.filter((m) => m.priority !== 'ignored' && !m.reviewed).length;
    return dueRems + unrevMails + (proactiveAlert ? 1 : 0);
  }, [reminders, mails, proactiveAlert]);

  const filteredChats = useMemo(() => filterAndSortChats(chats, chatSearch), [chats, chatSearch]);

  const appendMessageToChat = useCallback((threadId: string, msg: ChatMessage) => {
    touchSessionActivity();
    setChats((prev) =>
      prev.map((c) => {
        if (c.id !== threadId) return c;
        const firstUserTitle =
          c.title === 'New conversation' && msg.role === 'user'
            ? generateSmartChatTitle(msg.content)
            : c.title;
        return {
          ...c,
          title: firstUserTitle,
          messages: [...c.messages, msg],
          updatedAtISO: msg.createdAtISO,
        };
      })
    );
  }, []);

  // Local + AI conversational brain
  const processConversationTurn = useCallback(
    async (
      userInput: string,
      threadId: string,
      skipPreview = false,
      onDelta?: (accumulatedText: string) => void
    ): Promise<string> => {
      const trimmed = userInput.trim();
      const lower = trimmed.toLowerCase();
      const now = effectiveNowISO;

      // 1. "Remember this: ..." command -> local editable memory with privacy & conflict guards
      if (/^remember\s+(this|that)\s*[:,-]?\s*/i.test(trimmed)) {
        const fact = trimmed.replace(/^remember\s+(this|that)\s*[:,-]?\s*/i, '').trim();
        if (fact) {
          const sens = isSensitiveMemoryCandidate(fact);
          if (sens.sensitive) {
            logSecurityEvent('memory_sensitive_blocked', 'Blocked storing sensitive token/ID in long-term memory.', 'warning');
            return `${sens.reason || 'Sensitive details cannot be saved to long-term memory.'} Keep passwords, OTPs, and ID numbers outside Nightangle.`;
          }
          const dupCheck = detectMemoryDuplicateOrConflict(memories, fact, 'fact');
          if (dupCheck.duplicate) {
            return `I already remember this: **“${dupCheck.duplicate.content}”**. You can review or edit it under **Memory**.`;
          }
          const nowTs = new Date().toISOString();
          setMemories((prev) => {
            const cleaned = dupCheck.contradiction
              ? prev.map((m) => (m.id === dupCheck.contradiction!.id ? { ...m, status: 'superseded' as const, updatedAtISO: nowTs } : m))
              : prev;
            return [
              {
                id: `mem_${Date.now()}`,
                key: `chat_${Date.now()}`,
                content: fact,
                category: 'fact',
                source: 'Chat Remember This',
                confidence: 'high',
                status: 'active',
                createdAtISO: nowTs,
                updatedAtISO: nowTs,
              },
              ...cleaned,
            ];
          });
          logHistory('memory_add', `Saved memory: "${fact.slice(0, 50)}"`);
          return dupCheck.contradiction
            ? `Updated your long-term memory to **“${fact}”** and marked the older conflicting entry as superseded.`
            : `Got it — saved to your long-term memory: **“${fact}”**. You can edit or forget it anytime under **Memory**.`;
        }
      }

      // 2. Follow-up: "move it an hour later" or "shift it 1 hour later"
      if (/\b(move|shift|push)\s+(it|that|the block|my block)\s+.*(hour|hr|30\s*min)/i.test(lower)) {
        const managedEvents = calendarEvents.filter((e) => e.managedByNightangle);
        if (managedEvents.length === 0) {
          return 'Which event or reminder would you like me to move an hour later? I do not see an active Nightangle-managed block scheduled yet.';
        }
        if (managedEvents.length > 1) {
          const list = managedEvents.map((e, i) => `${i + 1}. **${e.title}** (${formatISTDateTime(e.startISO)})`).join('\n');
          return `Which scheduled item should I move an hour later?\n\n${list}`;
        }
        const target = managedEvents[0];
        const deltaMin = /30\s*min/i.test(lower) ? 30 : 60;
        const newStart = new Date(new Date(target.startISO).getTime() + deltaMin * 60_000).toISOString();
        const durMin = Math.round((new Date(target.endISO).getTime() - new Date(target.startISO).getTime()) / 60_000) || 60;
        setPendingSchedule({
          title: target.title,
          startISO: newStart,
          durationMinutes: durMin,
          existingEventId: target.id,
          examId: target.examId,
          description: target.description,
        });
        return `I checked **${target.title}** — previewing a move to **${formatISTDateTime(newStart)}**. Confirm in the schedule dialog to update it.`;
      }

      // 3. "What should I do next?" recommendation based on free time + urgency
      if (/\bwhat should i do next\b/i.test(lower)) {
        const slot = computeFreeMinutesTonight(calendarEvents, now, profile.quietHours);
        if (proactiveAlert && !proactiveAlert.isConflicting) {
          return `You have **${slot.freeMinutes} free minutes** tonight before quiet hours. Priority #1: **${proactiveAlert.exam.subject}** is tomorrow (${formatISTDate(proactiveAlert.exam.dateISO)}). Start with **${proactiveAlert.note?.fileName || 'your revision notes'}**, then run a 20-minute self-quiz.`;
        }
        const openTasks = tasks.filter((t) => t.status === 'needsAction');
        if (openTasks.length > 0) {
          return `You have **${slot.freeMinutes} free minutes** in this window. Next best step: **${openTasks[0].title}**. Want me to start a 25-minute focus timer?`;
        }
        return 'Your immediate slate looks clear. You can add a study goal, upload a syllabus PDF, or switch to SSC CHSL / coding practice.';
      }

      // 4. Exam statement parsing from chat (e.g. "Kal shaam 6 baje DBMS viva hai")
      if (/\b(exam|viva|practical|test|paper)\b/i.test(lower) && /\b(kal|parso|today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2}[/-]\d{1,2})\b/i.test(lower)) {
        const parsed = parseNaturalDateIST(trimmed, now);
        if (parsed) {
          const subjectMatch = trimmed.replace(/\b(my|kal|parso|today|tomorrow|shaam|subah|raat|baje|exam|viva|hai|on|at|is|\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/gi, '').replace(/\s+/g, ' ').trim() || 'New Exam';
          const newExam: ExamRecord = {
            id: `exam_chat_${Date.now()}`,
            course: profile.collegeCourse || 'BCA',
            semester: profile.semester || 'Sem 5',
            subject: subjectMatch,
            aliases: [],
            kind: /viva|practical/i.test(lower) ? 'practical' : 'exam',
            dateISO: parsed.dateISO,
            startTime: parsed.time24,
            isDateOnly: parsed.isDateOnly,
            sourceId: `chat_${threadId}`,
            sourceType: 'chat',
            sourceLabel: 'Chat Statement',
            excerpt: trimmed,
            lastVerifiedAtISO: now,
            confirmationState: parsed.ambiguous ? 'unconfirmed' : 'confirmed',
            linkedNoteIds: matchNotesForSubject(notes, subjectMatch).map((m) => m.note.id),
            remindersEnabled: true,
            revision: 1,
          };
          const merged = mergeOrUpdateExam(exams, newExam);
          setExams(merged.exams);
          const updatedTarget = merged.exams.find((e) => e.subject.toLowerCase() === newExam.subject.toLowerCase()) || newExam;
          setReminders((prev) => generateSpacedRemindersForExam(updatedTarget, prev, notes, now));

          const timeNote = parsed.isDateOnly
            ? 'No exam time was included, so I kept it **date-only** (not midnight). What time does it start?'
            : `Time recorded as **${formatISTTime12(parsed.time24)} IST**.`;
          const ambigNote = parsed.ambiguous && parsed.ambiguityReason ? `\n\nPlease confirm: ${parsed.ambiguityReason}` : '';
          return `Logged **${newExam.subject}** for **${formatISTDate(parsed.dateISO)}**. ${timeNote}${ambigNote}`;
        }
      }

      // 5. Privacy review gate before external AI call
      if (!skipPreview && aiConfig.reviewContextBeforeSending && aiConfig.activeProvider !== 'local_organizer_only') {
        setPendingContextPreview({ prompt: trimmed, threadId, userAlreadyAppended: true });
        return '__WAIT_FOR_PREVIEW__';
      }

      // 6. Call server AI proxy if signed in (or explain local-only in sandbox mode without auth token)
      if (aiConfig.activeProvider === 'local_organizer_only') {
        return 'Nightangle is currently in **Local Organizer Only** mode (zero external AI calls). Use **Exams**, **Notes**, **Planner**, or switch to Gemini / Cloudflare Workers AI in **Settings** for open-ended tutoring.';
      }

      if (sandboxMode && !getAccessToken()) {
        return `In **Sandbox Test Mode** (signed out), Nightangle runs its local date/exam/notes/conflict engine without calling your Google account or paid/external credentials.\n\n- Sign in with Google to use **Gemini (${aiConfig.geminiModel})** with full study tutoring.\n- Try typing \`What should I do next?\`, \`Kal shaam 6 baje DBMS viva hai\`, or \`Remember this: SSC mock target 140+\`.`;
      }

      const headers = await authHeaders();
      const thread = chats.find((c) => c.id === threadId);
      const historyPayload = (thread?.messages || [])
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-8)
        .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
      const memorySummary = thread?.temporary ? '' : buildMemoryPromptSummary(memories, 8);

      const controller = new AbortController();
      abortControllerRef.current = controller;
      let timedOut = false;
      const stallTimer = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 38_000);

      try {
        const useStream = Boolean(onDelta);
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(useStream ? { Accept: 'text/event-stream' } : {}),
            ...headers,
          },
          signal: controller.signal,
          body: JSON.stringify({
            provider: aiConfig.activeProvider,
            geminiModel: aiConfig.geminiModel,
            cloudflareModel: aiConfig.cloudflareModel,
            prompt: trimmed,
            history: historyPayload,
            memoryContext: memorySummary,
            userName: profile.preferredName,
            language: profile.language,
            profileContext: profile.activeProfiles.join(', '),
            stream: useStream,
          }),
        });

        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
          const json = (await res.json().catch(() => ({}))) as {
            text?: string;
            error?: string;
            quotaExhausted?: boolean;
          };
          if (!res.ok) {
            if (json.quotaExhausted) {
              setAiConfig((c) => ({ ...c, lastQuotaStatus: 'rate_limited' }));
            }
            throw new Error(json.error || `AI request failed (${res.status})`);
          }
          const finalTxt = (json.text || '').trim();
          if (!finalTxt) {
            throw new Error('The AI model returned an empty reply. Please try again or switch model in Settings.');
          }
          setAiConfig((c) => ({ ...c, lastQuotaStatus: 'ok', lastSuccessISO: new Date().toISOString() }));
          return finalTxt;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = '';
        let accumulated = '';
        let doneText = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          sseBuffer += decoder.decode(value, { stream: true });
          const { events, remainder } = parseSseBuffer(sseBuffer);
          sseBuffer = remainder;

          for (const ev of events) {
            if (ev.type === 'delta' && ev.text) {
              accumulated += ev.text;
              onDelta?.(accumulated);
            } else if (ev.type === 'done') {
              doneText = ev.text || accumulated;
            } else if (ev.type === 'error') {
              if (ev.quotaExhausted) {
                setAiConfig((c) => ({ ...c, lastQuotaStatus: 'rate_limited' }));
              }
              throw new Error(ev.error || 'AI provider error');
            }
          }
        }

        const finalReply = (doneText || accumulated).trim();
        if (!finalReply) {
          throw new Error('No reply text was received from the AI provider. Try sending again.');
        }
        setAiConfig((c) => ({ ...c, lastQuotaStatus: 'ok', lastSuccessISO: new Date().toISOString() }));
        return finalReply;
      } catch (err) {
        if (timedOut) {
          throw new Error('Request timed out waiting for the AI reply. Try again or switch to Gemini 3.5 Flash Lite in Settings.');
        }
        throw err;
      } finally {
        window.clearTimeout(stallTimer);
      }
    },
    [effectiveNowISO, calendarEvents, profile, proactiveAlert, tasks, notes, exams, aiConfig, sandboxMode, chats, memories, logHistory, logSecurityEvent]
  );

  const handleSendChat = async (
    overrideText?: string,
    options: boolean | { skipPreview?: boolean; skipAppendUserMsg?: boolean; replaceFromMsgId?: string } = false
  ) => {
    const opts = typeof options === 'boolean' ? { skipPreview: options } : options;
    const skipPreview = Boolean(opts.skipPreview);
    const skipAppendUserMsg = Boolean(opts.skipAppendUserMsg);
    const replaceFromMsgId = opts.replaceFromMsgId;

    const text = (overrideText ?? composerText).trim();
    if (!text || isGenerating || !activeChat) return;

    if (!overrideText) setComposerText('');
    const now = new Date().toISOString();

    if (replaceFromMsgId) {
      setChats((prev) =>
        prev.map((c) => {
          if (c.id !== activeChat.id) return c;
          const idx = c.messages.findIndex((m) => m.id === replaceFromMsgId);
          if (idx === -1) return c;
          const editedMsg: ChatMessage = {
            ...c.messages[idx],
            content: text,
            editedAtISO: now,
          };
          return {
            ...c,
            messages: [...c.messages.slice(0, idx), editedMsg],
            updatedAtISO: now,
          };
        })
      );
    } else if (!skipAppendUserMsg) {
      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        content: text,
        createdAtISO: now,
      };
      appendMessageToChat(activeChat.id, userMsg);

      // Offer safe memory suggestion for preferences/goals/commitments in non-temporary chats
      if (!activeChat.temporary && !/^remember\s+(this|that)/i.test(text)) {
        const sug = extractSafeMemorySuggestion(text, now);
        if (sug && !detectMemoryDuplicateOrConflict(memories, sug.content, sug.category).duplicate) {
          setMemorySuggestionBanner(sug);
        }
      }
    }

    setIsGenerating(true);
    setStreamingState({ threadId: activeChat.id, text: '', phase: 'thinking' });
    window.setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);

    let streamedDraft = '';
    try {
      const reply = await processConversationTurn(text, activeChat.id, skipPreview, (accumulated) => {
        streamedDraft = accumulated;
        setStreamingState({ threadId: activeChat.id, text: accumulated, phase: 'streaming' });
        chatEndRef.current?.scrollIntoView({ behavior: 'auto' });
      });
      if (reply !== '__WAIT_FOR_PREVIEW__') {
        appendMessageToChat(activeChat.id, {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: reply,
          createdAtISO: new Date().toISOString(),
          providerUsed: aiConfig.activeProvider,
          modelUsed: aiConfig.geminiModel,
        });
      }
    } catch (err) {
      const isAbort = (err as { name?: string }).name === 'AbortError';
      if (isAbort && streamedDraft.trim()) {
        appendMessageToChat(activeChat.id, {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: `${streamedDraft}\n\n*(Stopped)*`,
          createdAtISO: new Date().toISOString(),
          providerUsed: aiConfig.activeProvider,
          modelUsed: aiConfig.geminiModel,
        });
      } else if (!isAbort) {
        appendMessageToChat(activeChat.id, {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: `**Notice:** ${err instanceof Error ? err.message : 'Unable to reach AI provider.'} Your exams, notes, reminders, and local organizer remain available.`,
          createdAtISO: new Date().toISOString(),
        });
      }
    } finally {
      setIsGenerating(false);
      setStreamingState(null);
      abortControllerRef.current = null;
      window.setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  };

  // Schedule confirmation executor (with conflict check + read-back verification)
  const handleConfirmSchedule = async () => {
    if (!pendingSchedule) return;
    const endISO = new Date(
      new Date(pendingSchedule.startISO).getTime() + pendingSchedule.durationMinutes * 60_000
    ).toISOString();

    if (sandboxMode || !getAccessToken()) {
      const newEv: CalendarEventItem = {
        id: pendingSchedule.existingEventId || `cal_managed_${Date.now()}`,
        title: pendingSchedule.title,
        startISO: pendingSchedule.startISO,
        endISO,
        calendarId: 'primary',
        calendarName: 'Primary',
        description: pendingSchedule.description,
        managedByNightangle: true,
        examId: pendingSchedule.examId,
      };
      setCalendarEvents((prev) => [
        ...prev.filter((e) => e.id !== newEv.id),
        newEv,
      ]);
      logHistory('calendar_schedule', `Scheduled "${newEv.title}" (${formatISTDateTime(newEv.startISO)})`, true, { eventId: newEv.id });
      appendMessageToChat(activeChat.id, {
        id: `a_sched_${Date.now()}`,
        role: 'assistant',
        content: `Scheduled **${newEv.title}** for **${formatISTDateTime(newEv.startISO)}** (${pendingSchedule.durationMinutes} min).`,
        createdAtISO: new Date().toISOString(),
      });
      setPendingSchedule(null);
      return;
    }

    try {
      const verified = await createOrUpdateCalendarEventVerified({
        existingEventId: pendingSchedule.existingEventId,
        title: pendingSchedule.title,
        startISO: pendingSchedule.startISO,
        endISO,
        description: pendingSchedule.description,
        examId: pendingSchedule.examId,
        reminderMinutes: [30, 10],
      });
      setCalendarEvents((prev) => [...prev.filter((e) => e.id !== verified.id), verified]);
      logHistory('calendar_schedule', `Verified Calendar event "${verified.title}"`, false);
      appendMessageToChat(activeChat.id, {
        id: `a_sched_${Date.now()}`,
        role: 'assistant',
        content: `Confirmed & verified on Google Calendar: **${verified.title}** at **${formatISTDateTime(verified.startISO)}**.`,
        createdAtISO: new Date().toISOString(),
      });
    } catch (err) {
      appendMessageToChat(activeChat.id, {
        id: `a_sched_err_${Date.now()}`,
        role: 'assistant',
        content: `Could not verify Calendar write: ${err instanceof Error ? err.message : 'Unknown error'}. Retry without creating duplicates anytime.`,
        createdAtISO: new Date().toISOString(),
      });
    }
    setPendingSchedule(null);
  };

  // Reschedule exam (cancels obsolete reminders & updates any app-managed event)
  const handleRescheduleExam = (examId: string, newDateISO: string, newTime?: string) => {
    const target = exams.find((e) => e.id === examId);
    if (!target) return;
    const updated: ExamRecord = {
      ...target,
      dateISO: newDateISO,
      startTime: newTime,
      isDateOnly: !newTime,
      lastVerifiedAtISO: effectiveNowISO,
      sourceLabel: `${target.sourceLabel} (Updated)`,
    };
    const merged = mergeOrUpdateExam(exams, updated, { officialCorrection: true });
    setExams(merged.exams);
    const finalExam = merged.exams.find((e) => e.id === examId) || updated;
    setReminders((prev) => generateSpacedRemindersForExam(finalExam, prev, notes, effectiveNowISO));
    logHistory('exam_reschedule', `Moved ${target.subject} to ${formatISTDate(newDateISO)} — cancelled obsolete reminders`);
    if (activeChat) {
      appendMessageToChat(activeChat.id, {
        id: `a_move_${Date.now()}`,
        role: 'assistant',
        content: `Updated **${target.subject}** to **${formatISTDate(newDateISO)}${newTime ? ` · ${formatISTTime12(newTime)} IST` : ''}**. Cancelled all obsolete reminders for the old date so you never get an outdated “tomorrow” alert.`,
        createdAtISO: new Date().toISOString(),
      });
    }
  };

  // Dictation in composer
  const toggleDictation = () => {
    if (isDictating && dictationRef.current) {
      dictationRef.current.stop();
      setIsDictating(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setSyncNotice({ message: 'Browser dictation unavailable on this browser. Type directly or open Voice Call.', tone: 'info' });
      return;
    }
    const rec = new SR();
    rec.lang = profile.language === 'hi' ? 'hi-IN' : 'en-IN';
    rec.onresult = (ev) => {
      const txt = ev.results?.[0]?.[0]?.transcript || '';
      if (txt) setComposerText((prev) => (prev ? `${prev} ${txt}` : txt));
    };
    rec.onend = () => setIsDictating(false);
    rec.onerror = () => setIsDictating(false);
    dictationRef.current = rec;
    rec.start();
    setIsDictating(true);
  };

  // Quick tools from + menu or Plugins
  const handleRunWeatherTool = async (city: string) => {
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/tools/weather?city=${encodeURIComponent(city)}`, { headers });
      const json = (await res.json()) as {
        location?: string;
        temperatureC?: number;
        humidityPct?: number;
        windKmh?: number;
        sourceUrl?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Weather requires verified owner sign-in.');
      appendMessageToChat(activeChat.id, {
        id: `w_${Date.now()}`,
        role: 'assistant',
        content: `**Weather in ${json.location}:** ${json.temperatureC}°C · Humidity ${json.humidityPct}% · Wind ${json.windKmh} km/h ([Open-Meteo](${json.sourceUrl})).`,
        createdAtISO: new Date().toISOString(),
      });
      setActiveView('chat');
    } catch (err) {
      setSyncNotice({ message: err instanceof Error ? err.message : 'Weather check failed', tone: 'warning' });
    }
  };

  const handleRunResearchTool = async (topic: string) => {
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/tools/research?q=${encodeURIComponent(topic)}`, { headers });
      const json = (await res.json()) as {
        results?: Array<{ title: string; url: string; extract: string }>;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Web research requires verified owner sign-in.');
      const formatted = (json.results || [])
        .map((r, i) => `${i + 1}. **[${r.title}](${r.url})**${r.extract ? ` — ${r.extract}` : ''}`)
        .join('\n');
      appendMessageToChat(activeChat.id, {
        id: `res_${Date.now()}`,
        role: 'assistant',
        content: formatted ? `### Cited Research: ${topic}\n${formatted}` : `No Wikipedia summary found for "${topic}".`,
        createdAtISO: new Date().toISOString(),
      });
      setActiveView('chat');
    } catch (err) {
      setSyncNotice({ message: err instanceof Error ? err.message : 'Research check failed', tone: 'warning' });
    }
  };

  if (isCheckingAuth && !sandboxMode) {
    return (
      <div className="min-h-screen flex items-center justify-center nightangle-backdrop">
        <div className="flex flex-col items-center gap-3">
          <NightangleLogo size={42} />
          <p className="text-sm text-[#6B5B7B] dark:text-[#BBAAD0]">Checking Nightangle session…</p>
        </div>
      </div>
    );
  }

  if (needsAuth && !sandboxMode) {
    return (
      <SignedOutScreen
        onSignIn={handleSignIn}
        onStartSandbox={enterSandboxMode}
        isSigningIn={isSigningIn}
        notice={authNotice}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
      />
    );
  }

  const navItems: Array<{ id: ActiveView; label: string; icon: React.ReactNode }> = [
    { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'today', label: 'Today', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'planner', label: 'Planner', icon: <Calendar className="w-4 h-4" /> },
    { id: 'exams', label: 'Exams', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'notes', label: 'Notes', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'mail', label: 'Mail', icon: <Mail className="w-4 h-4" /> },
    { id: 'memory', label: 'Memory', icon: <User className="w-4 h-4" /> },
    { id: 'plugins', label: 'Plugins', icon: <Plug className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen h-dvh flex overflow-hidden nightangle-backdrop">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Collapsible Sidebar (Desktop) & Slide-Over Drawer (Mobile) */}
      <aside
        aria-label="Nightangle Navigation"
        className={`fixed lg:static inset-y-0 left-0 z-50 flex flex-col border-r border-[var(--na-border)] bg-[var(--na-surface)]/95 backdrop-blur-md transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0 w-72' : '-translate-x-full lg:translate-x-0'
        } ${sidebarCollapsed ? 'lg:w-[74px]' : 'lg:w-72'}`}
      >
        <div className="p-3.5 flex items-center justify-between gap-2 border-b border-[var(--na-border)]">
          <button
            type="button"
            onClick={() => setActiveView('chat')}
            className="flex items-center gap-2.5 min-w-0"
          >
            <NightangleLogo size={32} />
            {!sidebarCollapsed && (
              <span className="font-display text-base font-semibold tracking-tight truncate">
                Nightangle
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((s) => !s)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex min-h-[38px] min-w-[38px] rounded-xl items-center justify-center hover:bg-[var(--na-surface-muted)]"
          >
            <Menu className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden min-h-[40px] min-w-[40px] rounded-xl inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 space-y-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => {
                const t = createInitialThread();
                setChats((prev) => [t, ...prev]);
                setActiveChatId(t.id);
                setActiveView('chat');
                setMobileMenuOpen(false);
              }}
              className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span>New chat</span>}
            </button>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={() => {
                  const t = { ...createInitialThread(), title: 'Temporary chat', temporary: true };
                  setChats((prev) => [t, ...prev]);
                  setActiveChatId(t.id);
                  setActiveView('chat');
                  setMobileMenuOpen(false);
                }}
                title="Temporary chat (not saved to vault)"
                className="min-h-[42px] px-2.5 rounded-xl border border-[var(--na-border)] text-xs font-medium"
              >
                Temp
              </button>
            )}
          </div>

          <nav className="space-y-0.5">
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full min-h-[42px] px-3 rounded-xl flex items-center gap-2.5 text-sm transition-colors ${
                    active
                      ? 'bg-[var(--na-blush)] text-[var(--na-wine)] font-semibold'
                      : 'text-[#423452] dark:text-[#D5C9E4] hover:bg-[var(--na-surface-muted)]'
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Searchable Chat History */}
        {sidebarCollapsed ? (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--na-border)] flex justify-center">
            <button
              type="button"
              onClick={() => setChatHistoryOpen(true)}
              aria-label="Open chat history"
              title="Chat History"
              className="min-h-[42px] min-w-[42px] rounded-xl inline-flex items-center justify-center hover:bg-[var(--na-surface-muted)] text-[#423452] dark:text-[#D5C9E4]"
            >
              <History className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-2 border-t border-[var(--na-border)] pt-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B5B7B] dark:text-[#BBAAD0]">
                Chat History ({chats.length})
              </span>
              <button
                type="button"
                onClick={() => setChatHistoryOpen(true)}
                className="text-[11px] font-medium text-[var(--na-wine)] hover:underline"
              >
                Manage all
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6B5B7B]" />
              <input
                type="search"
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                placeholder="Search chats & messages…"
                aria-label="Search conversation history"
                className="w-full min-h-[36px] pl-8 pr-2.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] text-xs"
              />
            </div>
            <div className="space-y-1">
              {filteredChats.map((c) => (
                <div
                  key={c.id}
                  className={`group rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-1 text-xs ${
                    c.id === activeChat?.id ? 'bg-[var(--na-surface-muted)] font-medium' : 'hover:bg-[var(--na-surface-muted)]/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveChatId(c.id);
                      setActiveView('chat');
                      setMobileMenuOpen(false);
                    }}
                    className="flex-1 min-w-0 text-left py-0.5"
                  >
                    <div className="truncate">
                      {c.pinned ? '📌 ' : ''}{c.temporary ? '🫧 ' : ''}{c.title}
                    </div>
                    <div className="text-[10px] text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums truncate">
                      {c.messages.length} msg{c.messages.length === 1 ? '' : 's'} · {formatChatHistoryDate(c.updatedAtISO, effectiveNowISO)}
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Pin ${c.title}`}
                    onClick={() =>
                      setChats((prev) => prev.map((x) => (x.id === c.id ? { ...x, pinned: !x.pinned } : x)))
                    }
                    className="p-1 opacity-60 hover:opacity-100"
                  >
                    <Pin className="w-3 h-3" />
                  </button>
                  {chats.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Delete ${c.title}`}
                      onClick={() => {
                        const remaining = chats.filter((x) => x.id !== c.id);
                        setChats(remaining);
                        if (activeChatId === c.id && remaining[0]) setActiveChatId(remaining[0].id);
                      }}
                      className="p-1 opacity-60 hover:text-rose-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Clean 3-Zone Contract) */}
        <header className="h-14 shrink-0 border-b border-[var(--na-border)] bg-[var(--na-surface)]/85 backdrop-blur-md px-2.5 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden min-h-[42px] min-w-[42px] rounded-xl inline-flex items-center justify-center hover:bg-[var(--na-surface-muted)] shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-sm sm:text-base font-semibold truncate">
              {activeView === 'chat' ? activeChat?.title || 'Nightangle' : navItems.find((n) => n.id === activeView)?.label}
            </h1>
            {sandboxMode && (
              <span className="hidden md:inline text-xs text-[var(--na-wine)] font-medium whitespace-nowrap">
                · Sandbox (Mon 7:00 PM IST)
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setGlobalSearchOpen(true)}
              aria-label="Global workspace search (Ctrl+K)"
              title="Search workspace (Ctrl+K)"
              className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] px-2 sm:px-2.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[var(--na-surface-muted)]"
            >
              <Search className="w-4 h-4" />
              <span className="hidden md:inline">Search</span>
            </button>

            <button
              type="button"
              onClick={() => setChatHistoryOpen(true)}
              aria-label={`Open chat history (${chats.length})`}
              className="hidden sm:inline-flex min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] text-xs font-medium items-center justify-center gap-1.5 hover:bg-[var(--na-surface-muted)]"
            >
              <History className="w-4 h-4" />
              <span>History</span>
            </button>

            <button
              type="button"
              onClick={() => setVoiceModalOpen(true)}
              aria-label="Start two-way voice call"
              className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] px-2 sm:px-3 rounded-xl bg-[var(--na-wine)] text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5"
            >
              <Phone className="w-4 h-4" />
              <span className="hidden sm:inline">Call</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setBellOpen((b) => !b)}
                aria-label={`Notifications (${unreadBellCount} active)`}
                className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] px-2 sm:px-2.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] inline-flex items-center justify-center gap-1 text-xs font-medium"
              >
                <Bell className="w-4 h-4" />
                {unreadBellCount > 0 && <span className="tabular-nums text-[var(--na-wine)]">{unreadBellCount}</span>}
              </button>

              {bellOpen && (
                <div
                  role="dialog"
                  aria-label="Proactive alerts timeline"
                  className="absolute right-0 mt-2 w-80 sm:w-96 rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] shadow-xl p-4 z-50 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-sm font-semibold">Alerts & Daily Reviews</span>
                    <button type="button" onClick={() => setBellOpen(false)} aria-label="Close alerts" className="p-1">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex gap-1 text-xs">
                    {(['all', 'unread', 'exams', 'mail'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setBellFilter(f)}
                        className={`px-2.5 py-1 rounded-lg capitalize ${
                          bellFilter === f ? 'bg-[var(--na-wine)] text-white' : 'bg-[var(--na-surface-muted)]'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <div className="max-h-72 overflow-y-auto space-y-2 text-xs">
                    {reminders
                      .filter((r) => r.status !== 'cancelled')
                      .filter((r) => (bellFilter === 'unread' ? r.status === 'pending' : bellFilter === 'mail' ? false : true))
                      .slice(0, 6)
                      .map((r) => (
                        <div key={r.id} className="rounded-2xl bg-[var(--na-surface-muted)] p-2.5 space-y-1">
                          <div className="font-semibold">{r.title}</div>
                          <div>{r.message}</div>
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setReminders((prev) =>
                                  prev.map((x) => (x.id === r.id ? { ...x, status: 'done' } : x))
                                )
                              }
                              className="underline text-[var(--na-wine)]"
                            >
                              Done
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReminders((prev) =>
                                  prev.map((x) => (x.id === r.id ? { ...x, status: 'snoozed' } : x))
                                )
                              }
                              className="underline"
                            >
                              Snooze
                            </button>
                          </div>
                        </div>
                      ))}
                    {mails
                      .filter((m) => m.priority !== 'ignored')
                      .filter((m) => (bellFilter === 'unread' ? !m.reviewed : bellFilter === 'exams' ? m.category === 'exam_notice' : true))
                      .slice(0, 4)
                      .map((m) => (
                        <div key={m.id} className="rounded-2xl bg-[var(--na-surface-muted)] p-2.5 space-y-1">
                          <div className="font-semibold">{m.whatChanged}</div>
                          <div>{m.whoContacted} · {m.dueIST}</div>
                        </div>
                      ))}
                  </div>
                  <div className="pt-1 border-t border-[var(--na-border)] flex flex-wrap gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setBellOpen(false);
                        setActiveView('chat');
                        void handleSendChat('What should I do next?');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--na-surface-muted)] font-medium"
                    >
                      What next?
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBellOpen(false);
                        setActiveView('today');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[var(--na-surface-muted)] font-medium"
                    >
                      Morning / Evening Agenda
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl border border-[var(--na-border)] inline-flex items-center justify-center"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label="Sign out"
              className="min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl border border-[var(--na-border)] inline-flex items-center justify-center"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Offline, Render Wake, or Sync Status Notice */}
        {(!isOnline || syncNotice || renderWarmNotice || offlineWriteQueue.length > 0) && (
          <div className="px-4 py-2 border-b border-[var(--na-border)] bg-[var(--na-surface-muted)] text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {!isOnline && <WifiOff className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
              <span>
                {!isOnline
                  ? `Offline Mode — saved notes & draft tasks remain usable${offlineWriteQueue.length > 0 ? ` (${offlineWriteQueue.length} queued write(s) will sync on reconnect)` : ' and will sync on reconnect'}.`
                  : renderWarmNotice || syncNotice?.message}
              </span>
              {isOnline && syncNotice?.enableUrls && syncNotice.enableUrls.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {syncNotice.enableUrls.map((item) => (
                    <a
                      key={item.url}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-0.5 rounded-lg bg-[var(--na-wine)] text-white font-medium hover:opacity-90"
                    >
                      Enable {item.label}
                    </a>
                  ))}
                  <button
                    type="button"
                    onClick={() => void syncRealWorkspaceOnSignIn()}
                    className="px-2.5 py-0.5 rounded-lg border border-[var(--na-border)] bg-[var(--na-surface)] font-medium hover:opacity-90"
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
            {syncNotice && (
              <button type="button" onClick={() => setSyncNotice(null)} aria-label="Dismiss notice" className="shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Viewport Body */}
        <main className="flex-1 overflow-y-auto px-3 sm:px-6 py-5">
          <div className="max-w-4xl mx-auto">
            {activeView === 'chat' && (
              <div className="space-y-5 pb-4">
                {/* Sandbox Quick Controls Bar (Visible only in Synthetic Sandbox Mode) */}
                {sandboxMode && (
                  <div className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-surface)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <FlaskConical className="w-4 h-4 text-[var(--na-wine)]" />
                      <span>Synthetic Sandbox Clock: <strong className="tabular-nums">{formatISTDateTime(simulatedNowISO)}</strong></span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const target = exams[0];
                          if (target) handleRescheduleExam(target.id, '2026-12-18', '10:00');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--na-surface-muted)] font-medium"
                      >
                        Test: Move Exam to Friday
                      </button>
                      <button
                        type="button"
                        onClick={enterSandboxMode}
                        className="px-2.5 py-1 rounded-lg border border-[var(--na-border)]"
                      >
                        Reset Sandbox
                      </button>
                    </div>
                  </div>
                )}

                {/* Centerpiece Proactive Exam Alert Card */}
                {proactiveAlert && (
                  <ProactiveExamAlertCard
                    prompt={proactiveAlert}
                    onOpenPdf={() => {
                      if (proactiveAlert.note) setActivePdfNote(proactiveAlert.note);
                    }}
                    onStartRevision={() => {
                      const noteName = proactiveAlert.note?.fileName || 'your linked notes';
                      void handleSendChat(`Start a 40-minute revision guide for ${proactiveAlert.exam.subject} using ${noteName}, followed by a 20-minute self-quiz.`, true);
                    }}
                    onQuizMe={() => {
                      if (proactiveAlert.note) {
                        setActiveQuizNote(proactiveAlert.note);
                      } else {
                        setActiveView('notes');
                      }
                    }}
                    onSchedule60Min={() => {
                      const check = checkCalendarSlotConflict(calendarEvents, proactiveAlert.suggestedStartISO, 60);
                      setPendingSchedule({
                        title: `${proactiveAlert.exam.subject} Evening Revision`,
                        startISO: check.hasConflict && check.alternatives[0] ? check.alternatives[0].startISO : proactiveAlert.suggestedStartISO,
                        durationMinutes: 60,
                        description: `40m ${proactiveAlert.note?.fileName || 'Topics'} + 20m Self-Quiz`,
                        examId: proactiveAlert.exam.id,
                      });
                    }}
                    onSnooze={() => {
                      setDismissedProactiveKeys((prev) => {
                        const next = new Set(prev);
                        next.add(proactiveAlert.reminderId.replace('proactive_', ''));
                        return next;
                      });
                      logHistory('reminder_snooze', `Snoozed reminder for ${proactiveAlert.exam.subject}`);
                    }}
                    onCorrectDate={() => setActiveView('exams')}
                    onDone={() => {
                      setDismissedProactiveKeys((prev) => {
                        const next = new Set(prev);
                        next.add(proactiveAlert.reminderId.replace('proactive_', ''));
                        return next;
                      });
                      logHistory('reminder_done', `Marked ${proactiveAlert.exam.subject} reminder done`);
                    }}
                    onDisableReminder={() => {
                      setExams((prev) =>
                        prev.map((e) => (e.id === proactiveAlert.exam.id ? { ...e, remindersEnabled: false } : e))
                      );
                    }}
                  />
                )}

                {/* Dot-Like Companion Proactive Briefing */}
                <ProactiveBriefingPanel
                  briefing={{
                    ...dotBriefing,
                    nudges: dotBriefing.nudges.filter((n) => !dismissedNudgeIds.includes(n.id)),
                  }}
                  onActionNudge={(n) => {
                    if (n.kind === 'exam_prep') setActiveView('exams');
                    else if (n.kind === 'interview') setActiveView('mail');
                    else if (n.kind === 'ssc_focus') setActiveView('exams');
                    else if (n.kind === 'task_followup') setActiveView('today');
                    else void handleSendChat('What should I do next?');
                  }}
                  onDismissNudge={(id) => setDismissedNudgeIds((prev) => [...prev, id])}
                  onOpenWeeklyPlanInChat={() =>
                    void handleSendChat('Build a realistic weekly progress & revision plan for my BCA exams, SSC CHSL 140+ target, and upcoming interviews.')
                  }
                />

                {/* Welcome state if chat empty */}
                {(!activeChat || activeChat.messages.length === 0) && (
                  <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-6 space-y-3">
                    <h2 className="font-display text-xl font-semibold">
                      Hey{profile.preferredName ? `, ${profile.preferredName}` : ''} — what’s on your plate?
                    </h2>
                    <p className="text-sm text-[#524361] dark:text-[#C9BBD8]">
                      Ask me to break down a tough topic, check your exam schedule, parse a timetable in Hindi/Hinglish/English, or review what you should tackle next.
                    </p>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {[
                        'What should I do next?',
                        'Kal shaam 6 baje DBMS viva hai',
                        'Explain Cyclomatic Complexity step by step with an example',
                      ].map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => void handleSendChat(suggestion)}
                          className="min-h-[38px] px-3 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] hover:opacity-90"
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Chat Messages */}
                {activeChat?.messages.map((msg, msgIdx) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[82%] rounded-3xl px-4 py-3.5 border ${
                        msg.role === 'user'
                          ? 'bg-[var(--na-wine)] text-white border-transparent'
                          : 'bg-[var(--na-surface)] border-[var(--na-border)]'
                      }`}
                    >
                      {editingMsgId === msg.id ? (
                        <div className="space-y-2">
                          <textarea
                            rows={2}
                            value={editingMsgText}
                            onChange={(e) => setEditingMsgText(e.target.value)}
                            className="w-full rounded-xl bg-white/10 p-2 text-sm text-white border border-white/25"
                          />
                          <div className="flex gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                const txt = editingMsgText.trim();
                                const targetId = msg.id;
                                setEditingMsgId(null);
                                if (txt) void handleSendChat(txt, { replaceFromMsgId: targetId });
                              }}
                              className="px-3 py-1 rounded-lg bg-white text-[#5B1D3B] font-medium"
                            >
                              Resend
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMsgId(null)}
                              className="px-3 py-1 rounded-lg border border-white/30"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : msg.role === 'user' ? (
                        <div className="text-[15px] whitespace-pre-wrap">
                          {msg.content}
                          {msg.editedAtISO && <span className="ml-1.5 text-[10px] opacity-70">(edited)</span>}
                        </div>
                      ) : (
                        <Suspense fallback={<p className="text-[15px] whitespace-pre-wrap">{msg.content}</p>}>
                          <MarkdownRenderer content={msg.content} />
                        </Suspense>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-2.5 text-[11px] opacity-75">
                        <button
                          type="button"
                          onClick={() => void navigator.clipboard.writeText(msg.content)}
                          className="inline-flex items-center gap-1 hover:opacity-100"
                          aria-label="Copy message"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </button>
                        {msg.role === 'user' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingMsgText(msg.content);
                            }}
                            className="inline-flex items-center gap-1 hover:opacity-100"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {msg.role === 'assistant' && (
                          <button
                            type="button"
                            onClick={() => {
                              const precedingUser = [...(activeChat?.messages.slice(0, msgIdx) || [])]
                                .reverse()
                                .find((m) => m.role === 'user');
                              if (!precedingUser) return;
                              const userIdx = activeChat.messages.findIndex((m) => m.id === precedingUser.id);
                              setChats((prev) =>
                                prev.map((c) =>
                                  c.id === activeChat.id
                                    ? { ...c, messages: c.messages.slice(0, userIdx + 1) }
                                    : c
                                )
                              );
                              void handleSendChat(precedingUser.content, { skipPreview: true, skipAppendUserMsg: true });
                            }}
                            className="inline-flex items-center gap-1 hover:opacity-100"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Regenerate</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setChats((prev) =>
                              prev.map((c) =>
                                c.id === activeChat.id
                                  ? { ...c, messages: c.messages.filter((m) => m.id !== msg.id) }
                                  : c
                              )
                            );
                          }}
                          className="inline-flex items-center gap-1 hover:opacity-100"
                          aria-label="Delete message"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                {/* Live Typing & Streaming Assistant Bubble */}
                {isGenerating && streamingState && streamingState.threadId === activeChat?.id && (
                  <div className="flex justify-start" role="status" aria-live="polite" aria-label="Nightangle is replying">
                    <div className="max-w-[92%] sm:max-w-[82%] rounded-3xl px-4 py-3.5 border border-[var(--na-border)] bg-[var(--na-surface)] shadow-xs space-y-2">
                      <div className="flex items-center justify-between gap-4 text-[11px] font-medium text-[#6B5B7B] dark:text-[#BBAAD0]">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[var(--na-wine)] animate-pulse" />
                          <span>
                            {streamingState.text ? 'Nightangle is replying…' : 'Nightangle is thinking…'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => abortControllerRef.current?.abort()}
                          className="text-rose-600 dark:text-rose-400 hover:underline font-medium"
                        >
                          Stop
                        </button>
                      </div>

                      {streamingState.text ? (
                        <div className="space-y-1">
                          <Suspense fallback={<p className="text-[15px] whitespace-pre-wrap">{streamingState.text}</p>}>
                            <MarkdownRenderer content={streamingState.text} />
                          </Suspense>
                          <span
                            aria-hidden="true"
                            className="inline-block w-1.5 h-4 align-middle rounded-xs bg-[var(--na-wine)] animate-pulse"
                          />
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 py-1.5" aria-label="Typing indicator">
                          <span className="w-2 h-2 rounded-full bg-[var(--na-wine)] na-typing-dot" />
                          <span className="w-2 h-2 rounded-full bg-[var(--na-wine)] na-typing-dot na-typing-dot-2" />
                          <span className="w-2 h-2 rounded-full bg-[var(--na-wine)] na-typing-dot na-typing-dot-3" />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>
            )}

            <Suspense fallback={<div className="p-6 text-sm text-[#6B5B7B] dark:text-[#BBAAD0]">Loading workspace module…</div>}>
              {activeView === 'today' && (
                <div className="space-y-5">
                  <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-3">
                    <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums">
                      {formatISTDateTime(effectiveNowISO)} · {profile.timezone}
                    </div>
                    <h2 className="font-display text-xl font-semibold">Morning Agenda & Evening Review</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                      <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3.5">
                        <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">Upcoming Exams</div>
                        <div className="font-display text-2xl font-semibold tabular-nums mt-1">{exams.length}</div>
                      </div>
                      <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3.5">
                        <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">Open Tasks</div>
                        <div className="font-display text-2xl font-semibold tabular-nums mt-1">
                          {tasks.filter((t) => t.status === 'needsAction').length}
                        </div>
                      </div>
                      <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3.5">
                        <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">Urgent Mail</div>
                        <div className="font-display text-2xl font-semibold tabular-nums mt-1">
                          {mails.filter((m) => m.priority === 'urgent' && !m.reviewed).length}
                        </div>
                      </div>
                    </div>
                  </div>
                  <PlannerAndMailView
                    mode="today"
                    nowISO={effectiveNowISO}
                    events={calendarEvents}
                    tasks={tasks}
                    mails={mails}
                    applications={applications}
                    academics={academicsData}
                    onUpdateAcademics={setAcademicsData}
                    onRefreshWorkspaceMailAndCal={syncRealWorkspaceOnSignIn}
                    onScheduleEventWithPreview={(p) => setPendingSchedule(p)}
                    onAddTask={(title, dueISO) => {
                      if (sandboxMode || !getAccessToken()) {
                        setTasks((prev) => [...prev, { id: `t_${Date.now()}`, title, dueISO, status: 'needsAction' }]);
                      } else if (!isOnline) {
                        const tmpId = `offline_t_${Date.now()}`;
                        setTasks((prev) => [...prev, { id: tmpId, title, dueISO, status: 'needsAction' }]);
                        setOfflineWriteQueue((prev) => [...prev, { id: tmpId, kind: 'add_task', payload: { title, dueISO } }]);
                      } else {
                        void createGoogleTask({ title, dueISO }).then((t) => setTasks((prev) => [...prev, t]));
                      }
                    }}
                    onToggleTask={(taskId) => {
                      const target = tasks.find((t) => t.id === taskId);
                      if (!target) return;
                      const nextDone = target.status !== 'completed';
                      setTasks((prev) =>
                        prev.map((t) => (t.id === taskId ? { ...t, status: nextDone ? 'completed' : 'needsAction' } : t))
                      );
                      if (!sandboxMode && getAccessToken() && isOnline) {
                        void toggleGoogleTaskStatus(taskId, nextDone);
                      }
                    }}
                    onMarkMailReviewed={(id) => setMails((prev) => prev.map((m) => (m.id === id ? { ...m, reviewed: true } : m)))}
                    onSnoozeMail={(id) => setMails((prev) => prev.map((m) => (m.id === id ? { ...m, reviewed: true } : m)))}
                    onAddApplication={(a) => setApplications((prev) => [a, ...prev])}
                    onUpdateApplication={(a) => setApplications((prev) => prev.map((x) => (x.id === a.id ? a : x)))}
                    onDeleteApplication={(id) => setApplications((prev) => prev.filter((x) => x.id !== id))}
                    onAskAiHelper={(prompt) => {
                      setActiveView('chat');
                      void handleSendChat(prompt);
                    }}
                  />
                </div>
              )}

              {activeView === 'planner' && (
                <PlannerAndMailView
                  mode="planner"
                  nowISO={effectiveNowISO}
                  events={calendarEvents}
                  tasks={tasks}
                  mails={mails}
                  applications={applications}
                  academics={academicsData}
                  onUpdateAcademics={setAcademicsData}
                  onRefreshWorkspaceMailAndCal={syncRealWorkspaceOnSignIn}
                  onScheduleEventWithPreview={(p) => setPendingSchedule(p)}
                  onAddTask={(title, dueISO) => {
                    if (sandboxMode || !getAccessToken()) {
                      setTasks((prev) => [...prev, { id: `t_${Date.now()}`, title, dueISO, status: 'needsAction' }]);
                    } else if (!isOnline) {
                      const tmpId = `offline_t_${Date.now()}`;
                      setTasks((prev) => [...prev, { id: tmpId, title, dueISO, status: 'needsAction' }]);
                      setOfflineWriteQueue((prev) => [...prev, { id: tmpId, kind: 'add_task', payload: { title, dueISO } }]);
                    } else {
                      void createGoogleTask({ title, dueISO }).then((t) => setTasks((prev) => [...prev, t]));
                    }
                  }}
                  onToggleTask={(taskId) => {
                    const target = tasks.find((t) => t.id === taskId);
                    if (!target) return;
                    const nextDone = target.status !== 'completed';
                    setTasks((prev) =>
                      prev.map((t) => (t.id === taskId ? { ...t, status: nextDone ? 'completed' : 'needsAction' } : t))
                    );
                    if (!sandboxMode && getAccessToken() && isOnline) void toggleGoogleTaskStatus(taskId, nextDone);
                  }}
                  onMarkMailReviewed={(id) => setMails((prev) => prev.map((m) => (m.id === id ? { ...m, reviewed: true } : m)))}
                  onSnoozeMail={(id) => setMails((prev) => prev.map((m) => (m.id === id ? { ...m, reviewed: true } : m)))}
                  onAddApplication={(a) => setApplications((prev) => [a, ...prev])}
                  onUpdateApplication={(a) => setApplications((prev) => prev.map((x) => (x.id === a.id ? a : x)))}
                  onDeleteApplication={(id) => setApplications((prev) => prev.filter((x) => x.id !== id))}
                  onAskAiHelper={(prompt) => {
                    setActiveView('chat');
                    void handleSendChat(prompt);
                  }}
                />
              )}

              {activeView === 'exams' && (
                <ExamsAndTimetableView
                  exams={exams}
                  reminders={reminders}
                  notes={notes}
                  academics={academicsData}
                  mistakes={mistakes}
                  nowISO={effectiveNowISO}
                  onAddParsedExams={(rows: ParsedTimetableRow[], srcLabel, srcType) => {
                    let nextExams = [...exams];
                    let nextRems = [...reminders];
                    const sourceId = `${srcType}_${Date.now()}`;
                    for (const row of rows) {
                      const matched = matchNotesForSubject(notes, row.subject, {
                        course: row.course,
                        semester: row.semester,
                      });
                      const rec: ExamRecord = {
                        id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        course: row.course,
                        semester: row.semester,
                        subject: row.subject,
                        aliases: [],
                        kind: row.kind,
                        dateISO: row.dateISO,
                        startTime: row.startTime,
                        isDateOnly: row.isDateOnly,
                        location: row.location,
                        sourceId,
                        sourceType: srcType,
                        sourceLabel: srcLabel,
                        excerpt: row.excerpt,
                        lastVerifiedAtISO: effectiveNowISO,
                        confirmationState: row.ambiguous ? 'unconfirmed' : 'confirmed',
                        linkedNoteIds: matched.map((m) => m.note.id),
                        remindersEnabled: true,
                        revision: 1,
                      };
                      const merged = mergeOrUpdateExam(nextExams, rec);
                      nextExams = merged.exams;
                      const stored = nextExams.find((e) => e.subject === rec.subject) || rec;
                      nextRems = generateSpacedRemindersForExam(stored, nextRems, notes, effectiveNowISO);
                    }
                    setExams(nextExams);
                    setReminders(nextRems);
                    logHistory('exam_import', `Added/updated ${rows.length} exam record(s) from ${srcLabel}`);
                  }}
                  onRescheduleExam={handleRescheduleExam}
                  onResolveConflict={(examId, dateISO, startTime) => {
                    handleRescheduleExam(examId, dateISO, startTime);
                  }}
                  onToggleExamReminders={(examId) => {
                    setExams((prev) =>
                      prev.map((e) => (e.id === examId ? { ...e, remindersEnabled: !e.remindersEnabled } : e))
                    );
                  }}
                  onDeleteExam={(examId) => {
                    setExams((prev) => prev.filter((e) => e.id !== examId));
                    setReminders((prev) => prev.filter((r) => r.examId !== examId));
                  }}
                  onOpenNote={(note) => setActivePdfNote(note)}
                  onUpdateAcademics={setAcademicsData}
                  onAddMistake={(entry) => setMistakes((prev) => [entry, ...prev])}
                  onDeleteMistake={(id) => setMistakes((prev) => prev.filter((m) => m.id !== id))}
                />
              )}

              {activeView === 'notes' && (
                <NotesLibraryView
                  notes={notes}
                  exams={exams}
                  onAddNote={(note, linkExamId) => {
                    setNotes((prev) => [note, ...prev]);
                    if (linkExamId) {
                      setExams((prev) =>
                        prev.map((ex) =>
                          ex.id === linkExamId
                            ? { ...ex, linkedNoteIds: [...new Set([...ex.linkedNoteIds, note.id])] }
                            : ex
                        )
                      );
                    }
                  }}
                  onUpdateNote={(updated) => setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))}
                  onDeleteNote={(noteId) => {
                    setNotes((prev) => prev.filter((n) => n.id !== noteId));
                    setExams((prev) =>
                      prev.map((ex) => ({
                        ...ex,
                        linkedNoteIds: ex.linkedNoteIds.filter((id) => id !== noteId),
                      }))
                    );
                  }}
                  onOpenNoteModal={(note) => setActivePdfNote(note)}
                  onGenerateQuizFromNote={(note) => setActiveQuizNote(note)}
                />
              )}

              {activeView === 'mail' && (
                <PlannerAndMailView
                  mode="mail"
                  nowISO={effectiveNowISO}
                  events={calendarEvents}
                  tasks={tasks}
                  mails={mails}
                  applications={applications}
                  academics={academicsData}
                  onUpdateAcademics={setAcademicsData}
                  onRefreshWorkspaceMailAndCal={syncRealWorkspaceOnSignIn}
                  onScheduleEventWithPreview={(p) => setPendingSchedule(p)}
                  onAddTask={(title, dueISO) => {
                    if (sandboxMode || !getAccessToken()) {
                      setTasks((prev) => [...prev, { id: `t_${Date.now()}`, title, dueISO, status: 'needsAction' }]);
                    } else if (!isOnline) {
                      const tmpId = `offline_t_${Date.now()}`;
                      setTasks((prev) => [...prev, { id: tmpId, title, dueISO, status: 'needsAction' }]);
                      setOfflineWriteQueue((prev) => [...prev, { id: tmpId, kind: 'add_task', payload: { title, dueISO } }]);
                    } else {
                      void createGoogleTask({ title, dueISO }).then((t) => setTasks((prev) => [...prev, t]));
                    }
                  }}
                  onToggleTask={(taskId) => {
                    const target = tasks.find((t) => t.id === taskId);
                    if (!target) return;
                    const nextDone = target.status !== 'completed';
                    setTasks((prev) =>
                      prev.map((t) => (t.id === taskId ? { ...t, status: nextDone ? 'completed' : 'needsAction' } : t))
                    );
                  }}
                  onMarkMailReviewed={(id) => setMails((prev) => prev.map((m) => (m.id === id ? { ...m, reviewed: true } : m)))}
                  onSnoozeMail={(id) => setMails((prev) => prev.map((m) => (m.id === id ? { ...m, reviewed: true } : m)))}
                  onAddApplication={(a) => setApplications((prev) => [a, ...prev])}
                  onUpdateApplication={(a) => setApplications((prev) => prev.map((x) => (x.id === a.id ? a : x)))}
                  onDeleteApplication={(id) => setApplications((prev) => prev.filter((x) => x.id !== id))}
                  onAskAiHelper={(prompt) => {
                    setActiveView('chat');
                    void handleSendChat(prompt);
                  }}
                />
              )}

              {activeView === 'memory' && (
                <MemoryAndProfileView
                  profile={profile}
                  memories={memories}
                  onUpdateProfile={setProfile}
                  onAddMemory={(item) => {
                    const now = new Date().toISOString();
                    setMemories((prev) => [{ ...item, id: `mem_${Date.now()}`, createdAtISO: now, updatedAtISO: now }, ...prev]);
                  }}
                  onEditMemory={(id, content, category) => {
                    const now = new Date().toISOString();
                    setMemories((prev) =>
                      prev.map((m) => (m.id === id ? { ...m, content, category, updatedAtISO: now } : m))
                    );
                  }}
                  onApproveMemory={(id) =>
                    setMemories((prev) => prev.map((m) => (m.id === id ? { ...m, status: 'active' } : m)))
                  }
                  onDeleteMemory={(id) => setMemories((prev) => prev.filter((m) => m.id !== id))}
                  onImportBackup={(parsed: ParsedBackupImport, sel: BackupSelection) => {
                    if (sel.memories && parsed.memories.length > 0) {
                      setMemories((prev) => [...parsed.memories, ...prev]);
                    }
                    if (sel.chats && parsed.chats.length > 0) {
                      setChats((prev) => mergeChatThreads(prev, parsed.chats));
                    }
                    if (sel.tasks && parsed.tasks.length > 0) {
                      setTasks((prev) => [...parsed.tasks, ...prev]);
                    }
                    if (sel.academics && parsed.academicsData) {
                      setAcademicsData(parsed.academicsData);
                    }
                    if (sel.profile && parsed.profile) {
                      setProfile(parsed.profile);
                    }
                    logHistory('backup_restore', 'Restored selected workspace backup sections.');
                  }}
                  buildExportSnapshotJson={(sel: BackupSelection) =>
                    JSON.stringify(
                      {
                        exportedAtISO: new Date().toISOString(),
                        ...(sel.profile ? { profile } : {}),
                        ...(sel.memories ? { memories } : {}),
                        ...(sel.chats ? { chats: chats.filter((c) => !c.temporary) } : {}),
                        ...(sel.tasks ? { tasks } : {}),
                        ...(sel.academics ? { exams, notes, mistakes, academicsData } : {}),
                      },
                      null,
                      2
                    )
                  }
                />
              )}

              {(activeView === 'plugins' || activeView === 'settings') && (
                <PluginsAndSettingsView
                  tab={activeView}
                  profile={profile}
                  aiConfig={aiConfig}
                  workerStatus={workerStatus}
                  customPlugins={customPlugins}
                  history={history}
                  securityLogs={securityLogs}
                  exportSnapshotJson={JSON.stringify(snapshot, null, 2)}
                  connectorStates={connectorStates}
                  disconnectedConnectors={disconnectedConnectors}
                  onToggleConnectorConnection={(key) => {
                    setDisconnectedConnectors((prev) =>
                      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
                    );
                    logSecurityEvent('connector_toggled', `Toggled ${key} connector visibility.`, 'info');
                  }}
                  onRetryWorkspaceSync={() => void syncRealWorkspaceOnSignIn()}
                  onUpdateProfile={setProfile}
                  onUpdateAiConfig={setAiConfig}
                  onUpdateWorkerStatus={setWorkerStatus}
                  onAddPlugin={(p) => setCustomPlugins((prev) => [p, ...prev])}
                  onTogglePlugin={(id) =>
                    setCustomPlugins((prev) => prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)))
                  }
                  onDeletePlugin={(id) => setCustomPlugins((prev) => prev.filter((p) => p.id !== id))}
                  onSendTestToMyself={() => {
                    const now = new Date().toISOString();
                    const verifiedOwner = getVerifiedOwnerEmail() || 'your verified account';
                    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                      new Notification('Nightangle Test Delivery', {
                        body: `Verified delivery channel for ${verifiedOwner}.`,
                        icon: '/icon.svg',
                      });
                    }
                    setReminders((prev) => [
                      {
                        id: `rem_test_${Date.now()}`,
                        examId: exams[0]?.id || 'test',
                        subject: 'Self-Test Alert',
                        windowType: 'custom',
                        scheduledAtISO: now,
                        title: 'Nightangle Test Delivery',
                        message: `Verified in-app delivery to ${verifiedOwner}. For closed-app email delivery, run testRun() in Apps Script.`,
                        dedupKey: `test_${Date.now()}`,
                        status: 'delivered',
                        sourceId: 'manual_test',
                        sourceLabel: 'User Click Test',
                        excerpt: 'Manual Send test to myself click',
                        occurrence: now.slice(0, 10),
                        revision: 1,
                        channelsDelivered: ['timeline'],
                        createdAtISO: now,
                        updatedAtISO: now,
                      },
                      ...prev,
                    ]);
                    setBellOpen(true);
                  }}
                  onUndoAction={(historyId) => {
                    const h = history.find((x) => x.id === historyId);
                    if (!h || h.undone) return;
                    if (h.actionType === 'calendar_schedule' && h.payload?.eventId) {
                      setCalendarEvents((prev) => prev.filter((e) => e.id !== h.payload!.eventId));
                    }
                    setHistory((prev) => prev.map((x) => (x.id === historyId ? { ...x, undone: true } : x)));
                  }}
                  onRunResearchTool={handleRunResearchTool}
                  onRunWeatherTool={handleRunWeatherTool}
                />
              )}
            </Suspense>
          </div>
        </main>

        {/* Bottom Sticky Chat Composer (Only in Chat View) */}
        {activeView === 'chat' && (
          <div className="shrink-0 border-t border-[var(--na-border)] bg-[var(--na-surface)]/92 backdrop-blur-md px-3 sm:px-6 py-2.5">
            <div className="max-w-4xl mx-auto relative">
              {memorySuggestionBanner && (
                <div className="mb-2 rounded-2xl border border-[var(--na-border)] bg-[var(--na-blush)]/60 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#1C1426] dark:text-[#F4EFF9]">
                    Save to memory? <strong>“{memorySuggestionBanner.content}”</strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMemories((prev) => [{ ...memorySuggestionBanner, status: 'active' }, ...prev]);
                        setMemorySuggestionBanner(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--na-wine)] text-white font-medium"
                    >
                      Save Memory
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemorySuggestionBanner(null)}
                      className="px-2 py-1 rounded-lg border border-[var(--na-border)]"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
              {composerMenuOpen && (
                <div
                  role="menu"
                  aria-label="Composer plugins and attachments"
                  className="absolute bottom-full left-0 mb-2 w-72 rounded-2xl border border-[var(--na-border)] bg-[var(--na-surface)] shadow-xl p-2 space-y-1 text-xs z-40"
                >
                  <label className="w-full min-h-[40px] px-3 rounded-xl hover:bg-[var(--na-surface-muted)] flex items-center gap-2 cursor-pointer">
                    <Paperclip className="w-4 h-4 text-[var(--na-wine)]" />
                    <span>Attach PDF / Timetable file</span>
                    <input
                      type="file"
                      accept="application/pdf"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        setComposerMenuOpen(false);
                        if (!file) return;
                        const buf = await file.arrayBuffer();
                        const { extractPdfTextFromBuffer } = await import('./services/pdfTools');
                        const { text, pageCount } = await extractPdfTextFromBuffer(buf, 8);
                        const now = new Date().toISOString();
                        const note: NoteRecord = {
                          id: `note_chat_${Date.now()}`,
                          title: file.name.replace(/\.pdf$/i, ''),
                          subject: file.name.split(' ')[0] || 'Study',
                          aliases: [],
                          category: 'detailed_notes',
                          fileName: file.name,
                          mimeType: 'application/pdf',
                          localBlobUrl: URL.createObjectURL(file),
                          verifiedStatus: 'verified',
                          pageRange: `1-${pageCount} pp.`,
                          extractedText: text,
                          lastVerifiedAtISO: now,
                          updatedAtISO: now,
                        };
                        setNotes((prev) => [note, ...prev]);
                        appendMessageToChat(activeChat.id, {
                          id: `att_${Date.now()}`,
                          role: 'assistant',
                          content: `Imported **${file.name}** (${pageCount} pages) into your Notes library. Ask me to quiz you or link it to an exam.`,
                          createdAtISO: now,
                        });
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setComposerMenuOpen(false);
                      setActiveView('plugins');
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl hover:bg-[var(--na-surface-muted)] flex items-center gap-2 text-left"
                  >
                    <Plug className="w-4 h-4 text-[var(--na-violet)]" />
                    <span>Open Plugins & Connectors</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setComposerMenuOpen(false);
                      void handleSendChat('What should I do next?');
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl hover:bg-[var(--na-surface-muted)] flex items-center gap-2 text-left"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>What should I do next?</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setComposerMenuOpen(false);
                      void handleRunWeatherTool('Delhi');
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl hover:bg-[var(--na-surface-muted)] flex items-center gap-2 text-left"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Insert Delhi Weather</span>
                  </button>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendChat();
                }}
                className="flex items-end gap-2"
              >
                <button
                  type="button"
                  onClick={() => setComposerMenuOpen((o) => !o)}
                  aria-label="Open composer plugins and attachments menu"
                  aria-expanded={composerMenuOpen}
                  className="min-h-[44px] min-w-[44px] rounded-2xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] inline-flex items-center justify-center shrink-0 hover:opacity-90"
                >
                  <Plus className="w-5 h-5" />
                </button>

                <textarea
                  rows={1}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendChat();
                    }
                  }}
                  placeholder="Ask Nightangle…"
                  aria-label="Message Nightangle"
                  className="flex-1 min-h-[44px] max-h-36 rounded-2xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3.5 py-2.5 text-[15px] leading-snug resize-none"
                />

                <button
                  type="button"
                  onClick={toggleDictation}
                  aria-label={isDictating ? 'Stop voice dictation' : 'Start voice dictation'}
                  className={`min-h-[44px] min-w-[44px] rounded-2xl border border-[var(--na-border)] inline-flex items-center justify-center shrink-0 ${
                    isDictating ? 'bg-rose-600 text-white' : 'bg-[var(--na-surface-muted)]'
                  }`}
                >
                  {isDictating ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>

                {isGenerating ? (
                  <button
                    type="button"
                    onClick={() => abortControllerRef.current?.abort()}
                    aria-label="Stop generating"
                    className="min-h-[44px] min-w-[44px] rounded-2xl bg-rose-600 text-white inline-flex items-center justify-center shrink-0"
                  >
                    <Square className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    aria-label="Send message"
                    className="min-h-[44px] min-w-[44px] rounded-2xl bg-[var(--na-wine)] text-white inline-flex items-center justify-center shrink-0 hover:opacity-95"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Lazy Modals — downloaded only when opened */}
      <Suspense fallback={null}>
        {voiceModalOpen && (
          <VoiceCallModal
            open={voiceModalOpen}
            onClose={() => setVoiceModalOpen(false)}
            language={profile.language}
            onSendTurn={async (spokenText) => {
              appendMessageToChat(activeChat.id, {
                id: `vu_${Date.now()}`,
                role: 'user',
                content: spokenText,
                createdAtISO: new Date().toISOString(),
              });
              const reply = await processConversationTurn(spokenText, activeChat.id, true);
              appendMessageToChat(activeChat.id, {
                id: `va_${Date.now()}`,
                role: 'assistant',
                content: reply,
                createdAtISO: new Date().toISOString(),
              });
              return reply;
            }}
          />
        )}

        {wizardOpen && (
          <FirstRunWizardModal
            open={wizardOpen}
            profile={profile}
            onSaveProfile={setProfile}
            onClose={() => setWizardOpen(false)}
          />
        )}

        {activePdfNote && (
          <PdfViewerModal note={activePdfNote} onClose={() => setActivePdfNote(null)} />
        )}

        {activeQuizNote && (
          <GroundedQuizModal
            note={activeQuizNote}
            onClose={() => setActiveQuizNote(null)}
            onLogMistake={(entry) => setMistakes((prev) => [entry, ...prev])}
          />
        )}

        {chatHistoryOpen && (
          <ChatHistoryModal
            open={chatHistoryOpen}
            chats={chats}
            activeChatId={activeChat?.id || ''}
            nowISO={effectiveNowISO}
            onClose={() => setChatHistoryOpen(false)}
            onSelectChat={(chatId) => {
              setActiveChatId(chatId);
              setActiveView('chat');
            }}
            onNewChat={(temporary = false) => {
              const t = temporary
                ? { ...createInitialThread(), title: 'Temporary chat', temporary: true }
                : createInitialThread();
              setChats((prev) => [t, ...prev]);
              setActiveChatId(t.id);
              setActiveView('chat');
            }}
            onTogglePin={(chatId) =>
              setChats((prev) => prev.map((x) => (x.id === chatId ? { ...x, pinned: !x.pinned } : x)))
            }
            onToggleArchive={(chatId) =>
              setChats((prev) => prev.map((x) => (x.id === chatId ? { ...x, archived: !x.archived } : x)))
            }
            onRenameChat={(chatId, newTitle) =>
              setChats((prev) => prev.map((x) => (x.id === chatId ? { ...x, title: newTitle } : x)))
            }
            onDeleteChat={(chatId) => {
              const remaining = chats.filter((x) => x.id !== chatId);
              setChats(remaining);
              if (activeChatId === chatId && remaining[0]) setActiveChatId(remaining[0].id);
            }}
          />
        )}

        {globalSearchOpen && (
          <GlobalSearchModal
            open={globalSearchOpen}
            onClose={() => setGlobalSearchOpen(false)}
            chats={chats}
            notes={notes}
            exams={exams}
            tasks={tasks}
            applications={applications}
            memories={memories}
            onNavigateHit={(hit: SearchHit) => {
              if (hit.kind === 'chat') {
                setActiveChatId(hit.targetId);
                setActiveView('chat');
              } else if (hit.kind === 'note') {
                const target = notes.find((n) => n.id === hit.targetId);
                setActiveView('notes');
                if (target) setActivePdfNote(target);
              } else if (hit.kind === 'exam') {
                setActiveView('exams');
              } else if (hit.kind === 'task') {
                setActiveView('today');
              } else if (hit.kind === 'application') {
                setActiveView('mail');
              } else if (hit.kind === 'memory') {
                setActiveView('memory');
              }
            }}
          />
        )}
      </Suspense>

      {/* Explicit Calendar Schedule Confirmation Dialog */}
      {pendingSchedule && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Calendar schedule"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-6 space-y-4 shadow-xl text-sm">
            <h2 className="font-display text-lg font-semibold">Confirm Calendar Write</h2>
            <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3.5 space-y-1 text-xs">
              <div><strong>Event:</strong> {pendingSchedule.title}</div>
              <div className="tabular-nums"><strong>Local Date & Time:</strong> {formatISTDateTime(pendingSchedule.startISO)}</div>
              <div className="tabular-nums"><strong>Duration:</strong> {pendingSchedule.durationMinutes} minutes</div>
              <div><strong>Calendar:</strong> Primary ({getVerifiedOwnerEmail() || 'Primary owner'})</div>
              <div><strong>Participants:</strong> Only you</div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingSchedule(null)}
                className="min-h-[42px] px-4 rounded-xl border border-[var(--na-border)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmSchedule()}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--na-wine)] text-white font-medium inline-flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Confirm & Save</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Privacy Review Before Sending Context to External AI */}
      {pendingContextPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Review context before sending to AI"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-6 space-y-4 shadow-xl text-sm">
            <h2 className="font-display text-lg font-semibold">Review What Leaves Nightangle</h2>
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
              Provider: <strong>{aiConfig.activeProvider}</strong> ({aiConfig.geminiModel}).{' '}
              {activeChat?.temporary
                ? 'Temporary chat: zero long-term memories attached.'
                : `${memories.filter((m) => m.status === 'active').slice(0, 8).length} active memory items included. No raw Gmail or Drive files leave Nightangle.`}
            </p>
            <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3 text-xs whitespace-pre-wrap">
              {pendingContextPreview.prompt}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  logSecurityEvent('ai_context_cancelled', 'Cancelled sending message to external AI.', 'info');
                  setPendingContextPreview(null);
                }}
                className="min-h-[42px] px-4 rounded-xl border border-[var(--na-border)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const p = pendingContextPreview;
                  setPendingContextPreview(null);
                  logSecurityEvent('ai_context_approved', `Approved context preview for ${aiConfig.activeProvider}.`, 'info');
                  void handleSendChat(p.prompt, {
                    skipPreview: true,
                    skipAppendUserMsg: Boolean(p.userAlreadyAppended),
                  });
                }}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--na-wine)] text-white font-medium"
              >
                Approve & Send
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
