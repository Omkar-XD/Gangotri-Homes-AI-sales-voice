"use strict";

const crypto = require("crypto");
const express = require("express");
const { z } = require("zod");
const { requireSarvamToolAuth } = require("../middleware/sarvamAuth");
const { createRateLimiter } = require("../middleware/rateLimit");
const { validateRequest } = require("../middleware/validate");
const defaultProjectService = require("../services/project.service");
const defaultLeadService = require("../services/lead.service");
const defaultCallbackService = require("../services/callback.service");
const defaultSiteVisitService = require("../services/siteVisit.service");
const defaultAuditService = require("../services/audit.service");
const pool = require("../config/database");

// Projects requiring explicit status confirmation before proactive recommendation
const STATUS_CONFIRMATION_PROJECT_IDS = new Set(["GH-MANISHAPARK", "GH-PUSHPALATA"]);
// Projects never proactively recommended due to open critical conflicts
const HELD_FROM_RECOMMENDATION_IDS = new Set(["GH-GANESHDEEP", "GH-SIDDHARTH"]);

function containsRestrictedPii(text) {
  if (!text || typeof text !== "string") return false;
  // Aadhaar (12 digits with optional spaces/dashes), PAN, card numbers (13-19 digits), OTP/CVV/bank keywords with digits
  if (/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(text)) return true;
  if (/\b[A-Z]{5}\d{4}[A-Z]\b/.test(text)) return true;
  if (/\b(?:aadhaar|aadhar|pan\s*card|otp|cvv|card\s*number|bank\s*account|ifsc|netbanking)\b/i.test(text)) {
    return true;
  }
  return false;
}

function rejectRestrictedPiiFields(fields) {
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === "string" && containsRestrictedPii(value)) {
      const err = new Error(`Sensitive personal/financial data (Aadhaar/PAN/OTP/card/bank) is not allowed in '${key}'.`);
      err.statusCode = 400;
      err.code = "RESTRICTED_PII_DETECTED";
      throw err;
    }
  }
}

