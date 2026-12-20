# Nightangle AI — Production Readiness & Security Walkthrough

# Security Summary

This audit hardened Nightangle for public deployment on Render (`https://nightangle.onrender.com/`) while keeping every feature within ₹0 free-tier infrastructure limits and protecting private user data:

- **Personal Identity Scrubbing & Sandbox Isolation**: Removed all hardcoded references to the owner's personal Gmail address from frontend source (`src/`), built client bundles (`dist/`), environment examples (`.env.example`), Firebase rules (`firestore.rules`), Apps Script templates (`apps-script/Code.gs`), and unit tests. Public Sandbox Mode now runs strictly on fictional student persona data (`Maya Nair` / `maya.nair@example.edu`) isolated from real Google Workspace state and private browser caches.
- **Server-Side Single-Owner Authorization**: Moved owner enforcement onto the Express backend (`POST /api/auth/verify-owner` and `/api/*` middleware) comparing verified Firebase ID tokens and Google Workspace OAuth tokens against `process.env.OWNER_EMAIL` (with SHA-256 fallback digest matching when `OWNER_EMAIL` is unset). Unauthenticated `/api/ai/chat`, `/api/plugins/*`, and `/api/tools/*` requests fail closed with HTTP `401`/`403`.
- **CSRF, CORS, Rate Limiting & HTTP Security Headers**: Enforced strict origin checking, mandatory `X-Requested-With: XMLHttpRequest` CSRF protection header on state-changing/AI/plugin API routes, per-route in-memory rate limits, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, and strict Content Security Policy (`script-src` without `'unsafe-eval'`).
- **Eliminated Dynamic Code Evaluation**: Replaced `new Function()` in the scientific calculator with a deterministic recursive-descent math parser (`src/core/mathEvaluator.ts`) blocking arbitrary code execution.
- **SSRF & DNS Rebinding Protection**: Hardened `src/core/mailAndSecurity.ts` and `/api/plugins/openapi-parse` + `/api/plugins/test-call` with full IPv4 and IPv6 CIDR private/reserved IP blocking (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10`, `::1`, `fe80::/10`, `fc00::/7`, IPv4-mapped `::ffff:`), DNS hostname resolution before outbound requests, HTTPS-only enforcement, and same-origin base URL verification.
- **Untrusted Data Fencing & Prompt Injection Defense**: Fenced external Gmail alerts, PDF excerpts, custom plugin outputs, and long-term memory context inside explicit `<untrusted_data>` tags on the server AI prompt builder (`server.ts`), expanded scam/UPI fee link detection, enabled AI context review preview by default, and added a sensitive-token blocker (`src/core/memoryEngine.ts`) preventing passwords, OTPs, API keys, or ID numbers from saving into long-term memory.
- **Service Worker & Sign-Out Privacy**: Configured Vite PWA Workbox `NetworkOnly` runtime caching rules for `/api/*` and `*.googleapis.com/*` so private API payloads are never stored in browser caches, and ensured `handleSignOut()` clears all private client caches and session tokens.
- **Remaining Security Advisory**: Build-time development tooling (`vite-plugin-pwa` / Workbox dev dependencies) showed 4 moderate transitive dependency notices during dependency inspection; zero runtime production browser or server code execution paths are affected.

## PoC Verification

All checks below were executed directly against the updated codebase and live local server (`http://localhost:3000`):

1. **Automated Unit Test Suite (`npx --yes tsx --test src/core/nightangle.test.ts`)**:
   - **Result**: `17/17` subtests passed (`0` failures).
   - Verified proactive Monday 7 PM IST exam briefing, exam rescheduling cancelling obsolete reminders, conflict pausing, PDF note matching vs uncovered topic refusal, Hindi/Hinglish date parsing, email priority/scam/prompt-injection flagging, CSV/Sheet formula escaping, SSE stream chunk parsing, CSP-safe math evaluation & injection rejection (`process.exit(1)`), HTML/XSS escaping in syntax highlighter & LaTeX formatter, sensitive memory blocking & numeric contradiction detection, Dot proactive briefing & quiet hours, SSC CHSL 140+ & BCA attendance analytics, Study Studio flashcards/revision/Q&A, IPv4/IPv6 SSRF CIDR blocking, and chat archiving/smart titles.
2. **TypeScript & Vite Production Build Verification**:
   - `npm run lint` (`tsc --noEmit`): exited `0` with zero type errors.
   - `npm run build` (`vite build`): compiled clean production bundle into `dist/` including lazy-loaded workspace chunks.
3. **Personal Email & Dynamic Eval Leakage Scan**:
   - `grep -rnIE 'dishasharma6391'` across `src`, `dist`, `apps-script`, `firestore.rules`, `.env.example`, `server.ts`, `public`, `index.html`: **0 matches**.
   - `grep -rnIE 'new Function|eval\('` across `src`, `server.ts`: **0 runtime matches** (only header comment in `src/core/mathEvaluator.ts`).
4. **Live Backend HTTP Security Verification (`curl`)**:
   - `GET /api/health` returned `HTTP 200` with `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Content-Security-Policy` headers active.
   - Unauthenticated `POST /api/ai/chat` with CSRF header returned `HTTP 401`.
   - `POST /api/ai/chat` missing `X-Requested-With` header returned `HTTP 403`.
5. **Headless Chromium Browser Verification (`playwright-cli`)**:
   - **Signed-out screen (`1440x900`)**: Verified custom `NightangleLogo`, zero personal email leaked in DOM, and Sandbox entry flow.
   - **Sandbox Desktop (`1440x900`)**: Verified Dot-like Morning/Evening Briefing panel, exam alert provenance, SSC CHSL 140+ analytics tab, Notes Study Studio (Self-Quiz, Flashcards, Revision Sheet & Q&A), `Ctrl+K` Global Search modal, and Settings (`Gemini Helium`, Free-Tier Resource Status, Security Log).
   - **Mobile Dark Theme (`360x800` & `320x640`)**: Verified zero horizontal overflow (`scrollWidth === clientWidth`, `overflow: false`) across both viewports, crisp header spacing, and single-row non-clipping composer placeholder.
