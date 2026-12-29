"use strict";

const fs = require("fs");
const path = require("path");
const { getTodayInKolkata } = require("../utils/dateParser");

const DEFAULT_KB_DIR = path.resolve(
  __dirname,
  "..",
  "..",
  "data",
  "gangotree_kb",
  "gangotree-sales-knowledge-base",
  "data"
);

let cachedBundle = null;

function readJson(dir, fileName) {
  const fullPath = path.join(dir, fileName);
  return JSON.parse(fs.readFileSync(fullPath, "utf8"));
}

function loadKnowledgeBundle(kbDir = DEFAULT_KB_DIR, { useCache = true } = {}) {
  if (useCache && cachedBundle && kbDir === DEFAULT_KB_DIR) {
    return cachedBundle;
  }

  const sources = readJson(kbDir, "source_registry.json").records;
  const projects = readJson(kbDir, "projects.json").records;
  const configurations = readJson(kbDir, "project_configurations.json").records;
  const pricing = readJson(kbDir, "project_pricing.json").records;
  const locations = readJson(kbDir, "project_locations.json").records;
  const legal = readJson(kbDir, "project_legal_details.json").records;
  const amenities = readJson(kbDir, "project_amenities.json").records;
  const faqs = readJson(kbDir, "project_faqs.json").records;
  const specifications = readJson(kbDir, "project_specifications.json").records;
  const constructionUpdates = readJson(kbDir, "project_construction_updates.json").records;
  const documents = readJson(kbDir, "project_documents.json").records;
  const companyFacts = readJson(kbDir, "company.json").records;
  const missingInfo = readJson(kbDir, "missing_information.json").records;
  const comparisons = readJson(kbDir, "project_comparison.json").records;

  // Versioned sales configs (kept as config, not bloated into 10 DB tables)
  const salesConfig = {
    buyerPersonas: readJson(kbDir, "buyer_personas.json"),
    humanHandoffRules: readJson(kbDir, "human_handoff_rules.json"),
    leadQualificationFields: readJson(kbDir, "lead_qualification_fields.json"),
    leadScoringRules: readJson(kbDir, "lead_scoring_rules.json"),
    objectionHandling: readJson(kbDir, "objection_handling.json"),
    conversationFlows: readJson(kbDir, "sales_conversation_flows.json"),
    siteVisitRequirements: readJson(kbDir, "site_visit_requirements.json"),
  };

  const bundle = {
    kbDir,
    sources,
    projects,
    configurations,
    pricing,
    locations,
    legal,
    amenities,
    faqs,
    specifications,
    constructionUpdates,
    documents,
    companyFacts,
    missingInfo,
    comparisons,
    salesConfig,
    indexes: {
      projectsById: new Map(projects.map((p) => [p.project_id, p])),
      locationsByProject: new Map(locations.map((l) => [l.project_id, l])),
      legalByProject: new Map(legal.map((l) => [l.project_id, l])),
      sourcesById: new Map(sources.map((s) => [s.source_id, s])),
    },
  };

  if (useCache && kbDir === DEFAULT_KB_DIR) {
    cachedBundle = bundle;
  }
  return bundle;
}

function clearKnowledgeCache() {
  cachedBundle = null;
}

function isDateExpired(validUntil, todayYmd = getTodayInKolkata()) {
  if (!validUntil) return false;
  return String(validUntil).slice(0, 10) < todayYmd;
}

/**
 * Policy-enforced project search for customer-facing AI tools.
 * - NEVER returns projects where `agent_policy.may_mention !== true` (portal-only hidden).
 * - When `recommendOnly` is true (default for recommendations), only returns `may_recommend === true`.
 */
