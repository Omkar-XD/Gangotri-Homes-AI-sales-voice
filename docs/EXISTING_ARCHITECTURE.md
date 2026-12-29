# EXISTING_ARCHITECTURE.md — Current Appointfy Architecture

**Audit Date:** 2026-12-28  
**Scope:** Strictly reflects the code currently in `d:\Coinage\Web\Gangotree-AI-Sales-Assistant`.

---

## 1. High-Level Overview

The existing application is a single-process **Node.js (CommonJS) + Express 5 + WebSocket** backend serving both REST APIs and a real-time inbound telephone voice pipeline for a medical clinic (**Happy Morning Piles Clinic**, persona: *Apporva Gupta*).

There is **no frontend** in this repository and **no Docker** configuration.

```mermaid
flowchart TD
    Caller["Inbound Caller (PSTN)"] --> Plivo["Plivo Telephony"]
    Plivo -->|"POST /api/voice/incoming (V3 signed)"| VoiceRoute["src/routes/voice.routes.js"]
    VoiceRoute -->|"createCallSession()"| CallSessionSvc["src/services/callSession.service.js"]
    VoiceRoute -->|"XML Stream wss://.../api/voice/stream"| Plivo
    Plivo <-->|"Bidirectional WS (8kHz linear16)"| PlivoStream["src/voice/plivoStream.js (8,142 lines)"]
    PlivoStream --> AudioProc["src/voice/audioProcessor.js (HPF + VAD)"]
    AudioProc --> SarvamSTT["Sarvam Realtime STT (saaras:v4 WS)"]
    SarvamSTT --> PlivoStream
    PlivoStream --> ConvSvc["src/ai/conversation.service.js (Sarvam LLM SSE)"]
    PlivoStream --> GeminiSvc["src/ai/gemini.service.js (Gemini 3.5 Flash-Lite)"]
    ConvSvc --> Tools["src/ai/conversationTools.js"]
    ConvSvc --> FactCheck["src/ai/factChecker.js"]
    Tools --> ApptSvc["src/services/appointment.service.js"]
    Tools --> ClinicKnow["src/services/clinicKnowledge.service.js"]
    Tools --> DocProfile["src/services/doctorProfile.service.js"]
    ApptSvc --> MySQL[("MySQL 8 (appointfy)")]
    CallSessionSvc --> MySQL
    ApptSvc --> NotifSvc["src/services/notification.service.js (outbox)"]
    NotifSvc --> SmsProv["src/services/smsProvider.service.js (MSG91)"]
    PlivoStream --> SarvamTTS["src/speech/sarvamTts.service.js (bulbul:v4-flash WS)"]
    SarvamTTS -->|"8kHz linear16 audio"| PlivoStream
```

---

## 2. Entry Point & HTTP/WS Server

**File:** `src/server.js`
- Loads `.env` via `dotenv`.
- Creates Express 5 app with `cors()` (unrestricted default), `express.json()`, `express.urlencoded({ extended: false })`.
- Mounts route modules:
  - `/api/doctors` → `src/routes/doctors.routes.js`
  - `/api/availability` → `src/routes/availability.routes.js`
  - `/api/patients` → `src/routes/patients.routes.js`
  - `/api/appointments` → `src/routes/appointments.routes.js`
  - `/api/notifications` → `src/routes/notifications.routes.js`
  - `/api/voice` → `src/routes/voice.routes.js`
- Inline routes:
  - `GET /` — API status JSON.
  - `GET /health` — Runs `SELECT 1 AS databaseConnected` against MySQL pool.
- Creates `http.createServer(app)`, attaches `attachPlivoWebSocket(server)` on the same port (`process.env.PORT || 5000`).
- **Notable gap:** `src/routes/health.routes.js` exists but is 0 bytes. No global error-handling middleware or 404 handler is registered.

---

## 3. Existing REST API Surface

