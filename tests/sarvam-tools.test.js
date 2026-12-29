"use strict";

const assert = require("assert");
const http = require("http");
const express = require("express");
const { createSarvamToolsRouter } = require("../src/routes/sarvamTools.routes");
const { errorHandler } = require("../src/middleware/errorHandler");
const siteVisitService = require("../src/services/siteVisit.service");

const TEST_TOKEN = "sarvam-test-bearer-token-99999";

function createTestApp(deps = {}) {
  const app = express();
  app.use(express.json());
  app.use("/api/sarvam/tools", createSarvamToolsRouter(deps));
  app.use(errorHandler);
  return app;
}

async function withServer(app, fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/sarvam/tools`;
  try {
    await fn(baseUrl);
  } finally {
    server.close();
  }
}

async function runTests() {
  const prevToken = process.env.SARVAM_TOOL_API_KEY;
  process.env.SARVAM_TOOL_API_KEY = TEST_TOKEN;

  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${TEST_TOKEN}`,
  };

  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`PASS ${passed}: ${name}`);
  };

  try {
    // 1. Unauthorized API requests (503 unconfigured, 401 missing, 401 wrong token)
    await check("Rejects unauthorized tool requests (503 unconfigured, 401 missing/invalid Bearer)", async () => {
      const app = createTestApp({ auditService: { logAuditEvent: async () => true } });
      await withServer(app, async (baseUrl) => {
        delete process.env.SARVAM_TOOL_API_KEY;
        const r503 = await fetch(`${baseUrl}/projects`);
        assert.strictEqual(r503.status, 503);

        process.env.SARVAM_TOOL_API_KEY = TEST_TOKEN;
        const r401Missing = await fetch(`${baseUrl}/projects`);
        assert.strictEqual(r401Missing.status, 401);

        const r401Wrong = await fetch(`${baseUrl}/projects`, {
          headers: { Authorization: "Bearer wrong-token" },
        });
        assert.strictEqual(r401Wrong.status, 401);
      });
    });

    // 2. Project search restrictions (blocks portal-only, Ganeshdeep, Siddharth, Manisha Park, Pushpalata)
    await check("Project search distinguishes recommend (max 2) vs list_all while keeping all exclusions", async () => {
      const app = createTestApp({ auditService: { logAuditEvent: async () => true } });
      await withServer(app, async (baseUrl) => {
        const recRes = await fetch(`${baseUrl}/projects`, { headers: authHeaders });
        assert.strictEqual(recRes.status, 200);
        const recBody = await recRes.json();
        assert.strictEqual(recBody.intent, "recommend");
        assert.strictEqual(recBody.response_mode, "recommendation");
        assert.ok(recBody.projects.length <= 2, `Expected <=2 recommendations, got ${recBody.projects.length}`);
        assert.ok(recBody.total_matching > 2, "Expected total_matching > 2");

        const listRes = await fetch(`${baseUrl}/projects?intent=list_all`, { headers: authHeaders });
        assert.strictEqual(listRes.status, 200);
        const body = await listRes.json();
        assert.strictEqual(body.intent, "list_all");
        assert.strictEqual(body.response_mode, "complete_list");
        const ids = body.projects.map((p) => p.project_id);
        assert.ok(ids.length > 2);
        assert.ok(!ids.some((id) => id.startsWith("GH-EXT-")));
        assert.ok(!ids.includes("GH-GANESHDEEP"));
        assert.ok(!ids.includes("GH-SIDDHARTH"));
        assert.ok(!ids.includes("GH-MANISHAPARK"));
        assert.ok(!ids.includes("GH-PUSHPALATA"));
        assert.ok(ids.includes("GH-NAVRAHUL"));
        assert.ok(body.projects.every((p) => p.official_pricing_available === false));
      });
    });

    // 3. Restricted project filtering & unknown inventory on detail lookup
    await check("Restricted project detail returns 404; valid project reports UNKNOWN inventory and non-quotable pricing", async () => {
      const app = createTestApp({ auditService: { logAuditEvent: async () => true } });
      await withServer(app, async (baseUrl) => {
        const ext = await fetch(`${baseUrl}/projects/GH-EXT-PRANALI`, { headers: authHeaders });
        assert.strictEqual(ext.status, 404);

        const mp = await fetch(`${baseUrl}/projects/GH-MANISHAPARK`, { headers: authHeaders });
        assert.strictEqual(mp.status, 200);
        const mpBody = await mp.json();
        assert.strictEqual(mpBody.project.status_confirmation_required, true);
        assert.strictEqual(mpBody.project.may_recommend_proactively, false);
        assert.strictEqual(mpBody.project.pricing.quotable, false);
        assert.strictEqual(mpBody.project.inventory.status, "UNKNOWN");
        assert.strictEqual(mpBody.project.inventory.available_units, null);
        assert.strictEqual(mpBody.project.rera.maharera_verified, false);
      });
    });

    // 4. Valid lead creation & duplicate lead prevention
    await check("Valid lead creation works and retry updates existing lead without duplicating", async () => {
      const leads = [];
      const mockLeadService = {
        normalizeIndianPhone: (p) => (p.replace(/\D/g, "").endsWith("9876543210") ? "9876543210" : null),
        async findOrCreateLeadByPhone({ phone, name }) {
          const existing = leads.find((l) => l.phone === phone);
          if (existing) return { created: false, ambiguous: false, lead: existing };
          const row = { id: leads.length + 1, phone, name, opted_out: 0, status: "new" };
          leads.push(row);
          return { created: true, ambiguous: false, lead: row };
        },
        async updateLeadPartial(id, patch) {
          return { ok: true, leadId: id, updatedFields: Object.keys(patch).filter((k) => patch[k] !== undefined) };
        },
      };
      const app = createTestApp({
        leadService: mockLeadService,
        auditService: { logAuditEvent: async () => true },
      });

      await withServer(app, async (baseUrl) => {
        const r1 = await fetch(`${baseUrl}/leads`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            name: "Amit Deshmukh",
            phone: "9876543210",
            property_category: "residential",
            preferred_locality: "Erandwane",
            preferred_project_id: "GH-NAVRAHUL",
            preferred_bhk: "3 BHK",
            consent_followup: true,
          }),
        });
        assert.strictEqual(r1.status, 201);
        const b1 = await r1.json();
        assert.strictEqual(b1.created, true);
        assert.strictEqual(leads.length, 1);

        const r2 = await fetch(`${baseUrl}/leads`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            phone: "9876543210",
            preferred_bhk: "4 BHK",
            consent_followup: true,
          }),
        });
        assert.strictEqual(r2.status, 200);
        const b2 = await r2.json();
        assert.strictEqual(b2.created, false);
        assert.strictEqual(leads.length, 1);
      });
    });

    // 5. Missing customer consent, invalid data, and restricted PII (Aadhaar/PAN/OTP)
    await check("Rejects missing consent, invalid customer data, and Aadhaar/PAN/OTP payloads", async () => {
      const app = createTestApp({ auditService: { logAuditEvent: async () => true } });
      await withServer(app, async (baseUrl) => {
        const noConsent = await fetch(`${baseUrl}/leads`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ phone: "9876543210", consent_followup: false }),
        });
        assert.strictEqual(noConsent.status, 400);
        assert.strictEqual((await noConsent.json()).code, "CONSENT_REQUIRED");

        const badPhone = await fetch(`${baseUrl}/leads`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ phone: "1234567890", consent_followup: true }),
        });
        assert.strictEqual(badPhone.status, 400);
        assert.strictEqual((await badPhone.json()).code, "INVALID_PHONE");

        const badPayload = await fetch(`${baseUrl}/leads`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ phone: "9876543210", property_category: "spaceship", consent_followup: true }),
        });
        assert.strictEqual(badPayload.status, 400);
        assert.strictEqual((await badPayload.json()).code, "VALIDATION_ERROR");

        const pii = await fetch(`${baseUrl}/leads`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            phone: "9876543210",
            notes: "My PAN is ABCDE1234F",
            consent_followup: true,
          }),
        });
        assert.strictEqual(pii.status, 400);
        assert.strictEqual((await pii.json()).code, "RESTRICTED_PII_DETECTED");
      });
    });

    // 6. Callback creation + duplicate retry prevention + opted-out block
    await check("Callback creation deduplicates retries and blocks opted-out customers", async () => {
      const rows = [];
      const mockCallbackService = {
        async createCallbackRequest(input) {
          const hit = rows.find((r) => r.idempotency_key === input.idempotency_key);
          if (hit) return { ...hit, idempotentReplay: true };
          const row = { id: rows.length + 1, ...input, status: "pending" };
          rows.push(row);
          return { ...row, idempotentReplay: false };
        },
      };
      const mockLeadService = {
        normalizeIndianPhone: (p) => (p.startsWith("9") ? p : p.startsWith("8") ? p : null),
        async getLeadContextForCall({ phone }) {
          if (phone === "8888888888") return { found: true, lead: { id: 9, opted_out: 1, status: "do_not_call" } };
          return { found: false, lead: null };
        },
      };
      const app = createTestApp({
        callbackService: mockCallbackService,
        leadService: mockLeadService,
        auditService: { logAuditEvent: async () => true },
      });

      await withServer(app, async (baseUrl) => {
        const r1 = await fetch(`${baseUrl}/callbacks`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            phone: "9876543210",
            call_reference: "call-100",
            reason: "Official price list inquiry",
            consent_followup: true,
          }),
        });
        assert.strictEqual(r1.status, 201);
        const r2 = await fetch(`${baseUrl}/callbacks`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            phone: "9876543210",
            call_reference: "call-100",
            reason: "Official price list inquiry",
            consent_followup: true,
          }),
        });
        assert.strictEqual(r2.status, 200);
        assert.strictEqual((await r2.json()).idempotentReplay, true);
        assert.strictEqual(rows.length, 1);

        const optedOut = await fetch(`${baseUrl}/callbacks`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            phone: "8888888888",
            reason: "Follow up",
            consent_followup: true,
          }),
        });
        assert.strictEqual(optedOut.status, 403);
        assert.strictEqual((await optedOut.json()).code, "LEAD_OPTED_OUT");
      });
    });

    // 7. Unavailable site-visit slots (empty sales_availability never treated as unrestricted)
    await check("Empty sales_availability returns available=false and zero slots", async () => {
      const emptyDb = { async execute() { return [[]]; } };
      const res = await siteVisitService.getAvailableVisitSlots({ date: "2027-02-15" }, emptyDb);
      assert.strictEqual(res.available, false);
      assert.strictEqual(res.reason, "NO_AVAILABILITY_CONFIGURED");
      assert.deepStrictEqual(res.slots, []);
    });

    // 8. Concurrent booking conflict (409) & booking transaction failure (500)
    await check("Site-visit endpoint handles concurrent 409 conflict and DB transaction failure safely", async () => {
      let mode = "conflict";
      const mockSiteVisitService = {
        async createSiteVisit() {
          if (mode === "conflict") {
            const err = new Error("Slot already booked");
            err.statusCode = 409;
            err.code = "SLOT_CONFLICT";
            throw err;
          }
          throw new Error("DB connection lost during commit");
        },
      };
      const mockLeadService = {
        normalizeIndianPhone: () => "9876543210",
        async findOrCreateLeadByPhone() {
          return { created: false, ambiguous: false, lead: { id: 1, opted_out: 0, status: "new" } };
        },
      };
      const app = createTestApp({
        siteVisitService: mockSiteVisitService,
        leadService: mockLeadService,
        auditService: { logAuditEvent: async () => true },
      });

      await withServer(app, async (baseUrl) => {
        const conflict = await fetch(`${baseUrl}/site-visits`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            phone: "9876543210",
            project_id: "GH-NAVRAHUL",
            sales_rep_id: 1,
            date: "2027-02-15",
            start_time: "11:00",
            consent_followup: true,
            customer_confirmed_slot: true,
          }),
        });
        assert.strictEqual(conflict.status, 409);

        mode = "txfail";
        const failed = await fetch(`${baseUrl}/site-visits`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            phone: "9876543210",
            project_id: "GH-NAVRAHUL",
            sales_rep_id: 1,
            date: "2027-02-15",
            start_time: "12:00",
            consent_followup: true,
            customer_confirmed_slot: true,
          }),
        });
        assert.strictEqual(failed.status, 500);
        const failBody = await failed.json();
        assert.strictEqual(failBody.success, false);
        assert.ok(!/confirmed/i.test(failBody.message || ""));
      });
    });

    // 9. Callback customer_name integrity (populated when given, null when declined/blank)
    await check("Callback customer_name preserves provided name and never invents one when declined/blank", async () => {
      const captured = [];
      const mockCallbackService = {
        async createCallbackRequest(input) {
          captured.push(input);
          return { id: captured.length, ...input, status: "pending", idempotentReplay: false };
        },
      };
      const mockLeadService = {
        normalizeIndianPhone: () => "9876543210",
        async getLeadContextForCall() {
          return { found: false, lead: null };
        },
      };
      const app = createTestApp({
        callbackService: mockCallbackService,
        leadService: mockLeadService,
        auditService: { logAuditEvent: async () => true },
      });

      await withServer(app, async (baseUrl) => {
        const withNamePayload = {
          customer_name: "Priya Kulkarni",
          phone: "9876543210",
          project_id: "GH-NAVRAHUL",
          preferred_language: "mr-IN",
          reason: "Requested callback for official cost sheet",
          consent_followup: true,
        };
        const r1 = await fetch(`${baseUrl}/callbacks`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify(withNamePayload),
        });
        assert.strictEqual(r1.status, 201);
        assert.strictEqual(captured[0].customer_name, "Priya Kulkarni");
        assert.strictEqual(captured[0].project_id, "GH-NAVRAHUL");

        const blankNamePayload = {
          customer_name: "   ",
          phone: "9876543210",
          call_reference: "call-decline-name",
          reason: "Caller declined name but asked for callback",
          consent_followup: true,
        };
        const r2 = await fetch(`${baseUrl}/callbacks`, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify(blankNamePayload),
        });
        assert.strictEqual(r2.status, 201);
        assert.strictEqual(captured[1].customer_name, null);

        console.log(
          "MASKED_CALLBACK_PAYLOAD:",
          JSON.stringify({
            ...withNamePayload,
            phone: "******3210",
          })
        );
      });
    });

    // 10. System prompt & behaviour guardrails (Marathi, abusive callers, silence, discovery, payloads)
    await check("Prompt encodes all 6 targeted behaviour rules (Marathi, abusive, silence, discovery, callback, payloads)", async () => {
      const { buildSalesSystemPrompt } = require("../src/ai/salesConversation.service");
      const prompt = buildSalesSystemPrompt({ preferredLanguage: "mr-IN" });
      assert.ok(prompt.includes("Do not default to Hindi when the caller speaks Marathi"));
      assert.ok(prompt.includes("check_site_visit_slots"));
      assert.ok(prompt.includes("at most 2 projects"));
      assert.ok(prompt.includes("intent='list_all'"));
      assert.ok(prompt.includes("Manisha Park or Pushpalata"));
      assert.ok(prompt.includes("Ganeshdeep or Siddharth"));
      assert.ok(prompt.includes("Abusive callers"));
      assert.ok(prompt.includes("Never claim a phone number was removed from a contact list"));
      assert.ok(prompt.includes("Silence handling"));
      assert.ok(prompt.includes("Hello, are you still there?"));
      assert.ok(prompt.includes("customer_name"));
    });

    console.log(`\nSARVAM_TOOLS_PASSED=${passed}/10`);
  } finally {
    if (prevToken === undefined) delete process.env.SARVAM_TOOL_API_KEY;
    else process.env.SARVAM_TOOL_API_KEY = prevToken;
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
