---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Cheap speech-to-text for talking to Harness (Web, Mac, iPhone)

OS dictation (Apple Dictation / browser Web Speech API) is not accurate or reliable enough for talking to Harness across English, French, and Spanish. Harness replaces OS dictation with a Hub-mediated speech-to-text route (`/api/speech`) and a shared mic button (`SpeechMicButton`) wired into Chief chat (`HubHomeComposer`, `HubPersonalChatOverlay`) and answer fields (`OtherAnswerModal`), ready for direct reuse in `TaskNextStep`.

## Engine research & comparison (Dec 2026)

Criteria: price per hour, accuracy, latency, EN/FR/ES (including code-switching), streaming, and unified reach across Web, Mac, and iPhone.

| Engine                                                        | Price / hr                                                                 | Accuracy (EN/FR/ES)                                                          | Latency                                                       | EN/FR/ES + code-switching                                  | Streaming                   | Web + Mac + iPhone                         |
| ------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------- | ------------------------------------------ |
| **Soniox (`stt-rt-v6` / `stt-async-v6`)** (`yv3x73`)          | **$0.12/hr** stream / **$0.10/hr** async                                   | Tier-1 conversational, strong accented FR/ES, punctuation & IDs              | ~150–300 ms partials (WS); ~1–2 s async clip                  | 60+ langs; **native mid-sentence EN/FR/ES code-switching** | Yes (WebSocket + REST)      | Yes (via Hub)                              |
| **Groq Whisper Large v3 Turbo** (`whisper-large-v3-turbo`)    | **$0.04/hr** (10 s min/req)                                                | Very strong Whisper Large v3 Turbo                                           | ~200–500 ms clip turnaround                                   | 99 langs (EN/FR/ES); weaker mid-sentence code-switching    | No (clip REST only)         | Yes (via Hub)                              |
| **Parakeet TDT 0.6B v3** (local Mac Apple Silicon)            | **$0.00/hr** (local)                                                       | Matches Whisper med/large on clean EU audio; can drift lang on noisy accents | <100–200 ms local M-series                                    | 25 EU langs incl. EN/FR/ES                                 | Local only                  | **Mac only** (no Web/iPhone without relay) |
| **whisper.cpp** (local Mac Metal/CoreML)                      | **$0.00/hr** (local)                                                       | Strong Whisper Large v3 Turbo; explicit lang lock                            | ~300–800 ms short clips                                       | 99 langs                                                   | Chunked local               | **Mac only**                               |
| **AssemblyAI Universal Streaming**                            | $0.15–$0.30/hr std ($0.45/hr Pro; billed on open WS time incl. silence)    | Strong                                                                       | ~130–300 ms partials                                          | EN/FR/ES supported                                         | Yes (WebSocket)             | Yes (via Hub)                              |
| **OpenAI (`gpt-transcribe` / `gpt-4o-mini-transcribe`)**      | $0.27/hr (`gpt-transcribe`; `gpt-4o-mini-transcribe` ~$0.18/hr deprecated) | Strong                                                                       | ~1–2 s clip                                                   | 50+ langs                                                  | Realtime API higher cost    | Yes (via Hub)                              |
| **Gemini Transcribe (`gemini-transcribe-live-1`)** (`cy66ab`) | ~$0.31–$0.38/hr ($0.0051–$0.0064/min measured)                             | Good (88 langs, 1,000 custom terms)                                          | Measured `cy66ab`: 1.3–1.85 s first partial, 700–900 ms final | EN/FR/ES supported                                         | Yes (Live WS, 10 min limit) | Yes (via Hub)                              |
| **Deepgram Nova-3 Multilingual**                              | $0.35/hr promo / $0.55/hr list                                             | Strong multilingual                                                          | <300 ms partials                                              | EN/FR/ES + code-switching                                  | Yes (WebSocket)             | Yes (via Hub)                              |

### Decision

