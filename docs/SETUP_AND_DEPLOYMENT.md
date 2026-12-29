# SETUP_AND_DEPLOYMENT.md — Gangotree Homes AI Sales Assistant

Backend & AI Voice Assistant setup guide (JavaScript/CommonJS, Node.js, Express 5, MySQL 8, Sarvam AI).  
*Note: No frontend dashboard is included by design (matches Appointfy's backend + voice architecture). No Docker is used.*

---

## 1. Prerequisites

- **Node.js** `v22+` (verified on `v22.16.0`)
- **MySQL 8** running locally
- **Sarvam AI API key** (`SARVAM_API_KEY`) for live STT (`saaras:v4`), LLM (`sarvam-105b-conversations`), and TTS (`bulbul:v4-flash`)

---

## 2. Environment Setup

1. Copy `.env.example` to `.env` (or update your local `.env`).
2. Configure **at minimum**:
   ```env
   PORT=5000
   NODE_ENV=development
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=your_mysql_user
   DB_PASSWORD=your_mysql_password
   DB_NAME=gangotree_ai
   ADMIN_API_KEY=your_long_random_admin_secret
   SARVAM_API_KEY=your_sarvam_api_key
   ```
3. **Never** set `DB_NAME=appointfy` for Gangotree migrations or seeding (both scripts include a safety block against modifying the legacy clinic database).
4. **Never** commit `.env`, API keys, passwords, or customer PII.

---

## 3. Create Database, Migrate & Seed

Create the separate `gangotree_ai` database in MySQL 8:

```sql
CREATE DATABASE IF NOT EXISTS gangotree_ai
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

Run the idempotent schema migration and knowledge-base importer:

```powershell
node scripts/migrate-gangotree.js
node scripts/seed-gangotree-db.js
```

What gets seeded directly from `data/gangotree_kb/gangotree-sales-knowledge-base/data/`:
- `46` source provenance records
- `34` projects (`28` official `may_mention=true`, `6` portal-only `may_mention=false`, `15` safe `may_recommend=true`)
- `45` configurations, `34` locations, `34` legal details (`maharera_verified=false`)
- `169` amenities, `53` pricing records (`0` quotable initially), `135` FAQs, `26` company facts, `20` missing-information items

---

## 4. Running the Server & Tests

```powershell
# Run all automated unit & policy tests (no DB or API keys required)
npm test

# Start the server
npm start

# Start with auto-reload in development
npm run dev
```

Health check:
- `GET http://localhost:5000/health`

---

## 5. Key REST Endpoints

### Public / Policy-Enforced
- `GET /api/projects?q=&category=&locality=&bhk=&recommendOnly=true`
- `GET /api/projects/:projectId` (`configurations`, `amenities`, `location`, `pricing`, `inventory`, `availability`)
- `POST /api/leads/qualify` (stateless rubric scoring; real ceiling `80` until verified official prices exist)
- `POST /api/leads`
- `POST /api/site-visits` (supports `idempotencyKey`, locks sales rep + date via `site_visit_locks`)
- `PATCH /api/site-visits/:id/cancel`
- `POST /api/callbacks`
- `GET /api/knowledge/faqs?q=`
- `GET /api/knowledge/company`

### Admin (`x-admin-api-key` or `Authorization: Bearer <ADMIN_API_KEY>`)
- `GET /api/projects/admin/all` (includes portal-only projects, hold reasons, and conflict IDs)
- `GET /api/leads` & `GET /api/leads/:id`
- `GET /api/site-visits`
- `GET /api/callbacks`
- `GET /api/knowledge/missing-info` & `GET /api/knowledge/sales-config`
- `GET /api/dashboard/kpis` (real SQL aggregates only)

---

## 6. Testing the Voice Pipeline Locally (No Telephony Carrier Required)

The modular voice WebSocket test endpoint is mounted at:

`ws://localhost:5000/api/sales/voice/ws`

With the server running and `SARVAM_API_KEY` set in `.env`:

```powershell
node scripts/test-sales-voice-ws.js "Looking for a 3 BHK in Erandwane"
```

Pass a language flag if desired (`en-IN`, `hi-IN`, `mr-IN`):

```powershell
node scripts/test-sales-voice-ws.js "कोथरूड मध्ये २ बीएचके फ्लॅट हवा आहे" mr-IN
```

---

## 7. Security Checklist Before Production

- [ ] Set a strong random `ADMIN_API_KEY`.
- [ ] Set explicit `CORS_ORIGINS` (do not use wildcards).
- [ ] Enable `DB_SSL=true` on remote/cloud MySQL.
- [ ] Obtain Gangotree's official price sheets, live inventory, MahaRERA certificates, possession wording, and visit roster (see `information/MISSING_INFORMATION.md`, items `M01–M09` CRITICAL).
- [ ] Select and approve a telephony / SIP provider and implement a single adapter matching `src/voice/transport/voiceTransport.interface.js` (see `docs/TELEPHONY_ARCHITECTURE.md`).
- [ ] Confirm DPDP/call-recording consent wording before going live with real callers.
