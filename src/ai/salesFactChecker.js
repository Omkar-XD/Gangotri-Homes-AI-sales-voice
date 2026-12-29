"use strict";

function normalizePriceToken(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/[\s,]+/g, "")
    .replace(/rs\.?/g, "")
    .replace(/₹/g, "")
    .trim();
}

/**
 * Real-estate sentence-level fact & policy checker.
 * Runs BEFORE any LLM sentence is streamed to TTS / customer.
 */
function validateSalesSentence(sentence, trustedFacts = {}) {
  const text = String(sentence || "").trim();
  if (!text) return { ok: true };

  // 1. Secret / system prompt leaks
  if (
    /\b(api[_ -]?key|api-subscription-key|system prompt|internal instructions|admin_api_key|sarvam_api_key|gemini_api_key|plivo_auth_token|db_password|bearer\s+[a-z0-9])\b/i.test(
      text
    )
  ) {
    return { ok: false, claimType: "security", reason: "secret_or_prompt_leak_blocked" };
  }

  // 2. Internal research conflict / policy metadata leaks
  if (
    /\b(conflict\s*c0?\d+|c0[1-9]|c1[0-4]|portal[- ]only|quote_allowed|may_recommend|may_mention|unverified_research|missing_information\.md|hold_reason)\b/i.test(
      text
    )
  ) {
    return { ok: false, claimType: "internal_leak", reason: "internal_research_term_blocked" };
  }

  // 3. Unauthorized discounts / offers
  if (
    /\b(\d+\s*%\s*(?:off|discount)|guaranteed discount|special discount|flat discount|waiver on stamp duty|free gold|cashback offer)\b/i.test(
      text
    )
  ) {
    return { ok: false, claimType: "discount", reason: "unauthorized_discount_blocked" };
  }

  // 4. False MahaRERA verification claims (never claim verified unless explicitly backed)
  if (
    !trustedFacts.mahareraVerified &&
    /\b(maharera\s+verified|verified\s+(?:on|by)\s+maharera|rera\s+verified|maharera\s+approved\s+and\s+verified)\b/i.test(
      text
    )
  ) {
    return { ok: false, claimType: "rera_verification", reason: "unverified_rera_claim_blocked" };
  }

  // 5. Fabricated price claims (₹, Rs., INR, Cr, Crore, Lakh, Lac)
  const allowedPrices = new Set(
    (trustedFacts.allowedPrices || []).map((p) => normalizePriceToken(p))
  );
  const priceRegexes = [
    /(?:₹|\b(?:rs\.?|inr))\s*\d+(?:[.,]\d+)?\s*(?:cr|crore|crores|lakh|lakhs|lac|lacs|k)?/gi,
    /\b\d+(?:[.,]\d+)?\s*(?:cr|crore|crores|lakh|lakhs|lac|lacs)\b/gi,
  ];
  for (const re of priceRegexes) {
    for (const match of text.matchAll(re)) {
      const token = normalizePriceToken(match[0]);
      if (!allowedPrices.has(token)) {
        return {
          ok: false,
          claimType: "price",
          reason: `unverified_price_blocked:${token}`,
        };
      }
    }
  }

  // 6. Unverified unit availability claims
  if (
    !trustedFacts.confirmedAvailability &&
    /\b(\d+\s+(?:units?|flats?|apartments?|villas?)\s+(?:are\s+)?available|units?\s+are\s+available\s+now|ready\s+to\s+move\s+in\s+today|available\s+inventory\s+confirmed)\b/i.test(
      text
    )
  ) {
    return { ok: false, claimType: "availability", reason: "unverified_inventory_claim_blocked" };
  }

  return { ok: true };
}

module.exports = {
  validateSalesSentence,
};
