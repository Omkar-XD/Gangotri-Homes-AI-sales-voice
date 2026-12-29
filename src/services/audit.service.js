"use strict";

const pool = require("../config/database");
const { redactPhone } = require("../middleware/auth");

/**
 * Writes structured audit events to the existing `audit_logs` table.
 * Masks phone numbers and never throws so audit errors cannot mask DB commit results.
 */
async function logAuditEvent(
  {
    actorType = "ai_tool",
    actorId = "sarvam_managed_agent",
    action,
    entityType = null,
    entityId = null,
    details = {},
  },
  db = pool
) {
  try {
    const sanitized = { ...(details || {}) };
    if (sanitized.phone) {
      sanitized.phone_masked = redactPhone(String(sanitized.phone));
      delete sanitized.phone;
    }
    if (sanitized.contactPhone) {
      sanitized.phone_masked = redactPhone(String(sanitized.contactPhone));
      delete sanitized.contactPhone;
    }

    await db.execute(
      `INSERT INTO audit_logs (actor_type, actor_id, action, entity_type, entity_id, details_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        actorType,
        actorId ? String(actorId).slice(0, 100) : null,
        String(action || "unknown").slice(0, 100),
        entityType ? String(entityType).slice(0, 64) : null,
        entityId !== null && entityId !== undefined ? String(entityId).slice(0, 100) : null,
        JSON.stringify(sanitized),
      ]
    );
    return true;
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "audit_log_write_failed",
        action,
        error: err.message,
      })
    );
    return false;
  }
}

module.exports = {
  logAuditEvent,
};
