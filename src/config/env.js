"use strict";

const { z } = require("zod");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CORS_ORIGINS: z.string().optional(),
  PUBLIC_BASE_URL: z.string().url().optional().or(z.literal("")),

  DB_HOST: z.string().optional(),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().optional(),
  DB_PASSWORD: z.string().optional(),
  DB_NAME: z.string().optional(),
  DB_SSL: z.string().optional(),

  COMPANY_NAME: z.string().optional(),
  COMPANY_WEBSITE: z.string().url().optional().or(z.literal("")),
  ASSISTANT_NAME: z.string().optional(),
  COMPANY_TIMEZONE: z.string().default("Asia/Kolkata"),
  DEFAULT_VISIT_DURATION_MINUTES: z.coerce.number().int().min(15).max(240).default(60),

  ADMIN_API_KEY: z.string().optional(),
  SARVAM_API_KEY: z.string().optional(),
  SARVAM_TOOL_API_KEY: z.string().optional(),
  SARVAM_TOOL_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(60),
  SARVAM_TOOL_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
  SARVAM_CONVERSATION_MODEL: z.string().default("sarvam-105b-conversations"),
  GEMINI_API_KEY: z.string().optional(),

  SMS_PROVIDER: z.string().optional(),
  SMS_API_KEY: z.string().optional(),
  SMS_WEBHOOK_SECRET: z.string().optional(),
});

const REQUIRED_DB_VARS = ["DB_HOST", "DB_USER", "DB_NAME"];
const RECOMMENDED_RUNTIME_VARS = ["ADMIN_API_KEY", "SARVAM_API_KEY"];

/**
 * Validates process environment variables without ever printing secret values.
 *
 * @param {object} [rawEnv=process.env]
 * @param {object} [options]
 * @param {boolean} [options.strict=false] Throw if DB vars are missing
 * @returns {{ ok: boolean, env: object, errors: string[], warnings: string[] }}
 */
function validateEnv(rawEnv = process.env, { strict = false } = {}) {
  // Normalize empty strings to undefined for numeric coerced fields so defaults apply
  const cleaned = { ...rawEnv };
  for (const key of ["PORT", "DB_PORT", "DEFAULT_VISIT_DURATION_MINUTES"]) {
    if (cleaned[key] === "") {
      delete cleaned[key];
    }
  }

  const parsed = envSchema.safeParse(cleaned);
  const errors = [];
  const warnings = [];

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.join(".") || "ENV";
      errors.push(`${path}: ${issue.message}`);
    }
  }

  const env = parsed.success ? parsed.data : {};

  for (const key of REQUIRED_DB_VARS) {
    if (!String(rawEnv[key] || "").trim()) {
      const msg = `${key} is not set (required for MySQL connectivity)`;
      if (strict) {
        errors.push(msg);
      } else {
        warnings.push(msg);
      }
    }
  }

  for (const key of RECOMMENDED_RUNTIME_VARS) {
    if (!String(rawEnv[key] || "").trim()) {
      warnings.push(`${key} is not set (dependent features will fail safely until configured)`);
    }
  }

  if (String(rawEnv.DB_NAME || "").trim() === "appointfy") {
    warnings.push("DB_NAME is set to 'appointfy'. Use a separate database (e.g. 'gangotree_ai') to preserve the legacy clinic schema.");
  }

  if (errors.length > 0 && strict) {
    const err = new Error(`Environment validation failed:\n- ${errors.join("\n- ")}`);
    err.code = "INVALID_ENV";
    err.errors = errors;
    throw err;
  }

  return {
    ok: errors.length === 0,
    env,
    errors,
    warnings,
  };
}

function parseCorsOrigins(rawOrigins) {
  const value = String(rawOrigins || "").trim();
  if (!value) {
    return ["http://localhost:3000", "http://127.0.0.1:3000"];
  }
  return value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

module.exports = {
  envSchema,
  validateEnv,
  parseCorsOrigins,
};
