"use strict";

const crypto = require("crypto");
const pool = require("../config/database");
const { getCompanyConfig } = require("../config/company");
const { isValidYmd } = require("../utils/dateParser");
const { normalizeIdempotencyKey } = require("../utils/idempotencyKey");

const VISIT_CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const VISIT_CODE_LENGTH = 6;
const MAX_VISIT_CODE_ATTEMPTS = 8;

function createServiceError(statusCode, message, code) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  return err;
}

function generateVisitCode() {
  let code = "";
  for (let i = 0; i < VISIT_CODE_LENGTH; i++) {
    code += VISIT_CODE_ALPHABET[crypto.randomInt(0, VISIT_CODE_ALPHABET.length)];
  }
  return code;
}

function normalizeTime(time) {
  const s = String(time || "").trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(s)) return s;
  if (/^\d{2}:\d{2}$/.test(s)) return `${s}:00`;
  return null;
}

function toMinutes(time) {
  const [h, m] = String(time).split(":").map(Number);
  return h * 60 + m;
}

function formatTimeFromMinutes(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;
}

function getIsoDayOfWeek(ymd) {
  const [y, m, d] = String(ymd).split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 ? 7 : day; // 1=Mon .. 7=Sun
}

function getLocalDateTime() {
  const tz = getCompanyConfig().timezone || "Asia/Kolkata";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    date: `${v.year}-${v.month}-${v.day}`,
    time: `${v.hour}:${v.minute}:00`,
  };
}

function buildLockKeys(keys) {
  const unique = new Map();
  for (const k of keys) {
    unique.set(`${k.salesRepId}:${k.date}`, {
      salesRepId: Number(k.salesRepId),
      date: k.date,
    });
  }
  return [...unique.values()].sort((a, b) =>
    a.salesRepId !== b.salesRepId ? a.salesRepId - b.salesRepId : a.date.localeCompare(b.date)
  );
}

/**
 * Serializes site-visit booking/rescheduling/cancellation per sales rep + date.
 */
async function acquireRepDateLocks(connection, keys) {
  for (const key of buildLockKeys(keys)) {
    await connection.execute(
      `INSERT INTO site_visit_locks (sales_rep_id, visit_date)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE id = id`,
      [key.salesRepId, key.date]
    );
    await connection.execute(
      `SELECT id FROM site_visit_locks
       WHERE sales_rep_id = ? AND visit_date = ?
       FOR UPDATE`,
      [key.salesRepId, key.date]
    );
  }
}

/**
 * Verifies the requested slot falls inside an active sales_availability window
 * and is not blocked by sales_schedule_overrides (within the active transaction).
 */
async function assertSlotWithinSchedule(connection, { salesRepId, date, startTime, endTime }) {
  const [overrides] = await connection.execute(
    `SELECT override_type, start_time, end_time, blocked_slots
     FROM sales_schedule_overrides
     WHERE override_date = ?
       AND (sales_rep_id = ? OR sales_rep_id IS NULL)`,
    [date, Number(salesRepId)]
  );

  for (const ov of overrides) {
    if (ov.override_type === "full_day") {
      throw createServiceError(409, "No site visits are available on this date", "DATE_BLOCKED");
    }
    if (ov.override_type === "specific_slots" && ov.blocked_slots) {
      const blocked = Array.isArray(ov.blocked_slots)
        ? ov.blocked_slots
        : JSON.parse(ov.blocked_slots || "[]");
      const hhmm = startTime.slice(0, 5);
      if (blocked.includes(hhmm) || blocked.includes(startTime)) {
        throw createServiceError(409, "Requested site-visit slot is blocked", "SLOT_BLOCKED");
      }
    }
  }

  const dow = getIsoDayOfWeek(date);
  const [windows] = await connection.execute(
    `SELECT start_time, end_time
     FROM sales_availability
     WHERE sales_rep_id = ?
       AND day_of_week = ?
       AND is_available = 1
       AND (effective_from IS NULL OR effective_from <= ?)
       AND (effective_to IS NULL OR effective_to >= ?)
       AND start_time <= ?
       AND end_time >= ?
     LIMIT 1`,
    [Number(salesRepId), dow, date, date, startTime, endTime]
  );

  if (windows.length === 0) {
    throw createServiceError(
      409,
      "Requested slot is outside the sales representative's published availability",
      "SLOT_NOT_AVAILABLE"
    );
  }
}

