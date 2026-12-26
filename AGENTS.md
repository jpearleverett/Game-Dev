# Dead Letters — Cloud Agent Guide

Supplements `CLAUDE.md` with environment-specific notes for Cloud Agents.

## Quick verification (no device required)

| Command | Purpose |
|---------|---------|
| `npm install` | Install dependencies |
| `npm test` | Run all 72 Jest test suites (672 tests) across `logic` & `ui` projects (incl. `src/assets/__tests__/` & `src/screens/__tests__/`) |
| `npm run test:ci` | Run Jest in CI mode with project-wide coverage (`jest --ci --coverage` — 60.23% stmts / 48.05% branches / 63.62% funcs / 61.81% lines) |
| `npm run doctor` | Run `npx expo-doctor` (SDK 57 dependency & config verification — 21/21) |
| `npm run smoke-test` | Live Gemini proxy smoke test (`scripts/smoke-test-gemini.mjs`) |
| `node -e 'require("@babel/core").transformFileSync("src/screens/DeskScreen.js")'` | Babel parse-check after editing RN files |

There is **no ESLint/Prettier** configured in this repo.

## Environment variables

Copy `.env.example` → `.env`. For story generation in dev, set:

```
GEMINI_PROXY_URL=https://game-dev-tan.vercel.app/api/gemini
```

The shared dev proxy is documented in `CLAUDE.md`. Do **not** commit `.env`.

## Running the app in this VM

**Native mobile UI (Expo Go / emulator) cannot run in the cloud VM.** Use these alternatives:

### Expo web (browser preview)

```bash
npx expo start --web --port 8081
```

Open `http://localhost:8081`. Use **tmux** for long-running dev servers.

**Hello-world path:** Splash → tap to enter → Prologue → "BEGIN INVESTIGATION" → skip tutorial → **Desk** screen (shows Case 001-A "The Letter He Never Wrote").

### Export bundle checks (CI-matched)

```bash
npx expo export --platform android --output-dir /tmp/dl-android   # ~5.1 MiB (5.3 MB) .hbc bundle, 18 MB total
npx expo export --platform web --output-dir /tmp/dl-web           # ~3.3 MiB (3.4 MB) .js bundle, 16 MB total
```

### Metro without web

`npx expo start` starts Metro and prints a QR code for physical devices — useful to confirm the bundler starts, but not testable headlessly here.

## Services overview

| Service | Required for | Notes |
|---------|--------------|-------|
| Node 18+ / npm | Everything | VM ships Node 22 |
| `npm install` (root) | Tests + Expo | `package-lock.json` → npm |
| `.env` with `GEMINI_PROXY_URL` | LLM story generation | Static chapter 001A works without |
| Gemini proxy (Vercel) | Generated chapters | `proxy/` subproject; deploy separately |

## Proxy subproject

`proxy/` has its own `package.json` for the Vercel Edge function. Root app dev does **not** require `npm install` in `proxy/` unless you are deploying or hacking the proxy handler.

## Gotchas

- After content/prompt changes, players need `npx expo start -c` (cache clear) on device; same applies for web during generation work.
- `CLAUDE.md` states this environment cannot run live Gemini generation reliably in tests; Jest mocks the LLM layer.
- RevenueCat IAP is auto-mocked in `__DEV__`; no external service needed.
