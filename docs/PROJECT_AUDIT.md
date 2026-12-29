# PROJECT_AUDIT.md — Appointfy → Gangotree Homes AI Sales Assistant

**Audit Date:** 2026-12-28  
**Repository:** `d:\Coinage\Web\Gangotree-AI-Sales-Assistant` (copied from `AI-voice-Appointment-Booking` / `ai-voice-main`)  
**Runtime Observed:** Node.js `v22.16.0`, npm `11.5.2`  
**Phase:** Phase 1 — Existing Codebase Audit (No source code modified)

---

## 1. Executive Summary

This repository is a **Node.js (CommonJS) + Express 5 + MySQL 8 + WebSocket** backend originally built for **Appointfy** (Happy Morning Piles Clinic AI voice receptionist, "Apporva Gupta").

Key factual findings from inspecting the actual repository:
- **No frontend exists in this repository.** There is no Next.js, React, Tailwind CSS, or ShadCN UI code present.
- **No Gangotree Homes research datasets exist yet.** The `data/` directory is empty.
- **The `src/middleware/` directory is empty.**
- **`src/routes/health.routes.js` is 0 bytes** (health check is defined inline in `src/server.js`).
- **Sarvam AI is already integrated for all three modalities**:
  - **STT:** `wss://api.sarvam.ai/speech-to-text-realtime/ws` (`saaras:v4`, `linear16` 8kHz, `language_code=auto`, VAD endpointing) in `src/voice/plivoStream.js`.
  - **LLM:** `https://api.sarvam.ai/v2/chat/completions` (`sarvam-105b-conversations` streaming SSE + tool calling) in `src/ai/conversation.service.js`.
  - **TTS:** `wss://api.sarvam.ai/text-to-speech/ws` (`bulbul:v4-flash`, 8kHz `linear16`) in `src/speech/sarvamTts.service.js`.
- **Google Gemini (`@google/genai`, `gemini-3.5-flash-lite`) is also present** in `src/ai/gemini.service.js` for structured NLU, translation, and Indic-to-English transliteration.
- **Existing `src/voice/plivoStream.js` is an 8,142-line monolith (316 KB)** tightly coupling Plivo WebSocket transport, Sarvam STT, VAD/barge-in, phone digit parsing, and the entire clinic appointment booking state machine.
- **Baseline unit tests pass:** `tests/notifications.test.js` (`12/12`) and `tests/phase11-clinic-knowledge.test.js` (`10/10`). Both are mocked/in-memory and do not require MySQL.
- **`.env` contains empty placeholders** for `PORT`, `DB_*`, `DEFAULT_APPOINTMENT_DURATION_MINUTES`, plus a live-looking ngrok `PUBLIC_BASE_URL` (no API keys present). No `.env.example` exists yet.
- **`zod` is not installed.** Validation is currently manual.

---

## 2. Classification Key

- **KEEP:** Reusable without significant modification.
- **MODIFY:** Reusable after business-logic, naming, or architectural changes.
- **REPLACE:** Existing implementation is unsuitable for the new requirements (too tightly coupled or clinic-specific).
- **REMOVE:** No longer required in the target architecture (do not delete until dependencies are verified in Phase 2+).

---

## 3. Module-by-Module Classification

### 3.1 Core Server & Configuration

| File / Path | Size / Lines | Classification | Reasoning |
|---|---|---|---|
| `src/server.js` | 1,930 B / 68 lines | **MODIFY** | Clean Express 5 + HTTP + WebSocket bootstrap. Needs Gangotree branding, startup env validation, real estate routes, modular voice transport mounting, and stricter CORS configuration. |
| `src/config/database.js` | 558 B / 23 lines | **KEEP** | Clean `mysql2/promise` pool with `utf8mb4`, `enableKeepAlive: true`, connection limit 10. Minor production TLS hardening recommended later. |
| `src/config/languages.js` | 5,416 B / 198 lines | **KEEP** | Well-structured capability map for 11 supported Indian languages (including `en-IN`, `hi-IN`, `mr-IN`) and explicit tracking of unsupported languages (`ur-IN`, `as-IN`), plus speaker env overrides. |
| `src/config/clinic.js` | 17,326 B / 224 lines | **REPLACE** | Entirely hardcoded to Happy Morning Piles Clinic (address, doctors, proctology FAQs, consultation fee). Replace with `src/config/company.js` (Gangotree Homes identity) and DB-backed project knowledge with verification status tracking. |
| `.env` | 179 B / 14 lines | **MODIFY** | Add `.env.example` with placeholders for all required variables (`SARVAM_API_KEY`, `DB_*`, `ADMIN_API_KEY`, etc.). Note existing `PUBLIC_BASE_URL` points to an ngrok URL. |
| `.gitignore` | 56 B / 6 lines | **MODIFY** | Properly ignores `node_modules/`, `.env`, `logs/`, `*.log`. Add Next.js build outputs (`.next/`, `out/`), coverage, and local temp files when frontend is added. |
| `package.json` | 507 B / 26 lines | **MODIFY** | CommonJS, Express 5, `mysql2`, `ws`, `dotenv`, `cors`. Needs `zod` for validation; evaluate retaining/decoupling `plivo` and `@google/genai` based on Phase 2/6 decisions. |
| `src/middleware/` | Empty dir | **MODIFY** | Create reusable Express middleware here (auth, Zod validation, centralized error handler, request ID/logging). |
| `data/` | Empty dir | **MODIFY** | Target location for Gangotree research datasets once supplied (project, configuration, pricing, amenity, location, FAQ, source registry/audit, missing info report). |