function createSarvamToolsRouter(deps = {}) {
  const router = express.Router();
  const projectService = deps.projectService || defaultProjectService;
  const leadService = deps.leadService || defaultLeadService;
  const callbackService = deps.callbackService || defaultCallbackService;
  const siteVisitService = deps.siteVisitService || defaultSiteVisitService;
  const auditService = deps.auditService || defaultAuditService;
  const db = deps.db || pool;
  const readLimiter =
    deps.rateLimiter ||
    deps.readLimiter ||
    createRateLimiter({
      max: Number(process.env.SARVAM_TOOL_READ_RATE_LIMIT_MAX || process.env.SARVAM_TOOL_RATE_LIMIT_MAX || 120),
      keyGenerator: (req) => `read:${req.ip || req.socket?.remoteAddress || "global"}`,
    });
  const leadLimiter =
    deps.rateLimiter ||
    deps.leadLimiter ||
    createRateLimiter({
      max: Number(process.env.SARVAM_TOOL_WRITE_RATE_LIMIT_MAX || 30),
      keyGenerator: (req) => `write:leads:${req.ip || req.socket?.remoteAddress || "global"}`,
    });
  const callbackLimiter =
    deps.rateLimiter ||
    deps.callbackLimiter ||
    createRateLimiter({
      max: Number(process.env.SARVAM_TOOL_WRITE_RATE_LIMIT_MAX || 30),
      keyGenerator: (req) => `write:callbacks:${req.ip || req.socket?.remoteAddress || "global"}`,
    });
  const visitLimiter =
    deps.rateLimiter ||
    deps.visitLimiter ||
    createRateLimiter({
      max: Number(process.env.SARVAM_TOOL_WRITE_RATE_LIMIT_MAX || 30),
      keyGenerator: (req) => `write:site-visits:${req.ip || req.socket?.remoteAddress || "global"}`,
    });

  // Protect ALL Sarvam Managed Agent tool endpoints with Bearer auth
  router.use(requireSarvamToolAuth);

  // ===========================================================================
  // Tool A — Search approved projects
  // GET /api/sarvam/tools/projects?locality=&config=&category=
  // ===========================================================================
  router.get(
    "/projects",
    readLimiter,
    validateRequest({
      query: z.object({
        query: z.string().trim().max(120).optional(),
        locality: z.string().trim().max(100).optional(),
        config: z.string().trim().max(64).optional(),
        bhk: z.string().trim().max(64).optional(),
        category: z.enum(["residential", "commercial", "countryside"]).optional(),
        intent: z.enum(["recommend", "list_all"]).default("recommend"),
      }),
    }),
    async (req, res, next) => {
      try {
        const q = req.validatedQuery;
        const rawProjects = projectService.searchProjects({
          query: q.query || "",
          locality: q.locality || "",
          bhk: q.config || q.bhk || "",
          category: q.category || "",
          recommendOnly: true,
          includeAllAdmin: false,
        });

        // Strict business rule: never proactively recommend held or status-pending projects
        const permittedProjects = rawProjects
          .filter(
            (p) =>
              !HELD_FROM_RECOMMENDATION_IDS.has(p.project_id) &&
              !STATUS_CONFIRMATION_PROJECT_IDS.has(p.project_id)
          )
          .map((p) => ({
            project_id: p.project_id,
            name: p.name,
            category: p.category,
            locality: p.locality,
            configurations: p.configurations,
            published_status: p.published_status,
            availability: "UNKNOWN",
            official_pricing_available: false,
          }));

        // Never proactively recommend more than two projects
        const isCompleteList = q.intent === "list_all";
        const projects = isCompleteList ? permittedProjects : permittedProjects.slice(0, 2);

        await auditService.logAuditEvent(
          {
            action: "sarvam_tool_search_projects",
            entityType: "project",
            details: {
              filters: q,
              intent: q.intent,
              totalMatching: permittedProjects.length,
              returnedCount: projects.length,
            },
          },
          db
        );

        return res.json({
          success: true,
          intent: q.intent,
          response_mode: isCompleteList ? "complete_list" : "recommendation",
          total_matching: permittedProjects.length,
          count: projects.length,
          projects,
          note:
            projects.length > 0
              ? isCompleteList
                ? "Complete list of currently approved projects permitted for discussion. Official pricing and live unit availability must be confirmed by the sales team."
                : "Top recommended projects (capped at 2). Official pricing and live unit availability must be confirmed by the sales team."
              : "No approved projects matched those filters. Offer a callback from the sales team.",
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  // ===========================================================================
  // Tool B — Get verified project details
  // GET /api/sarvam/tools/projects/:projectId
  // ===========================================================================
  router.get(
    "/projects/:projectId",
    readLimiter,
    validateRequest({
      params: z.object({
        projectId: z.string().trim().min(1).max(64),
      }),
    }),
    async (req, res, next) => {
      try {
        const rawProjectId = req.validatedParams.projectId;
        const details = projectService.getProjectDetails(rawProjectId, { includeAllAdmin: false });
        if (!details) {
          return res.status(404).json({
            success: false,
            code: "PROJECT_NOT_FOUND",
            message: "This project is not available in the approved catalogue.",
          });
        }

        const canonicalId = details.project_id;
        const pricing = projectService.getVerifiedPricing(canonicalId, { includeUnverifiedAdmin: false });
        const inventory = projectService.checkInventory(canonicalId);
        const statusConfirmationRequired = STATUS_CONFIRMATION_PROJECT_IDS.has(canonicalId);
        const heldFromProactiveRecommendation = HELD_FROM_RECOMMENDATION_IDS.has(canonicalId);

        const safeResponse = {
          project_id: details.project_id,
          name: details.name,
          category: details.category,
          published_status: details.published_status,
          may_recommend_proactively:
            Boolean(details.may_recommend) && !statusConfirmationRequired && !heldFromProactiveRecommendation,
          status_confirmation_required: statusConfirmationRequired,
          configurations: details.configurations.map((c) => ({
            label: c.label,
            carpet_area_min_sqft: c.carpet_area_min_sqft,
            carpet_area_max_sqft: c.carpet_area_max_sqft,
            area_note: c.area_note,
          })),
          location: details.location
            ? {
                locality: details.location.locality,
                city: details.location.city,
                pin_code: details.location.pin_code,
                full_address: details.location.full_address,
              }
            : null,
          rera: details.legal
            ? {
                published_rera_numbers: details.legal.rera_numbers,
                maharera_verified: Boolean(details.legal.maharera_verified),
                possession_date: details.legal.maharera_verified
                  ? details.legal.registered_completion_date
                  : null,
              }
            : null,
          amenities: details.amenities.slice(0, 15).map((a) => a.amenity),
          pricing: pricing.quotable
            ? { quotable: true, prices: pricing.prices }
            : {
                quotable: false,
                message: "Official approved pricing is not available. Offer a sales callback.",
              },
          inventory: {
            status: inventory.status,
            available_units: inventory.availableUnits,
            message: "Live unit inventory must be confirmed by the sales team.",
          },
        };

        await auditService.logAuditEvent(
          {
            action: "sarvam_tool_get_project_details",
            entityType: "project",
            entityId: canonicalId,
            details: { quotable: pricing.quotable, statusConfirmationRequired, requestedKey: rawProjectId },
          },
          db
        );

        return res.json({ success: true, project: safeResponse });
      } catch (err) {
        return next(err);
      }
    }
  );

  // ===========================================================================
  // Tool C — Create or update sales lead (requires explicit consent)
  // POST /api/sarvam/tools/leads
  // ===========================================================================
  router.post(
    "/leads",
    leadLimiter,
    validateRequest({
      body: z.object({
        name: z.string().trim().min(1).max(150).optional(),
        phone: z.string().trim().min(10).max(20),
        property_category: z.enum(["residential", "commercial", "countryside"]).optional(),
        preferred_locality: z.string().trim().max(160).optional(),
        preferred_project_id: z.string().trim().max(64).optional(),
        preferred_bhk: z.string().trim().max(64).optional(),
        budget_max_inr: z.coerce.number().positive().optional(),
        purchase_timeline: z.string().trim().max(80).optional(),
        possession_need: z.enum(["ready_to_move", "under_construction", "flexible"]).optional(),
        preferred_callback_time: z.string().trim().max(120).optional(),
        preferred_language: z.enum(["en-IN", "hi-IN", "mr-IN"]).default("en-IN"),
        consent_followup: z.boolean(),
        call_reference: z.string().trim().max(100).optional(),
        notes: z.string().trim().max(500).optional(),
      }),
    }),
    async (req, res, next) => {
      try {
        const body = req.body;
        if (body.consent_followup !== true) {
          return res.status(400).json({
            success: false,
            code: "CONSENT_REQUIRED",
            message: "Explicit customer consent for sales follow-up is required before saving a lead.",
          });
        }

        rejectRestrictedPiiFields({
          name: body.name,
          notes: body.notes,
          preferred_locality: body.preferred_locality,
        });

        const phone = leadService.normalizeIndianPhone(body.phone);
        if (!phone) {
          return res.status(400).json({
            success: false,
            code: "INVALID_PHONE",
            message: "A valid Indian mobile number is required.",
          });
        }

        // Validate referenced project if provided (reject portal-only IDs, normalize to canonical ID)
        let canonicalProjectId = undefined;
        if (body.preferred_project_id) {
          const validProj = projectService.getProjectDetails(body.preferred_project_id, {
            includeAllAdmin: false,
          });
          if (!validProj) {
            return res.status(400).json({
              success: false,
              code: "INVALID_PROJECT_ID",
              message: "The specified project is not in the approved catalogue.",
            });
          }
          canonicalProjectId = validProj.project_id;
        }

        // Family-safe dedup lookup / create
        const found = await leadService.findOrCreateLeadByPhone(
          {
            phone,
            name: body.name,
            preferred_language: body.preferred_language,
            source_channel: "sarvam_managed_voice",
          },
          db
        );

        if (found.ambiguous) {
          return res.status(409).json({
            success: false,
            code: "AMBIGUOUS_FAMILY_PHONE",
            message: "Multiple enquiries share this phone number. Ask for the customer's full name to match the right record.",
          });
        }

        const existingLead = found.lead;
        if (existingLead.opted_out || existingLead.status === "do_not_call") {
          return res.status(403).json({
            success: false,
            code: "LEAD_OPTED_OUT",
            message: "This customer has opted out of sales follow-up.",
          });
        }

        const patch = {
          name: body.name,
          preferred_language: body.preferred_language,
          property_use: body.property_category,
          preferred_locality: body.preferred_locality,
          preferred_localities: body.preferred_locality ? [body.preferred_locality] : undefined,
          preferred_project_id: canonicalProjectId,
          interested_project_ids: canonicalProjectId ? [canonicalProjectId] : undefined,
          preferred_bhk: body.preferred_bhk,
          preferred_configs: body.preferred_bhk ? [body.preferred_bhk] : undefined,
          budget_max_inr: body.budget_max_inr,
          purchase_timeline: body.purchase_timeline,
          possession_need: body.possession_need,
          requirements_notes: body.notes,
          consent_followup: true,
          contact_channel: "voice",
          next_action: body.preferred_callback_time ? "sales_callback" : undefined,
          field_meta: {
            source: "sarvam_managed_voice",
            call_reference: body.call_reference || null,
            preferred_callback_time: body.preferred_callback_time || null,
            updated_at: new Date().toISOString(),
          },
        };

        const updated = await leadService.updateLeadPartial(existingLead.id, patch, db);

        await auditService.logAuditEvent(
          {
            action: found.created ? "sarvam_tool_lead_created" : "sarvam_tool_lead_updated",
            entityType: "lead",
            entityId: existingLead.id,
            details: {
              phone,
              created: found.created,
              callReference: body.call_reference || null,
              updatedFields: updated.updatedFields,
            },
          },
          db
        );

        return res.status(found.created ? 201 : 200).json({
          success: true,
          created: found.created,
          leadId: existingLead.id,
          status: found.created ? "created" : "updated",
          message: found.created
            ? "Your enquiry has been saved for the Gangotree Homes sales team."
            : "Your existing enquiry has been updated with the new details.",
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  // ===========================================================================
  // Tool D — Create callback request (requires explicit consent + idempotency)
  // POST /api/sarvam/tools/callbacks
  // ===========================================================================
  router.post(
    "/callbacks",
    callbackLimiter,
    validateRequest({
      body: z.object({
        idempotency_key: z.string().trim().min(4).max(120).optional(),
        call_reference: z.string().trim().max(100).optional(),
        customer_name: z.string().trim().max(150).optional(),
        phone: z.string().trim().min(10).max(20),
        project_id: z.string().trim().max(64).optional(),
        preferred_language: z.enum(["en-IN", "hi-IN", "mr-IN"]).default("en-IN"),
        reason: z.string().trim().min(3).max(500),
        preferred_callback_time: z.string().trim().max(120).optional(),
        priority: z.enum(["urgent", "high", "normal", "low"]).default("normal"),
        consent_followup: z.boolean(),
      }),
    }),
    async (req, res, next) => {
      try {
        const body = req.body;
        if (body.consent_followup !== true) {
          return res.status(400).json({
            success: false,
            code: "CONSENT_REQUIRED",
            message: "Explicit customer consent is required before creating a callback request.",
          });
        }

        rejectRestrictedPiiFields({
          customer_name: body.customer_name,
          reason: body.reason,
        });

        const phone = leadService.normalizeIndianPhone(body.phone);
        if (!phone) {
          return res.status(400).json({
            success: false,
            code: "INVALID_PHONE",
            message: "A valid Indian mobile number is required.",
          });
        }

        // Block callback creation for opted-out customers
        const ctx = await leadService.getLeadContextForCall({ phone }, db);
        if (ctx.found && (ctx.lead.opted_out || ctx.lead.status === "do_not_call")) {
          return res.status(403).json({
            success: false,
            code: "LEAD_OPTED_OUT",
            message: "This customer has opted out of sales follow-up callbacks.",
          });
        }

        const idemKey =
          body.idempotency_key ||
          `cb:${crypto
            .createHash("sha1")
            .update(`${body.call_reference || "no-call"}|${phone}|${body.reason.toLowerCase()}`)
            .digest("hex")}`;

        const customerName =
          typeof body.customer_name === "string" && body.customer_name.trim()
            ? body.customer_name.trim()
            : null;

        const callback = await callbackService.createCallbackRequest(
          {
            idempotency_key: idemKey,
            lead_id: ctx.found ? ctx.lead.id : null,
            project_id: body.project_id || null,
            customer_name: customerName || (ctx.found ? ctx.lead.name : null),
            phone,
            preferred_language: body.preferred_language,
            reason: body.reason,
            handoff_rule_id: "SARVAM_CALLBACK",
            priority: body.priority,
            preferred_callback_time: body.preferred_callback_time || null,
          },
          db
        );

        await auditService.logAuditEvent(
          {
            action: "sarvam_tool_callback_created",
            entityType: "callback_request",
            entityId: callback.id,
            details: {
              phone,
              idempotentReplay: Boolean(callback.idempotentReplay),
              priority: body.priority,
              callReference: body.call_reference || null,
            },
          },
          db
        );

        return res.status(callback.idempotentReplay ? 200 : 201).json({
          success: true,
          callbackId: callback.id,
          status: callback.status || "pending",
          idempotentReplay: Boolean(callback.idempotentReplay),
          message:
            "Your callback request has been recorded. A Gangotree Homes sales representative will reach out as soon as available. Specific callback timing is not confirmed yet.",
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  // ===========================================================================
  // Tool E — Check genuinely available site-visit slots
  // GET /api/sarvam/tools/site-visits/slots?date=YYYY-MM-DD&projectId=
  // ===========================================================================
  router.get(
    "/site-visits/slots",
    readLimiter,
    validateRequest({
      query: z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        projectId: z.string().trim().max(64).optional(),
        salesRepId: z.coerce.number().int().positive().optional(),
      }),
    }),
    async (req, res, next) => {
      try {
        const result = await siteVisitService.getAvailableVisitSlots(req.validatedQuery, db);
        return res.json({
          success: true,
          ...result,
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  // ===========================================================================
  // Tool F — Book a confirmed site visit (transactional + locked)
  // POST /api/sarvam/tools/site-visits
  // ===========================================================================
  router.post(
    "/site-visits",
    visitLimiter,
    validateRequest({
      body: z.object({
        phone: z.string().trim().min(10).max(20),
        customer_name: z.string().trim().min(1).max(150).optional(),
        project_id: z.string().trim().min(1).max(64),
        sales_rep_id: z.coerce.number().int().positive(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/),
        consent_followup: z.boolean(),
        customer_confirmed_slot: z.boolean(),
        idempotency_key: z.string().trim().min(4).max(120).optional(),
        call_reference: z.string().trim().max(100).optional(),
        notes: z.string().trim().max(500).optional(),
      }),
    }),
    async (req, res, next) => {
      try {
        const body = req.body;
        if (body.consent_followup !== true) {
          return res.status(400).json({
            success: false,
            code: "CONSENT_REQUIRED",
            message: "Customer consent is required before booking a site visit.",
          });
        }
        if (body.customer_confirmed_slot !== true) {
          return res.status(400).json({
            success: false,
            code: "SLOT_CONFIRMATION_REQUIRED",
            message: "The customer must explicitly confirm the selected date and time slot before booking.",
          });
        }

        rejectRestrictedPiiFields({
          customer_name: body.customer_name,
          notes: body.notes,
        });

        const project = projectService.getProjectDetails(body.project_id, { includeAllAdmin: false });
        if (!project) {
          return res.status(404).json({
            success: false,
            code: "PROJECT_NOT_FOUND",
            message: "Project is not available for site-visit booking.",
          });
        }

        const phone = leadService.normalizeIndianPhone(body.phone);
        if (!phone) {
          return res.status(400).json({
            success: false,
            code: "INVALID_PHONE",
            message: "A valid Indian mobile number is required.",
          });
        }

        const leadLookup = await leadService.findOrCreateLeadByPhone(
          {
            phone,
            name: body.customer_name,
            source_channel: "sarvam_managed_voice",
          },
          db
        );
        if (leadLookup.ambiguous) {
          return res.status(409).json({
            success: false,
            code: "AMBIGUOUS_FAMILY_PHONE",
            message: "Multiple leads share this phone number. Ask for the customer's full name first.",
          });
        }
        if (leadLookup.lead.opted_out || leadLookup.lead.status === "do_not_call") {
          return res.status(403).json({
            success: false,
            code: "LEAD_OPTED_OUT",
            message: "This customer has opted out of sales follow-up.",
          });
        }

        const idemKey =
          body.idempotency_key ||
          `sv:${crypto
            .createHash("sha1")
            .update(`${body.call_reference || "no-call"}|${phone}|${body.project_id}|${body.date}|${body.start_time}`)
            .digest("hex")}`;

        const result = await siteVisitService.createSiteVisit(
          {
            leadId: leadLookup.lead.id,
            projectId: project.project_id,
            salesRepId: body.sales_rep_id,
            date: body.date,
            startTime: body.start_time,
            bookingSource: "sarvam_managed_voice",
            contactPhone: phone,
            notes: body.notes || null,
            idempotencyKey: idemKey,
            checkSchedule: true,
          },
          db
        );

        await auditService.logAuditEvent(
          {
            action: "sarvam_tool_site_visit_booked",
            entityType: "site_visit",
            entityId: result.siteVisit.id,
            details: {
              phone,
              visitCode: result.siteVisit.visit_code,
              projectId: body.project_id,
              idempotentReplay: Boolean(result.idempotentReplay),
            },
          },
          db
        );

        return res.status(result.idempotentReplay ? 200 : 201).json({
          success: true,
          idempotentReplay: Boolean(result.idempotentReplay),
          bookingReference: result.siteVisit.visit_code,
          status: result.siteVisit.status,
          projectId: result.siteVisit.project_id,
          startAt: result.siteVisit.start_at,
          endAt: result.siteVisit.end_at,
          message: `Site visit confirmed with reference ${result.siteVisit.visit_code}.`,
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}

const defaultRouter = createSarvamToolsRouter();
defaultRouter.createSarvamToolsRouter = createSarvamToolsRouter;
module.exports = defaultRouter;
