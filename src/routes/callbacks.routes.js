"use strict";

const express = require("express");
const { z } = require("zod");
const callbackService = require("../services/callback.service");
const { validateRequest } = require("../middleware/validate");
const { requireAdminAuth } = require("../middleware/auth");

const router = express.Router();

router.post(
  "/",
  validateRequest({
    body: z.object({
      idempotencyKey: z.string().min(4).max(120).optional(),
      idempotency_key: z.string().min(4).max(120).optional(),
      lead_id: z.number().int().positive().optional(),
      call_id: z.number().int().positive().optional(),
      project_id: z.string().max(64).optional(),
      customer_name: z.string().max(150).optional(),
      phone: z.string().min(10).max(20),
      preferred_language: z.enum(["en-IN", "hi-IN", "mr-IN"]).default("en-IN"),
      reason: z.string().min(3).max(1000),
      handoff_rule_id: z.string().max(40).optional(),
      priority: z.enum(["urgent", "high", "normal", "low"]).default("normal"),
      preferred_callback_time: z.string().max(120).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const callback = await callbackService.createCallbackRequest(req.body);
      return res.status(201).json({ success: true, callback });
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
      status: z.enum(["pending", "in_progress", "completed", "cancelled"]).optional(),
      priority: z.enum(["urgent", "high", "normal", "low"]).optional(),
      limit: z.coerce.number().int().min(1).max(200).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const callbacks = await callbackService.listCallbackRequests(req.validatedQuery);
      return res.json({ success: true, count: callbacks.length, callbacks });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