### 3.2 Routes (`src/routes/`)

| File / Path | Size / Lines | Classification | Reasoning |
|---|---|---|---|
| `src/routes/health.routes.js` | 0 B | **MODIFY** | Currently an empty file. Either populate by extracting `/health` from `src/server.js` or remove during cleanup. |
| `src/routes/voice.routes.js` | 2,327 B / 96 lines | **MODIFY** | Plivo-specific incoming webhook with V3 signature validation and XML `<Stream>` response. Keep signature validation pattern as an optional telephony adapter (`plivo.adapter.js`), but decouple from core route logic. |
| `src/routes/appointments.routes.js` | 5,706 B / 215 lines | **MODIFY** | Clean REST patterns for slot lookup, book, reschedule, cancel, and history. Adapt into `siteVisits.routes.js` with Zod validation, idempotency keys, and authentication where appropriate. |
| `src/routes/availability.routes.js` | 5,332 B / 160 lines | **MODIFY** | Reusable calendar/slot endpoint pattern (`locations`, `dates`, `slots`). Adapt for project site-visit locations and sales representative availability. |
| `src/routes/doctors.routes.js` | 2,483 B / 85 lines | **REPLACE** | Clinic-specific doctor list and weekly schedule endpoint. Replace with `projects.routes.js` and `salesReps.routes.js`. |
| `src/routes/patients.routes.js` | 5,819 B / 227 lines | **REPLACE** | Clinic-specific patient lookup/registration and `verify-caller`. Replace with `leads.routes.js` (reuse `normalizeIndianPhone` utility). |
| `src/routes/notifications.routes.js` | 4,633 B / 159 lines | **KEEP** | Well-engineered admin auth (`timingSafeEqual` on `ADMIN_API_KEY`), signature-verified delivery webhook, pagination, and manual retry pattern. Generalize wording from appointments to site visits / callbacks in Phase 4. |

### 3.3 AI & Orchestration (`src/ai/`)

| File / Path | Size / Lines | Classification | Reasoning |
|---|---|---|---|
| `src/ai/conversation.service.js` | 20,617 B / 618 lines | **MODIFY** | Excellent Sarvam LLM streaming SSE client (`sarvam-105b-conversations`), sentence chunking, first-token/total timeouts, history trimming, and tool-call loop. Replace `buildApporvaSystemPrompt` with Gangotree Homes sales executive prompt (`en-IN`, `hi-IN`, `mr-IN`) and wire to real estate tools. |
| `src/ai/conversationTools.js` | 22,827 B / 616 lines | **MODIFY** | Strong architecture: strict backend authority, per-turn mutation idempotency guard, confirmation-playback enforcement, and `recordTrustedFactsFromResult()`. Replace clinic tool definitions/handlers (`check_availability`, `book_appointment`, etc.) with real estate tools (projects, pricing, inventory, leads, site visits, handoff). |
| `src/ai/factChecker.js` | 6,608 B / 201 lines | **MODIFY** | High-value sentence-level guardrail blocking persona leaks, secret leaks, and unverified claims (fees, times, phones). Adapt to enforce Gangotree rules: never invent prices, units, possession dates, RERA status, or discounts. |
| `src/ai/gemini.service.js` | 23,466 B / 669 lines | **MODIFY** | Currently uses Google Gemini (`gemini-3.5-flash-lite`) for NLU, translation, and transliteration. Decide in Phase 2/5 whether to migrate these helpers to Sarvam LLM (aligning strictly with target stack) or keep temporarily as a fallback. |

### 3.4 Speech & Voice (`src/speech/`, `src/voice/`)

