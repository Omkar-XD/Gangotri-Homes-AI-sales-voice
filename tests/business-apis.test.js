"use strict";

const assert = require("assert");
const leadService = require("../src/services/lead.service");
const siteVisitService = require("../src/services/siteVisit.service");
const callbackService = require("../src/services/callback.service");
const projectService = require("../src/services/project.service");

function createMockSiteVisitDb() {
  const visits = [];
  const cancellations = [];
  let nextId = 1;

  const conn = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, params = []) {
      const s = sql.replace(/\s+/g, " ").trim();
      if (s.startsWith("SELECT * FROM site_visits") && s.includes("idempotency_key")) {
        return [visits.filter((v) => v.idempotency_key === params[0])];
      }
      if (s.startsWith("INSERT INTO site_visit_locks")) {
        return [{ affectedRows: 1 }];
      }
      if (s.startsWith("SELECT id FROM site_visit_locks")) {
        return [[{ id: 1 }]];
      }
      if (s.startsWith("SELECT id FROM site_visits WHERE sales_rep_id = ?")) {
        const [repId, endAt, startAt] = params;
        const hit = visits.filter(
          (v) =>
            v.sales_rep_id === repId &&
            ["scheduled", "confirmed", "rescheduled"].includes(v.status) &&
            v.start_at < endAt &&
            v.end_at > startAt
        );
        return [hit.map((v) => ({ id: v.id }))];
      }
      if (s.startsWith("INSERT INTO site_visits")) {
        const [visit_code, idempotency_key, lead_id, project_id, sales_rep_id, start_at, end_at, booking_source, contact_phone, notes] = params;
        const row = {
          id: nextId++,
          visit_code,
          idempotency_key,
          lead_id,
          project_id,
          sales_rep_id,
          start_at,
          end_at,
          status: "scheduled",
          booking_source,
          contact_phone,
          notes,
        };
        visits.push(row);
        return [{ insertId: row.id, affectedRows: 1 }];
      }
      if (s.startsWith("SELECT * FROM site_visits WHERE id = ?")) {
        return [visits.filter((v) => v.id === Number(params[0]))];
      }
      if (s.startsWith("UPDATE site_visits SET status = 'cancelled'")) {
        const v = visits.find((row) => row.id === Number(params[0]));
        if (v) v.status = "cancelled";
        return [{ affectedRows: v ? 1 : 0 }];
      }
      if (s.startsWith("INSERT INTO site_visit_cancellations")) {
        cancellations.push({ site_visit_id: params[0], lead_id: params[1], visit_code: params[2] });
        return [{ insertId: cancellations.length, affectedRows: 1 }];
      }
      return [[]];
    },
  };

  return {
    visits,
    cancellations,
    async getConnection() {
      return conn;
    },
  };
}

