import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { sanitizePublicErrorMessage } from '../core/mailAndSecurity';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/documents.readonly',
] as const;

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

// Strict in-memory session cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedFirebaseIdToken: string | null = null;
let verifiedOwnerEmail: string | null = null;
let sessionIssuedAtMs = 0;
let lastActivityMs = 0;
let isSigningIn = false;

const SESSION_MAX_AGE_MS = 10 * 3600_000; // 10 hours
const DEFAULT_IDLE_TIMEOUT_MS = 4 * 3600_000; // 4 hours inactivity timeout

export function getVerifiedOwnerEmail(): string | null {
  return verifiedOwnerEmail;
}

export function getAccessToken(): string | null {
  if (isSessionExpired()) return null;
  return cachedAccessToken;
}

export function getFirebaseIdToken(): string | null {
  if (isSessionExpired()) return null;
  return cachedFirebaseIdToken;
}

export function touchSessionActivity(): void {
  if (verifiedOwnerEmail) {
    lastActivityMs = Date.now();
  }
}

export function isSessionExpired(customTimeoutHours?: number): boolean {
  if (!verifiedOwnerEmail || !sessionIssuedAtMs) return false;
  const now = Date.now();
  if (now - sessionIssuedAtMs > SESSION_MAX_AGE_MS) return true;
  const idleLimit = customTimeoutHours ? Math.max(1, customTimeoutHours) * 3600_000 : DEFAULT_IDLE_TIMEOUT_MS;
  if (lastActivityMs && now - lastActivityMs > idleLimit) return true;
  return false;
}

export function getSessionRemainingMinutes(customTimeoutHours?: number): number {
  if (!verifiedOwnerEmail || !sessionIssuedAtMs) return 0;
  const maxByWindow = sessionIssuedAtMs + SESSION_MAX_AGE_MS - Date.now();
  const idleLimit = customTimeoutHours ? Math.max(1, customTimeoutHours) * 3600_000 : DEFAULT_IDLE_TIMEOUT_MS;
  const maxByIdle = lastActivityMs ? lastActivityMs + idleLimit - Date.now() : maxByWindow;
  return Math.max(0, Math.floor(Math.min(maxByWindow, maxByIdle) / 60_000));
}

export async function refreshFirebaseIdToken(force = false): Promise<string | null> {
  if (!auth.currentUser) return null;
  const idToken = await auth.currentUser.getIdToken(force);
  cachedFirebaseIdToken = idToken;
  return idToken;
}

export function clearPrivateClientCaches(): void {
  cachedAccessToken = null;
  cachedFirebaseIdToken = null;
  verifiedOwnerEmail = null;
  sessionIssuedAtMs = 0;
  lastActivityMs = 0;
  try {
    localStorage.removeItem('nightangle_offline_cache_v1');
    localStorage.removeItem('nightangle_pending_sync_v1');
    localStorage.removeItem('nightangle_offline_queue_v1');
    localStorage.removeItem('nightangle_vault_sheet_id_v1');
    localStorage.removeItem('nightangle_security_logs_v1');
  } catch {
    // Ignore storage errors
  }
}

async function verifyOwnerOnServer(accessToken: string | null, idToken: string | null): Promise<{
  ok: boolean;
  ownerEmail?: string;
  error?: string;
}> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (idToken) headers['X-Firebase-Id-Token'] = idToken;

  const res = await fetch('/api/auth/verify-owner', {
    method: 'POST',
    headers,
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    ownerEmail?: string;
    error?: string;
  };
  if (!res.ok || !json.ok || !json.ownerEmail) {
    return { ok: false, error: json.error || 'Owner verification denied by server.' };
  }
  return { ok: true, ownerEmail: json.ownerEmail.toLowerCase() };
}

export function initAuth(
  onAuthSuccess: (user: User, accessToken: string, ownerEmail: string) => void,
  onAuthSignedOut: (deniedReason?: string) => void
) {
  return onAuthStateChanged(auth, async (user) => {
    if (user) {
      if (!user.email || !user.emailVerified) {
        await signOut(auth);
        clearPrivateClientCaches();
        onAuthSignedOut('Access denied. A verified Google account is required.');
        return;
      }

      try {
        cachedFirebaseIdToken = await user.getIdToken();
      } catch {
        cachedFirebaseIdToken = null;
      }

      if (cachedAccessToken && cachedFirebaseIdToken) {
        const serverCheck: { ok: boolean; ownerEmail?: string; error?: string } = await verifyOwnerOnServer(
          cachedAccessToken,
          cachedFirebaseIdToken
        ).catch(() => ({
          ok: false,
          error: 'Could not reach server for owner check.',
        }));
        if (!serverCheck.ok || !serverCheck.ownerEmail) {
          await signOut(auth);
          clearPrivateClientCaches();
          onAuthSignedOut(serverCheck.error || 'Access denied.');
          return;
        }
        verifiedOwnerEmail = serverCheck.ownerEmail;
        if (!sessionIssuedAtMs) sessionIssuedAtMs = Date.now();
        lastActivityMs = Date.now();
        onAuthSuccess(user, cachedAccessToken, serverCheck.ownerEmail);
      } else if (!isSigningIn) {
        onAuthSignedOut();
      }
    } else {
      cachedAccessToken = null;
      cachedFirebaseIdToken = null;
      verifiedOwnerEmail = null;
      sessionIssuedAtMs = 0;
      lastActivityMs = 0;
      if (!isSigningIn) {
        onAuthSignedOut();
      }
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string; ownerEmail: string }> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const user = result.user;

    if (!user.email || !user.emailVerified) {
      await signOut(auth);
      clearPrivateClientCaches();
      throw new Error('Access denied. Your Google account email must be verified.');
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Workspace permission token was not returned. Please grant requested permissions.');
    }

    const idToken = await user.getIdToken(true);
    const serverCheck = await verifyOwnerOnServer(credential.accessToken, idToken);
    if (!serverCheck.ok || !serverCheck.ownerEmail) {
      await signOut(auth);
      clearPrivateClientCaches();
      throw new Error(serverCheck.error || 'Access denied. This private instance is restricted to its verified owner.');
    }

    cachedAccessToken = credential.accessToken;
    cachedFirebaseIdToken = idToken;
    verifiedOwnerEmail = serverCheck.ownerEmail;
    sessionIssuedAtMs = Date.now();
    lastActivityMs = Date.now();

    return { user, accessToken: credential.accessToken, ownerEmail: serverCheck.ownerEmail };
  } catch (err) {
    throw new Error(sanitizePublicErrorMessage(err instanceof Error ? err.message : 'Sign-in failed.'));
  } finally {
    isSigningIn = false;
  }
}

export async function logoutOwner(): Promise<void> {
  await signOut(auth);
  clearPrivateClientCaches();
}

export async function authHeaders(): Promise<Record<string, string>> {
  if (isSessionExpired()) {
    throw new Error('Your Nightangle session expired for security. Please sign in again.');
  }
  const token = cachedAccessToken;
  let idToken = cachedFirebaseIdToken;
  if (auth.currentUser) {
    try {
      idToken = await auth.currentUser.getIdToken(false);
      cachedFirebaseIdToken = idToken;
    } catch {
      idToken = cachedFirebaseIdToken;
    }
  }
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (idToken) headers['X-Firebase-Id-Token'] = idToken;
  return headers;
}
