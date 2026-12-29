"use strict";

const { z } = require("zod");
const pool = require("../config/database");
const { normalizeIndianPhone } = require("./lead.service");
const { normalizeIdempotencyKey } = require("../utils/idempotencyKey");

const callbackSchema = z.object({
  idempotency_key: z.string().trim().min(4).max(120).optional(),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
  lead_id: z.number().int().positive().nullable().optional(),
  call_id: z.number().int().positive().nullable().optional(),
  project_id: z.string().trim().max(64).nullable().optional(),
  customer_name: z.string().trim().max(150).nullable().optional(),
  phone: z.string().trim().min(10).max(20),
  preferred_language: z.enum(["en-IN", "hi-IN", "mr-IN"]).default("en-IN"),
  reason: z.string().trim().min(3).max(1000),
  handoff_rule_id: z.string().trim().max(40).nullable().optional(),
  priority: z.enum(["urgent", "high", "normal", "low"]).default("normal"),
  assigned_rep_id: z.number().int().positive().nullable().optional(),
  preferred_callback_time: z.string().trim().max(120).nullable().optional(),
});

/**
 * Creates a callback request idempotently.
 * - Parameterised queries only
 * - Checks existing idempotency_key before inserting AND handles ER_DUP_ENTRY race safely
 */
async function createCallbackRequest(rawInput, db = pool) {
  const input = callbackSchema.parse(rawInput ?? {});
  const normalizedPhone = normalizeIndianPhone(input.phone);
  if (!normalizedPhone) {
    const err = new Error("A valid Indian mobile number is required");
    err.statusCode = 400;
    err.code = "INVALID_PHONE";
    throw err;
  }

  const idemKey = normalizeIdempotencyKey(input.idempotency_key || input.idempotencyKey);

  if (idemKey) {
    const [existing] = await db.execute(
      `SELECT * FROM callback_requests
       WHERE idempotency_key = ?
       LIMIT 1`,
      [idemKey]
    );
    if (existing.length > 0) {
      return {
        ...existing[0],
        idempotentReplay: true,
      };
    }
  }

  try {
    const [result] = await db.execute(
      `INSERT INTO callback_requests (
         idempotency_key, lead_id, call_id, project_id, customer_name, phone,
         preferred_language, reason, handoff_rule_id, priority,
         assigned_rep_id, status, preferred_callback_time
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        idemKey,
        input.lead_id || null,
        input.call_id || null,
        input.project_id || null,
        input.customer_name || null,
        normalizedPhone,
        input.preferred_language || "en-IN",
        input.reason,
        input.handoff_rule_id || null,
        input.priority || "normal",
        input.assigned_rep_id || null,
        input.preferred_callback_time || null,
      ]
    );

    return {
      id: result.insertId,
      idempotency_key: idemKey,
      ...input,
      phone: normalizedPhone,
      status: "pending",
      idempotentReplay: false,
    };
  } catch (err) {
    if (err?.code === "ER_DUP_ENTRY" && idemKey) {
      const [existing] = await db.execute(
        `SELECT * FROM callback_requests
         WHERE idempotency_key = ?
         LIMIT 1`,
        [idemKey]
      );
      if (existing.length > 0) {
        return {
          ...existing[0],
          idempotentReplay: true,
        };
      }
    }
    throw err;
  }
}

async function listCallbackRequests({ status, priority, limit = 50 } = {}, db = pool) {
  const where = [];
  const params = [];
  if (status) {
    where.push("status = ?");
    params.push(status);
  }
  if (priority) {
    where.push("priority = ?");
    params.push(priority);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const [rows] = await db.execute(
    `SELECT * FROM callback_requests ${whereSql} ORDER BY FIELD(priority,'urgent','high','normal','low'), created_at ASC LIMIT ?`,
    [...params, safeLimit]
  );
  return rows;
}

module.exports = {
  callbackSchema,
  createCallbackRequest,
  listCallbackRequests,
};
