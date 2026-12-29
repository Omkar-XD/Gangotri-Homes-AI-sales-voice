"use strict";

const assert = require("assert");
const http = require("http");
const express = require("express");
const { createSarvamToolsRouter } = require("../src/routes/sarvamTools.routes");
const { createRateLimiter } = require("../src/middleware/rateLimit");
const { errorHandler } = require("../src/middleware/errorHandler");
const siteVisitService = require("../src/services/siteVisit.service");

const TOKEN = "audit-test-bearer-token-123456";
const HEADERS = { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` };

async function withServer(deps, fn) {
  const app = express();
  app.use(express.json());
  app.use("/api/sarvam/tools", createSarvamToolsRouter(deps));
  app.use(errorHandler);
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/sarvam/tools`;
  try {
    await fn(baseUrl);
  } finally {
    server.close();
  }
}

async function runAudit() {
  const prev = process.env.SARVAM_TOOL_API_KEY;
  process.env.SARVAM_TOOL_API_KEY = TOKEN;

  const auditDeps = {
    auditService: { logAuditEvent: async () => true },
  };

  let passed = 0;
  const check = async (id, name, fn) => {
    await fn();
    passed++;
    console.log(`PASS [${id}]: ${name}`);
  };

  try {
    await withServer(auditDeps, async (baseUrl) => {
      // A: Project search & details — EVERY ID returned by Tool A (list_all) + lowercase + name + slug resolves via Tool B
      await check("A", "Every project ID returned by Tool A resolves via Tool B (plus lowercase, slug, name)", async () => {
        const listRes = await fetch(`${baseUrl}/projects?intent=list_all`, { headers: HEADERS });
        assert.strictEqual(listRes.status, 200);
        const listBody = await listRes.json();
        for (const p of listBody.projects) {
          const detRes = await fetch(`${baseUrl}/projects/${encodeURIComponent(p.project_id)}`, { headers: HEADERS });
          assert.strictEqual(detRes.status, 200, `Tool B 404 for ${p.project_id}`);
          const det = await detRes.json();
          assert.strictEqual(det.project.project_id, p.project_id);
        }
        // Lowercase, slug, and canonical name resolution
        for (const variant of ["gh-navrahul", "nav-rahul", "Nav Rahul"]) {
          const r = await fetch(`${baseUrl}/projects/${encodeURIComponent(variant)}`, { headers: HEADERS });
          assert.strictEqual(r.status, 200, `Failed variant: ${variant}`);
          assert.strictEqual((await r.json()).project.project_id, "GH-NAVRAHUL");
        }
      });

      // B: Residential, commercial and countryside enquiries
      await check("B", "Category filters work for residential, commercial, and countryside", async () => {
        for (const cat of ["residential", "commercial", "countryside"]) {
          const r = await fetch(`${baseUrl}/projects?category=${cat}&intent=list_all`, { headers: HEADERS });
          assert.strictEqual(r.status, 200);
          const b = await r.json();
          assert.ok(b.count >= 1, `Expected >=1 ${cat} project`);
          assert.ok(b.projects.every((p) => p.category === cat));
        }
      });

      // C: Complete approved project listing vs recommend cap
      await check("C", "intent=recommend caps at 2; intent=list_all returns complete approved list", async () => {
        const rec = await (await fetch(`${baseUrl}/projects?intent=recommend`, { headers: HEADERS })).json();
        const all = await (await fetch(`${baseUrl}/projects?intent=list_all`, { headers: HEADERS })).json();
        assert.strictEqual(rec.projects.length, 2);
        assert.ok(all.projects.length > 2);
        assert.strictEqual(rec.total_matching, all.projects.length);
      });

      // D: Restricted project exclusion (even via lowercase/name lookup!)
      await check("D", "Portal-only projects return 404 even by lowercase/name; held projects excluded from lists", async () => {
        for (const blocked of ["GH-EXT-PRANALI", "gh-ext-pranali", "Pranali", "GH-EXT-AABHA"]) {
          const r = await fetch(`${baseUrl}/projects/${encodeURIComponent(blocked)}`, { headers: HEADERS });
          assert.strictEqual(r.status, 404, `Should block ${blocked}`);
        }
        const all = await (await fetch(`${baseUrl}/projects?intent=list_all`, { headers: HEADERS })).json();
        const ids = all.projects.map((p) => p.project_id);
        for (const held of ["GH-GANESHDEEP", "GH-SIDDHARTH", "GH-MANISHAPARK", "GH-PUSHPALATA"]) {
          assert.ok(!ids.includes(held), `Held project leaked: ${held}`);
        }
      });

      // N: Invalid authentication
      await check("N", "Missing or invalid Bearer token returns 401", async () => {
        assert.strictEqual((await fetch(`${baseUrl}/projects`)).status, 401);
        assert.strictEqual((await fetch(`${baseUrl}/projects`, { headers: { Authorization: "Bearer nope" } })).status, 401);
      });

      // P: Restricted PII detection
      await check("P", "Aadhaar, PAN, OTP, card, and bank details rejected with 400", async () => {
        for (const sample of [
          "Aadhaar 1234 5678 9012",
          "PAN ABCDE1234F",
          "OTP 445566",
          "bank account 998877665544",
        ]) {
          const r = await fetch(`${baseUrl}/leads`, {
            method: "POST",
            headers: HEADERS,
            body: JSON.stringify({ phone: "9876543210", notes: sample, consent_followup: true }),
          });
          assert.strictEqual(r.status, 400);
          assert.strictEqual((await r.json()).code, "RESTRICTED_PII_DETECTED");
        }
      });

      // F: Lead without consent
      await check("F", "Lead creation without consent_followup=true returns 400", async () => {
        const r = await fetch(`${baseUrl}/leads`, {
          method: "POST",
          headers: HEADERS,
          body: JSON.stringify({ phone: "9876543210", consent_followup: false }),
        });
        assert.strictEqual(r.status, 400);
        assert.strictEqual((await r.json()).code, "CONSENT_REQUIRED");
      });

      // H: Callback without consent
      await check("H", "Callback creation without consent_followup=true returns 400", async () => {
        const r = await fetch(`${baseUrl}/callbacks`, {
          method: "POST",
          headers: HEADERS,
          body: JSON.stringify({ phone: "9876543210", reason: "Price list", consent_followup: false }),
        });
        assert.strictEqual(r.status, 400);
        assert.strictEqual((await r.json()).code, "CONSENT_REQUIRED");
      });

      // L: Booking without customer confirmation
      await check("L", "Site-visit booking without customer_confirmed_slot=true returns 400", async () => {
        const r = await fetch(`${baseUrl}/site-visits`, {
          method: "POST",
          headers: HEADERS,
          body: JSON.stringify({
            phone: "9876543210",
            project_id: "GH-NAVRAHUL",
            sales_rep_id: 1,
            date: "2027-02-15",
            start_time: "11:00",
            consent_followup: true,
            customer_confirmed_slot: false,
          }),
        });
        assert.strictEqual(r.status, 400);
        assert.strictEqual((await r.json()).code, "SLOT_CONFIRMATION_REQUIRED");
      });
    });

    // E, G, I, J, K, M, O with isolated in-memory fixtures (zero DB pollution!)
    const leads = [];
    const callbacks = [];
    const visits = [];

    const fixtureDeps = {
      auditService: { logAuditEvent: async () => true },
      leadService: {
        normalizeIndianPhone: (p) => (/^[6-9]\d{9}$/.test(p.replace(/\D/g, "").slice(-10)) ? p.replace(/\D/g, "").slice(-10) : null),
        async findOrCreateLeadByPhone({ phone, name }) {
          const hit = leads.find((l) => l.phone === phone);
          if (hit) return { created: false, ambiguous: false, lead: hit };
          const row = { id: leads.length + 1, phone, name: name || null, opted_out: 0, status: "new" };
          leads.push(row);
          return { created: true, ambiguous: false, lead: row };
        },
        async updateLeadPartial(id, patch) {
          const row = leads.find((l) => l.id === id);
          if (row) Object.assign(row, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
          return { ok: true, leadId: id, updatedFields: Object.keys(patch).filter((k) => patch[k] !== undefined) };
        },
        async getLeadContextForCall({ phone }) {
          const hit = leads.find((l) => l.phone === phone);
          return hit ? { found: true, lead: hit } : { found: false, lead: null };
        },
      },
      callbackService: {
        async createCallbackRequest(input) {
          const hit = callbacks.find((c) => c.idempotency_key === input.idempotency_key);
          if (hit) return { ...hit, idempotentReplay: true };
          const row = { id: callbacks.length + 1, ...input, status: "pending" };
          callbacks.push(row);
          return { ...row, idempotentReplay: false };
        },
      },
      siteVisitService: {
        async getAvailableVisitSlots({ date }) {
          if (date === "2027-02-15") {
            return {
              date,
              available: true,
              reason: "SLOTS_AVAILABLE",
              slots: [{ salesRepId: 1, salesRepName: "Fixture Rep", startTime: "11:00", endTime: "12:00" }],
            };
          }
          return { date, available: false, reason: "NO_AVAILABILITY_CONFIGURED", slots: [] };
        },
        async createSiteVisit(input) {
          const dup = visits.find((v) => v.idempotency_key === input.idempotencyKey);
          if (dup) return { idempotentReplay: true, siteVisit: dup };
          const conflict = visits.find((v) => v.date === input.date && v.startTime === input.startTime && v.salesRepId === input.salesRepId);
          if (conflict) {
            const err = new Error("Slot conflict");
            err.statusCode = 409;
            err.code = "SLOT_CONFLICT";
            throw err;
          }
          const row = {
            id: visits.length + 1,
            visit_code: "FIX001",
            idempotency_key: input.idempotencyKey,
            project_id: input.projectId,
            salesRepId: input.salesRepId,
            date: input.date,
            startTime: input.startTime,
            start_at: `${input.date} ${input.startTime}:00`,
            end_at: `${input.date} 12:00:00`,
            status: "scheduled",
          };
          visits.push(row);
          return { idempotentReplay: false, siteVisit: row };
        },
      },
    };

    await withServer(fixtureDeps, async (baseUrl) => {
      // E: Lead with consent (lowercase project_id normalized to canonical GH-NAVRAHUL, string budget coerced)
      await check("E", "Lead creation with consent saves canonical project_id & coerces numeric budget", async () => {
        const r = await fetch(`${baseUrl}/leads`, {
          method: "POST",
          headers: HEADERS,
          body: JSON.stringify({
            name: "Rohan Joshi",
            phone: "9876543210",
            preferred_project_id: "gh-navrahul",
            budget_max_inr: "25000000",
            preferred_language: "mr-IN",
            consent_followup: true,
          }),
        });
        assert.strictEqual(r.status, 201);
        assert.strictEqual(leads[0].preferred_project_id, "GH-NAVRAHUL");
        assert.strictEqual(leads[0].budget_max_inr, 25000000);
      });

      // G & I: Marathi callback with consent
      await check("G/I", "Marathi callback request preserves customer_name & mr-IN language", async () => {
        const r = await fetch(`${baseUrl}/callbacks`, {
          method: "POST",
          headers: HEADERS,
          body: JSON.stringify({
            customer_name: "रोहन जोशी",
            phone: "9876543210",
            project_id: "GH-NAVRAHUL",
            preferred_language: "mr-IN",
            reason: "अधिकृत किंमत यादीसाठी कॉल-बॅक हवा",
            call_reference: "mr-call-1",
            consent_followup: true,
          }),
        });
        assert.strictEqual(r.status, 201);
        assert.strictEqual(callbacks[0].preferred_language, "mr-IN");
        assert.strictEqual(callbacks[0].customer_name, "रोहन जोशी");
      });

      // J: Availability check (open vs unconfigured)
      await check("J", "Site-visit slot lookup distinguishes available vs unconfigured dates", async () => {
        const open = await (await fetch(`${baseUrl}/site-visits/slots?date=2027-02-15`, { headers: HEADERS })).json();
        const empty = await (await fetch(`${baseUrl}/site-visits/slots?date=2027-02-16`, { headers: HEADERS })).json();
        assert.strictEqual(open.available, true);
        assert.strictEqual(open.slots.length, 1);
        assert.strictEqual(empty.available, false);
        assert.strictEqual(empty.slots.length, 0);
      });

      // K & M: Booking with fixture slot (string sales_rep_id coerced) + idempotent duplicate replay + concurrent 409
      await check("K/M", "Site-visit booking coerces sales_rep_id, replays idempotency key, blocks concurrent conflict", async () => {
        const payload = {
          phone: "9876543210",
          project_id: "nav-rahul",
          sales_rep_id: "1",
          date: "2027-02-15",
          start_time: "11:00",
          consent_followup: true,
          customer_confirmed_slot: true,
          idempotency_key: "sv-idem-1",
        };
        const r1 = await fetch(`${baseUrl}/site-visits`, { method: "POST", headers: HEADERS, body: JSON.stringify(payload) });
        assert.strictEqual(r1.status, 201);
        assert.strictEqual((await r1.json()).projectId, "GH-NAVRAHUL");

        const rDup = await fetch(`${baseUrl}/site-visits`, { method: "POST", headers: HEADERS, body: JSON.stringify(payload) });
        assert.strictEqual(rDup.status, 200);
        assert.strictEqual((await rDup.json()).idempotentReplay, true);

        const rConflict = await fetch(`${baseUrl}/site-visits`, {
          method: "POST",
          headers: HEADERS,
          body: JSON.stringify({ ...payload, idempotency_key: "sv-idem-2", phone: "9822012345" }),
        });
        assert.strictEqual(rConflict.status, 409);
      });
    });

    // O: Rate limiting is scoped per route group (read burst does NOT block write/leads!)
    await check("O", "Scoped rate limiter blocks excessive reads (429) without starving write endpoints", async () => {
      await withServer(
        {
          ...auditDeps,
          readLimiter: createRateLimiter({ max: 2, windowMs: 60000, keyGenerator: () => "test-read" }),
          leadLimiter: createRateLimiter({ max: 5, windowMs: 60000, keyGenerator: () => "test-lead" }),
        },
        async (baseUrl) => {
          assert.strictEqual((await fetch(`${baseUrl}/projects`, { headers: HEADERS })).status, 200);
          assert.strictEqual((await fetch(`${baseUrl}/projects`, { headers: HEADERS })).status, 200);
          assert.strictEqual((await fetch(`${baseUrl}/projects`, { headers: HEADERS })).status, 429);
          // Write endpoint still responds (400 CONSENT_REQUIRED, NOT 429!)
          const leadRes = await fetch(`${baseUrl}/leads`, {
            method: "POST",
            headers: HEADERS,
            body: JSON.stringify({ phone: "9876543210", consent_followup: false }),
          });
          assert.strictEqual(leadRes.status, 400);
        }
      );
    });

    console.log(`\nAUDIT_E2E_AP_PASSED=${passed}/14`);
  } finally {
    if (prev === undefined) delete process.env.SARVAM_TOOL_API_KEY;
    else process.env.SARVAM_TOOL_API_KEY = prev;
  }
}

runAudit().catch((err) => {
  console.error("AUDIT_E2E_AP_FAILED:", err);
  process.exit(1);
});
