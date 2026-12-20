# Security Summary

| Category | Status | Control & Verification |
| --- | --- | --- |
| Authentication & Owner Lock | Verified | Single-owner lock enforced on both client (`src/services/auth.ts`) and server (`verifyOwnerIdentity` via SHA-256 owner digest fallback or `OWNER_EMAIL` env var). Unauthenticated `POST /api/ai/chat` returns HTTP `401`. |
| Clickjacking & Transport Security | Hardened | Added `Strict-Transport-Security: max-age=31536000; includeSubDomains` on HTTPS/production responses, `frame-ancestors 'none'` and `X-Frame-Options: DENY` in production (preview hosts allow `aistudio.google.com` / `*.google.com` frames only). |
| CORS & CSRF Protection | Hardened | Replaced wildcard `*.onrender.com` origin regex with exact allowlist (`APP_URL`, `ALLOWED_ORIGINS`, request host, `https://nightangle.onrender.com`, localhost). Arbitrary `.onrender.com` and third-party origins return HTTP `403`. `POST /api/*` requires `X-Requested-With: XMLHttpRequest` (`403` when missing). |
| Content Security Policy & XSS | Verified | Zero `unsafe-eval`, zero runtime `eval(` / `new Function(`. DOMPurify sanitizes Markdown and highlighted code. `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`. |
| SSRF & Prompt Injection | Verified | `/api/plugins/test-openapi` validates HTTPS origin, DNS resolution against reserved/private IPv4/IPv6 ranges, blocks redirects, and caps response body size. Untrusted content is fenced inside `<untrusted_data>` tags. |
| Service Worker Privacy | Hardened | Workbox `runtimeCaching` enforces `NetworkOnly` for `/api/*`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/.well-known/*`, and all Google/Firebase auth & Workspace hosts. Heavy lazy PDF/ZIP/canvas chunks are excluded from eager precaching. |
| Public Discoverability Hygiene | Verified | `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and `/.well-known/ard.json` expose public landing metadata only — zero personal Gmail addresses, secrets, tokens, or restricted API endpoints. Private views dynamically set `<meta name="robots" content="noindex, nofollow">`. |
| Dependency Audit | Informational | `bun audit` reports 4 moderate transitive build-time notices under `vite-plugin-pwa > workbox-build > glob / minimatch` (not shipped in client runtime bundle). No production runtime dependency alerts reported. |

---

## PoC Verification

### 1. Performance & Bundle Size (Before vs After — Measured Locally)

| Metric | Before | After | Change |
| --- | --- | --- | --- |
| Initial JS Entry Chunk (`dist/assets/index-*.js`, raw) | `1,710.37 kB` | `234.15 kB` | `-86.3%` (`-1,476.2 kB`) |
| Initial JS Entry Chunk (gzip) | `518.55 kB` | `73.76 kB` (`63.43 kB` br) | `-85.8%` (`-444.8 kB`) |
| `PluginsAndSettingsView` Chunk (gzip) | `40.61 kB` | `12.47 kB` | `-69.3%` (lazy `JSZip`) |
| SW Precache Total | `2,370.33 KiB` (`25` entries) | `984.17 KiB` (`40` entries) | `-58.5%` |
| Initial Paint Snapshot (`390×844` mobile) | Blocked on `Checking Nightangle session…` | Full `<h1>`, Sign-In & Sandbox buttons immediately | Unblocked |
| Mobile First Paint (local headless Chromium) | `772 ms` (dev) | `88 ms` (prod) | `-88.6%` |
| Mobile FCP (local headless Chromium) | `980 ms` (dev) | `344 ms` (prod) | `-64.9%` |
| Mobile DOMContentLoaded / Load (local) | `766 ms` / `770 ms` | `114 ms` / `126 ms` | `-83.6%` |
| Transferred Resources on Landing | `47` req / `15.7 MB` (dev) | `6` req / `89.3 KB` total (`77.5 KB` JS) | Minimal |

*Note: Local headless Chromium timings verify architectural and bundle gains; live Google PageSpeed Insights mobile/desktop scores and LCP on `https://nightangle.onrender.com/` should be re-measured after redeploying to Render.*

### 2. SEO, Routing, & AI Discoverability Checks

Executed against both dev (`http://localhost:3000`) and ephemeral production (`NODE_ENV=production` on port `3099`):

- `GET /robots.txt` → `200 OK`, `text/plain; charset=utf-8`, `Cache-Control: public, max-age=3600`, valid RFC 9309 rules disallowing `/api/` and private dashboard paths, pointing to `Sitemap: https://nightangle.onrender.com/sitemap.xml`.
- `GET /sitemap.xml` → `200 OK`, `application/xml; charset=utf-8`, lists `https://nightangle.onrender.com/` only.
- `GET /llms.txt` → `200 OK`, `text/plain; charset=utf-8`, concise public Nightangle overview with zero private data or API secrets.
- `GET /.well-known/ard.json` → `200 OK`, `application/json; charset=utf-8`, valid ARD manifest with 2 entries (`urn:air:nightangle.onrender.com:web:public-overview`, `urn:air:nightangle.onrender.com:app:web-client`).
- `GET /.well-known/missing.json` → `404 Not Found`, JSON.
- `GET /api/missing` → `404 Not Found`, JSON.
- `GET /missing.js` (prod) → `404 Not Found`, `text/plain; charset=utf-8` (never falls back to `index.html`).
- `GET /assets/index-*.js` (prod) → `200 OK`, `Cache-Control: public, max-age=31536000, immutable`, `Content-Encoding: gzip`.
- `GET /sw.js` (prod) → `200 OK`, `Cache-Control: no-cache`, registered lazily after window load (`swCount: 1`).

### 3. Security Gate & Regression Checks

- `POST /api/ai/chat` (no token, with CSRF header) → `401`
- `POST /api/ai/chat` (missing `X-Requested-With`) → `403`
- `GET /api/health` with `Origin: https://evil.example.com` → `403`
- `GET /api/health` with `Origin: https://other-random-app.onrender.com` → `403`
- `GET /api/health` with `Origin: https://nightangle.onrender.com` → `200`
- Automated unit tests (`npx --yes tsx --test src/core/nightangle.test.ts src/core/discoverability.test.ts`): `22/22` passed.
- Production build (`npm run build`) and type-check (`tsc --noEmit`): passed cleanly.
- Playwright CLI (`390×844` mobile & `1440×900` desktop): zero console errors, zero console warnings, zero horizontal overflow, landing `robots="index, follow"`, Sandbox `robots="noindex, nofollow"`, navigation to Settings/workspace tabs verified.
- Personal email leak scan & `eval`/`new Function` scan: zero matches.
