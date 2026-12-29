"use strict";

const pool = require("../config/database");
const projectService = require("./project.service");
const { loadKnowledgeBundle } = require("./knowledgeLoader.service");

function normalizeIndianPhone(value) {
  if (typeof value !== "string") return null;
  const digits = value.trim().replace(/[()\s+-]/g, "");
  if (/^[6-9]\d{9}$/.test(digits)) return digits;
  if (/^0[6-9]\d{9}$/.test(digits)) return digits.slice(1);
  if (/^91[6-9]\d{9}$/.test(digits)) return digits.slice(2);
  return null;
}

function normalizePhoneE164(value) {
  const local10 = normalizeIndianPhone(value);
  return local10 ? `+91${local10}` : null;
}

// Allowed partial-update fields mapped to exact `leads` DB columns (no SQL interpolation of user keys)
const UPDATABLE_SCALAR_COLUMNS = new Set([
  "name",
  "email",
  "preferred_language",
  "property_use",
  "preferred_project_id",
  "preferred_locality",
  "preferred_bhk",
  "possession_need",
  "budget_min_inr",
  "budget_max_inr",
  "min_carpet_sqft",
  "purchase_purpose",
  "purchase_timeline",
  "funding_preference",
  "decision_makers",
  "preferred_visit_date",
  "requirements_notes",
  "contact_channel",
  "consent_recording",
  "consent_followup",
  "opted_out",
  "callback_after",
  "next_action",
  "next_action_at",
]);

const UPDATABLE_JSON_COLUMNS = new Set([
  "preferred_localities",
  "preferred_configs",
  "must_have_amenities",
  "interested_project_ids",
  "rejected_projects",
  "objections",
  "open_questions",
  "field_meta",
]);

/**
 * Rule-based lead scoring matching `lead_scoring_rules.json` strictly.
 * Priority heuristic only — never a conversion probability.
 * Excludes politeness, call duration, accent/language, name, religion, community.
 * Unknown dimensions score 0 and are explicitly listed in `missingFields`.
 */
