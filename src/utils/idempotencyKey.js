"use strict";

const crypto = require("crypto");

// Pure printable ASCII within VARCHAR(120)
const SAFE_ASCII_KEY_RE = /^[\x20-\x7E]{1,120}$/;

/**
 * Normalizes any caller-supplied idempotency key for safe storage and lookup
 * against MySQL `VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin` columns.
 *
 * - Pure printable ASCII keys (<= 120 chars) are preserved verbatim so existing
 *   keys (e.g. `gangotree-qa-navrahul-20270105-1000`) continue matching byte-for-byte.
 * - Keys containing non-ASCII characters (Devanagari, smart dashes/quotes, emojis,
 *   accents) or exceeding 120 chars are deterministically SHA-256 hashed into a
 *   71-char pure-ASCII key, permanently preventing MySQL ER_IMPOSSIBLE_STRING_CONVERSION.
 */
function normalizeIdempotencyKey(raw) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (SAFE_ASCII_KEY_RE.test(trimmed)) {
    return trimmed;
  }
  return `sha256:${crypto.createHash("sha256").update(trimmed, "utf8").digest("hex")}`;
}

module.exports = {
  normalizeIdempotencyKey,
};