async function createSiteVisit(
  {
    leadId,
    projectId,
    salesRepId,
    date,
    startTime,
    durationMinutes = getCompanyConfig().defaultVisitDurationMinutes,
    bookingSource = "voice",
    contactPhone = null,
    notes = null,
    idempotencyKey = null,
    checkSchedule = true,
  },
  db = pool
) {
  if (!Number.isSafeInteger(Number(leadId)) || Number(leadId) <= 0) {
    throw createServiceError(400, "Valid leadId is required", "INVALID_LEAD_ID");
  }
  if (!projectId || typeof projectId !== "string") {
    throw createServiceError(400, "Valid projectId is required", "INVALID_PROJECT_ID");
  }
  if (!Number.isSafeInteger(Number(salesRepId)) || Number(salesRepId) <= 0) {
    throw createServiceError(400, "Valid salesRepId is required", "INVALID_SALES_REP_ID");
  }
  if (!isValidYmd(date)) {
    throw createServiceError(400, "Valid date (YYYY-MM-DD) is required", "INVALID_DATE");
  }

  const normalizedStart = normalizeTime(startTime);
  if (!normalizedStart) {
    throw createServiceError(400, "Valid startTime (HH:mm or HH:mm:ss) is required", "INVALID_TIME");
  }

  const startMins = toMinutes(normalizedStart);
  const endMins = startMins + Number(durationMinutes);
  if (endMins > 1440) {
    throw createServiceError(400, "Site visit cannot extend beyond midnight", "INVALID_TIME_RANGE");
  }

  const now = getLocalDateTime();
  if (date < now.date || (date === now.date && normalizedStart <= now.time)) {
    throw createServiceError(400, "Cannot schedule a site visit in the past", "PAST_SLOT");
  }

  const endTime = formatTimeFromMinutes(endMins);
  const startAt = `${date} ${normalizedStart}`;
  const endAt = `${date} ${endTime}`;
  const safeIdempotencyKey = normalizeIdempotencyKey(idempotencyKey);

  const connection = await db.getConnection();
  let txStarted = false;

  try {
    await connection.beginTransaction();
    txStarted = true;

    // 1. Idempotency check BEFORE attempting insert (normalized ASCII key prevents ER_IMPOSSIBLE_STRING_CONVERSION)
    if (safeIdempotencyKey) {
      const [dup] = await connection.execute(
        `SELECT * FROM site_visits
         WHERE idempotency_key = ?
         LIMIT 1`,
        [safeIdempotencyKey]
      );
      if (dup.length > 0) {
        await connection.commit();
        txStarted = false;
        return {
          idempotentReplay: true,
          siteVisit: dup[0],
        };
      }
    }

    // 2. Lock sales rep + date row
    await acquireRepDateLocks(connection, [{ salesRepId: Number(salesRepId), date }]);

    // 3. Check slot falls inside active sales_availability & not blocked by overrides
    if (checkSchedule) {
      await assertSlotWithinSchedule(connection, {
        salesRepId: Number(salesRepId),
        date,
        startTime: normalizedStart,
        endTime,
      });
    }

    // 4. Conflict check for overlapping active visits
    const [conflicts] = await connection.execute(
      `SELECT id FROM site_visits
       WHERE sales_rep_id = ?
         AND status IN ('scheduled','confirmed','rescheduled')
         AND start_at < ?
         AND end_at > ?
       LIMIT 1`,
      [Number(salesRepId), endAt, startAt]
    );

    if (conflicts.length > 0) {
      throw createServiceError(
        409,
        "This sales representative already has a site visit booked in the requested slot",
        "SLOT_CONFLICT"
      );
    }

    // 5. Insert with unique visit code collision retry
    let visitCode;
    let insertResult;
    for (let attempt = 1; attempt <= MAX_VISIT_CODE_ATTEMPTS; attempt++) {
      visitCode = generateVisitCode();
      try {
        [insertResult] = await connection.execute(
          `INSERT INTO site_visits (
             visit_code, idempotency_key, lead_id, project_id, sales_rep_id,
             start_at, end_at, status, booking_source, contact_phone, notes
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?)`,
          [
            visitCode,
            safeIdempotencyKey,
            Number(leadId),
            projectId,
            Number(salesRepId),
            startAt,
            endAt,
            bookingSource,
            contactPhone || null,
            notes || null,
          ]
        );
        break;
      } catch (err) {
        if (
          err?.code === "ER_DUP_ENTRY" &&
          /idempotency_key|uq_site_visits_idempotency/i.test(err?.sqlMessage || err?.message || "") &&
          safeIdempotencyKey
        ) {
          const [dup] = await connection.execute(
            `SELECT * FROM site_visits
             WHERE idempotency_key = ?
             LIMIT 1`,
            [safeIdempotencyKey]
          );
          if (dup.length > 0) {
            await connection.rollback();
            txStarted = false;
            return {
              idempotentReplay: true,
              siteVisit: dup[0],
            };
          }
        }
        if (
          err?.code === "ER_DUP_ENTRY" &&
          /visit_code/i.test(err?.sqlMessage || err?.message || "") &&
          attempt < MAX_VISIT_CODE_ATTEMPTS
        ) {
          continue;
        }
        throw err;
      }
    }

    await connection.commit();
    txStarted = false;

    return {
      idempotentReplay: false,
      siteVisit: {
        id: insertResult.insertId,
        visit_code: visitCode,
        idempotency_key: safeIdempotencyKey,
        lead_id: Number(leadId),
        project_id: projectId,
        sales_rep_id: Number(salesRepId),
        start_at: startAt,
        end_at: endAt,
        status: "scheduled",
        booking_source: bookingSource,
      },
    };
  } catch (err) {
    if (txStarted) {
      await connection.rollback();
    }
    throw err;
  } finally {
    connection.release();
  }
}