function scoreLead(lead = {}, options = {}) {
  const rules = options.rules || loadKnowledgeBundle().salesConfig.leadScoringRules;
  let score = 0;
  const reasons = [];
  const missingFields = [];
  const overrides = [];

  // 1. budget_fit (max 20) — 0 until official verified price exists
  const hasBudget = Number.isFinite(Number(lead.budget_max_inr)) && Number(lead.budget_max_inr) > 0;
  if (!hasBudget) {
    missingFields.push("budget");
    reasons.push("budget_fit: 0 (budget not provided)");
  } else if (lead.preferred_project_id) {
    const pricing = projectService.getVerifiedPricing(lead.preferred_project_id);
    if (!pricing.quotable || pricing.prices.length === 0) {
      reasons.push("budget_fit: 0 (no verified official price loaded yet)");
    } else {
      const minOfficial = Math.min(...pricing.prices.map((p) => Number(p.amount_inr)));
      const maxBudget = Number(lead.budget_max_inr);
      if (maxBudget >= minOfficial) {
        score += 20;
        reasons.push("budget_fit: +20 (within confirmed official price)");
      } else if (maxBudget >= minOfficial * 0.9) {
        score += 10;
        reasons.push("budget_fit: +10 (within 10% below confirmed official price)");
      } else {
        reasons.push("budget_fit: 0 (below confirmed official price)");
      }
    }
  } else {
    reasons.push("budget_fit: 0 (no project selected for price comparison)");
  }

  // 2. location_project_fit (max 15)
  if (lead.preferred_project_id) {
    const proj = projectService.getProjectDetails(lead.preferred_project_id);
    if (proj && proj.may_recommend) {
      score += 15;
      reasons.push(`location_project_fit: +15 (named recommendable project ${proj.name})`);
    } else if (proj) {
      score += 6;
      reasons.push(`location_project_fit: +6 (named project ${proj.name}, held from recommendation)`);
    } else {
      reasons.push("location_project_fit: 0 (project not in official catalogue)");
    }
  } else if (lead.preferred_locality) {
    const matches = projectService.searchProjects({ locality: lead.preferred_locality, recommendOnly: true });
    if (matches.length > 0) {
      score += 12;
      reasons.push(`location_project_fit: +12 (locality ${lead.preferred_locality} has ${matches.length} recommendable project(s))`);
    } else {
      reasons.push(`location_project_fit: 0 (no recommendable project in ${lead.preferred_locality})`);
    }
  } else {
    missingFields.push("preferred_project_or_locality");
    reasons.push("location_project_fit: 0 (missing)");
  }

  // 3. configuration_fit (max 10)
  if (lead.preferred_bhk) {
    const matches = projectService.searchProjects({
      locality: lead.preferred_locality || "",
      bhk: lead.preferred_bhk,
      recommendOnly: true,
    });
    if (matches.length > 0) {
      score += 10;
      reasons.push(`configuration_fit: +10 (exact match for ${lead.preferred_bhk})`);
    } else {
      reasons.push(`configuration_fit: 0 (no exact match for ${lead.preferred_bhk})`);
    }
  } else {
    missingFields.push("preferred_bhk");
    reasons.push("configuration_fit: 0 (missing)");
  }

  // 4. timeline (max 20)
  const timeline = String(lead.purchase_timeline || "").toLowerCase().trim();
  if (!timeline || timeline === "unknown" || timeline === "exploring") {
    missingFields.push("purchase_timeline");
    reasons.push("timeline: 0 (exploring/unknown)");
  } else if (/0\s*-\s*3|immediate|within\s*3|this\s*month|next\s*month/.test(timeline)) {
    score += 20;
    reasons.push("timeline: +20 (0-3 months)");
  } else if (/3\s*-\s*6|within\s*6/.test(timeline)) {
    score += 14;
    reasons.push("timeline: +14 (3-6 months)");
  } else if (/6\s*-\s*12|within\s*12|this\s*year/.test(timeline)) {
    score += 8;
    reasons.push("timeline: +8 (6-12 months)");
  } else {
    score += 3;
    reasons.push("timeline: +3 (12+ months)");
  }

  // 5. purpose (max 5)
  if (lead.purchase_purpose && String(lead.purchase_purpose).trim()) {
    score += 5;
    reasons.push(`purpose: +5 (stated: ${lead.purchase_purpose})`);
  } else {
    missingFields.push("purchase_purpose");
    reasons.push("purpose: 0 (missing)");
  }

  // 6. decision_readiness (max 10)
  const decision = String(lead.decision_readiness || "").toLowerCase().trim();
  if (decision === "all_decision_makers") {
    score += 10;
    reasons.push("decision_readiness: +10 (all decision makers involved)");
  } else if (decision === "primary_decider") {
    score += 7;
    reasons.push("decision_readiness: +7 (primary decider)");
  } else if (decision === "must_consult") {
    score += 4;
    reasons.push("decision_readiness: +4 (must consult)");
  } else {
    missingFields.push("decision_readiness");
    reasons.push("decision_readiness: 0 (unknown)");
  }

  // 7. visit_interest (max 15)
  const visitInterest = String(lead.visit_interest || "").toLowerCase().trim();
  if (lead.preferred_visit_date || visitInterest === "slot_requested") {
    score += 15;
    reasons.push("visit_interest: +15 (site visit slot requested)");
  } else if (visitInterest === "wants_to_visit") {
    score += 9;
    reasons.push("visit_interest: +9 (wants to visit, no date yet)");
  } else if (visitInterest === "maybe_later") {
    score += 3;
    reasons.push("visit_interest: +3 (maybe later)");
  } else {
    missingFields.push("preferred_visit_date");
    reasons.push("visit_interest: 0 (none stated)");
  }

  // 8. engagement (max 5)
  if (lead.engagement === "active" || lead.consent_followup === true) {
    score += 5;
    reasons.push("engagement: +5 (specific questions or agreed to follow-up)");
  } else if (lead.engagement === "passive") {
    score += 2;
    reasons.push("engagement: +2 (passive)");
  } else {
    reasons.push("engagement: 0 (unknown)");
  }

  // Overrides from rubric
  const isImmediateTimeline = /0\s*-\s*3|immediate|within\s*3/.test(timeline);
  if ((lead.preferred_visit_date || visitInterest === "slot_requested") && isImmediateTimeline) {
    overrides.push("SALES_REVIEW_URGENT_VISIT");
  }
  if (lead.asks_to_book_or_negotiate) {
    overrides.push("IMMEDIATE_HANDOFF");
  }
  if (lead.opt_out || lead.opted_out || lead.status === "do_not_call") {
    overrides.push("STOP_FOLLOWUP");
  }

  const [hotMin] = rules.bands?.hot || [65, 100];
  const [warmMin] = rules.bands?.warm || [40, 64];

  let category;
  if (lead.status === "do_not_call" || lead.opt_out || lead.opted_out) {
    category = "unqualified";
  } else if (score >= hotMin) {
    category = "hot";
  } else if (score >= warmMin) {
    category = "warm";
  } else if (score > 0 || lead.name || lead.preferred_project_id || lead.preferred_locality) {
    category = "cold";
  } else {
    category = "unqualified";
  }

  return {
    lead_score: Math.min(score, rules.max_score || 100),
    lead_category: category,
    reasons,
    missing_fields: missingFields,
    overrides,
    note: rules.note || "Priority heuristic only, not a conversion probability.",
  };
}

