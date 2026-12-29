"use strict";

/**
 * Lightweight zero-dependency in-memory fixed-window rate limiter.
 * Suitable for single-instance MVP deployments without Redis.
 */
function createRateLimiter({
  windowMs = Number(process.env.SARVAM_TOOL_RATE_LIMIT_WINDOW_MS || 60000),
  max = Number(process.env.SARVAM_TOOL_RATE_LIMIT_MAX || 60),
  keyGenerator = (req) => req.ip || req.socket?.remoteAddress || "global",
} = {}) {
  const hits = new Map();

  // Periodic cleanup of expired buckets so memory stays bounded
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now >= entry.resetAt) {
        hits.delete(key);
      }
    }
  }, Math.max(windowMs, 30000));
  if (typeof cleanup.unref === "function") cleanup.unref();

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    const key = String(keyGenerator(req) || "global");
    let entry = hits.get(key);

    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);

    res.set("X-RateLimit-Limit", String(max));
    res.set("X-RateLimit-Remaining", String(remaining));
    res.set("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.set("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        success: false,
        code: "RATE_LIMITED",
        message: "Too many tool requests. Please retry shortly.",
        retryAfterSeconds: retryAfterSec,
      });
    }

    return next();
  };
}

module.exports = {
  createRateLimiter,
};