| Method | Path | File | Auth | Purpose |
|---|---|---|---|---|
| `GET` | `/` | `src/server.js` | None | Basic liveness message |
| `GET` | `/health` | `src/server.js` | None | DB connectivity check |
| `GET` | `/api/doctors` | `doctors.routes.js` | None | List active doctors |
| `GET` | `/api/doctors/:id/schedule` | `doctors.routes.js` | None | Weekly schedule + upcoming overrides |
| `GET` | `/api/availability/locations` | `availability.routes.js` | None | Static single clinic location |
| `GET` | `/api/availability/doctors` | `availability.routes.js` | None | Active doctors via service |
| `GET` | `/api/availability/dates` | `availability.routes.js` | None | Monthly calendar availability |
| `GET` | `/api/availability/slots` | `availability.routes.js` | None | Slots for doctor + date |
| `GET` | `/api/availability/:doctorId` | `availability.routes.js` | None | Raw weekly `doctor_availability` |
| `POST` | `/api/patients/verify-caller` | `patients.routes.js` | None | Caller phone match (does not verify identity alone) |
| `GET` | `/api/patients?phone=` | `patients.routes.js` | None | Lookup patient by phone |
| `POST` | `/api/patients` | `patients.routes.js` | None | Register new patient |
| `GET` | `/api/appointments/available-slots` | `appointments.routes.js` | None | Slot query via `appointment.service.js` |
| `POST` | `/api/appointments/book` | `appointments.routes.js` | None | Transactional booking (`booking_source: "voice"`) |
| `PATCH` | `/api/appointments/:id/reschedule` | `appointments.routes.js` | None | Transactional reschedule |
| `PATCH` | `/api/appointments/:id/cancel` | `appointments.routes.js` | None | Transactional cancellation |
| `GET` | `/api/appointments/patient/:patientId/history` | `appointments.routes.js` | None | Patient appointment history |
| `POST` | `/api/notifications/webhook/delivery` | `notifications.routes.js` | Webhook signature (`SMS_WEBHOOK_SECRET`) | SMS delivery status callback |
| `GET` | `/api/notifications` | `notifications.routes.js` | `ADMIN_API_KEY` | Paginated admin notification list |
| `GET` | `/api/notifications/:id` | `notifications.routes.js` | `ADMIN_API_KEY` | Admin notification detail |
| `POST` | `/api/notifications/:id/retry` | `notifications.routes.js` | `ADMIN_API_KEY` | Manual SMS retry |
| `POST` | `/api/voice/incoming` | `voice.routes.js` | Plivo V3 signature | Creates call session, returns Plivo XML `<Stream>` |

---

## 4. Database Layer (MySQL 8)

**Connection:** `src/config/database.js` (`mysql2/promise` pool, `utf8mb4`, `connectionLimit: 10`, `allowPublicKeyRetrieval: true`, `ssl: undefined`).

**Tables referenced by code and `migrations/001–010`:**
- `patients` (referenced in routes/services; base DDL predates `migrations/`)
- `doctors` (referenced in routes/services and `005`, `008`)
- `doctor_profiles` (`005`)
- `doctor_availability` (`009`, `010`)
- `doctor_schedule_overrides` (`006`)
- `doctor_booking_locks` (used in `appointment.service.js` for `FOR UPDATE` serialization)
- `appointments` (`002`, `004` adds/expects `booking_code`)
- `appointment_cancellations` (`004`)
- `appointment_reschedule_history` (`004`)
- `call_sessions` (`001`, `003` extend it)
- `appointment_notifications` (`007` transactional SMS outbox)

> **Important Note:** Base `CREATE TABLE` DDL for `patients`, `doctors`, `doctor_availability`, `doctor_booking_locks`, `appointments`, and `call_sessions` is **not** present in `migrations/` (those tables were created before migration tracking began).

---

## 5. AI & Speech Integrations

### 5.1 Sarvam AI (All 3 Modalities Already Present)
1. **Speech-to-Text (`src/voice/plivoStream.js`):**
   - Endpoint: `wss://api.sarvam.ai/speech-to-text-realtime/ws`
   - Params: `language_code=auto`, `model=saaras:v4`, `stream_type=fast`, `encoding=linear16`, `sample_rate=8000`, `endpointing=vad`
   - Auth header: `Api-Subscription-Key: process.env.SARVAM_API_KEY`
