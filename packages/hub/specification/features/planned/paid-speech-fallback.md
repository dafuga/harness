---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Paid speech fallback for browsers without built-in speech

When a browser does not provide built-in on-device speech recognition (for example Firefox), the mic button falls back to a Hub-mediated OpenAI transcription route (`/api/speech`) using a project-scoped API key provisioned through Credential Vault into the Hub secret store, capped at **5 minutes (300 seconds) per UTC day per actor**.

## Mock-mode plan (`mock-mode` skill)

1. **Cost of one real test**:
   - Money: ~$0.0003–$0.001 per 5–10 second audio clip on `gpt-4o-mini-transcribe` ($0.003/min), plus Vault/Hub secret setup.
   - Time: ~2–5 seconds per real transcription request, plus waiting on the Mac-side Credential Vault OpenAI route (`d59zqv`).
2. **Mock switch and production guard**:
   - Switch: `HARNESS_SPEECH_MOCK=1` in Hub environment config (`local` or `staging` only).
   - Production guard: when `HARNESS_ENVIRONMENT=production` and `HARNESS_SPEECH_MOCK=1`, provider resolution fails closed (`SpeechMockProductionError` / HTTP 500 `speech-mock-forbidden`) so mock mode can never run in production. Covered by an automated test.
3. **Adapters and deterministic fixtures**:
   - Interface: `SpeechTranscriptionProvider` (`transcribe(input) => Promise<SpeechTranscribeResult>`).
   - Live adapter: `OpenAiSpeechProvider` (`POST https://api.openai.com/v1/audio/transcriptions`, `gpt-4o-mini-transcribe`).
   - Mock adapter: `MockSpeechProvider` behind the exact same interface, zero network calls, logs `[speech][MOCK]`, returns `mock: true` so UI renders a visible `MOCK` badge.
   - Fixtures: `default` (deterministic transcript), `empty` (no speech detected), `rate-limited` (429), `unavailable` (503), `timeout` (504).
4. **Mocked vs real-path checks**:
   - All unit, route, D1 quota, and browser fallback tests run in mock mode by default with an automated assertion that the live OpenAI provider is never constructed or called.
   - Single real-path release check: one short (<10s) clip against live Hub with `HARNESS_SPEECH_LIVE_CHECK=1` and a 300s/day hard cap (~$0.015/day max spend), waiting on the Mac-side Vault OpenAI route (`d59zqv`).
5. **Fixture refresh owner**:
   - Maintained by the Harness Hub maintainer whenever OpenAI Audio Transcriptions API request/response formats or error codes change.

## Acceptance

- `GET /api/speech` returns availability, `mock` indicator, and remaining daily seconds for the authenticated browser session without ever leaking secrets.
- `POST /api/speech` enforces same-origin authenticated browser sessions, validates audio MIME/size/duration, enforces the 300s/UTC-day cap atomically in D1, refunds reserved seconds on provider failure, and returns `{ text, durationSeconds, usedSeconds, remainingSeconds, dailyLimitSeconds, mock }`.
- Client helper (`speechFallback.ts`) records audio via `MediaRecorder`, respects remaining quota, posts to `/api/speech`, and reports `mock: true` and clear user-facing errors.
