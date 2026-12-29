"use strict";

const express = require("express");
const { z } = require("zod");
const leadService = require("../services/lead.service");
const { validateRequest } = require("../middleware/validate");
const { requireAdminAuth } = require("../middleware/auth");

const router = express.Router();

const createLeadSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  phone: z.string().trim().min(10).max(20),
  email: z.string().email().max(180).optional(),
  preferred_language: z.enum(["en-IN", "hi-IN", "mr-IN"]).default("en-IN"),
  preferred_project_id: z.string().max(64).optional(),
  preferred_locality: z.string().max(160).optional(),
  preferred_bhk: z.string().max(64).optional(),
  budget_min_inr: z.number().nonnegative().optional(),
  budget_max_inr: z.number().nonnegative().optional(),
  purchase_purpose: z.string().max(80).optional(),
  purchase_timeline: z.string().max(80).optional(),
  funding_preference: z.string().max(80).optional(),
  decision_readiness: z.enum(["all_decision_makers", "primary_decider", "must_consult", "unknown"]).optional(),
  visit_interest: z.enum(["slot_requested", "wants_to_visit", "maybe_later", "none"]).optional(),
  preferred_visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  requirements_notes: z.string().max(1000).optional(),
  consent_recording: z.boolean().optional(),
  consent_followup: z.boolean().optional(),
  source_channel: z.string().max(40).optional(),
});

// Stateless lead qualification preview (no DB write required)
router.post("/qualify", validateRequest({ body: createLeadSchema.partial() }), (req, res) => {
  const scoring = leadService.scoreLead(req.body);
  return res.json({ success: true, ...scoring });
});

router.post("/", validateRequest({ body: createLeadSchema }), async (req, res, next) => {
  try {
    const result = await leadService.createOrUpdateLead(req.body);
    return res.status(result.created ? 201 : 200).json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

router.get(
  "/",
  requireAdminAuth,
  validateRequest({
    query: z.object({
      category: z.enum(["hot", "warm", "cold", "unqualified"]).optional(),
      status: z.string().max(40).optional(),
      limit: z.coerce.number().int().min(1).max(200).optional(),
      offset: z.coerce.number().int().min(0).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const leads = await leadService.listLeads(req.validatedQuery);
      return res.json({ success: true, count: leads.length, leads });
    } catch (err) {
      return next(err);
    }
  }
);

router.get("/:id", requireAdminAuth, async (req, res, next) => {
  try {
    const lead = await leadService.getLeadById(req.params.id);
    if (!lead) {
      return res.status(404).json({ success: false, code: "LEAD_NOT_FOUND", message: "Lead not found" });
    }
    return res.json({ success: true, lead });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
