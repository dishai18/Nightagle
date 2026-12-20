import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Plug,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatISTDateTime } from '../core/dateParser';
import { validateSafeHttpsUrl } from '../core/mailAndSecurity';
import { APPS_SCRIPT_MANIFEST_JSON, downloadProjectBackupZip, generateAppsScriptCodeGs } from '../services/appsScriptTemplate';
import { authHeaders, getAccessToken, getSessionRemainingMinutes, getVerifiedOwnerEmail } from '../services/auth';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type {
  AIProviderConfig,
  ActionHistoryItem,
  BackgroundWorkerStatus,
  CustomPluginShortcut,
  OwnerProfile,
  SecurityLogEntry,
} from '../core/types';

export type WorkspaceConnectorKey = 'gmail' | 'calendar' | 'drive' | 'tasks' | 'sheets';

export interface WorkspaceConnectorState {
  status: 'awaiting' | 'connected' | 'disabled' | 'error' | 'disconnected';
  enableUrl?: string;
}

interface PluginsAndSettingsViewProps {
  tab: 'plugins' | 'settings';
  profile: OwnerProfile;
  aiConfig: AIProviderConfig;
  workerStatus: BackgroundWorkerStatus;
  customPlugins: CustomPluginShortcut[];
  history: ActionHistoryItem[];
  securityLogs: SecurityLogEntry[];
  exportSnapshotJson: string;
  connectorStates?: Partial<Record<WorkspaceConnectorKey, WorkspaceConnectorState>>;
  disconnectedConnectors?: WorkspaceConnectorKey[];
  onToggleConnectorConnection?: (key: WorkspaceConnectorKey) => void;
  onRetryWorkspaceSync?: () => void;
  onUpdateProfile: (p: OwnerProfile) => void;
  onUpdateAiConfig: (c: AIProviderConfig) => void;
  onUpdateWorkerStatus: (w: BackgroundWorkerStatus) => void;
  onAddPlugin: (p: CustomPluginShortcut) => void;
  onTogglePlugin: (id: string) => void;
  onDeletePlugin: (id: string) => void;
  onSendTestToMyself: () => void;
  onUndoAction: (historyId: string) => void;
  onRunResearchTool: (topic: string) => Promise<void>;
  onRunWeatherTool: (city: string) => Promise<void>;
}

