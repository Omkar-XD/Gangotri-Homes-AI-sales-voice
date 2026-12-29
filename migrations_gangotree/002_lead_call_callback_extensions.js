"use strict";

/**
 * Additive Migration 002 — Gangotree AI Sales Assistant
 * - Does NOT modify 001_initial_schema.sql
 * - Does NOT run any DROP or destructive statements
 * - Uses information_schema checks because MySQL 8 lacks ADD COLUMN IF NOT EXISTS
 */

const COLUMNS_TO_ADD = [
  // leads extensions (A)
  { table: "leads", column: "property_use", ddl: "VARCHAR(40) NULL AFTER `preferred_language`" },
  { table: "leads", column: "preferred_localities", ddl: "JSON NULL AFTER `preferred_locality`" },
  { table: "leads", column: "preferred_configs", ddl: "JSON NULL AFTER `preferred_bhk`" },
  { table: "leads", column: "possession_need", ddl: "VARCHAR(80) NULL AFTER `preferred_configs`" },
  { table: "leads", column: "min_carpet_sqft", ddl: "DECIMAL(10,2) NULL AFTER `budget_max_inr`" },
  { table: "leads", column: "must_have_amenities", ddl: "JSON NULL AFTER `min_carpet_sqft`" },
  { table: "leads", column: "decision_makers", ddl: "VARCHAR(120) NULL AFTER `funding_preference`" },
  { table: "leads", column: "phone_e164", ddl: "VARCHAR(20) NULL AFTER `phone`" },
  { table: "leads", column: "contact_channel", ddl: "VARCHAR(40) NULL AFTER `source_channel`" },
  { table: "leads", column: "opted_out", ddl: "TINYINT(1) NOT NULL DEFAULT 0 AFTER `consent_followup`" },
  { table: "leads", column: "callback_after", ddl: "DATETIME NULL AFTER `opted_out`" },
  { table: "leads", column: "interested_project_ids", ddl: "JSON NULL AFTER `preferred_project_id`" },
  { table: "leads", column: "rejected_projects", ddl: "JSON NULL AFTER `interested_project_ids`" },
  { table: "leads", column: "objections", ddl: "JSON NULL AFTER `rejected_projects`" },
  { table: "leads", column: "open_questions", ddl: "JSON NULL AFTER `objections`" },
  { table: "leads", column: "field_meta", ddl: "JSON NULL AFTER `open_questions`" },
  { table: "leads", column: "next_action", ddl: "VARCHAR(120) NULL AFTER `field_meta`" },
  { table: "leads", column: "next_action_at", ddl: "DATETIME NULL AFTER `next_action`" },

  // callback_requests idempotency (B6)
  {
    table: "callback_requests",
    column: "idempotency_key",
    ddl: "VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NULL AFTER `id`",
  },

  // calls outcome & next action (B8)
  { table: "calls", column: "outcome", ddl: "VARCHAR(80) NULL AFTER `summary`" },
  { table: "calls", column: "next_action", ddl: "VARCHAR(120) NULL AFTER `outcome`" },
  { table: "calls", column: "next_action_at", ddl: "DATETIME NULL AFTER `next_action`" },
];

const INDEXES_TO_ADD = [
  {
    table: "leads",
    index: "idx_leads_phone_e164",
    ddl: "ADD INDEX `idx_leads_phone_e164` (`phone_e164`)",
  },
  {
    table: "callback_requests",
    index: "uq_callbacks_idempotency",
    ddl: "ADD UNIQUE INDEX `uq_callbacks_idempotency` (`idempotency_key`)",
  },
];

async function columnExists(connection, dbName, tableName, columnName) {
  const [rows] = await connection.execute(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
     LIMIT 1`,
    [dbName, tableName, columnName]
  );
  return rows.length > 0;
}

async function indexExists(connection, dbName, tableName, indexName) {
  const [rows] = await connection.execute(
    `SELECT 1 FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?
     LIMIT 1`,
    [dbName, tableName, indexName]
  );
  return rows.length > 0;
}

async function up(connection, dbName) {
  const addedColumns = [];
  const addedIndexes = [];

  for (const col of COLUMNS_TO_ADD) {
    const exists = await columnExists(connection, dbName, col.table, col.column);
    if (!exists) {
      await connection.query(`ALTER TABLE \`${col.table}\` ADD COLUMN \`${col.column}\` ${col.ddl}`);
      addedColumns.push(`${col.table}.${col.column}`);
    }
  }

  for (const idx of INDEXES_TO_ADD) {
    const exists = await indexExists(connection, dbName, idx.table, idx.index);
    if (!exists) {
      await connection.query(`ALTER TABLE \`${idx.table}\` ${idx.ddl}`);
      addedIndexes.push(`${idx.table}.${idx.index}`);
    }
  }

  // Non-destructive backfill of phone_e164 for existing 10-digit Indian leads
  await connection.execute(
    `UPDATE leads
     SET phone_e164 = CONCAT('+91', phone)
     WHERE phone_e164 IS NULL
       AND phone REGEXP '^[6-9][0-9]{9}$'`
  );

  return { addedColumns, addedIndexes };
}

module.exports = {
  COLUMNS_TO_ADD,
  INDEXES_TO_ADD,
  columnExists,
  indexExists,
  up,
};