async function runTests() {
  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`PASS ${passed}: ${name}`);
  };

  await check("normalizeIndianPhone handles valid formats and rejects invalid", async () => {
    assert.strictEqual(leadService.normalizeIndianPhone("+91 98765-43210"), "9876543210");
    assert.strictEqual(leadService.normalizeIndianPhone("09876543210"), "9876543210");
    assert.strictEqual(leadService.normalizeIndianPhone("12345"), null);
  });

  await check("scoreLead follows exact rubric: budget_fit=0 without verified price (ceiling 80)", async () => {
    const scored = leadService.scoreLead({
      name: "Rahul Patil",
      preferred_project_id: "GH-NAVRAHUL",
      preferred_locality: "Erandwane",
      preferred_bhk: "3 BHK",
      budget_max_inr: 25000000,
      purchase_purpose: "self_use",
      purchase_timeline: "0-3 months",
      decision_readiness: "all_decision_makers",
      preferred_visit_date: "2027-01-10",
      engagement: "active",
    });
    assert.strictEqual(scored.lead_score, 80);
    assert.strictEqual(scored.lead_category, "hot");
    assert.ok(scored.overrides.includes("SALES_REVIEW_URGENT_VISIT"));
  });

  await check("scoreLead marks unknown fields as missing and never invents data", async () => {
    const scored = leadService.scoreLead({});
    assert.strictEqual(scored.lead_score, 0);
    assert.strictEqual(scored.lead_category, "unqualified");
    assert.ok(scored.missing_fields.includes("budget"));
    assert.ok(scored.missing_fields.includes("purchase_timeline"));
  });

  await check("scoreLead honors opt_out override", async () => {
    const scored = leadService.scoreLead({
      preferred_project_id: "GH-NAVRAHUL",
      purchase_timeline: "0-3 months",
      preferred_visit_date: "2027-01-10",
      opt_out: true,
    });
    assert.strictEqual(scored.lead_category, "unqualified");
    assert.ok(scored.overrides.includes("STOP_FOLLOWUP"));
  });

  await check("createSiteVisit supports idempotency replay and blocks overlapping slot conflicts (409)", async () => {
    const db = createMockSiteVisitDb();
    const first = await siteVisitService.createSiteVisit(
      {
        leadId: 10,
        projectId: "GH-NAVRAHUL",
        salesRepId: 1,
        date: "2027-02-15",
        startTime: "10:00",
        durationMinutes: 60,
        idempotencyKey: "req-abc-1234",
        checkSchedule: false,
      },
      db
    );
    assert.strictEqual(first.idempotentReplay, false);
    assert.strictEqual(first.siteVisit.status, "scheduled");
    assert.strictEqual(first.siteVisit.visit_code.length, 6);

    const replay = await siteVisitService.createSiteVisit(
      {
        leadId: 10,
        projectId: "GH-NAVRAHUL",
        salesRepId: 1,
        date: "2027-02-15",
        startTime: "10:00",
        durationMinutes: 60,
        idempotencyKey: "req-abc-1234",
        checkSchedule: false,
      },
      db
    );
    assert.strictEqual(replay.idempotentReplay, true);
    assert.strictEqual(replay.siteVisit.id, first.siteVisit.id);

    await assert.rejects(
      () =>
        siteVisitService.createSiteVisit(
          {
            leadId: 11,
            projectId: "GH-PREET",
            salesRepId: 1,
            date: "2027-02-15",
            startTime: "10:30",
            durationMinutes: 60,
            checkSchedule: false,
          },
          db
        ),
      (err) => err.statusCode === 409 && err.code === "SLOT_CONFLICT"
    );
  });

  await check("cancelSiteVisit enforces ownership and writes cancellation audit record", async () => {
    const db = createMockSiteVisitDb();
    const created = await siteVisitService.createSiteVisit(
      {
        leadId: 20,
        projectId: "GH-PREET",
        salesRepId: 2,
        date: "2027-02-20",
        startTime: "14:00",
        checkSchedule: false,
      },
      db
    );

    await assert.rejects(
      () => siteVisitService.cancelSiteVisit({ siteVisitId: created.siteVisit.id, expectedLeadId: 99 }, db),
      (err) => err.statusCode === 403
    );

    const cancelled = await siteVisitService.cancelSiteVisit(
      { siteVisitId: created.siteVisit.id, expectedLeadId: 20, reason: "Schedule changed" },
      db
    );
    assert.strictEqual(cancelled.status, "cancelled");
    assert.strictEqual(db.cancellations.length, 1);
  });

  await check("createCallbackRequest normalizes phone and creates pending handoff", async () => {
    const mockDb = {
      async execute() {
        return [{ insertId: 77 }];
      },
    };
    const cb = await callbackService.createCallbackRequest(
      {
        phone: "+91 98220 12345",
        reason: "Customer requested official price sheet",
        priority: "high",
      },
      mockDb
    );
    assert.strictEqual(cb.id, 77);
    assert.strictEqual(cb.phone, "9822012345");
    assert.strictEqual(cb.status, "pending");
  });

  await check("projectService returns availability UNKNOWN and never fabricates units", async () => {
    const avail = projectService.getProjectAvailability("GH-NAVRAHUL");
    assert.strictEqual(avail.found, true);
    assert.strictEqual(avail.availability, "UNKNOWN");
    assert.strictEqual(avail.requires_handoff, true);
  });

  console.log(`\nBUSINESS_APIS_PASSED=${passed}/8`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