function searchProjects(
  { query = "", category = "", locality = "", bhk = "", recommendOnly = false, includeAllAdmin = false } = {},
  bundle = loadKnowledgeBundle()
) {
  const q = String(query || "").trim().toLowerCase();
  const cat = String(category || "").trim().toLowerCase();
  const loc = String(locality || "").trim().toLowerCase();
  const bhkNorm = String(bhk || "").trim().toLowerCase();

  return bundle.projects
    .filter((p) => {
      if (!includeAllAdmin) {
        if (!p.agent_policy?.may_mention) return false;
        if (recommendOnly && !p.agent_policy?.may_recommend) return false;
      }
      if (cat && String(p.category || "").toLowerCase() !== cat) return false;

      const location = bundle.indexes.locationsByProject.get(p.project_id);
      if (loc) {
        const locHaystack = `${location?.locality || ""} ${location?.full_address || ""} ${location?.city || ""}`.toLowerCase();
        if (!locHaystack.includes(loc)) return false;
      }

      if (bhkNorm) {
        const configs = bundle.configurations.filter((c) => c.project_id === p.project_id);
        const matchesBhk = configs.some((c) => String(c.label || "").toLowerCase().includes(bhkNorm));
        if (!matchesBhk) return false;
      }

      if (q) {
        const altNames = (p.alternate_names || []).join(" ");
        const locText = `${location?.locality || ""} ${location?.full_address || ""}`;
        const haystack = `${p.project_id} ${p.name} ${altNames} ${p.category} ${locText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    })
    .map((p) => {
      const location = bundle.indexes.locationsByProject.get(p.project_id) || null;
      const configs = bundle.configurations
        .filter((c) => c.project_id === p.project_id)
        .map((c) => c.label);
      return {
        project_id: p.project_id,
        name: p.name,
        category: p.category,
        published_status: p.published_status,
        locality: location?.locality || null,
        configurations: configs,
        may_recommend: Boolean(p.agent_policy?.may_recommend),
        availability: p.availability || "UNKNOWN",
        verification_status: p.provenance?.verification_status || "UNVERIFIED",
        ...(includeAllAdmin
          ? {
              may_mention: Boolean(p.agent_policy?.may_mention),
              hold_reason: p.agent_policy?.hold_reason || null,
              conflict_ids: p.conflict_ids || [],
            }
          : {}),
      };
    });
}

function normalizeProjectKey(val) {
  return String(val || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function resolveProjectRecord(projectIdOrName, bundle = loadKnowledgeBundle()) {
  const raw = String(projectIdOrName || "").trim();
  if (!raw) return null;

  // 1. Exact ID lookup (fastest path)
  const exact = bundle.indexes.projectsById.get(raw);
  if (exact) return exact;

  // 2. Case-insensitive ID lookup
  const upper = raw.toUpperCase();
  const upperHit = bundle.indexes.projectsById.get(upper);
  if (upperHit) return upperHit;

  // 3. Normalized ID / canonical name / alternate name lookup (handles "Nav Rahul", "nav-rahul", "gh-navrahul")
  const norm = normalizeProjectKey(raw);
  if (!norm) return null;

  for (const p of bundle.projects) {
    if (normalizeProjectKey(p.project_id) === norm) return p;
    if (normalizeProjectKey(p.name) === norm) return p;
    if (Array.isArray(p.alternate_names) && p.alternate_names.some((a) => normalizeProjectKey(a) === norm)) {
      return p;
    }
  }

  return null;
}

/**
 * Policy-enforced project detail lookup.
 * Resolves exact ID, case-insensitive ID, slug, canonical name, or alternate name.
 * Refuses portal-only (`may_mention=false`) projects for customer-facing calls.
 */
function getProjectDetails(projectId, { includeAllAdmin = false } = {}, bundle = loadKnowledgeBundle()) {
  const project = resolveProjectRecord(projectId, bundle);
  if (!project) return null;
  if (!includeAllAdmin && !project.agent_policy?.may_mention) {
    return null;
  }

  const location = bundle.indexes.locationsByProject.get(project.project_id) || null;
  const legal = bundle.indexes.legalByProject.get(project.project_id) || null;
  const configurations = bundle.configurations.filter((c) => c.project_id === project.project_id);
  const amenities = bundle.amenities
    .filter((a) => a.project_id === project.project_id)
    .map((a) => ({
      amenity: a.amenity,
      placement: a.placement,
      claim_basis: a.claim_basis,
    }));

  const base = {
    project_id: project.project_id,
    name: project.name,
    category: project.category,
    published_status: project.published_status,
    availability: project.availability || "UNKNOWN",
    may_recommend: Boolean(project.agent_policy?.may_recommend),
    configurations: configurations.map((c) => ({
      config_id: c.config_id,
      label: c.label,
      carpet_area_min_sqft: c.carpet_area_min_sqft,
      carpet_area_max_sqft: c.carpet_area_max_sqft,
      area_note: c.area_note,
      availability: c.availability || "UNKNOWN",
    })),
    location: location
      ? {
          full_address: location.full_address,
          locality: location.locality,
          city: location.city,
          pin_code: location.pin_code,
          maps_link: location.maps_link,
          maps_link_note: location.maps_link_note,
          nearby: location.nearby || [],
        }
      : null,
    legal: legal
      ? {
          rera_numbers: legal.rera_numbers || [],
          rera_number_published_by_developer: Boolean(legal.rera_number_published_by_developer),
          maharera_verified: Boolean(legal.maharera_verified),
          registered_completion_date:
            includeAllAdmin || legal.maharera_verified === true
              ? legal.registered_completion_date || null
              : null,
        }
      : null,
    amenities,
    official_page: project.individual_official_page || null,
    verification_status: project.provenance?.verification_status || "UNVERIFIED",
  };

  if (includeAllAdmin) {
    base.may_mention = Boolean(project.agent_policy?.may_mention);
    base.hold_reason = project.agent_policy?.hold_reason || null;
    base.conflict_ids = project.conflict_ids || [];
    base.third_party_reported = legal?.third_party_reported || [];
  }

  return base;
}

/**
 * Policy-enforced pricing lookup.
 * Strips EVERY record where `quote_allowed !== true` or `price_valid_until` is expired.
 * Never exposes unverified third-party portal prices to customer-facing callers/LLM.
 */
function getVerifiedPricing(
  projectId,
  { todayYmd = getTodayInKolkata(), includeUnverifiedAdmin = false } = {},
  bundle = loadKnowledgeBundle()
) {
  const id = String(projectId || "").trim();
  const project = bundle.indexes.projectsById.get(id);
  if (!project || (!includeUnverifiedAdmin && !project.agent_policy?.may_mention)) {
    return {
      found: false,
      project_id: id,
      quotable: false,
      reason: "PROJECT_NOT_AVAILABLE",
      prices: [],
    };
  }

  const allRows = bundle.pricing.filter((r) => r.project_id === id);

  if (includeUnverifiedAdmin) {
    return {
      found: true,
      project_id: id,
      quotable: allRows.some((r) => r.quote_allowed === true && !isDateExpired(r.price_valid_until, todayYmd)),
      reason: "ADMIN_VIEW",
      prices: allRows,
    };
  }

  const verifiedRows = allRows.filter(
    (r) => r.quote_allowed === true && !isDateExpired(r.price_valid_until, todayYmd) && r.amount_inr !== null
  );

  if (verifiedRows.length === 0) {
    return {
      found: true,
      project_id: id,
      project_name: project.name,
      quotable: false,
      reason: "NO_VERIFIED_OFFICIAL_PRICING",
      message: "Official verified pricing is not available yet. Please request a callback from the Gangotree Homes sales team.",
      requires_handoff: true,
      prices: [],
    };
  }

  return {
    found: true,
    project_id: id,
    project_name: project.name,
    quotable: true,
    reason: "VERIFIED_OFFICIAL",
    requires_handoff: false,
    prices: verifiedRows.map((r) => ({
      price_id: r.price_id,
      configuration: r.configuration,
      carpet_area_sqft: r.carpet_area_sqft,
      amount_inr: r.amount_inr,
      amount_max_inr: r.amount_max_inr,
      currency: r.currency || "INR",
      price_valid_until: r.price_valid_until,
      booking_amount: r.booking_amount,
      payment_plan: r.payment_plan,
      gst: r.gst,
      stamp_duty: r.stamp_duty,
    })),
  };
}

/**
 * Unknown inventory must NEVER be converted into available stock.
 */
function checkInventory(projectId, bundle = loadKnowledgeBundle()) {
  const id = String(projectId || "").trim();
  const project = bundle.indexes.projectsById.get(id);
  if (!project || !project.agent_policy?.may_mention) {
    return {
      project_id: id,
      status: "UNKNOWN",
      availableUnits: null,
      requires_handoff: true,
      message: "Project availability cannot be confirmed.",
    };
  }

  return {
    project_id: id,
    project_name: project.name,
    status: project.availability || "UNKNOWN",
    availableUnits: null,
    requires_handoff: true,
    message: "Live unit-level inventory is not connected yet. Please connect with the Gangotree Homes sales team to confirm unit availability.",
  };
}

function searchFaqs({ query = "", projectId = null, answerableOnly = true } = {}, bundle = loadKnowledgeBundle()) {
  const q = String(query || "").trim().toLowerCase();
  return bundle.faqs.filter((f) => {
    if (projectId !== null && f.project_id !== projectId) return false;
    if (answerableOnly && !f.answerable) return false;
    if (q) {
      const hay = `${f.intent || ""} ${f.question || ""} ${f.answer || ""}`.toLowerCase();
      return hay.includes(q);
    }
    return true;
  });
}

module.exports = {
  DEFAULT_KB_DIR,
  loadKnowledgeBundle,
  clearKnowledgeCache,
  isDateExpired,
  searchProjects,
  getProjectDetails,
  getVerifiedPricing,
  checkInventory,
  searchFaqs,
};
