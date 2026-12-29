# MIGRATION_PLAN.md — Appointfy → Gangotree Homes AI Sales Assistant

**Plan Date:** 2026-12-28  
**Constraint:** JavaScript (CommonJS backend, JS Next.js frontend) — NO TypeScript, NO Docker, NO Kafka/Kubernetes/microservices. Preserve original `appointfy` database intact.

---

## 1. Guiding Principles

1. Reuse proven infrastructure (`database.js`, `languages.js`, `sarvamTts.service.js`, `audioProcessor.js`, `dateParser.js`, `numberNormalizer.js`, `smsProvider.service.js`, `conversation.service.js` SSE loop, `notification.service.js` outbox pattern, `appointment.service.js` locking pattern).
2. Decouple business logic completely from telephony providers (`plivo` is not assumed permanent).
3. Enforce strict verification boundaries for real estate knowledge (`verified`, `unverified_research`, `missing`, `live_operational`).
4. Never let the LLM access MySQL directly or confirm bookings/site visits before DB transaction commit.
5. Keep the backend and database runnable in the local Windows development environment.

---

## 2. Phased Implementation Plan

### Phase 1 — Existing Codebase Audit *(COMPLETE — awaiting approval)*
- Repository inspected, tests baselined (`12/12`, `10/10`).
- Produced: `PROJECT_AUDIT.md`, `EXISTING_ARCHITECTURE.md`, `MIGRATION_PLAN.md`, `TELEPHONY_ARCHITECTURE.md`, `KNOWN_RISKS.md`.

### Phase 2 — Project Foundation
- Update `package.json` name/scripts (add `test` script) and install `zod`.
- Create `.env.example` with placeholder values only (no secrets).
- Create startup environment validator (`src/config/env.js`) and `src/config/company.js` (Gangotree Homes identity).
- Configure strict CORS allowlist in `src/server.js`.
- Create `src/middleware/` modules:
  - `validate.js` (Zod request validation)
  - `auth.js` (reusable admin/dashboard auth + API key helper)
  - `errorHandler.js` (centralized JSON error handling, no stack leaks)
- Populate or clean up empty `src/routes/health.routes.js`.
- Decide dual-LLM strategy: standardize on Sarvam LLM (`sarvam-105b-conversations`) for conversation, tool calls, and turn interpretation; determine whether to migrate or retain `gemini.service.js` helpers.

### Phase 3 — Database & Knowledge Base (`gangotree_ai`)
- Create a **new** MySQL 8 database `gangotree_ai` (`utf8mb4_unicode_ci`). **Never modify or drop `appointfy`.**
- Design clean, normalized initial migrations (numbered from `001` in a new `migrations/` or `migrations_gangotree/` folder, archiving clinic migrations):
  - **Projects & Knowledge:** `projects`, `project_configurations`, `project_amenities`, `project_pricing` (with `verification_status` and `source_ref`), `inventory_units` (optional/live), `knowledge_documents` (FAQs, policies, provenance, conflict flags).
  - **Leads & Conversations:** `leads`, `lead_interactions`, `calls`, `conversations`, `conversation_messages`, `callback_requests`.
  - **Site Visits & Scheduling:** `sales_representatives`, `sales_availability`, `sales_schedule_overrides`, `site_visit_locks`, `site_visits`, `site_visit_cancellations`, `site_visit_reschedule_history`.
  - **Operations & Audit:** `notifications` (transactional outbox), `audit_logs`, `users` (for dashboard auth).
- Build idempotent seed/import script once Gangotree research datasets are placed in `data/`.
  - Tag every imported row clearly as `verified`, `unverified_research`, `missing`, or `demo`.

### Phase 4 — Business APIs
- Build Zod-validated REST APIs (reusing Express 5 patterns):
  - `/api/projects` (search, details, configurations, amenities, location, verified pricing, availability/inventory)
  - `/api/leads` (create, list/filter, get, update, qualify/score, interaction history)
  - `/api/site-visits` (available slots, create with idempotency key & `FOR UPDATE` locking, reschedule, cancel, list/filter)
  - `/api/sales-reps` (list, schedules, availability)
  - `/api/callbacks` (create, list, resolve/assign)
  - `/api/calls` & `/api/conversations` (history, transcripts, metadata)
  - `/api/knowledge` (list/filter with verification status, admin curation)
  - `/api/notifications` (adapt existing outbox routes & webhook)
  - `/api/dashboard` (KPI summary queries — real DB aggregates only, no fake analytics)

