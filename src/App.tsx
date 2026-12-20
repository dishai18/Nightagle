import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { SignedOutScreen } from './components/SignedOutScreen';
import { NightangleLogo } from './components/NightangleLogo';

const NightangleWorkspace = lazy(() => import('./NightangleWorkspace'));

type WorkspaceMode = 'landing' | 'sandbox' | 'authenticated';

function prefetchWorkspace(): void {
  void import('./NightangleWorkspace');
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('na_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [mode, setMode] = useState<WorkspaceMode>(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1') {
      return 'sandbox';
    }
    return 'landing';
  });

  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [backendWaking, setBackendWaking] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('na_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  const checkBackendWarmup = useCallback(async () => {
    setBackendError(null);
    const wakeTimer = window.setTimeout(() => setBackendWaking(true), 2500);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
    try {
      const res = await fetch('/api/health', {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!res.ok) {
        setBackendError('Backend health check returned an error. You can retry or use Sandbox.');
      }
    } catch {
      setBackendError('Could not reach the backend server yet (may be waking from sleep).');
    } finally {
      window.clearTimeout(wakeTimer);
      window.clearTimeout(timeoutId);
      setBackendWaking(false);
    }
  }, []);

  useEffect(() => {
    if (mode !== 'landing') return;
    // Defer warmup ping slightly so it never contends with initial mobile paint
    const timer = window.setTimeout(() => {
      void checkBackendWarmup();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [mode, checkBackendWarmup]);

  const handleSignIn = useCallback(async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const { googleSignIn } = await import('./services/auth');
      await googleSignIn();
      setMode('authenticated');
    } catch (err) {
      setAuthNotice(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or rejected.'
      );
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const handleStartSandbox = useCallback(() => {
    setAuthNotice(null);
    setMode('sandbox');
  }, []);

  const handleExitToLanding = useCallback(() => {
    try {
      setDarkMode(localStorage.getItem('na_theme') === 'dark');
    } catch {
      // Ignore
    }
    setMode('landing');
  }, []);

  if (mode === 'landing') {
    return (
      <SignedOutScreen
        onSignIn={() => void handleSignIn()}
        onStartSandbox={handleStartSandbox}
        isSigningIn={isSigningIn}
        notice={authNotice}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        backendWaking={backendWaking}
        backendError={backendError}
        onRetryBackend={() => void checkBackendWarmup()}
        onPrefetch={prefetchWorkspace}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center nightangle-backdrop">
          <div className="flex flex-col items-center gap-3">
            <NightangleLogo size={42} className="nightangle-orb" />
            <p className="text-sm text-[#6B5B7B] dark:text-[#BBAAD0]">Opening Nightangle workspace…</p>
          </div>
        </div>
      }
    >
      <NightangleWorkspace
        initialMode={mode}
        onExitToLanding={handleExitToLanding}
      />
    </Suspense>
  );
}
