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

export const OWNER_EMAIL = 'dishasharma6391@gmail.com';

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
  login_hint: OWNER_EMAIL,
});

// Strict in-memory token cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedFirebaseIdToken: string | null = null;
let isSigningIn = false;

export function isVerifiedOwnerUser(user: User | null): boolean {
  if (!user || !user.email) return false;
  return user.email.trim().toLowerCase() === OWNER_EMAIL && user.emailVerified === true;
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function getFirebaseIdToken(): string | null {
  return cachedFirebaseIdToken;
}

export async function refreshFirebaseIdToken(): Promise<string | null> {
  if (!auth.currentUser) return null;
  const idToken = await auth.currentUser.getIdToken(false);
  cachedFirebaseIdToken = idToken;
  return idToken;
}

export function clearPrivateClientCaches(): void {
  cachedAccessToken = null;
  cachedFirebaseIdToken = null;
  try {
    localStorage.removeItem('nightangle_offline_cache_v1');
    localStorage.removeItem('nightangle_pending_sync_v1');
    localStorage.removeItem('nightangle_vault_sheet_id_v1');
  } catch {
    // Ignore storage errors
  }
}

export function initAuth(
  onAuthSuccess: (user: User, accessToken: string) => void,
  onAuthSignedOut: (deniedReason?: string) => void
) {
  return onAuthStateChanged(auth, async (user) => {
    if (user) {
      if (!isVerifiedOwnerUser(user)) {
        const attemptedEmail = user.email || 'unknown account';
        await signOut(auth);
        clearPrivateClientCaches();
        onAuthSignedOut(
          `Access denied for ${attemptedEmail}. This private Nightangle instance is locked exclusively to ${OWNER_EMAIL}.`
        );
        return;
      }

      try {
        cachedFirebaseIdToken = await user.getIdToken();
      } catch {
        cachedFirebaseIdToken = null;
      }

      if (cachedAccessToken) {
        onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        onAuthSignedOut();
      }
    } else {
      cachedAccessToken = null;
      cachedFirebaseIdToken = null;
      if (!isSigningIn) {
        onAuthSignedOut();
      }
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const user = result.user;

    if (!isVerifiedOwnerUser(user)) {
      const attemptedEmail = user.email || 'unknown account';
      await signOut(auth);
      clearPrivateClientCaches();
      throw new Error(
        `Access denied for ${attemptedEmail}. Only verified owner ${OWNER_EMAIL} can open Nightangle.`
      );
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Workspace permission token was not returned. Please grant requested permissions.');
    }

    const idToken = await user.getIdToken();
    cachedAccessToken = credential.accessToken;
    cachedFirebaseIdToken = idToken;

    // Server-side verified owner check
    const verifyRes = await fetch('/api/auth/verify-owner', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credential.accessToken}`,
        'X-Firebase-Id-Token': idToken,
      },
    });
    const verifyJson = (await verifyRes.json()) as { ok?: boolean; error?: string };
    if (!verifyRes.ok || !verifyJson.ok) {
      await signOut(auth);
      clearPrivateClientCaches();
      throw new Error(verifyJson.error || 'Server rejected owner verification.');
    }

    return { user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function logoutOwner(): Promise<void> {
  await signOut(auth);
  clearPrivateClientCaches();
}

export async function authHeaders(): Promise<Record<string, string>> {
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
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (idToken) headers['X-Firebase-Id-Token'] = idToken;
  return headers;
}
