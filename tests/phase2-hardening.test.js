"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const leadService = require("../src/services/lead.service");
const projectService = require("../src/services/project.service");
const callbackService = require("../src/services/callback.service");
const siteVisitService = require("../src/services/siteVisit.service");
const callRecordService = require("../src/services/callRecord.service");
const { getProjectDetails, loadKnowledgeBundle } = require("../src/services/knowledgeLoader.service");
const { executeSalesTool } = require("../src/ai/salesTools");

async function runTests() {
  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`PASS ${passed}: ${name}`);
  };

  await check("normalizePhoneE164 produces +91 format", async () => {
    assert.strictEqual(leadService.normalizePhoneE164("9876543210"), "+919876543210");
    assert.strictEqual(leadService.normalizePhoneE164("+91 98765-43210"), "+919876543210");
    assert.strictEqual(leadService.normalizePhoneE164("bad"), null);
  });

  await check("findOrCreateLeadByPhone handles shared family phones safely", async () => {
    const db = {
      async execute() {
        return [[
          { id: 1, name: "Amit Patil", phone: "9876543210" },
          { id: 2, name: "Sneha Patil", phone: "9876543210" },
        ]];
      },
    };
    const amb = await leadService.findOrCreateLeadByPhone({ phone: "9876543210" }, db);
    assert.strictEqual(amb.ambiguous, true);
    assert.strictEqual(amb.lead, null);
    assert.strictEqual(amb.candidates.length, 2);

    const exact = await leadService.findOrCreateLeadByPhone({ phone: "9876543210", name: "Sneha Patil" }, db);
    assert.strictEqual(exact.ambiguous, false);
    assert.strictEqual(exact.lead.id, 2);
  });

  await check("updateLeadPartial never overwrites existing columns with NULL/empty", async () => {
    let executedUpdateSql = "";
    let executedParams = [];
    const conn = {
      async beginTransaction() {},
      async commit() {},
      async rollback() {},
      release() {},
      async execute(sql, params = []) {
        if (sql.includes("SELECT * FROM leads")) {
          return [[{ id: 5, name: "Rahul", preferred_locality: "Kothrud", phone: "9876543210" }]];
        }
        if (sql.startsWith("UPDATE leads SET")) {
          executedUpdateSql = sql;
          executedParams = params;
          return [{ affectedRows: 1 }];
        }
        return [[]];
      },
    };
    const res = await leadService.updateLeadPartial(
      5,
      {
        name: null,
        email: "",
        preferred_locality: undefined,
        property_use: "residential",
        preferred_localities: ["Kothrud", "Erandwane"],
        opted_out: false,
        next_action: "send_brochure",
      },
      { getConnection: async () => conn }
    );
    assert.deepStrictEqual(res.updatedFields, ["property_use", "preferred_localities", "opted_out", "next_action"]);
    assert.ok(!executedUpdateSql.includes("`name` = ?"));
    assert.ok(!executedUpdateSql.includes("`email` = ?"));
    assert.ok(executedUpdateSql.includes("`property_use` = ?"));
    assert.ok(executedParams.includes("residential"));
  });

  await check("getLeadContextForCall aggregates lead, visits, callbacks, and calls", async () => {
    const db = {
      async execute(sql) {
        if (sql.includes("FROM leads")) return [[{ id: 7, name: "Rohan", phone: "9876543210" }]];
        if (sql.includes("FROM site_visits")) return [[{ id: 10, visit_code: "ABC123", status: "scheduled" }]];
        if (sql.includes("FROM callback_requests")) return [[{ id: 20, status: "pending" }]];
        if (sql.includes("FROM calls")) return [[{ id: 30, outcome: "callback_requested" }]];
        return [[]];
      },
    };
    const ctx = await leadService.getLeadContextForCall({ phone: "9876543210" }, db);
    assert.strictEqual(ctx.found, true);
    assert.strictEqual(ctx.siteVisits.length, 1);
    assert.strictEqual(ctx.openCallbacks.length, 1);
    assert.strictEqual(ctx.recentCalls.length, 1);
  });

  await check("recommendProjectsFromDb parameterises may_mention=1 AND may_recommend=1", async () => {
    let seenSql = "";
    let seenParams = [];
    const db = {
      async execute(sql, params) {
        seenSql = sql;
        seenParams = params;
        return [[{ project_id: "GH-NAVRAHUL", name: "Nav Rahul" }]];
      },
    };
    const rows = await projectService.recommendProjectsFromDb(
      { category: "residential", locality: "Erandwane", config: "3 BHK" },
      db
    );
    assert.strictEqual(rows.length, 1);
    assert.ok(seenSql.includes("p.may_mention = 1"));
    assert.ok(seenSql.includes("p.may_recommend = 1"));
    assert.strictEqual(seenParams[0], "residential");
    assert.strictEqual(seenParams[1], "%Erandwane%");
  });

  await check("getVerifiedPricingFromDb only queries quote_allowed=1 and unexpired prices", async () => {
    let seenSql = "";
    const db = {
      async execute(sql) {
        if (sql.includes("FROM projects")) return [[{ project_id: "GH-NAVRAHUL", name: "Nav Rahul", may_mention: 1 }]];
        seenSql = sql;
        return [[]];
      },
    };
    const res = await projectService.getVerifiedPricingFromDb("GH-NAVRAHUL", { todayYmd: "2026-12-28" }, db);
    assert.strictEqual(res.quotable, false);
    assert.ok(seenSql.includes("quote_allowed = 1"));
    assert.ok(seenSql.includes("price_valid_until >= ?"));
  });

  await check("salesTools searchProjects defaults recommendOnly=true (holds Ganeshdeep & Siddharth)", async () => {
    const res = await executeSalesTool("searchProjects", { locality: "Kothrud" });
    assert.strictEqual(res.ok, true);
    assert.ok(!res.projects.some((p) => p.project_id === "GH-GANESHDEEP"));
    assert.ok(!res.projects.some((p) => p.project_id === "GH-SIDDHARTH"));
  });

  await check("createCallbackRequest prevents duplicate rows on retry via idempotencyKey", async () => {
    const rows = [];
    const db = {
      async execute(sql, params) {
        if (sql.startsWith("SELECT * FROM callback_requests") && sql.includes("idempotency_key")) {
          return [rows.filter((r) => r.idempotency_key === params[0])];
        }
        if (sql.startsWith("INSERT INTO callback_requests")) {
          const r = { id: rows.length + 1, idempotency_key: params[0], phone: params[5], status: "pending" };
          rows.push(r);
          return [{ insertId: r.id }];
        }
        return [[]];
      },
    };
    const first = await callbackService.createCallbackRequest(
      { phone: "9876543210", reason: "Price inquiry", idempotencyKey: "cb-key-1" },
      db
    );
    const second = await callbackService.createCallbackRequest(
      { phone: "9876543210", reason: "Price inquiry", idempotencyKey: "cb-key-1" },
      db
    );
    assert.strictEqual(first.idempotentReplay, false);
    assert.strictEqual(second.idempotentReplay, true);
    assert.strictEqual(rows.length, 1);
  });

  await check("createSiteVisit rejects slots outside sales_availability inside transaction", async () => {
    const conn = {
      async beginTransaction() {},
      async commit() {},
      async rollback() {},
      release() {},
      async execute(sql) {
        if (sql.includes("INSERT INTO site_visit_locks")) return [{ affectedRows: 1 }];
        if (sql.includes("SELECT id FROM site_visit_locks")) return [[{ id: 1 }]];
        if (sql.includes("FROM sales_schedule_overrides")) return [[]];
        if (sql.includes("FROM sales_availability")) return [[]]; // No active slot!
        return [[]];
      },
    };
    await assert.rejects(
      () =>
        siteVisitService.createSiteVisit(
          { leadId: 1, projectId: "GH-NAVRAHUL", salesRepId: 1, date: "2027-02-15", startTime: "22:00" },
          { getConnection: async () => conn }
        ),
      (err) => err.statusCode === 409 && err.code === "SLOT_NOT_AVAILABLE"
    );
  });

  await check("callRecordService saves call, message, outcome, and next_action", async () => {
    const calls = [];
    const db = {
      async execute(sql, params) {
        if (sql.startsWith("SELECT * FROM calls WHERE provider_call_id")) return [[]];
        if (sql.startsWith("INSERT INTO calls")) {
          calls.push({ id: 1, provider_call_id: params[0] });
          return [{ insertId: 1 }];
        }
        if (sql.startsWith("INSERT INTO conversations")) return [{ insertId: 11 }];
        if (sql.startsWith("INSERT INTO conversation_messages")) return [{ insertId: 101 }];
        if (sql.startsWith("UPDATE calls")) return [{ affectedRows: 1 }];
        if (sql.startsWith("UPDATE conversations")) return [{ affectedRows: 1 }];
        return [[]];
      },
    };
    const started = await callRecordService.startCall(
      { providerCallId: "test-call-1", callerPhone: "9876543210", preferredLanguage: "mr-IN" },
      db
    );
    assert.strictEqual(started.created, true);
    assert.strictEqual(started.callId, 1);
    assert.strictEqual(started.conversationId, 11);

    const msg = await callRecordService.saveConversationMessage(
      { conversationId: 11, role: "user", content: "2 BHK in Kothrud" },
      db
    );
    assert.strictEqual(msg.id, 101);

    const fin = await callRecordService.finishCall(
      {
        callId: 1,
        conversationId: 11,
        outcome: "callback_requested",
        nextAction: "sales_callback",
        nextActionAt: "2026-12-29 10:00:00",
      },
      db
    );
    assert.strictEqual(fin.ok, true);
    assert.strictEqual(fin.outcome, "callback_requested");
  });

  await check("C1 safety: getProjectDetails strips unverified registered_completion_date for customers", async () => {
    const bundle = loadKnowledgeBundle();
    const cloned = {
      ...bundle,
      legal: bundle.legal.map((l) =>
        l.project_id === "GH-NAVRAHUL"
          ? { ...l, maharera_verified: false, registered_completion_date: "2028-12-31" }
          : l
      ),
      indexes: {
        ...bundle.indexes,
        legalByProject: new Map(
          bundle.legal.map((l) => [
            l.project_id,
            l.project_id === "GH-NAVRAHUL"
              ? { ...l, maharera_verified: false, registered_completion_date: "2028-12-31" }
              : l,
          ])
        ),
      },
    };
    const cust = getProjectDetails("GH-NAVRAHUL", { includeAllAdmin: false }, cloned);
    assert.strictEqual(cust.legal.registered_completion_date, null);
    const admin = getProjectDetails("GH-NAVRAHUL", { includeAllAdmin: true }, cloned);
    assert.strictEqual(admin.legal.registered_completion_date, "2028-12-31");
  });

  await check("C4/C5 re-seed upserts include registered_completion_date and valid_until", async () => {
    const seedSrc = fs.readFileSync(path.resolve(__dirname, "..", "scripts", "seed-gangotree-db.js"), "utf8");
    const mysqlTxt = fs.readFileSync(path.resolve(__dirname, "..", "mysql.txt"), "utf8");
    assert.ok(seedSrc.includes("registered_completion_date = VALUES(registered_completion_date)"));
    assert.ok(seedSrc.includes("valid_until = VALUES(valid_until)"));
    assert.ok(mysqlTxt.includes("`registered_completion_date`=VALUES(`registered_completion_date`)"));
    assert.ok(mysqlTxt.includes("`valid_until`=VALUES(`valid_until`)"));
  });

  await check("Concurrent duplicate site-visit requests return idempotentReplay and create only one row", async () => {
    const visits = [];
    const db = {
      async getConnection() {
        return {
          async beginTransaction() {},
          async commit() {},
          async rollback() {},
          release() {},
          async execute(sql, params = []) {
            if (sql.includes("FROM site_visits") && sql.includes("idempotency_key")) {
              return [visits.filter((v) => v.idempotency_key === params[0])];
            }
            if (sql.includes("site_visit_locks")) return [[{ id: 1 }]];
            if (sql.includes("FROM site_visits") && sql.includes("sales_rep_id")) return [[]];
            if (sql.startsWith("INSERT INTO site_visits")) {
              const dup = visits.find((v) => v.idempotency_key === params[1]);
              if (dup) {
                const err = new Error("Duplicate entry for key uq_site_visits_idempotency");
                err.code = "ER_DUP_ENTRY";
                err.sqlMessage = "Duplicate entry for key 'site_visits.uq_site_visits_idempotency'";
                throw err;
              }
              const row = { id: 1, visit_code: params[0], idempotency_key: params[1], status: "scheduled" };
              visits.push(row);
              return [{ insertId: 1 }];
            }
            return [[]];
          },
        };
      },
    };

    const reqPayload = {
      leadId: 1,
      projectId: "GH-NAVRAHUL",
      salesRepId: 1,
      date: "2027-01-05",
      startTime: "10:00",
      idempotencyKey: "concurrent-dup-key-1",
      checkSchedule: false,
    };

    const [r1, r2] = await Promise.all([
      siteVisitService.createSiteVisit(reqPayload, db),
      siteVisitService.createSiteVisit(reqPayload, db),
    ]);

    assert.strictEqual(visits.length, 1);
    assert.strictEqual(r1.siteVisit.visit_code, r2.siteVisit.visit_code);
    assert.ok(r1.idempotentReplay || r2.idempotentReplay);
  });

  await check("errorHandler hides internal SQL errors and stack traces even outside production", async () => {
    const { errorHandler } = require("../src/middleware/errorHandler");
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "development";
      const sqlErr = new Error("Conversion from collation utf8mb4_general_ci into ascii_bin impossible");
      sqlErr.code = "ER_IMPOSSIBLE_STRING_CONVERSION";
      sqlErr.sqlState = "HY000";
      let status = 200;
      let body = null;
      errorHandler(
        sqlErr,
        { method: "POST", originalUrl: "/api/sarvam/tools/site-visits" },
        { status(c) { status = c; return this; }, json(b) { body = b; return this; } },
        () => {}
      );
      assert.strictEqual(status, 500);
      assert.strictEqual(body.code, "INTERNAL_ERROR");
      assert.strictEqual(body.message, "Internal server error");
      assert.strictEqual(body.stack, undefined);
    } finally {
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
    }
  });

  await check("normalizeIdempotencyKey keeps ASCII verbatim and hashes non-ASCII/oversized keys safely", async () => {
    const { normalizeIdempotencyKey } = require("../src/utils/idempotencyKey");
    assert.strictEqual(
      normalizeIdempotencyKey("gangotree-qa-navrahul-20270105-1000"),
      "gangotree-qa-navrahul-20270105-1000"
    );
    const nonAscii1 = normalizeIdempotencyKey("café-कोथरूड–key");
    const nonAscii2 = normalizeIdempotencyKey("café-कोथरूड–key");
    assert.strictEqual(nonAscii1, nonAscii2);
    assert.ok(/^sha256:[a-f0-9]{64}$/.test(nonAscii1));
    const longKey = normalizeIdempotencyKey("a".repeat(200));
    assert.ok(/^sha256:[a-f0-9]{64}$/.test(longKey));
  });

  console.log(`\nPHASE2_HARDENING_PASSED=${passed}/15`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