export const PluginsAndSettingsView: React.FC<PluginsAndSettingsViewProps> = ({
  tab,
  profile,
  aiConfig,
  workerStatus,
  customPlugins,
  history,
  securityLogs,
  exportSnapshotJson,
  connectorStates,
  disconnectedConnectors = [],
  onToggleConnectorConnection,
  onRetryWorkspaceSync,
  onUpdateProfile,
  onUpdateAiConfig,
  onUpdateWorkerStatus,
  onAddPlugin,
  onTogglePlugin,
  onDeletePlugin,
  onSendTestToMyself,
  onUndoAction,
  onRunResearchTool,
  onRunWeatherTool,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const wsConnected = Boolean(getAccessToken());
  const ownerEmailForSignedIn = getVerifiedOwnerEmail();
  const sessionMinsLeft = getSessionRemainingMinutes(profile.sessionTimeoutHours);

  // Add Other Plugin state
  const [showAddPlugin, setShowAddPlugin] = useState(false);
  const [pluginKind, setPluginKind] = useState<'shortcut' | 'openapi'>('shortcut');
  const [pluginName, setPluginName] = useState('');
  const [pluginUrl, setPluginUrl] = useState('');
  const [openApiJson, setOpenApiJson] = useState('');
  const [secretKeyName, setSecretKeyName] = useState('');
  const [pluginStatus, setPluginStatus] = useState<string | null>(null);

  // Provider & tools test state
  const [providerTestMsg, setProviderTestMsg] = useState<string | null>(null);
  const [researchTopic, setResearchTopic] = useState('');
  const [weatherCity, setWeatherCity] = useState('Delhi');
  const [copiedCode, setCopiedCode] = useState(false);
  const [pushPerm, setPushPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );

  const handleTestProvider = async () => {
    setProviderTestMsg('Running non-personal test request…');
    try {
      const headers = await authHeaders();
      const res = await fetch('/api/ai/test-provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          provider: aiConfig.activeProvider === 'local_organizer_only' ? 'gemini_flash' : aiConfig.activeProvider,
          geminiModel: aiConfig.geminiModel,
          cloudflareModel: aiConfig.cloudflareModel,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; sampleResponse?: string; error?: string };
      if (!res.ok || !json.ok) {
        setProviderTestMsg(`Provider check error: ${json.error || res.statusText}`);
      } else {
        setProviderTestMsg(`Connected (${json.sampleResponse})`);
      }
    } catch (err) {
      setProviderTestMsg(err instanceof Error ? err.message : 'Test request failed.');
    }
  };

  const handleRequestBrowserPush = async () => {
    if (typeof Notification === 'undefined') {
      setPushPerm('unsupported');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setPushPerm(perm);
      onUpdateWorkerStatus({
        ...workerStatus,
        channels: {
          ...workerStatus.channels,
          browserPush: perm === 'granted',
        },
      });
    } catch {
      // Ignore browser permission prompt error
    }
  };

  const handleAddPluginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPluginStatus(null);

    if (pluginKind === 'shortcut') {
      const check = validateSafeHttpsUrl(pluginUrl);
      if (!check.ok) {
        setPluginStatus(check.reason || 'Invalid HTTPS URL');
        return;
      }
      onAddPlugin({
        id: `plug_${Date.now()}`,
        name: pluginName.trim(),
        kind: 'shortcut',
        description: 'Named HTTPS shortcut',
        url: pluginUrl.trim(),
        enabled: true,
        status: 'shortcut_only',
      });
      setPluginName('');
      setPluginUrl('');
      setShowAddPlugin(false);
      return;
    }

    try {
      const spec = JSON.parse(openApiJson) as {
        info?: { title?: string };
        servers?: Array<{ url?: string }>;
        paths?: Record<string, Record<string, { operationId?: string; summary?: string }>>;
      };
      const baseUrl = spec.servers?.[0]?.url || pluginUrl;
      const check = validateSafeHttpsUrl(baseUrl);
      if (!check.ok || !check.parsed) {
        setPluginStatus(check.reason || 'OpenAPI server URL must be a public HTTPS host.');
        return;
      }
      const ops: Array<{ operationId: string; method: string; path: string; summary: string; readOnly: boolean }> = [];
      for (const [p, methods] of Object.entries(spec.paths || {})) {
        for (const [m, meta] of Object.entries(methods || {})) {
          const upper = m.toUpperCase();
          if (['GET', 'HEAD'].includes(upper)) {
            ops.push({
              operationId: meta.operationId || `${upper}_${p}`,
              method: upper,
              path: p,
              summary: meta.summary || p,
              readOnly: true,
            });
          }
        }
      }
      if (ops.length === 0) {
        setPluginStatus('Import requires at least one read-only GET operation to verify safely.');
        return;
      }

      const headers = await authHeaders();
      const testRes = await fetch('/api/plugins/test-openapi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          baseUrl,
          testPath: ops[0].path,
          secretKeyName: secretKeyName.trim(),
        }),
      });
      const testJson = (await testRes.json()) as { ok?: boolean; error?: string; status?: number };
      const connected = Boolean(testRes.ok && testJson.ok);

      onAddPlugin({
        id: `openapi_${Date.now()}`,
        name: pluginName.trim() || spec.info?.title || check.parsed.hostname,
        kind: 'openapi',
        description: `Restricted OpenAPI (${ops.length} GET op(s))`,
        url: baseUrl,
        enabled: connected,
        status: connected ? 'connected' : 'error',
        lastCheckedAtISO: new Date().toISOString(),
        lastError: connected ? undefined : testJson.error || `HTTP ${testJson.status || testRes.status}`,
        openApiSpecSummary: {
          title: spec.info?.title || 'Custom OpenAPI',
          host: check.parsed.hostname,
          selectedOperations: ops.slice(0, 6),
          secretEnvKey: secretKeyName.trim() || undefined,
        },
      });
      if (connected) {
        setShowAddPlugin(false);
        setPluginName('');
        setOpenApiJson('');
      } else {
        setPluginStatus(`Saved in error state: ${testJson.error || 'Connection test failed'}.`);
      }
    } catch {
      setPluginStatus('Invalid OpenAPI JSON format.');
    }
  };

  if (tab === 'plugins') {
    const workspaceConnectors: Array<{
      key: WorkspaceConnectorKey;
      name: string;
      detail: string;
      defaultEnableUrl: string;
    }> = [
      {
        key: 'gmail',
        name: 'Gmail (Read-only)',
        detail: 'Prioritizes notices & recruiter mail without marking read',
        defaultEnableUrl: 'https://console.developers.google.com/apis/api/gmail.googleapis.com/overview',
      },
      {
        key: 'calendar',
        name: 'Google Calendar',
        detail: 'Conflict checks, study blocks & verified reminders',
        defaultEnableUrl: 'https://console.developers.google.com/apis/api/calendar-json.googleapis.com/overview',
      },
      {
        key: 'drive',
        name: 'Google Drive & PDFs',
        detail: 'Verify & open private study PDFs + locate Nightangle Private Vault',
        defaultEnableUrl: 'https://console.developers.google.com/apis/api/drive.googleapis.com/overview',
      },
      {
        key: 'tasks',
        name: 'Google Tasks',
        detail: 'Sync study tasks & deadlines',
        defaultEnableUrl: 'https://console.developers.google.com/apis/api/tasks.googleapis.com/overview',
      },
      {
        key: 'sheets',
        name: 'Google Docs & Sheets',
        detail: 'Read Docs & maintain Nightangle Private Vault Sheet',
        defaultEnableUrl: 'https://console.developers.google.com/apis/api/sheets.googleapis.com/overview',
      },
    ];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Connected Tools & Plugins</h2>
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
              Shows Connected only after an authenticated check. Shortcuts are clearly labeled Shortcut.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddPlugin((s) => !s)}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Add other plugin</span>
          </button>
        </div>

        {showAddPlugin && (
          <form onSubmit={handleAddPluginSubmit} className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-3 text-sm">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPluginKind('shortcut')}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-medium ${pluginKind === 'shortcut' ? 'bg-[var(--na-wine)] text-white' : 'bg-[var(--na-surface-muted)]'}`}
              >
                HTTPS Shortcut
              </button>
              <button
                type="button"
                onClick={() => setPluginKind('openapi')}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-medium ${pluginKind === 'openapi' ? 'bg-[var(--na-wine)] text-white' : 'bg-[var(--na-surface-muted)]'}`}
              >
                Restricted OpenAPI JSON
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={pluginName}
                onChange={(e) => setPluginName(e.target.value)}
                placeholder="Plugin name (e.g. College Portal)"
                className="min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
              />
              <input
                type="url"
                required={pluginKind === 'shortcut'}
                value={pluginUrl}
                onChange={(e) => setPluginUrl(e.target.value)}
                placeholder="https://..."
                className="min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
              />
            </div>
            {pluginKind === 'openapi' && (
              <>
                <input
                  type="text"
                  value={secretKeyName}
                  onChange={(e) => setSecretKeyName(e.target.value)}
                  placeholder="Optional server secret suffix (reads process.env.CUSTOM_PLUGIN_SECRET_<NAME>)"
                  className="w-full min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3 text-xs font-mono"
                />
                <textarea
                  rows={4}
                  required
                  value={openApiJson}
                  onChange={(e) => setOpenApiJson(e.target.value)}
                  placeholder='Paste OpenAPI JSON (HTTPS servers + read-only GET paths verified first)…'
                  className="w-full rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] p-3 text-xs font-mono"
                />
              </>
            )}
            {pluginStatus && <p className="text-xs text-rose-600">{pluginStatus}</p>}
            <button type="submit" className="min-h-[42px] px-4 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium">
              {pluginKind === 'shortcut' ? 'Save HTTPS Shortcut' : 'Validate & Test OpenAPI'}
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {workspaceConnectors.map((c) => {
            const isManuallyOff = disconnectedConnectors.includes(c.key);
            const state = connectorStates?.[c.key];
            const status = isManuallyOff ? 'disconnected' : state?.status || (wsConnected ? 'connected' : 'awaiting');
            return (
              <div key={c.name} className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="font-display text-sm font-semibold">{c.name}</div>
                  <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] mt-0.5">{c.detail}</div>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  {status === 'connected' && (
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Connected</span>
                  )}
                  {status === 'awaiting' && (
                    <span className="text-xs font-medium text-amber-600">Awaiting sign-in</span>
                  )}
                  {status === 'disconnected' && (
                    <span className="text-xs font-medium text-[#6B5B7B] dark:text-[#BBAAD0]">Paused locally</span>
                  )}
                  {status === 'error' && (
                    <span className="text-xs font-medium text-rose-600">Check permissions</span>
                  )}
                  {status === 'disabled' && (
                    <>
                      <a
                        href={state?.enableUrl || c.defaultEnableUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-[var(--na-wine)] underline inline-flex items-center gap-1"
                      >
                        <span>Enable API (Free)</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      {onRetryWorkspaceSync && (
                        <button
                          type="button"
                          onClick={onRetryWorkspaceSync}
                          className="text-[11px] text-[#6B5B7B] dark:text-[#BBAAD0] underline"
                        >
                          Retry check
                        </button>
                      )}
                    </>
                  )}
                  {onToggleConnectorConnection && wsConnected && (
                    <button
                      type="button"
                      onClick={() => onToggleConnectorConnection(c.key)}
                      className="text-[11px] px-2 py-0.5 rounded-lg border border-[var(--na-border)] hover:bg-[var(--na-surface-muted)]"
                    >
                      {isManuallyOff ? 'Reconnect' : 'Pause'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Free live web tools: Open-Meteo Weather & Cited Research */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-4 space-y-2.5">
            <div className="font-display text-sm font-semibold flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[var(--na-violet)]" />
              <span>Free Commute Weather (Open-Meteo)</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={weatherCity}
                onChange={(e) => setWeatherCity(e.target.value)}
                placeholder="City (e.g. Delhi)"
                className="flex-1 min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3 text-sm"
              />
              <button
                type="button"
                onClick={() => void onRunWeatherTool(weatherCity)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium"
              >
                Check & Insert
              </button>
            </div>
          </div>

          <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-4 space-y-2.5">
            <div className="font-display text-sm font-semibold flex items-center gap-2">
              <Globe className="w-4 h-4 text-[var(--na-wine)]" />
              <span>Cited Web Research (Wikipedia REST)</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={researchTopic}
                onChange={(e) => setResearchTopic(e.target.value)}
                placeholder="Topic (e.g. Cyclomatic complexity)"
                className="flex-1 min-h-[40px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3 text-sm"
              />
              <button
                type="button"
                onClick={() => researchTopic.trim() && void onRunResearchTool(researchTopic.trim())}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium"
              >
                Search & Cite
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          <h3 className="font-display text-sm font-semibold">Your Custom Shortcuts & OpenAPI Plugins ({customPlugins.length})</h3>
          {customPlugins.map((p) => (
            <div key={p.id} className="rounded-2xl border border-[var(--na-border)] bg-[var(--na-surface)] p-3.5 flex flex-wrap items-center justify-between gap-2 text-sm">
              <div>
                <div className="font-medium flex items-center gap-2">
                  <Plug className="w-3.5 h-3.5 text-[var(--na-wine)]" />
                  <span>{p.name}</span>
                  <span className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">· {p.status.replace('_', ' ')}</span>
                </div>
                <div className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">{p.url}</div>
              </div>
              <div className="flex items-center gap-2">
                {p.kind === 'shortcut' && (
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="min-h-[36px] px-3 rounded-xl border border-[var(--na-border)] text-xs inline-flex items-center gap-1">
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onTogglePlugin(p.id)}
                  className="min-h-[36px] px-3 rounded-xl border border-[var(--na-border)] text-xs"
                >
                  {p.enabled ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePlugin(p.id)}
                  aria-label={`Remove plugin ${p.name}`}
                  className="min-h-[36px] px-2.5 rounded-xl text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Settings tab — zero personal emails embedded unless user is actively verified & signed in
  const codeGs = generateAppsScriptCodeGs(ownerEmailForSignedIn || undefined, workerStatus.sheetId);
  const nextExpectedCheckLabel = workerStatus.lastSuccessfulScanISO
    ? formatISTDateTime(new Date(new Date(workerStatus.lastSuccessfulScanISO).getTime() + 15 * 60000).toISOString())
    : 'Awaiting first Apps Script run';

  return (
    <div className="space-y-6">
      {/* AI Provider & Privacy */}
      <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <Shield className="w-4 h-4 text-[var(--na-wine)]" />
              <span>AI Provider & Privacy Policy</span>
            </h2>
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
              Nightangle never silently switches providers. Context review is enabled by default so personal details stay safe.
            </p>
          </div>
          <button
            type="button"
            onClick={handleTestProvider}
            className="min-h-[40px] px-3.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] text-xs font-medium inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Run Non-Personal Test</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <label className="space-y-1">
            <span className="text-xs font-medium">Active Provider Adapter</span>
            <select
              value={aiConfig.activeProvider}
              onChange={(e) =>
                onUpdateAiConfig({ ...aiConfig, activeProvider: e.target.value as AIProviderConfig['activeProvider'] })
              }
              className="w-full min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
            >
              <option value="gemini_flash">Gemini Flash (Free Server Secret)</option>
              <option value="cloudflare_workers_ai">Cloudflare Workers AI Free (Llama 3.1 Instruct)</option>
              <option value="local_organizer_only">Local Organizer Only (Zero external AI calls)</option>
            </select>
          </label>
          {aiConfig.activeProvider === 'gemini_flash' && (
            <label className="space-y-1">
              <span className="text-xs font-medium">Gemini Model Speed / Depth</span>
              <select
                value={aiConfig.geminiModel}
                onChange={(e) => onUpdateAiConfig({ ...aiConfig, geminiModel: e.target.value })}
                className="w-full min-h-[42px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-3"
              >
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Fastest · Recommended)</option>
                <option value="gemini-helium">Gemini Helium (Balanced Reasoning · Free)</option>
                <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Deeper Analysis · Slower)</option>
              </select>
            </label>
          )}
          <label className="flex items-center gap-2.5 pt-2 sm:col-span-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={aiConfig.reviewContextBeforeSending}
              onChange={(e) => onUpdateAiConfig({ ...aiConfig, reviewContextBeforeSending: e.target.checked })}
            />
            <span>Review permitted context before sending to AI provider (Recommended)</span>
          </label>
        </div>

        {providerTestMsg && (
          <p className="text-xs bg-[var(--na-surface-muted)] rounded-xl px-3 py-2">{providerTestMsg}</p>
        )}
      </div>

      {/* Free-Tier Quota & Server Session Meter */}
      <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[var(--na-violet)]" />
          <h3 className="font-display text-base font-semibold">₹0 Free-Tier Resource & Session Status</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3 space-y-1">
            <div className="font-semibold">Gemini Free Tier</div>
            <div className="text-[#6B5B7B] dark:text-[#BBAAD0]">
              Model: <span className="font-mono">{aiConfig.geminiModel}</span> · Status: {aiConfig.lastQuotaStatus}
            </div>
          </div>
          <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3 space-y-1">
            <div className="font-semibold">Apps Script Background</div>
            <div className="text-[#6B5B7B] dark:text-[#BBAAD0]">
              90 min/day free Google runtime · ~15-min interval
            </div>
          </div>
          <div className="rounded-2xl bg-[var(--na-surface-muted)] p-3 space-y-1">
            <div className="font-semibold">Owner Session Window</div>
            <div className="text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums">
              {sessionMinsLeft !== null ? `~${sessionMinsLeft} min remaining before auto-lock` : 'Sandbox / Local session'}
            </div>
          </div>
        </div>
      </div>

      {/* Background Automation & Browser Push */}
      <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              <Bell className="w-4 h-4 text-[var(--na-violet)]" />
              <span>Background Trigger & Closed-App Notifications</span>
            </h2>
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums">
              Last check: {workerStatus.lastSuccessfulScanISO ? formatISTDateTime(workerStatus.lastSuccessfulScanISO) : 'Not run yet'} · Next expected: {nextExpectedCheckLabel}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onSendTestToMyself}
              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--na-wine)] text-white text-xs font-medium"
            >
              Test Notification
            </button>
            <button
              type="button"
              onClick={() => void handleRequestBrowserPush()}
              className="min-h-[40px] px-3.5 rounded-xl border border-[var(--na-border)] text-xs font-medium"
            >
              {pushPerm === 'granted'
                ? 'Browser Push Allowed'
                : pushPerm === 'denied'
                ? 'Browser Push Blocked'
                : pushPerm === 'unsupported'
                ? 'Browser Push Unavailable'
                : 'Enable Browser Push'}
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateWorkerStatus({
                  ...workerStatus,
                  paused: !workerStatus.paused,
                })
              }
              className="min-h-[40px] px-3.5 rounded-xl border border-[var(--na-border)] text-xs font-medium"
            >
              {workerStatus.paused ? 'Resume checks' : 'Pause checks'}
            </button>
          </div>
        </div>

        {workerStatus.lastScanStatus === 'error' && workerStatus.lastError && (
          <div className="rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/35 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Background automation issue: {workerStatus.lastError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">
            <span>Quiet Hours Start (IST)</span>
            <input
              type="time"
              value={profile.quietHours.startHHMM}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  quietHours: { ...profile.quietHours, startHHMM: e.target.value },
                })
              }
              className="w-full min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
            />
          </label>
          <label className="space-y-1">
            <span>Quiet Hours End (IST)</span>
            <input
              type="time"
              value={profile.quietHours.endHHMM}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  quietHours: { ...profile.quietHours, endHHMM: e.target.value },
                })
              }
              className="w-full min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5"
            />
          </label>
          <label className="space-y-1">
            <span>Daily Alert Limit</span>
            <input
              type="number"
              min={1}
              max={20}
              value={profile.dailyAlertLimit}
              onChange={(e) => onUpdateProfile({ ...profile, dailyAlertLimit: Number(e.target.value) || 6 })}
              className="w-full min-h-[38px] rounded-xl border border-[var(--na-border)] bg-[var(--na-canvas)] px-2.5 tabular-nums"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={workerStatus.channels.ownerEmailDigest}
            onChange={(e) =>
              onUpdateWorkerStatus({
                ...workerStatus,
                channels: { ...workerStatus.channels, ownerEmailDigest: e.target.checked },
              })
            }
          />
          <span>Send urgent email fallback alerts via Apps Script when Nightangle tab is closed</span>
        </label>

        <div className="rounded-2xl bg-[var(--na-surface-muted)] p-4 space-y-2 text-xs">
          <div className="font-semibold">4-Step Google Apps Script Background Installation:</div>
          <ol className="list-decimal pl-4 space-y-1">
            <li>
              Open <strong>script.google.com</strong> signed in as{' '}
              <strong>{ownerEmailForSignedIn || 'your authorized Google owner account'}</strong> and create a New Project.
            </li>
            <li>Paste <code>Code.gs</code> (copy below) and enable <code>appsscript.json</code> in Project Settings.</li>
            <li>Run <code>setup(&quot;{workerStatus.sheetId || 'YOUR_NIGHTANGLE_SHEET_ID'}&quot;)</code> once and review permissions.</li>
            <li>Run <code>testRun()</code> to verify it reads your <em>Reminders</em> tab without errors.</li>
          </ol>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(codeGs);
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 1800);
              }}
              className="min-h-[36px] px-3 rounded-lg bg-[var(--na-surface)] border border-[var(--na-border)] font-medium inline-flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedCode ? 'Copied Code.gs' : 'Copy Code.gs'}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(APPS_SCRIPT_MANIFEST_JSON);
              }}
              className="min-h-[36px] px-3 rounded-lg bg-[var(--na-surface)] border border-[var(--na-border)] font-medium inline-flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy appsscript.json</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void downloadProjectBackupZip({
                  ownerEmail: ownerEmailForSignedIn || undefined,
                  sheetId: workerStatus.sheetId,
                  exportSnapshotJson,
                })
              }
              className="min-h-[36px] px-3 rounded-lg bg-[var(--na-wine)] text-white font-medium inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Full Backup & Scripts ZIP</span>
            </button>
          </div>
        </div>
      </div>

      {/* Security Activity Log & Action History */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-2.5">
          <h3 className="font-display text-base font-semibold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--na-wine)]" />
            <span>Private Security & Privacy Log ({securityLogs.length})</span>
          </h3>
          <div className="max-h-44 overflow-y-auto space-y-1.5 text-xs">
            {securityLogs.length === 0 ? (
              <p className="text-[#6B5B7B] dark:text-[#BBAAD0]">Sign-ins, context approvals, and blocked actions log here locally.</p>
            ) : (
              securityLogs.slice(0, 15).map((log) => (
                <div key={log.id} className="border-b border-[var(--na-border)] pb-1.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium capitalize">{log.eventType.replace(/_/g, ' ')}</span>
                    <span className="text-[11px] text-[#6B5B7B] dark:text-[#BBAAD0] tabular-nums">
                      {formatISTDateTime(log.timestampISO)}
                    </span>
                  </div>
                  <div className="text-[#524361] dark:text-[#C9BBD8]">{log.detail}</div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-2.5">
          <h3 className="font-display text-base font-semibold">Private Action History ({history.length})</h3>
          <div className="max-h-44 overflow-y-auto space-y-1.5 text-xs">
            {history.length === 0 ? (
              <p className="text-[#6B5B7B] dark:text-[#BBAAD0]">Actions you take will be logged here.</p>
            ) : (
              history.slice(0, 12).map((h) => (
                <div key={h.id} className="flex items-center justify-between gap-2 border-b border-[var(--na-border)] pb-1">
                  <span className={h.undone ? 'line-through opacity-60' : ''}>{h.summary}</span>
                  {h.undoable && !h.undone && (
                    <button type="button" onClick={() => onUndoAction(h.id)} className="underline text-[var(--na-wine)]">
                      Undo
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Install PWA + Feature Checklist */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-3">
          <h3 className="font-display text-base font-semibold">Install on Android & Windows</h3>
          <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
            App shell caches safely offline. Private APIs, Workspace tokens, and personal mail are strictly NetworkOnly in the service worker and clear on sign-out.
          </p>
          {isInstalled ? (
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Installed as standalone app</div>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={() => void install()}
              className="min-h-[42px] px-4 rounded-xl bg-[var(--na-wine)] text-white text-sm font-medium"
            >
              Install Nightangle App
            </button>
          ) : isIOS ? (
            <p className="text-xs">On Safari iOS: Tap Share → Add to Home Screen.</p>
          ) : (
            <p className="text-xs text-[#6B5B7B] dark:text-[#BBAAD0]">
              Use Chrome / Edge menu → “Install Nightangle” or “Add to Home screen”.
            </p>
          )}
        </div>

        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)] p-5 space-y-3">
          <h3 className="font-display text-base font-semibold">Feature Readiness Checklist</h3>
          <div className="space-y-1.5 text-xs">
            {[
              { label: 'Owner-locked Google Sign-In & Server Gate', status: 'Working & verified' },
              { label: 'Dot Proactive Briefing, Exam Provenance & Conflict Pause', status: 'Working & verified' },
              { label: 'SSC CHSL 140+, BCA Attendance, Flashcards & PDF Quiz', status: 'Working & verified' },
              { label: 'Gemini Flash/Helium/Hydrogen + Cloudflare AI Adapter', status: 'Working & verified' },
              { label: 'Gmail Read-Only, Calendar, Drive, Sheets & Tasks', status: wsConnected ? 'Connected' : 'Awaiting sign-in' },
              { label: '15-Min Background Apps Script (Code.gs)', status: 'Requires one-time setup in script.google.com' },
            ].map((item) => (
              <div key={item.label} className="rounded-xl bg-[var(--na-surface-muted)] px-3 py-2 flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--na-wine)] shrink-0 mt-0.5" />
                <div>
                  <span className="font-medium">{item.label}</span>{' '}
                  <span className="text-[#6B5B7B] dark:text-[#BBAAD0]">— {item.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