2. **LLM (`src/ai/conversation.service.js`):**
   - Endpoint: `https://api.sarvam.ai/v2/chat/completions`
   - Default model: `process.env.SARVAM_CONVERSATION_MODEL || "sarvam-105b-conversations"`
   - Auth header: `api-subscription-key: process.env.SARVAM_API_KEY`
   - Features: SSE streaming, sentence boundary extraction (abbreviation-safe for `Dr.`), tool calling (`tool_choice: "auto"`), first-token timeout (`3000ms`), total timeout (`8000ms`), JSON helpers for date/turn interpretation.
3. **Text-to-Speech (`src/speech/sarvamTts.service.js`):**
   - Endpoint: `wss://api.sarvam.ai/text-to-speech/ws`
   - Model: `bulbul:v4-flash`, `send_completion_event=true`, `output_audio_codec=linear16`, `speech_sample_rate=8000`
   - Auth header: `Api-Subscription-Key: process.env.SARVAM_API_KEY`
   - Features: Persistent socket with 45s idle disconnect, `interrupt()`, `pace` control, serialized `speechQueue`, single reconnect retry when 0 chunks emitted.

### 5.2 Google Gemini (`src/ai/gemini.service.js`)
- SDK: `@google/genai`, Model: `gemini-3.5-flash-lite`
- Functions: `generateReceptionistReply`, `interpretAppointmentTurn`, `localizeSpeechText`, `transliterateNameToEnglish`, `translateMedicalTextToEnglish`.
- Requires `GEMINI_API_KEY`.

### 5.3 Backend Tool & Fact-Checking Layer
- `src/ai/conversationTools.js`: Defines 9 OpenAI-style function tools with strict backend execution checks (per-turn mutation idempotency, confirmation playback check, explicit caller YES check, patient verification check, `recordTrustedFactsFromResult`).
- `src/ai/factChecker.js`: Sentence-level validator blocking AI self-reference, secret/prompt leaks, medical diagnosis, and unverified fees/doctors/times/phones/addresses/timings.

---

## 6. Voice Pipeline & Session Management

- **Server attachment:** `attachPlivoWebSocket(server, deps)` in `src/voice/plivoStream.js` (8,142 lines).
- **Audio preprocessing:** `src/voice/audioProcessor.js` runs per-call 85 Hz HPF, speech-band energy/ZCR, adaptive noise floor, soft-knee suppression, and adaptive SNR VAD state machine.
- **Barge-in:** Continuous caller audio during TTS; triggers `clearAudio`, `ttsService.interrupt()`, and generation ID bump on sustained speech frames (`BARGE_IN_RMS_THRESHOLD`, `BARGE_IN_CONSECUTIVE_FRAMES`).
- **State machine:** Defined inside `plivoStream.js` (`CALL_STATES`, `WAITING_STATES`, `CONFIRMATION_STATES`, `STATE_SAFETY_POLICY`).
- **Deduplication:** `DUPLICATE_TRANSCRIPT_WINDOW_MS = 2000`, `MAX_SEEN_TRANSCRIPT_IDS = 100`.
- **Persistence:** Call sessions stored in `call_sessions` via `src/services/callSession.service.js` with `SESSION_DURATION_MINUTES = 30`.

---

## 7. Authentication, Validation, Error Handling & Tests

- **Authentication:** `ADMIN_API_KEY` (constant-time compare via `crypto.timingSafeEqual`) on `notifications.routes.js` admin endpoints; Plivo V3 signature on `/api/voice/incoming`; HMAC/secret header on `/api/notifications/webhook/delivery`. Other REST routes have no auth middleware.
- **Validation:** Manual checks inside route handlers and services. `zod` is not installed.
- **Error Handling:** Per-route `try/catch` checking `error.statusCode`. No global Express error middleware.
- **Environment Configuration:** `dotenv` loaded at top of `src/server.js`. No startup validation of required env vars.
- **Tests:**
  - `tests/notifications.test.js` — 12/12 passing (mocked DB).
  - `tests/phase11-clinic-knowledge.test.js` — 10/10 passing (pure unit tests).
  - Note: `package.json` has no `test` script configured yet (`start` and `dev` only).
