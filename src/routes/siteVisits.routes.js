"use strict";

const express = require("express");
const { z } = require("zod");
const siteVisitService = require("../services/siteVisit.service");
const { validateRequest } = require("../middleware/validate");
const { requireAdminAuth } = require("../middleware/auth");

const router = express.Router();

// GET /api/site-visits/slots?date=YYYY-MM-DD&projectId=&salesRepId=
router.get(
  "/slots",
  validateRequest({
    query: z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      projectId: z.string().max(64).optional(),
      salesRepId: z.coerce.number().int().positive().optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const result = await siteVisitService.getAvailableVisitSlots(req.validatedQuery);
      return res.json({ success: true, ...result });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  "/",
  validateRequest({
    body: z.object({
      leadId: z.number().int().positive(),
      projectId: z.string().min(1).max(64),
      salesRepId: z.number().int().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/),
      durationMinutes: z.number().int().min(15).max(240).optional(),
      bookingSource: z.string().max(40).optional(),
      contactPhone: z.string().max(20).optional(),
      notes: z.string().max(1000).optional(),
      idempotencyKey: z.string().min(4).max(120).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const result = await siteVisitService.createSiteVisit(req.body);
      return res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        ...result,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  "/:id/cancel",
  validateRequest({
    body: z.object({
      expectedLeadId: z.number().int().positive().optional(),
      reason: z.string().max(500).optional(),
      source: z.string().max(40).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const visit = await siteVisitService.cancelSiteVisit({
        siteVisitId: req.params.id,
        expectedLeadId: req.body.expectedLeadId ?? null,
        reason: req.body.reason || null,
        source: req.body.source || "api",
      });
      return res.json({ success: true, siteVisit: visit });
    } catch (err) {
      return next(err);
    }
  }
);

router.get(
  "/",
  requireAdminAuth,
  validateRequest({
    query: z.object({
      projectId: z.string().max(64).optional(),
      salesRepId: z.coerce.number().int().positive().optional(),
      leadId: z.coerce.number().int().positive().optional(),
      status: z.string().max(40).optional(),
      limit: z.coerce.number().int().min(1).max(200).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const siteVisits = await siteVisitService.listSiteVisits(req.validatedQuery);
      return res.json({ success: true, count: siteVisits.length, siteVisits });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
