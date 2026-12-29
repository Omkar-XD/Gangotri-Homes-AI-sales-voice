# KNOWN_RISKS.md — Audit Risks & Mitigations

**Audit Date:** 2026-12-28

---

## 1. High-Severity Risks

| ID | Category | Risk | Impact | Mitigation |
|---|---|---|---|---|
| **R-01** | Data / Knowledge | **Gangotree research datasets are missing (`data/` is empty).** | Cannot verify or import real project specs, pricing, amenities, RERA status, or FAQs. Risk of hallucination if demo data is confused with real data. | Obtain datasets before Phase 3. Enforce `verification_status` (`verified`, `unverified_research`, `missing`, `live_operational`) at DB and tool level. Default missing facts to honest refusal + callback offer. |
| **R-02** | Voice / Maintainability | **`src/voice/plivoStream.js` is an 8,142-line monolith (316 KB).** | Tightly couples Plivo transport, Sarvam STT, VAD, and clinic state machine. Editing it in-place for real estate is error-prone and risks session leaks/regressions. | Do not patch in-place. Extract STT client, audio/VAD orchestration, and session manager into small modular files in Phase 6. |
| **R-03** | Telephony | **Unresolved telephony provider & Sarvam number routing constraints.** | Building directly against Plivo or assuming Sarvam-rented numbers stream raw WS audio to Node.js could block production launch. | Isolate transport behind a provider-agnostic interface (`TELEPHONY_ARCHITECTURE.md`) and build a local WebSocket test adapter for MVP validation. |
| **R-04** | Security / Auth | **Most existing REST endpoints lack authentication.** | `doctors`, `availability`, `patients`, and `appointments` routes are unauthenticated. Only `notifications.routes.js` admin endpoints enforce `ADMIN_API_KEY`. | Add auth middleware in Phase 2/4 before exposing leads, calls, transcripts, or admin knowledge routes to a dashboard. |
| **R-05** | Frontend Gap | **No Next.js dashboard exists in the repository.** | Phase 7 requires building the dashboard from scratch (or integrating an external copy if one exists elsewhere). | Confirm frontend location (`frontend/` in this repo) before Phase 7. Reuse clean REST contracts from Phase 4. |

---

## 2. Medium-Severity Risks

| ID | Category | Risk | Impact | Mitigation |
|---|---|---|---|---|
| **R-06** | Database | **Missing base DDL in `migrations/`.** | `migrations/001–010` only cover incremental changes; base `CREATE TABLE` statements for `patients`, `doctors`, `appointments`, `call_sessions`, etc. are absent. | Write complete, self-contained DDL from scratch for the **new** `gangotree_ai` database. Never touch the original `appointfy` DB. |
| **R-07** | Database / Concurrency | **Double-booking site visits under concurrent requests.** | Two callers/reps booking the same sales rep or time slot simultaneously can cause conflicts. | Reuse the `FOR UPDATE` lock table pattern (`site_visit_locks`) from `appointment.service.js`, add DB unique constraints, and support idempotency keys on `POST /api/site-visits`. |
| **R-08** | AI / Architecture | **Dual-LLM footprint (Sarvam LLM + Google Gemini).** | `conversation.service.js` uses Sarvam LLM while `gemini.service.js` uses `@google/genai`. Maintaining two LLM providers increases API key, latency, and prompt-drift overhead. | Decide in Phase 2/5 whether to standardize fully on Sarvam LLM or keep Gemini strictly as an optional fallback. |
| **R-09** | Security / Config | **Unrestricted CORS & missing startup env validation.** | `app.use(cors())` allows all origins; missing `DB_*` or `SARVAM_API_KEY` only fails at request/call time rather than startup. | Add explicit `CORS_ORIGINS` allowlist and Zod-based startup env validation (`src/config/env.js`) in Phase 2. |
| **R-10** | Config / Secrets | **`.env` contains an active-looking ngrok `PUBLIC_BASE_URL` and no `.env.example` exists.** | Confusing local/dev URLs with production; onboarding risk of committing secrets. | Create `.env.example` with placeholders only. Never commit `.env` (already in `.gitignore`). |
| **R-11** | Database TLS | **`database.js` sets `ssl: undefined` and `allowPublicKeyRetrieval: true`.** | Acceptable for local Windows MySQL dev, insecure for remote/cloud MySQL. | Make TLS configurable via env vars (`DB_SSL=true`) for production deployments. |
| **R-12** | Validation | **No `zod` validation currently installed.** | Manual validation in routes/tools is inconsistent and harder to maintain for LLM tool-call arguments. | Install `zod` in Phase 2 and validate all API inputs and AI tool payloads. |

---

## 3. Low-Severity / Operational Risks

| ID | Category | Risk | Impact | Mitigation |
|---|---|---|---|---|
| **R-13** | Code Hygiene | **`src/routes/health.routes.js` is 0 bytes.** | Dead/incomplete file; `/health` lives inline in `src/server.js`. | Populate it by extracting `/health` or remove during Phase 2 cleanup. |
| **R-14** | Testing | **No `npm test` script in `package.json`.** | Easy to forget running tests. Existing tests use mocked DBs only (no live MySQL concurrency test yet). | Add `test` script in Phase 2; add MySQL integration and concurrency tests in Phase 8. |
| **R-15** | Documentation Drift | **`CLAUDE.md` is outdated relative to code.** | Describes Gemini-only NLU and omits `src/ai/conversation.service.js` Sarvam LLM streaming integration. | Replace/refresh project guide after Phase 2 approval. |
| **R-16** | Data Privacy | **Call transcripts and phone numbers are PII.** | Logging raw phone numbers or conversation bodies risks leaking customer data. | Reuse `redactPhone` / `maskPhone` utilities and avoid logging raw transcripts or API keys. |
| **R-17** | Human Handoff | **Live PSTN transfer depends on carrier support.** | Cannot assume warm/cold call transfer works without a selected SIP/telephony provider. | Guarantee fallback via `callback_requests` DB record so no complex customer query is dropped. |
