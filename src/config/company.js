"use strict";

/**
 * Canonical verification statuses for all Gangotree Homes knowledge & project data.
 * Enforces strict separation between verified facts, unverified research, missing info,
 * and live operational data.
 */
const VERIFICATION_STATUSES = Object.freeze({
  VERIFIED: "verified",
  UNVERIFIED_RESEARCH: "unverified_research",
  MISSING: "missing",
  LIVE_OPERATIONAL: "live_operational",
  DEMO: "demo",
});

const SUPPORTED_SALES_LANGUAGES = Object.freeze(["en-IN", "hi-IN", "mr-IN"]);

const LEAD_CATEGORIES = Object.freeze(["hot", "warm", "cold", "unqualified"]);

const SITE_VISIT_STATUSES = Object.freeze([
  "scheduled",
  "confirmed",
  "completed",
  "rescheduled",
  "cancelled",
  "no_show",
]);

function getCompanyConfig() {
  return {
    projectName: "Gangotree Homes AI Sales Assistant",
    companyName: process.env.COMPANY_NAME || "Gangotree Homes",
    websiteUrl: process.env.COMPANY_WEBSITE || "https://gangotreehomes.com/",
    assistantName: process.env.ASSISTANT_NAME || "Gangotree Sales Assistant",
    timezone: process.env.COMPANY_TIMEZONE || "Asia/Kolkata",
    defaultVisitDurationMinutes: Number(process.env.DEFAULT_VISIT_DURATION_MINUTES || 60),
    supportedLanguages: SUPPORTED_SALES_LANGUAGES,
    policies: Object.freeze({
      allowUnverifiedPricing: false,
      allowUnverifiedInventory: false,
      allowUnverifiedPossessionDate: false,
      allowUnverifiedReraClaim: false,
      allowUnauthorizedDiscounts: false,
      exposeInternalConflicts: false,
    }),
  };
}

module.exports = {
  VERIFICATION_STATUSES,
  SUPPORTED_SALES_LANGUAGES,
  LEAD_CATEGORIES,
  SITE_VISIT_STATUSES,
  getCompanyConfig,
};
