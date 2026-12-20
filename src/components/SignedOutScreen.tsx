import React from 'react';
import { FlaskConical, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { NightangleLogo } from './NightangleLogo';

interface SignedOutScreenProps {
  onSignIn: () => void;
  onStartSandbox: () => void;
  isSigningIn: boolean;
  notice: string | null;
  darkMode: boolean;
  onToggleTheme: () => void;
  backendWaking?: boolean;
  backendError?: string | null;
  onRetryBackend?: () => void;
  onPrefetch?: () => void;
}

export const SignedOutScreen: React.FC<SignedOutScreenProps> = ({
  onSignIn,
  onStartSandbox,
  isSigningIn,
  notice,
  darkMode,
  onToggleTheme,
  backendWaking = false,
  backendError = null,
  onRetryBackend,
  onPrefetch,
}) => {
  return (
    <div className="min-h-screen nightangle-backdrop flex flex-col justify-between p-4 sm:p-8">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4 py-2">
        <div className="flex items-center gap-3">
          <NightangleLogo size={38} className="nightangle-orb shrink-0" />
          <span className="font-display text-lg font-semibold tracking-tight whitespace-nowrap">
            Nightangle
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] inline-flex items-center justify-center gap-2 text-sm hover:bg-[var(--na-surface-muted)] transition-colors"
          aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
        </button>
      </header>

      <main className="max-w-2xl w-full mx-auto my-auto py-8">
        <div className="rounded-3xl border border-[var(--na-border)] bg-[var(--na-surface)]/95 p-6 sm:p-10 shadow-sm">
          <div className="flex items-center gap-3 text-xs text-[#6B5B7B] dark:text-[#C4B5D6] mb-4">
            <span>Single-Owner Private Assistant</span>
            <span aria-hidden="true">·</span>
            <span>₹0 Free Tier Architecture</span>
            <span aria-hidden="true">·</span>
            <span>Asia/Kolkata</span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight leading-tight text-[#1C1426] dark:text-[#F6F1FC]">
            Study, career, and everyday planning in one calm conversation.
          </h1>

          <p className="mt-4 text-[15px] leading-relaxed text-[#524361] dark:text-[#C9BBD8]">
            Nightangle connects to your verified Google Workspace with read-first permissions, verifies exam timetables against your private Drive notes, and runs background reminders without exposing personal records on a public URL.
          </p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[#423452] dark:text-[#D5C9E4]">
            <div className="p-3.5 rounded-2xl bg-[var(--na-surface-muted)] flex items-start gap-2.5">
              <Lock className="w-4 h-4 mt-0.5 shrink-0 text-[var(--na-wine)]" />
              <span>Locked exclusively to the preconfigured verified owner account. Other Google accounts are denied on client and server.</span>
            </div>
            <div className="p-3.5 rounded-2xl bg-[var(--na-surface-muted)] flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-[var(--na-violet)]" />
              <span>Unlocks Gmail triage, Calendar conflict checks, Drive PDFs, Google Tasks, and Sheets vault sync.</span>
            </div>
          </div>

          {notice && (
            <div
              role="alert"
              className="mt-5 rounded-2xl border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-900 dark:text-rose-200"
            >
              {notice}
            </div>
          )}

          {(backendWaking || backendError) && (
            <div
              role="status"
              className="mt-5 rounded-2xl border border-[var(--na-border)] bg-[var(--na-surface-muted)] px-4 py-2.5 text-xs text-[#524361] dark:text-[#C9BBD8] flex items-center justify-between gap-3"
            >
              <span>
                {backendError
                  ? backendError
                  : 'Server is waking up from free-tier sleep. Sandbox works immediately.'}
              </span>
              {backendError && onRetryBackend && (
                <button
                  type="button"
                  onClick={onRetryBackend}
                  className="shrink-0 font-medium text-[var(--na-wine)] underline underline-offset-2"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          <div className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              type="button"
              onClick={onSignIn}
              onMouseEnter={onPrefetch}
              onFocus={onPrefetch}
              disabled={isSigningIn}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg viewBox="0 0 48 48" style={{ display: 'block' }} aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isSigningIn ? 'Signing in…' : 'Sign in with Google'}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={onStartSandbox}
              onMouseEnter={onPrefetch}
              onFocus={onPrefetch}
              className="min-h-[44px] px-4 py-2 rounded-full border border-[var(--na-border)] bg-[var(--na-surface-muted)] text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
            >
              <FlaskConical className="w-4 h-4 text-[var(--na-wine)]" />
              <span>Open Synthetic Test Sandbox</span>
            </button>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-xs text-[#6B5B7B] dark:text-[#A998BC] flex flex-wrap items-center justify-between gap-2 py-2">
        <span>Nightangle · No public data exposed</span>
        <span>Synthetic Sandbox uses fictional Monday 7 PM IST fixtures only</span>
      </footer>
    </div>
  );
};
