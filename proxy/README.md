# Dead Letters - Gemini API Proxy

Vercel Edge Function that securely proxies story generation (**Gemini 4 Helium**, `gemini-helium`) and graphic-novel panel generation (**Gemini Nano Banana 3**, `gemini-nano-banana-3`) to the Google Gemini `v1beta` API.

## Features

- Secure API key storage in Vercel environment variables (`x-goog-api-key` header, never in URLs)
- Strict model allowlist (`gemini-helium` for text, `gemini-nano-banana-3` for `operation: "generateImage"`)
- True Edge streaming with SSE heartbeats every 10s to keep mobile connections alive during thinking phases (`stream: false` returns JSON)
- Automatic implicit prefix caching with Gemini 4 Helium (explicit `cachedContents` creation is rejected with HTTP 400; `deleteCache`/`updateCache` lifecycle routes retained for legacy cleanup)
- Constant-time `X-App-Token` authentication (`APP_TOKEN` + `REQUIRE_APP_TOKEN=true`)
- Explicit CORS allowlist via `ALLOWED_ORIGINS` (closed by default for browser origins)
- Per-IP LRU-bounded rate limiting (45 req/min general, 12 req/min for `generateImage`) with HTTP `Retry-After` headers
- Payload bounds validation, `504` on upstream timeouts, and sanitized production error responses

## Deployment

1. Deploy to Vercel:
   ```bash
   cd proxy
   npm run deploy
   ```

2. Set environment variables in the Vercel dashboard:
   - `GEMINI_API_KEY` (required): Your Google Gemini API key
   - `APP_TOKEN` (recommended for production): Shared secret expected in `X-App-Token`
   - `REQUIRE_APP_TOKEN` (recommended for production): Set to `true` to fail closed (HTTP 500) if `APP_TOKEN` is unset
   - `ALLOWED_ORIGINS` (optional, web builds only): Comma-separated browser origins allowed by CORS (e.g. `https://deadletters.example.com`)

3. Update your app's `.env`:
   ```
   GEMINI_PROXY_URL=https://your-deployment.vercel.app/api/gemini
   APP_TOKEN=your-shared-token
   ```

4. Verify locally with the unit suite or live smoke test:
   ```bash
   npm test
   GEMINI_PROXY_URL=https://your-deployment.vercel.app/api/gemini APP_TOKEN=... node ../scripts/smoke-test-gemini.mjs
   ```

## Files

- `api/gemini.js` - Vercel Edge Function handler
- `vercel.json` - Vercel routing and Edge configuration
- `package.json` - Proxy metadata and deployment scripts