| File / Path | Size / Lines | Classification | Reasoning |
|---|---|---|---|
| `src/speech/sarvamTts.service.js` | 11,060 B / 437 lines | **KEEP** | Production-grade persistent Sarvam TTS WebSocket (`bulbul:v4-flash`), idle disconnect timer, clean `interrupt()`, `pace` control, serialized `speechQueue`, single reconnect retry when 0 chunks emitted. Domain-agnostic. |
| `src/voice/audioProcessor.js` | 9,779 B / 302 lines | **KEEP** | Per-call stateful 8kHz `linear16` preprocessor: 85 Hz HPF, speech-band energy/ZCR, adaptive noise floor, soft-knee noise suppression, adaptive SNR VAD state machine. Completely domain-agnostic. |
| `src/voice/numericSpeechNormalizer.js` | 4,679 B / 134 lines | **KEEP** | Devanagari digit conversion and English spoken number/digit formatting. Domain-agnostic. |
| `src/voice/numberNormalizer.js` | 26,904 B / 714 lines | **KEEP** | Multilingual number parser and Devanagari Hindi-vs-Marathi script/marker language detector. Keep core parsing & language detection; clinic age extraction (`extractAge`) is unused for real estate. |
| `src/voice/nameSpelling.js` | 3,956 B / 148 lines | **KEEP** | Letter-by-letter spelling reconstruction and readback for Indian names. Reusable for capturing lead names over voice. |
| `src/voice/englishNormalizer.js` | 8,047 B / 249 lines | **MODIFY** | Keep Indic-to-English name transliteration (`normalizeNameToEnglish`) and deterministic Devanagari transliteration. Rename/repurpose `normalizeMedicalTextToEnglish` for real estate requirement notes. |
| `src/voice/utteranceClassifier.js` | 9,897 B / 250 lines | **MODIFY** | Clean global utterance classifier (`REPEAT_REQUEST`, `SPEAK_SLOWLY_REQUEST`, `AFFIRMATION`, `NEGATION`, `CORRECTION`, `WORKFLOW_CANCEL_REQUEST`). Strip clinic-specific keywords/fields and adapt correction fields for real estate. |
| `src/voice/waitPhrases.js` | 7,668 B / 192 lines | **KEEP** | Multilingual wait/filler phrase cache and timeout apologies. Review copy to ensure tone matches real estate sales. |
| `src/voice/voicePrompts.js` | 69,821 B / 588 lines | **REPLACE** | Extensive `en`/`hi`/`mr` templates tailored to clinic reception ("Apporva Gupta", appointments, booking codes, health complaints). Create new `salesPrompts.js` while reusing the `resolveLocalizedPrompt` pattern. |
| `src/voice/bookingNlu.js` | 65,153 B / 1,635 lines | **MODIFY** | Contains reusable deterministic date/time/slot matching, filler stripping, and confirmation parsing, mixed with doctor matching and clinic topic detection. Split out generic date/time/confirmation helpers and replace clinic-specific logic with project/BHK/budget extraction. |
| `src/voice/plivoStream.js` | 316,449 B / 8,142 lines | **REPLACE** | Monolithic 8,142-line clinic call engine tightly coupled to Plivo WebSocket events, clinic states, and patient verification. **Do not blindly edit.** Extract reusable mechanics (Sarvam STT WS setup, barge-in RMS/generation ID, duplicate transcript dedup, idle cleanup, safe WS lifecycle) into modular Voice Transport + Call Session Manager + Orchestrator modules. |

### 3.5 Services (`src/services/`)

| File / Path | Size / Lines | Classification | Reasoning |
|---|---|---|---|
| `src/services/appointment.service.js` | 47,242 B / 1,663 lines | **MODIFY** | Strong transactional patterns: unique `booking_code` generator with collision retry, `FOR UPDATE` row locking (`doctor_booking_locks`), `Asia/Kolkata` date/time math, slot conflict checks (`409`), schedule overrides, and outbox notification enqueue inside transaction. Refactor into `siteVisit.service.js` locking on sales rep / project / slot. |
| `src/services/callSession.service.js` | 26,299 B / 971 lines | **MODIFY** | Solid idempotent call session lifecycle, Indian phone normalization/redaction, and strict session/transaction handling. Replace patient verification flows with lead matching/creation and conversation history persistence. |
| `src/services/notification.service.js` | 15,254 B / 496 lines | **MODIFY** | Excellent transactional outbox with monotonic status ranking, idempotency keys, retry backoff, and safe handling of ambiguous provider timeouts. Replace clinic SMS message templates with Gangotree site-visit & callback templates. |
| `src/services/smsProvider.service.js` | 8,455 B / 283 lines | **KEEP** | Clean DLT-compliant Indian SMS adapter (MSG91 flow + webhook HMAC verification), phone validation/masking, fails safely when unconfigured. |
| `src/services/clinicKnowledge.service.js` | 9,543 B / 225 lines | **REPLACE** | Hardcoded proctology/anorectal health articles and clinic info. Replace with DB-backed `knowledgeBase.service.js` supporting verification status (`verified`, `unverified_research`, `missing`, `live_operational`) and source provenance. |
| `src/services/doctorProfile.service.js` | 7,716 B / 211 lines | **REMOVE** | Clinic-specific specialty classification (`PROCTOLOGY`, `PHYSIOTHERAPY`, `GENERAL_MEDICINE`) and `doctor_profiles` queries. Replaced by `project.service.js` and `salesRep.service.js`. |
| `src/services/doctorResolver.service.js` | 7,857 B / 283 lines | **MODIFY** | Good fuzzy/exact/ordinal/Devanagari transliteration entity matcher. Repurpose into `projectResolver.service.js` for matching spoken project names (English/Hindi/Marathi). |