### Phase 5 — AI Conversation Engine
- Adapt `src/ai/conversation.service.js` to **Gangotree Homes AI Sales Assistant** persona supporting **English (`en-IN`), Hindi (`hi-IN`), and Marathi (`mr-IN`)**.
- Replace `src/ai/conversationTools.js` with validated real estate tools (Zod schemas):
  - Project: `searchProjects`, `getProjectDetails`, `getProjectConfigurations`, `getProjectAmenities`, `getProjectLocation`
  - Pricing & Inventory: `getVerifiedPricing`, `checkInventory`, `getProjectAvailability`
  - Lead: `createLead`, `updateLead`, `getLeadDetails`, `qualifyLead`
  - Site Visit: `checkVisitAvailability`, `createSiteVisit`, `rescheduleSiteVisit`, `cancelSiteVisit`
  - Handoff: `escalateToSales`, `createCallbackRequest`
- Adapt `src/ai/factChecker.js` to block invented prices, units, possession dates, RERA claims, discounts, and internal conflict leaks.
- Build `src/voice/salesPrompts.js` (reusing `resolveLocalizedPrompt` pattern).

### Phase 6 — Modular Voice Integration
- **Do not extend the 8,142-line `plivoStream.js` monolith.**
- Refactor into clean, testable layers:
  - `src/voice/transport/voiceTransport.interface.js` (normalized `onCallStart`, `onAudio`, `onStop`, `sendAudio`, `clearAudio`, `hangup`)
  - `src/voice/transport/webTest.adapter.js` (browser/local WS test harness so voice can be tested without a carrier!)
  - `src/voice/transport/plivo.adapter.js` (optional adapter isolating Plivo XML/signature/events)
  - `src/voice/stt/sarvamStt.service.js` (extracted from `plivoStream.js`)
  - `src/voice/orchestrator/voiceOrchestrator.js` (per-call isolated session, barge-in, VAD via `audioProcessor.js`, STT → Conversation Engine → TTS via `sarvamTts.service.js`)
- Document carrier/SIP selection once confirmed (see `TELEPHONY_ARCHITECTURE.md`).

### Phase 7 — Frontend Dashboard *(SKIPPED per user direction)*
- Intentionally omitted. Like Appointfy, this project is focused strictly on the backend APIs and AI voice assistant.

### Phase 8 — Testing, Security Review & Documentation
- Automated tests covering:
  - Project search/details & verified-pricing enforcement
  - Refusal to fabricate missing pricing/inventory/RERA/possession dates
  - Lead creation & qualification
  - Site-visit availability, concurrent booking race conditions, duplicate idempotent bookings
  - Invalid AI tool arguments (Zod rejection)
  - Provider failure handling (LLM, STT, TTS timeouts/errors)
  - Per-call voice session isolation
  - Human handoff & callback creation
- Security review (env vars, CORS, auth, SQL injection check, no PII/key logging).
- Setup & local deployment documentation.

---

## 3. Blockers / Inputs Needed Before Phase 3 & Phase 6

1. **Gangotree Research Datasets:** Currently `data/` is empty. Please confirm where the Gangotree project, pricing, amenity, location, FAQ, source registry/audit, and missing-info files are located (or supply them).
2. **Telephony Carrier Decision:** Confirm which telephony/SIP provider will be used in production (Plivo vs Exotel vs SIP trunk vs Sarvam-supported routing).
3. **LLM Consolidation Decision:** Confirm whether to remove `@google/genai` (`gemini.service.js`) and run everything on Sarvam LLM, or keep Gemini as an optional translation/fallback layer.
4. **Frontend Location:** Confirm whether the Next.js dashboard should live in `frontend/` inside this repository.
