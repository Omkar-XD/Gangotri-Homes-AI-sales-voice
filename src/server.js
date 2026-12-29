require("dotenv").config();

const express = require("express");
const cors = require("cors");
const http = require("http");

const { validateEnv, parseCorsOrigins } = require("./config/env");
const { getCompanyConfig } = require("./config/company");
const healthRoutes = require("./routes/health.routes");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");

// Gangotree Homes Real Estate Business APIs (Phase 4)
const projectsRoutes = require("./routes/projects.routes");
const leadsRoutes = require("./routes/leads.routes");
const siteVisitsRoutes = require("./routes/siteVisits.routes");
const callbacksRoutes = require("./routes/callbacks.routes");
const knowledgeRoutes = require("./routes/knowledge.routes");
const dashboardRoutes = require("./routes/dashboard.routes");
const sarvamToolsRoutes = require("./routes/sarvamTools.routes");

// Legacy Appointfy routes kept mounted temporarily until Phase 6/8 cleanup
const doctorsRoutes = require("./routes/doctors.routes");
const availabilityRoutes = require("./routes/availability.routes");
const patientsRoutes = require("./routes/patients.routes");
const appointmentsRoutes = require("./routes/appointments.routes");
const notificationsRoutes = require("./routes/notifications.routes");
const voiceRoutes = require("./routes/voice.routes");
const attachPlivoWebSocket = require("./voice/plivoStream");
const { attachSalesVoiceWebSocket } = require("./voice/transport/webTest.adapter");

const envCheck = validateEnv(process.env, { strict: false });
if (!envCheck.ok) {
  console.error("Environment validation errors:", envCheck.errors);
  process.exit(1);
}
for (const warning of envCheck.warnings) {
  console.warn(`[ENV] ${warning}`);
}

const company = getCompanyConfig();
const allowedOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser requests (curl, webhooks, server-to-server)
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const err = new Error("Origin not allowed by CORS");
      err.statusCode = 403;
      err.code = "CORS_FORBIDDEN";
      return callback(err);
    },
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.use("/", healthRoutes);

// Gangotree Homes Business APIs
app.use("/api/projects", projectsRoutes);
app.use("/api/leads", leadsRoutes);
app.use("/api/site-visits", siteVisitsRoutes);
app.use("/api/callbacks", callbacksRoutes);
app.use("/api/knowledge", knowledgeRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/sarvam/tools", sarvamToolsRoutes);

// Legacy routes (scheduled for removal after cutover)
app.use("/api/doctors", doctorsRoutes);
app.use("/api/availability", availabilityRoutes);
app.use("/api/patients", patientsRoutes);
app.use("/api/appointments", appointmentsRoutes);
app.use("/api/notifications", notificationsRoutes);
app.use("/api/voice", voiceRoutes);

app.get("/", (req, res) => {
  res.json({
    success: true,
    service: company.projectName,
    company: company.companyName,
    website: company.websiteUrl,
    message: `${company.projectName} API is running`,
  });
});

app.use(notFoundHandler);
app.use(errorHandler);

const PORT = envCheck.env.PORT || 5000;
const server = http.createServer(app);

// Attach modular Gangotree Homes local/test voice WebSocket at /api/sales/voice/ws
attachSalesVoiceWebSocket(server);

// Attach legacy voice WebSocket transport until Phase 6/8 cutover
attachPlivoWebSocket(server);

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`${company.projectName} API running on port ${PORT}`);
  });
}

module.exports = { app, server };
