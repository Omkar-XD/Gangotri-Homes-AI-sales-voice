"use strict";

const express = require("express");
const { loadKnowledgeBundle, searchFaqs } = require("../services/knowledgeLoader.service");
const { requireAdminAuth } = require("../middleware/auth");

const router = express.Router();

router.get("/faqs", (req, res) => {
  const faqs = searchFaqs({
    query: req.query.q || "",
    projectId: req.query.projectId ? String(req.query.projectId) : null,
    answerableOnly: true,
  });
  return res.json({ success: true, count: faqs.length, faqs });
});

router.get("/company", (req, res) => {
  const bundle = loadKnowledgeBundle();
  // Filter out null/empty and non-VERIFIED_OFFICIAL facts for public callers
  const verifiedFacts = bundle.companyFacts.filter(
    (f) =>
      f.provenance?.verification_status === "VERIFIED_OFFICIAL" &&
      f.value !== null &&
      f.value !== undefined &&
      String(f.value).trim() !== ""
  );
  return res.json({
    success: true,
    count: verifiedFacts.length,
    facts: verifiedFacts,
  });
});

router.get("/missing-info", requireAdminAuth, (req, res) => {
  const bundle = loadKnowledgeBundle();
  return res.json({
    success: true,
    count: bundle.missingInfo.length,
    items: bundle.missingInfo,
  });
});

router.get("/sales-config", requireAdminAuth, (req, res) => {
  const bundle = loadKnowledgeBundle();
  return res.json({
    success: true,
    salesConfig: bundle.salesConfig,
  });
});

module.exports = router;
