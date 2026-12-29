"use strict";

const express = require("express");
const { z } = require("zod");
const projectService = require("../services/project.service");
const { validateRequest } = require("../middleware/validate");
const { requireAdminAuth } = require("../middleware/auth");

const router = express.Router();

// Public policy-enforced project search (never exposes portal-only projects)
router.get(
  "/",
  validateRequest({
    query: z.object({
      q: z.string().max(120).optional(),
      category: z.string().max(40).optional(),
      locality: z.string().max(100).optional(),
      bhk: z.string().max(40).optional(),
      recommendOnly: z.enum(["true", "false"]).optional(),
    }),
  }),
  (req, res) => {
    const q = req.validatedQuery;
    const projects = projectService.searchProjects({
      query: q.q || "",
      category: q.category || "",
      locality: q.locality || "",
      bhk: q.bhk || "",
      recommendOnly: q.recommendOnly === "true",
      includeAllAdmin: false,
    });
    return res.json({ success: true, count: projects.length, projects });
  }
);

// Admin catalog view (includes portal-only, hold reasons, conflicts)
router.get("/admin/all", requireAdminAuth, (req, res) => {
  const projects = projectService.searchProjects({ includeAllAdmin: true });
  return res.json({ success: true, count: projects.length, projects });
});

router.get("/:projectId", (req, res) => {
  const project = projectService.getProjectDetails(req.params.projectId);
  if (!project) {
    return res.status(404).json({
      success: false,
      code: "PROJECT_NOT_FOUND",
      message: "Project not found in official catalogue",
    });
  }
  return res.json({ success: true, project });
});

router.get("/:projectId/configurations", (req, res) => {
  const data = projectService.getProjectConfigurations(req.params.projectId);
  if (!data) {
    return res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND", message: "Project not found" });
  }
  return res.json({ success: true, ...data });
});

router.get("/:projectId/amenities", (req, res) => {
  const data = projectService.getProjectAmenities(req.params.projectId);
  if (!data) {
    return res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND", message: "Project not found" });
  }
  return res.json({ success: true, ...data });
});

router.get("/:projectId/location", (req, res) => {
  const data = projectService.getProjectLocation(req.params.projectId);
  if (!data) {
    return res.status(404).json({ success: false, code: "PROJECT_NOT_FOUND", message: "Project not found" });
  }
  return res.json({ success: true, ...data });
});

router.get("/:projectId/pricing", (req, res) => {
  const pricing = projectService.getVerifiedPricing(req.params.projectId);
  return res.json({ success: true, ...pricing });
});

router.get("/:projectId/inventory", (req, res) => {
  const inventory = projectService.checkInventory(req.params.projectId);
  return res.json({ success: true, ...inventory });
});

router.get("/:projectId/availability", (req, res) => {
  const availability = projectService.getProjectAvailability(req.params.projectId);
  return res.json({ success: true, ...availability });
});

module.exports = router;