async function cancelSiteVisit({ siteVisitId, expectedLeadId = null, reason = null, source = "voice" }, db = pool) {
  const id = Number(siteVisitId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw createServiceError(400, "Valid siteVisitId is required", "INVALID_VISIT_ID");
  }

  const connection = await db.getConnection();
  let txStarted = false;

  try {
    await connection.beginTransaction();
    txStarted = true;

    const [rows] = await connection.execute(
      `SELECT * FROM site_visits WHERE id = ? LIMIT 1 FOR UPDATE`,
      [id]
    );
    if (rows.length === 0) {
      throw createServiceError(404, "Site visit not found", "VISIT_NOT_FOUND");
    }

    const visit = rows[0];
    if (expectedLeadId !== null && Number(visit.lead_id) !== Number(expectedLeadId)) {
      throw createServiceError(403, "Site visit does not belong to this lead", "FORBIDDEN");
    }
    if (visit.status === "cancelled") {
      throw createServiceError(409, "Site visit is already cancelled", "ALREADY_CANCELLED");
    }

    await connection.execute(`UPDATE site_visits SET status = 'cancelled' WHERE id = ?`, [id]);
    await connection.execute(
      `INSERT INTO site_visit_cancellations (site_visit_id, lead_id, visit_code, cancellation_reason, cancellation_source)
       VALUES (?, ?, ?, ?, ?)`,
      [id, visit.lead_id, visit.visit_code, reason || null, source]
    );

    await connection.commit();
    txStarted = false;

    return {
      ...visit,
      status: "cancelled",
    };
  } catch (err) {
    if (txStarted) {
      await connection.rollback();
    }
    throw err;
  } finally {
    connection.release();
  }
}

