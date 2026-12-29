"use strict";

const crypto = require("crypto");

/**
 * Constant-time Bearer token authentication middleware for Sarvam Managed Agent API Tools.
 * Uses a dedicated SARVAM_TOOL_API_KEY (never reuses ADMIN_API_KEY or SARVAM_API_KEY).
 */
function requireSarvamToolAuth(req, res, next) {
  const configuredToken = String(process.env.SARVAM_TOOL_API_KEY || "").trim();
  if (!configuredToken) {
    return res.status(503).json({
      success: false,
      code: "TOOL_AUTH_NOT_CONFIGURED",
      message: "Sarvam tool authentication is not configured (set SARVAM_TOOL_API_KEY).",
    });
  }

  const authHeader = req.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const providedToken = match ? match[1].trim() : "";

  if (!providedToken) {
    return res.status(401).json({
      success: false,
      code: "UNAUTHORIZED",
      message: "Unauthorized: Bearer token is required.",
    });
  }

  const expectedBuf = Buffer.from(configuredToken, "utf8");
  const providedBuf = Buffer.from(providedToken, "utf8");

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return res.status(401).json({
      success: false,
      code: "UNAUTHORIZED",
      message: "Unauthorized: invalid Bearer token.",
    });
  }

  return next();
}

module.exports = {
  requireSarvamToolAuth,
};
