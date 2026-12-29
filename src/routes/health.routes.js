"use strict";

const express = require("express");
const pool = require("../config/database");
const { getCompanyConfig } = require("../config/company");

const router = express.Router();

router.get("/health", async (req, res) => {
  const company = getCompanyConfig();
  try {
    const [rows] = await pool.query("SELECT 1 AS databaseConnected");
    const dbConnected = rows[0]?.databaseConnected === 1;

    return res.status(dbConnected ? 200 : 503).json({
      success: dbConnected,
      service: company.projectName,
      company: company.companyName,
      server: "running",
      database: dbConnected ? "connected" : "disconnected",
      databaseName: process.env.DB_NAME || null,
      timezone: company.timezone,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Health check error:", error.message);

    return res.status(503).json({
      success: false,
      service: company.projectName,
      company: company.companyName,
      server: "running",
      database: "disconnected",
      timezone: company.timezone,
      timestamp: new Date().toISOString(),
    });
  }
});

module.exports = router;