### 3.6 Utilities & Tests

| File / Path | Size / Lines | Classification | Reasoning |
|---|---|---|---|
| `src/utils/dateParser.js` | 13,146 B / 359 lines | **KEEP** | Thorough `Asia/Kolkata` natural date parser across English, Hindi, Marathi, and Romanized variants (`udyala`, `parva`, `guruvaar`). Domain-agnostic and directly useful for site-visit dates. |
| `tests/notifications.test.js` | 15,974 B / 404 lines | **MODIFY** | Currently passes (`12/12`). Update template assertions when notification messages shift from clinic to real estate; keep idempotency, retry, timeout, and webhook tests. |
| `tests/phase11-clinic-knowledge.test.js` | 6,727 B / 141 lines | **REPLACE** | Currently passes (`10/10`) but tests Happy Morning Piles Clinic facts. Replace with Gangotree project knowledge & unverified-data refusal tests. |

### 3.7 Database Migrations (`migrations/`)

| File | Classification | Reasoning |
|---|---|---|
| `migrations/001_*.sql` through `010_*.sql` | **REMOVE** (from new DB) / **KEEP** (as reference archive) | All 10 migrations target the clinic `appointfy` database (`call_sessions`, `appointments`, `doctors`, `doctor_profiles`, `doctor_availability`, `doctor_schedule_overrides`, `appointment_notifications`). Do **not** run against `gangotree_ai` and do **not** destroy the original `appointfy` DB. Use `004`, `006`, and `007` as schema design references for `gangotree_ai`. |

### 3.8 Existing Documentation

| File | Classification | Reasoning |
|---|---|---|
| `CLAUDE.md` | **MODIFY** | Clinic-specific guide ("Apporva Gupta"). Note: it is slightly out of date vs code (doesn't reflect `src/ai/conversation.service.js` Sarvam LLM streaming integration). Replace/update after Phase 2 approval. |
| `Context.md` | **KEEP** (archive/gitignored) | Large historical Appointfy context log (35 KB). Gitignored. Keep out of new documentation. |

---

## 4. Dependencies Audit (`package.json`)

| Dependency | Installed Version | Recommendation | Reasoning |
|---|---|---|---|
| `express` | `^5.3.0` | **KEEP** | Current backend HTTP framework. |
| `mysql2` | `^3.27.0` | **KEEP** | Used by `src/config/database.js` and all services. |
| `ws` | `^8.23.3` | **KEEP** | Used for voice transport WebSocket, Sarvam STT WS, and Sarvam TTS WS. |
| `dotenv` | `^18.0.10` | **KEEP** | Environment variable loading. |
| `cors` | `^2.8.6` | **KEEP** | Needs explicit origin allowlist configuration. |
| `nodemon` (dev) | `^3.1.14` | **KEEP** | Local dev reload script. |
| `plivo` | `^4.79.0` | **EVALUATE / OPTIONAL** | Only used in `src/routes/voice.routes.js` and `src/voice/plivoStream.js`. Keep installed while telephony provider is undecided; isolate behind an adapter interface so it is not a hard dependency of business logic. |
| `@google/genai` | `^3.11.1` | **EVALUATE / OPTIONAL** | Only used in `src/ai/gemini.service.js`. Decide whether to standardize fully on Sarvam LLM (`src/ai/conversation.service.js`) or retain Gemini for translation/transliteration fallback. |
| `zod` | *Not installed* | **ADD** (Phase 2) | Required by target architecture for API and AI tool argument validation. |

---

## 5. Summary of Gaps vs Target Requirements

1. **Frontend Dashboard:** No Next.js / React / Tailwind / ShadCN frontend exists in this repository yet.
2. **Gangotree Research Data:** `data/` is empty; no project, pricing, amenity, FAQ, or audit datasets were found in the repository.
3. **Authentication:** Only `ADMIN_API_KEY` header auth exists on `notifications.routes.js`. No general dashboard auth (users/sessions/JWT) or RBAC exists.
4. **Validation & Error Handling:** `zod` is not installed; no centralized Express error-handling middleware exists (`src/middleware/` is empty).
5. **Telephony Provider:** Currently hardcoded to Plivo. Target requires provider-agnostic voice transport.
