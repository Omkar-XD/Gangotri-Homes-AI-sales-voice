"use strict";

const { z } = require("zod");
const pool = require("../config/database");
const { normalizeIndianPhone } = require("./lead.service");

const startCallSchema = z.object({
  providerCallId: z.string().trim().min(1).max(100),
  providerName: z.string().trim().min(1).max(40).default("modular_ws"),
  callerPhone: z.string().trim().min(6).max(20),
  leadId: z.number().int().positive().nullable().optional(),
  direction: z.enum(["inbound", "outbound"]).default("inbound"),
  preferredLanguage: z.enum(["en-IN", "hi-IN", "mr-IN"]).default("en-IN"),
  channel: z.string().trim().max(40).default("voice"),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const saveMessageSchema = z.object({
  conversationId: z.number().int().positive(),
  role: z.enum(["user", "assistant", "system", "tool"]),
  content: z.string().min(1).max(8000),
  languageCode: z.string().trim().max(16).nullable().optional(),
  toolName: z.string().trim().max(80).nullable().optional(),
  toolPayload: z.unknown().optional(),
});

const finishCallSchema = z.object({
  callId: z.number().int().positive(),
  conversationId: z.number().int().positive().nullable().optional(),
  callStatus: z.enum(["completed", "failed", "dropped", "transferred"]).default("completed"),
  durationSeconds: z.number().int().nonnegative().nullable().optional(),
  summary: z.string().trim().max(4000).nullable().optional(),
  outcome: z.string().trim().max(80).nullable().optional(),
  nextAction: z.string().trim().max(120).nullable().optional(),
  nextActionAt: z.string().trim().max(32).nullable().optional(),
});

/**
 * Idempotently creates a `calls` row + linked `conversations` row.
 */
async function startCall(rawInput, db = pool) {
  const input = startCallSchema.parse(rawInput ?? {});
  const phone = normalizeIndianPhone(input.callerPhone) || input.callerPhone;

  const [existing] = await db.execute(
    `SELECT * FROM calls WHERE provider_call_id = ? LIMIT 1`,
    [input.providerCallId]
  );

  if (existing.length > 0) {
    const [convs] = await db.execute(
      `SELECT id FROM conversations WHERE call_id = ? ORDER BY id DESC LIMIT 1`,
      [existing[0].id]
    );
    return {
      created: false,
      callId: existing[0].id,
      conversationId: convs[0]?.id || null,
      call: existing[0],
    };
  }

  const [callRes] = await db.execute(
    `INSERT INTO calls (
       provider_call_id, provider_name, caller_phone, lead_id,
       direction, call_status, preferred_language, metadata_json
     ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
    [
      input.providerCallId,
      input.providerName,
      phone,
      input.leadId || null,
      input.direction,
      input.preferredLanguage,
      input.metadata ? JSON.stringify(input.metadata) : null,
    ]
  );

  const [convRes] = await db.execute(
    `INSERT INTO conversations (call_id, lead_id, channel, language_code, state)
     VALUES (?, ?, ?, ?, 'DISCOVERY')`,
    [callRes.insertId, input.leadId || null, input.channel, input.preferredLanguage]
  );

  return {
    created: true,
    callId: callRes.insertId,
    conversationId: convRes.insertId,
  };
}

async function saveConversationMessage(rawInput, db = pool) {
  const input = saveMessageSchema.parse(rawInput ?? {});
  const [result] = await db.execute(
    `INSERT INTO conversation_messages (
       conversation_id, role, content, language_code, tool_name, tool_payload_json
     ) VALUES (?, ?, ?, ?, ?, ?)`,
    [
      input.conversationId,
      input.role,
      input.content,
      input.languageCode || null,
      input.toolName || null,
      input.toolPayload !== undefined ? JSON.stringify(input.toolPayload) : null,
    ]
  );
  return { id: result.insertId };
}

/**
 * Saves call outcome, summary, next_action, and next_action_at.
 * Also mirrors next_action/next_action_at onto the linked lead if present (without NULL overwrite).
 */
async function finishCall(rawInput, db = pool) {
  const input = finishCallSchema.parse(rawInput ?? {});
  await db.execute(
    `UPDATE calls
     SET call_status = ?,
         ended_at = NOW(),
         duration_seconds = COALESCE(?, duration_seconds),
         summary = COALESCE(?, summary),
         outcome = COALESCE(?, outcome),
         next_action = COALESCE(?, next_action),
         next_action_at = COALESCE(?, next_action_at)
     WHERE id = ?`,
    [
      input.callStatus,
      input.durationSeconds ?? null,
      input.summary || null,
      input.outcome || null,
      input.nextAction || null,
      input.nextActionAt || null,
      input.callId,
    ]
  );

  if (input.conversationId) {
    await db.execute(
      `UPDATE conversations SET ended_at = NOW(), state = 'CLOSED' WHERE id = ?`,
      [input.conversationId]
    );
  }

  return { ok: true, callId: input.callId, outcome: input.outcome || null, nextAction: input.nextAction || null };
}

module.exports = {
  startCallSchema,
  saveMessageSchema,
  finishCallSchema,
  startCall,
  saveConversationMessage,
  finishCall,
};