async function createOrUpdateLead(input, db = pool) {
  const normalizedPhone = normalizeIndianPhone(input.phone);
  if (!normalizedPhone) {
    const err = new Error("A valid Indian mobile number is required");
    err.statusCode = 400;
    err.code = "INVALID_PHONE";
    throw err;
  }

  const scored = scoreLead(input);

  const [existingRows] = await db.execute(
    `SELECT * FROM leads WHERE phone = ? LIMIT 1`,
    [normalizedPhone]
  );

  if (existingRows.length > 0) {
    const existing = existingRows[0];
    const merged = {
      ...existing,
      ...Object.fromEntries(
        Object.entries(input).filter(([, v]) => v !== undefined && v !== null && v !== "")
      ),
      phone: normalizedPhone,
    };
    const mergedScore = scoreLead(merged);

    await db.execute(
      `UPDATE leads
       SET name = ?,
           email = ?,
           preferred_language = ?,
           preferred_project_id = ?,
           preferred_locality = ?,
           preferred_bhk = ?,
           budget_min_inr = ?,
           budget_max_inr = ?,
           purchase_purpose = ?,
           purchase_timeline = ?,
           funding_preference = ?,
           preferred_visit_date = ?,
           requirements_notes = ?,
           lead_category = ?,
           lead_score = ?,
           scoring_reasons_json = ?,
           missing_fields_json = ?
       WHERE id = ?`,
      [
        merged.name || null,
        merged.email || null,
        merged.preferred_language || "en-IN",
        merged.preferred_project_id || null,
        merged.preferred_locality || null,
        merged.preferred_bhk || null,
        merged.budget_min_inr ?? null,
        merged.budget_max_inr ?? null,
        merged.purchase_purpose || null,
        merged.purchase_timeline || null,
        merged.funding_preference || null,
        merged.preferred_visit_date || null,
        merged.requirements_notes || null,
        mergedScore.lead_category,
        mergedScore.lead_score,
        JSON.stringify(mergedScore.reasons),
        JSON.stringify(mergedScore.missing_fields),
        existing.id,
      ]
    );

    return {
      created: false,
      lead: {
        ...merged,
        id: existing.id,
        lead_category: mergedScore.lead_category,
        lead_score: mergedScore.lead_score,
        scoring_reasons: mergedScore.reasons,
        missing_fields: mergedScore.missing_fields,
        overrides: mergedScore.overrides,
      },
    };
  }

  const [result] = await db.execute(
    `INSERT INTO leads (
       name, original_name_transcript, phone, email, preferred_language,
       preferred_project_id, preferred_locality, preferred_bhk,
       budget_min_inr, budget_max_inr, purchase_purpose, purchase_timeline,
       funding_preference, preferred_visit_date, requirements_notes,
       lead_category, lead_score, scoring_reasons_json, missing_fields_json,
       status, source_channel, consent_recording, consent_followup
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.name || null,
      input.original_name_transcript || null,
      normalizedPhone,
      input.email || null,
      input.preferred_language || "en-IN",
      input.preferred_project_id || null,
      input.preferred_locality || null,
      input.preferred_bhk || null,
      input.budget_min_inr ?? null,
      input.budget_max_inr ?? null,
      input.purchase_purpose || null,
      input.purchase_timeline || null,
      input.funding_preference || null,
      input.preferred_visit_date || null,
      input.requirements_notes || null,
      scored.lead_category,
      scored.lead_score,
      JSON.stringify(scored.reasons),
      JSON.stringify(scored.missing_fields),
      input.status || "new",
      input.source_channel || "voice_inbound",
      input.consent_recording ?? null,
      input.consent_followup ?? null,
    ]
  );

  return {
    created: true,
    lead: {
      id: result.insertId,
      ...input,
      phone: normalizedPhone,
      lead_category: scored.lead_category,
      lead_score: scored.lead_score,
      scoring_reasons: scored.reasons,
      missing_fields: scored.missing_fields,
      overrides: scored.overrides,
    },
  };
}

async function getLeadById(id, db = pool) {
  const leadId = Number(id);
  if (!Number.isSafeInteger(leadId) || leadId <= 0) return null;
  const [rows] = await db.execute(`SELECT * FROM leads WHERE id = ? LIMIT 1`, [leadId]);
  return rows[0] || null;
}

async function listLeads({ category, status, limit = 50, offset = 0 } = {}, db = pool) {
  const where = [];
  const params = [];
  if (category) {
    where.push("lead_category = ?");
    params.push(category);
  }
  if (status) {
    where.push("status = ?");
    params.push(status);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  const [rows] = await db.execute(
    `SELECT * FROM leads ${whereSql} ORDER BY created_at DESC LIMIT ${safeLimit} OFFSET ${safeOffset}`,
    params
  );
  return rows;
}

/**
 * Family-safe lookup/create by phone.
 * Returns existing candidates when multiple leads share a phone number;
 * never blindly overwrites a different family member's record.
 */
async function findOrCreateLeadByPhone(input, db = pool) {
  const local10 = normalizeIndianPhone(input.phone);
  if (!local10) {
    const err = new Error("A valid Indian mobile number is required");
    err.statusCode = 400;
    err.code = "INVALID_PHONE";
    throw err;
  }
  const e164 = `+91${local10}`;

  const [matches] = await db.execute(
    `SELECT * FROM leads WHERE phone = ? OR phone_e164 = ? ORDER BY id ASC`,
    [local10, e164]
  );

  if (matches.length === 1) {
    return { created: false, ambiguous: false, lead: matches[0], candidates: matches };
  }
  if (matches.length > 1) {
    const requestedName = String(input.name || "").trim().toLowerCase();
    const exactName = requestedName
      ? matches.find((m) => String(m.name || "").trim().toLowerCase() === requestedName)
      : null;
    if (exactName) {
      return { created: false, ambiguous: false, lead: exactName, candidates: matches };
    }
    return { created: false, ambiguous: true, lead: null, candidates: matches };
  }

  const scored = scoreLead(input);
  const [res] = await db.execute(
    `INSERT INTO leads (
       name, phone, phone_e164, preferred_language, source_channel,
       lead_category, lead_score, scoring_reasons_json, missing_fields_json, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new')`,
    [
      input.name || null,
      local10,
      e164,
      input.preferred_language || "en-IN",
      input.source_channel || "voice_inbound",
      scored.lead_category,
      scored.lead_score,
      JSON.stringify(scored.reasons),
      JSON.stringify(scored.missing_fields),
    ]
  );

  return {
    created: true,
    ambiguous: false,
    lead: {
      id: res.insertId,
      name: input.name || null,
      phone: local10,
      phone_e164: e164,
      preferred_language: input.preferred_language || "en-IN",
      lead_category: scored.lead_category,
      lead_score: scored.lead_score,
    },
    candidates: [],
  };
}

/**
 * Updates ONLY newly supplied non-null/non-undefined/non-empty fields inside a transaction.
 * Locks the row with FOR UPDATE and NEVER overwrites existing columns with NULL.
 */
async function updateLeadPartial(leadId, patch = {}, db = pool) {
  const id = Number(leadId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    const err = new Error("Valid leadId is required");
    err.statusCode = 400;
    err.code = "INVALID_LEAD_ID";
    throw err;
  }

  const conn = await db.getConnection();
  let txStarted = false;
  try {
    await conn.beginTransaction();
    txStarted = true;

    const [rows] = await conn.execute(`SELECT * FROM leads WHERE id = ? LIMIT 1 FOR UPDATE`, [id]);
    if (rows.length === 0) {
      const err = new Error("Lead not found");
      err.statusCode = 404;
      err.code = "LEAD_NOT_FOUND";
      throw err;
    }

    const sets = [];
    const params = [];
    const updatedFields = [];

    for (const [key, value] of Object.entries(patch || {})) {
      if (value === undefined || value === null || value === "") continue;
      if (UPDATABLE_SCALAR_COLUMNS.has(key)) {
        sets.push(`\`${key}\` = ?`);
        params.push(typeof value === "boolean" ? (value ? 1 : 0) : value);
        updatedFields.push(key);
      } else if (UPDATABLE_JSON_COLUMNS.has(key)) {
        sets.push(`\`${key}\` = ?`);
        params.push(JSON.stringify(value));
        updatedFields.push(key);
      }
    }

    if (sets.length > 0) {
      const merged = { ...rows[0], ...Object.fromEntries(updatedFields.map((k) => [k, patch[k]])) };
      const scored = scoreLead(merged);
      sets.push("`lead_category` = ?", "`lead_score` = ?", "`scoring_reasons_json` = ?", "`missing_fields_json` = ?");
      params.push(
        scored.lead_category,
        scored.lead_score,
        JSON.stringify(scored.reasons),
        JSON.stringify(scored.missing_fields)
      );
      params.push(id);
      await conn.execute(`UPDATE leads SET ${sets.join(", ")} WHERE id = ?`, params);
    }

    await conn.commit();
    txStarted = false;
    return { ok: true, leadId: id, updatedFields };
  } catch (err) {
    if (txStarted) await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Loads full lead context for a live call: lead + upcoming visits + open callbacks + recent calls.
 */
async function getLeadContextForCall({ leadId = null, phone = null } = {}, db = pool) {
  let lead = null;
  if (leadId) {
    lead = await getLeadById(leadId, db);
  } else if (phone) {
    const local10 = normalizeIndianPhone(phone);
    if (local10) {
      const [rows] = await db.execute(
        `SELECT * FROM leads WHERE phone = ? OR phone_e164 = ? ORDER BY updated_at DESC LIMIT 1`,
        [local10, `+91${local10}`]
      );
      lead = rows[0] || null;
    }
  }

  if (!lead) {
    return { found: false, lead: null, siteVisits: [], openCallbacks: [], recentCalls: [] };
  }

  const [siteVisits] = await db.execute(
    `SELECT id, visit_code, project_id, start_at, end_at, status
     FROM site_visits
     WHERE lead_id = ? AND status IN ('scheduled','confirmed','rescheduled')
     ORDER BY start_at ASC
     LIMIT 5`,
    [lead.id]
  );
  const [openCallbacks] = await db.execute(
    `SELECT id, project_id, reason, priority, status, preferred_callback_time
     FROM callback_requests
     WHERE lead_id = ? AND status IN ('pending','in_progress')
     ORDER BY created_at DESC
     LIMIT 5`,
    [lead.id]
  );
  const [recentCalls] = await db.execute(
    `SELECT id, call_status, preferred_language, summary, outcome, next_action, next_action_at, started_at
     FROM calls
     WHERE lead_id = ?
     ORDER BY started_at DESC
     LIMIT 3`,
    [lead.id]
  );

  return { found: true, lead, siteVisits, openCallbacks, recentCalls };
}

module.exports = {
  normalizeIndianPhone,
  normalizePhoneE164,
  scoreLead,
  createOrUpdateLead,
  findOrCreateLeadByPhone,
  updateLeadPartial,
  getLeadContextForCall,
  getLeadById,
  listLeads,
};
