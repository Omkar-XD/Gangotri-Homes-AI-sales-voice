"use strict";

const { z } = require("zod");
const pool = require("../config/database");
const kb = require("./knowledgeLoader.service");
const { getTodayInKolkata } = require("../utils/dateParser");

const recommendFilterSchema = z.object({
  category: z.enum(["residential", "commercial", "countryside"]).optional(),
  locality: z.string().trim().max(120).optional(),
  config: z.string().trim().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

function searchProjects(params = {}) {
  return kb.searchProjects(params);
}

/**
 * Parameterised MySQL recommendation query enforcing:
 *   may_mention = 1 AND may_recommend = 1
 * Filters optionally by category, locality, and configuration.
 */
async function recommendProjectsFromDb(rawFilters = {}, db = pool) {
  const filters = recommendFilterSchema.parse(rawFilters ?? {});
  const where = ["p.may_mention = 1", "p.may_recommend = 1"];
  const params = [];

  if (filters.category) {
    where.push("p.category = ?");
    params.push(filters.category);
  }
  if (filters.locality) {
    where.push("(l.locality LIKE ? OR l.full_address LIKE ?)");
    const pattern = `%${filters.locality}%`;
    params.push(pattern, pattern);
  }
  if (filters.config) {
    where.push(
      `EXISTS (
         SELECT 1 FROM project_configurations pc
         WHERE pc.project_id = p.project_id
           AND pc.label LIKE ?
       )`
    );
    params.push(`%${filters.config}%`);
  }

  const sql = `
    SELECT
      p.project_id,
      p.name,
      p.category,
      p.published_status,
      p.availability,
      p.verification_status,
      l.locality,
      l.city
    FROM projects p
    LEFT JOIN project_locations l ON l.project_id = p.project_id
    WHERE ${where.join(" AND ")}
    ORDER BY p.name ASC
    LIMIT ?`;
  params.push(filters.limit);

  const [rows] = await db.execute(sql, params);
  return rows;
}

/**
 * Parameterised MySQL verified pricing lookup:
 * ONLY returns rows where quote_allowed = 1, amount_inr IS NOT NULL,
 * and price_valid_until is NULL or >= today (Asia/Kolkata).
 */
async function getVerifiedPricingFromDb(projectId, { todayYmd = getTodayInKolkata() } = {}, db = pool) {
  const id = z.string().trim().min(1).max(64).parse(projectId);

  const [projects] = await db.execute(
    `SELECT project_id, name, may_mention FROM projects WHERE project_id = ? LIMIT 1`,
    [id]
  );
  if (projects.length === 0 || Number(projects[0].may_mention) !== 1) {
    return {
      found: false,
      project_id: id,
      quotable: false,
      reason: "PROJECT_NOT_AVAILABLE",
      prices: [],
    };
  }

  const [rows] = await db.execute(
    `SELECT
       price_id,
       project_id,
       configuration,
       carpet_area_sqft,
       amount_inr,
       amount_max_inr,
       currency,
       price_valid_until,
       booking_amount,
       payment_plan,
       gst,
       stamp_duty
     FROM project_pricing
     WHERE project_id = ?
       AND quote_allowed = 1
       AND amount_inr IS NOT NULL
       AND (price_valid_until IS NULL OR price_valid_until >= ?)
     ORDER BY amount_inr ASC`,
    [id, todayYmd]
  );

  if (rows.length === 0) {
    return {
      found: true,
      project_id: id,
      project_name: projects[0].name,
      quotable: false,
      reason: "NO_VERIFIED_OFFICIAL_PRICING",
      requires_handoff: true,
      prices: [],
    };
  }

  return {
    found: true,
    project_id: id,
    project_name: projects[0].name,
    quotable: true,
    reason: "VERIFIED_OFFICIAL",
    requires_handoff: false,
    prices: rows,
  };
}

function getProjectDetails(projectId, options = {}) {
  return kb.getProjectDetails(projectId, options);
}

function getProjectConfigurations(projectId, options = {}) {
  const details = kb.getProjectDetails(projectId, options);
  if (!details) return null;
  return {
    project_id: details.project_id,
    name: details.name,
    configurations: details.configurations,
  };
}

function getProjectAmenities(projectId, options = {}) {
  const details = kb.getProjectDetails(projectId, options);
  if (!details) return null;
  return {
    project_id: details.project_id,
    name: details.name,
    amenities: details.amenities,
  };
}

function getProjectLocation(projectId, options = {}) {
  const details = kb.getProjectDetails(projectId, options);
  if (!details) return null;
  return {
    project_id: details.project_id,
    name: details.name,
    location: details.location,
  };
}

function getVerifiedPricing(projectId, options = {}) {
  return kb.getVerifiedPricing(projectId, options);
}

function checkInventory(projectId) {
  return kb.checkInventory(projectId);
}

function getProjectAvailability(projectId) {
  const details = kb.getProjectDetails(projectId);
  if (!details) {
    return {
      found: false,
      project_id: projectId,
      availability: "UNKNOWN",
      requires_handoff: true,
    };
  }
  const inventory = kb.checkInventory(projectId);
  return {
    found: true,
    project_id: details.project_id,
    name: details.name,
    published_status: details.published_status,
    availability: inventory.status,
    availableUnits: inventory.availableUnits,
    requires_handoff: inventory.requires_handoff,
    message: inventory.message,
  };
}

module.exports = {
  searchProjects,
  recommendProjectsFromDb,
  getVerifiedPricingFromDb,
  getProjectDetails,
  getProjectConfigurations,
  getProjectAmenities,
  getProjectLocation,
  getVerifiedPricing,
  checkInventory,
  getProjectAvailability,
};