async function listSiteVisits({ projectId, salesRepId, leadId, status, limit = 50 } = {}, db = pool) {
  const where = [];
  const params = [];
  if (projectId) {
    where.push("project_id = ?");
    params.push(projectId);
  }
  if (salesRepId) {
    where.push("sales_rep_id = ?");
    params.push(Number(salesRepId));
  }
  if (leadId) {
    where.push("lead_id = ?");
    params.push(Number(leadId));
  }
  if (status) {
    where.push("status = ?");
    params.push(status);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const [rows] = await db.execute(
    `SELECT * FROM site_visits ${whereSql} ORDER BY start_at DESC LIMIT ?`,
    [...params, safeLimit]
  );
  return rows;
}

/**
 * Retrieves genuinely available site-visit slots from `sales_availability`,
 * minus `sales_schedule_overrides` and already booked `site_visits`.
 * - NEVER invents slots.
 * - NEVER treats an empty `sales_availability` table as unrestricted availability.
 */
async function getAvailableVisitSlots(
  {
    date,
    projectId = null,
    salesRepId = null,
    durationMinutes = getCompanyConfig().defaultVisitDurationMinutes,
  } = {},
  db = pool
) {
  if (!isValidYmd(date)) {
    throw createServiceError(400, "Valid date (YYYY-MM-DD) is required", "INVALID_DATE");
  }

  const now = getLocalDateTime();
  if (date < now.date) {
    return {
      date,
      available: false,
      reason: "PAST_DATE",
      slots: [],
    };
  }

  const dow = getIsoDayOfWeek(date);
  const where = [
    "sa.day_of_week = ?",
    "sa.is_available = 1",
    "sr.is_active = 1",
    "(sa.effective_from IS NULL OR sa.effective_from <= ?)",
    "(sa.effective_to IS NULL OR sa.effective_to >= ?)",
  ];
  const params = [dow, date, date];

  if (salesRepId !== null && salesRepId !== undefined) {
    where.push("sa.sales_rep_id = ?");
    params.push(Number(salesRepId));
  }
  if (projectId) {
    where.push("(sa.project_id = ? OR sa.project_id IS NULL)");
    params.push(String(projectId));
  }

  const [windows] = await db.execute(
    `SELECT
       sa.sales_rep_id,
       sr.name AS sales_rep_name,
       sa.project_id,
       sa.start_time,
       sa.end_time,
       sa.slot_duration_minutes
     FROM sales_availability sa
     INNER JOIN sales_representatives sr ON sr.id = sa.sales_rep_id
     WHERE ${where.join(" AND ")}
     ORDER BY sa.start_time ASC, sa.sales_rep_id ASC`,
    params
  );

  if (!Array.isArray(windows) || windows.length === 0) {
    return {
      date,
      projectId: projectId || null,
      available: false,
      reason: "NO_AVAILABILITY_CONFIGURED",
      slots: [],
      message: "No site-visit slots are configured or available for this date.",
    };
  }

  const [overrides] = await db.execute(
    `SELECT sales_rep_id, override_type, blocked_slots
     FROM sales_schedule_overrides
     WHERE override_date = ?`,
    [date]
  );

  const [booked] = await db.execute(
    `SELECT sales_rep_id, TIME_FORMAT(start_at, '%H:%i:%s') AS start_time, TIME_FORMAT(end_at, '%H:%i:%s') AS end_time
     FROM site_visits
     WHERE DATE(start_at) = ?
       AND status IN ('scheduled','confirmed','rescheduled')`,
    [date]
  );

  const nowMins = toMinutes(now.time);
  const slots = [];
  const seenKeys = new Set();

  for (const w of windows) {
    const repId = Number(w.sales_rep_id);
    const repOverrides = overrides.filter((o) => o.sales_rep_id === null || Number(o.sales_rep_id) === repId);
    if (repOverrides.some((o) => o.override_type === "full_day")) {
      continue;
    }

    const blockedSet = new Set();
    for (const o of repOverrides) {
      if (o.override_type === "specific_slots" && o.blocked_slots) {
        const list = Array.isArray(o.blocked_slots)
          ? o.blocked_slots
          : JSON.parse(o.blocked_slots || "[]");
        for (const item of list) {
          blockedSet.add(String(item).slice(0, 5));
        }
      }
    }

    const step = Number(w.slot_duration_minutes || durationMinutes || 60);
    const startLimit = toMinutes(w.start_time);
    const endLimit = toMinutes(w.end_time);

    for (let cursor = startLimit; cursor + step <= endLimit; cursor += step) {
      if (date === now.date && cursor <= nowMins) continue;

      const sTime = formatTimeFromMinutes(cursor);
      const eTime = formatTimeFromMinutes(cursor + step);
      if (blockedSet.has(sTime.slice(0, 5))) continue;

      const hasConflict = booked.some((b) => {
        if (Number(b.sales_rep_id) !== repId) return false;
        return toMinutes(b.start_time) < cursor + step && toMinutes(b.end_time) > cursor;
      });
      if (hasConflict) continue;

      const key = `${repId}:${sTime}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      slots.push({
        salesRepId: repId,
        salesRepName: w.sales_rep_name,
        projectId: projectId || w.project_id || null,
        date,
        startTime: sTime.slice(0, 5),
        endTime: eTime.slice(0, 5),
        durationMinutes: step,
      });
    }
  }

  return {
    date,
    projectId: projectId || null,
    available: slots.length > 0,
    reason: slots.length > 0 ? "SLOTS_AVAILABLE" : "ALL_SLOTS_BOOKED_OR_BLOCKED",
    slots,
    message:
      slots.length > 0
        ? `${slots.length} available site-visit slot(s) found.`
        : "No open site-visit slots remain on this date.",
  };
}

module.exports = {
  generateVisitCode,
  getIsoDayOfWeek,
  acquireRepDateLocks,
  assertSlotWithinSchedule,
  getAvailableVisitSlots,
  createSiteVisit,
  cancelSiteVisit,
  listSiteVisits,
};