1. **Primary engine: Soniox (`stt-async-v6` for Hub clip `/api/speech`, `stt-rt-v6` for future live streaming)** at **$0.10–$0.12/hr**: cheapest streaming-capable tier-1 engine with native EN/FR/ES code-switching, strong accented FR/ES accuracy, and one unified path for Web, Mac, and iPhone.
2. **Ultra-cheap clip alternative: Groq `whisper-large-v3-turbo` ($0.04/hr)**: supported via the same `SpeechTranscriptionProvider` interface (OpenAI-compatible multipart REST) when `HARNESS_SPEECH_PROVIDER=groq` + `HARNESS_SPEECH_GROQ_API_KEY` are configured.
3. **Backward compatibility: OpenAI (`gpt-4o-mini-transcribe` / `gpt-transcribe`)** remains supported when `HARNESS_SPEECH_PROVIDER=openai` + `HARNESS_SPEECH_OPENAI_API_KEY` are configured.
4. **Optional future Mac-only offline accelerator:** Parakeet TDT 0.6B v3 (`$0/hr`) on Apple Silicon, layered behind the same client dictation interface without breaking Web or iPhone.

## Mock-mode plan (`mock-mode` skill)

1. **Cost of one real test**:
   - Money: ~$0.0002–$0.0003 per 10 s clip on Soniox (`$0.10/hr`), ~$0.0001 on Groq (`$0.04/hr`), plus Vault/Hub secret provisioning (`yv3x73` for Soniox).
   - Time: ~1–3 seconds per clip request (plus waiting on Soniox billing/key vault route `yv3x73`).
2. **Mock switch and production guard**:
   - Switch: `HARNESS_SPEECH_MOCK=1` in Hub environment config (`local` or `staging` only).
   - Production guard: when `HARNESS_ENVIRONMENT=production` and `HARNESS_SPEECH_MOCK=1`, `/api/speech` fails closed with HTTP `500 speech-mock-forbidden` and never constructs a live provider. Covered by an automated test.
3. **Adapters and deterministic fixtures**:
   - Shared interface: `SpeechTranscriptionProvider` (`transcribe(input) => Promise<SpeechTranscribeResult>`).
   - Live adapters: `createSonioxSpeechProvider` (`stt-async-v6`, EN/FR/ES `language_hints`), `createOpenAiSpeechProvider` (used for both `groq` at `https://api.groq.com/openai/v1/audio/transcriptions` and `openai`).
   - Mock adapter: `createMockSpeechProvider` behind the exact same interface, zero network calls, logs `[speech][MOCK]`, returns `mock: true` and `provider: 'mock'` so the UI renders a visible `MOCK` badge.
   - Fixtures: `default` (EN), `fr` (French), `es` (Spanish), `mixed` (EN/FR/ES code-switching), plus failure cases `empty` (422 `no-speech`), `rate-limited` (429), `unavailable` (503), `timeout` (504).
4. **Mocked vs real-path checks**:
   - Unit, route, D1 quota, provider contract, and component/browser tests run in mock mode by default with an automated assertion that no live provider is constructed or called.
   - Single real-path release check: one short (<10 s) clip against live Hub with `HARNESS_SPEECH_LIVE_CHECK=1` and the 300 s/UTC-day hard cap (~$0.008/day max on Soniox, ~$0.003/day on Groq), gated on Soniox/Groq key provisioning via Credential Vault.
5. **Fixture refresh owner**:
   - Maintained by the Harness Hub maintainer whenever Soniox (`/v1/files`, `/v1/transcriptions`), Groq, or OpenAI audio transcription API payloads or error codes change.

## UI integration

- Shared control: `SpeechMicButton.svelte` in `packages/reports/src/components/shared-primitives/` backed by `speechDictation.ts`.
  - Records via `MediaRecorder` (`audio/webm` / `audio/mp4` for Safari/iPhone), posts to `/api/speech`, appends transcript to the target field (never auto-sends), and renders a visible `MOCK` pill when `mock: true`.
  - Touch target >= 44 px, uses `--hx-*` design tokens only, handles mic permission denial and quota errors cleanly.
- Wired surfaces on `main`:
  - Chief of Staff chat & agent chats (`HubHomeComposer.svelte` -> `HubHomeCosChat.svelte`, `HubDockChat.svelte`, `HubHomeAgents.svelte`).
  - Personal agent chat overlay (`HubPersonalChatOverlay.svelte`).
  - Written ask answers (`OtherAnswerModal.svelte`).
- `TaskNextStep` overlay (`avh0sp` / `scsyje` not yet merged on `main`): drop in `<SpeechMicButton onTranscript={...} />` from `$reports/components/shared-primitives/SpeechMicButton.svelte` when that branch lands.
