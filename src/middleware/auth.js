"use strict";

const crypto = require("crypto");

/**
 * Constant-time API key authentication middleware for admin endpoints.
 * Expects either `x-admin-api-key` or `Authorization: Bearer <key>`.
 */
function requireAdminAuth(req, res, next) {
  const configuredKey = String(process.env.ADMIN_API_KEY || "").trim();
  if (!configuredKey) {
    return res.status(503).json({
      success: false,
      code: "AUTH_NOT_CONFIGURED",
      message: "Admin API authentication is not configured (set ADMIN_API_KEY).",
    });
  }

  const headerKey =
    req.get("x-admin-api-key") ||
    (req.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();

  if (!headerKey) {
    return res.status(401).json({
      success: false,
      code: "UNAUTHORIZED",
      message: "Unauthorized: admin API key is required.",
    });
  }

  const expectedBuf = Buffer.from(configuredKey, "utf8");
  const providedBuf = Buffer.from(headerKey, "utf8");
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return res.status(401).json({
      success: false,
      code: "UNAUTHORIZED",
      message: "Unauthorized: invalid admin API key.",
    });
  }

  return next();
}

function redactPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 4) return "****";
  return `${"*".repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

module.exports = {
  requireAdminAuth,
  redactPhone,
};
