"use strict";

const express = require("express");
const pool = require("../config/database");
const { loadKnowledgeBundle } = require("../services/knowledgeLoader.service");
const { requireAdminAuth } = require("../middleware/auth");

const router = express.Router();

/**
 * Returns ONLY real aggregates from MySQL and verified knowledge-base metadata.
 * Never fabricates demo analytics.
 */
router.get("/kpis", requireAdminAuth, async (req, res) => {
  const bundle = loadKnowledgeBundle();
  const catalogueStats = {
    totalProjects: bundle.projects.length,
    officialProjects: bundle.projects.filter((p) => p.agent_policy?.may_mention).length,
    recommendableProjects: bundle.projects.filter((p) => p.agent_policy?.may_recommend).length,
    quotablePriceRecords: bundle.pricing.filter((p) => p.quote_allowed === true).length,
    missingInfoItems: bundle.missingInfo.length,
  };

  try {
    const [[leadStats]] = await pool.query(
      `SELECT
         COUNT(*) AS totalLeads,
         SUM(status = 'new') AS newLeads,
         SUM(status = 'qualified') AS qualifiedLeads,
         SUM(lead_category = 'hot') AS hotLeads
       FROM leads`
    );
    const [[callStats]] = await pool.query(`SELECT COUNT(*) AS callsHandled FROM calls`);
    const [[visitStats]] = await pool.query(
      `SELECT
         COUNT(*) AS totalVisits,
         SUM(status IN ('scheduled','confirmed','rescheduled')) AS scheduledVisits,
         SUM(status = 'completed') AS completedVisits
       FROM site_visits`
    );
    const [[callbackStats]] = await pool.query(
      `SELECT SUM(status = 'pending') AS pendingCallbacks FROM callback_requests`
    );

    const totalLeads = Number(leadStats?.totalLeads || 0);
    const totalVisits = Number(visitStats?.totalVisits || 0);

    return res.json({
      success: true,
      dataSource: "mysql",
      kpis: {
        totalLeads,
        newLeads: Number(leadStats?.newLeads || 0),
        qualifiedLeads: Number(leadStats?.qualifiedLeads || 0),
        hotLeads: Number(leadStats?.hotLeads || 0),
        callsHandled: Number(callStats?.callsHandled || 0),
        siteVisitsScheduled: Number(visitStats?.scheduledVisits || 0),
        siteVisitsCompleted: Number(visitStats?.completedVisits || 0),
        siteVisitConversionRate: totalLeads > 0 ? Number(((totalVisits / totalLeads) * 100).toFixed(1)) : 0,
        pendingCallbacks: Number(callbackStats?.pendingCallbacks || 0),
      },
      catalogueStats,
    });
  } catch (err) {
    return res.status(503).json({
      success: false,
      code: "DATABASE_UNAVAILABLE",
      message: "Operational KPIs require an initialized gangotree_ai MySQL database.",
      dataSource: "unavailable",
      catalogueStats,
    });
  }
});

module.exports = router;
