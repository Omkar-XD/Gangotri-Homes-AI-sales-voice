"use strict";

const { z } = require("zod");
const projectService = require("../services/project.service");
const leadService = require("../services/lead.service");
const siteVisitService = require("../services/siteVisit.service");
const callbackService = require("../services/callback.service");

const TOOL_SCHEMAS = Object.freeze({
  searchProjects: z.object({
    query: z.string().max(120).optional(),
    category: z.enum(["residential", "commercial", "countryside"]).optional(),
    locality: z.string().max(100).optional(),
    bhk: z.string().max(40).optional(),
    recommendOnly: z.boolean().optional(),
  }),
  getProjectDetails: z.object({
    projectId: z.string().min(1).max(64),
  }),
  getProjectConfigurations: z.object({
    projectId: z.string().min(1).max(64),
  }),
  getProjectAmenities: z.object({
    projectId: z.string().min(1).max(64),
  }),
  getProjectLocation: z.object({
    projectId: z.string().min(1).max(64),
  }),
  getVerifiedPricing: z.object({
    projectId: z.string().min(1).max(64),
  }),
  checkInventory: z.object({
    projectId: z.string().min(1).max(64),
  }),
  getProjectAvailability: z.object({
    projectId: z.string().min(1).max(64),
  }),
  createLead: z.object({
    name: z.string().trim().min(1).max(150).optional(),
    phone: z.string().min(10).max(20),
    preferred_language: z.enum(["en-IN", "hi-IN", "mr-IN"]).optional(),
    preferred_project_id: z.string().max(64).optional(),
    preferred_locality: z.string().max(160).optional(),
    preferred_bhk: z.string().max(64).optional(),
    budget_max_inr: z.number().nonnegative().optional(),
    purchase_purpose: z.string().max(80).optional(),
    purchase_timeline: z.string().max(80).optional(),
    funding_preference: z.string().max(80).optional(),
    preferred_visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    requirements_notes: z.string().max(500).optional(),
  }),
  updateLead: z.object({
    phone: z.string().min(10).max(20),
    name: z.string().trim().min(1).max(150).optional(),
    preferred_project_id: z.string().max(64).optional(),
    preferred_locality: z.string().max(160).optional(),
    preferred_bhk: z.string().max(64).optional(),
    budget_max_inr: z.number().nonnegative().optional(),
    purchase_purpose: z.string().max(80).optional(),
    purchase_timeline: z.string().max(80).optional(),
    preferred_visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    requirements_notes: z.string().max(500).optional(),
  }),
  getLeadDetails: z.object({
    leadId: z.number().int().positive(),
  }),
  qualifyLead: z.object({
    preferred_project_id: z.string().max(64).optional(),
    preferred_locality: z.string().max(160).optional(),
    preferred_bhk: z.string().max(64).optional(),
    budget_max_inr: z.number().nonnegative().optional(),
    purchase_purpose: z.string().max(80).optional(),
    purchase_timeline: z.string().max(80).optional(),
    decision_readiness: z.enum(["all_decision_makers", "primary_decider", "must_consult", "unknown"]).optional(),
    visit_interest: z.enum(["slot_requested", "wants_to_visit", "maybe_later", "none"]).optional(),
    preferred_visit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    opt_out: z.boolean().optional(),
  }),
  createSiteVisit: z.object({
    leadId: z.number().int().positive(),
    projectId: z.string().min(1).max(64),
    salesRepId: z.number().int().positive(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/),
    notes: z.string().max(500).optional(),
    idempotencyKey: z.string().min(4).max(120).optional(),
  }),
  cancelSiteVisit: z.object({
    siteVisitId: z.number().int().positive(),
    reason: z.string().max(500).optional(),
  }),
  escalateToSales: z.object({
    phone: z.string().min(10).max(20),
    customer_name: z.string().max(150).optional(),
    project_id: z.string().max(64).optional(),
    reason: z.string().min(3).max(500),
    priority: z.enum(["urgent", "high", "normal", "low"]).default("high"),
  }),
  createCallbackRequest: z.object({
    phone: z.string().min(10).max(20),
    customer_name: z.string().max(150).optional(),
    project_id: z.string().max(64).optional(),
    preferred_language: z.enum(["en-IN", "hi-IN", "mr-IN"]).optional(),
    reason: z.string().min(3).max(500),
    preferred_callback_time: z.string().max(120).optional(),
    priority: z.enum(["urgent", "high", "normal", "low"]).default("normal"),
  }),
});

const SALES_TOOL_DEFINITIONS = Object.freeze([
  {
    type: "function",
    function: {
      name: "searchProjects",
      description: "Search official Gangotree Homes projects by locality, BHK, category, or name. Only returns policy-approved projects.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          category: { type: "string", enum: ["residential", "commercial", "countryside"] },
          locality: { type: "string" },
          bhk: { type: "string" },
          recommendOnly: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getProjectDetails",
      description: "Get full policy-approved details for a Gangotree Homes project by projectId.",
      parameters: {
        type: "object",
        properties: { projectId: { type: "string" } },
        required: ["projectId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getProjectConfigurations",
      description: "Get BHK/unit configurations and published carpet area notes for a project.",
      parameters: {
        type: "object",
        properties: { projectId: { type: "string" } },
        required: ["projectId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getProjectAmenities",
      description: "Get published amenities for a project.",
      parameters: {
        type: "object",
        properties: { projectId: { type: "string" } },
        required: ["projectId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getProjectLocation",
      description: "Get published address, locality, pin code, and nearby landmarks for a project.",
      parameters: {
        type: "object",
        properties: { projectId: { type: "string" } },
        required: ["projectId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getVerifiedPricing",
      description: "Fetch ONLY officially approved, unexpired pricing. Never returns unverified portal prices.",
      parameters: {
        type: "object",
        properties: { projectId: { type: "string" } },
        required: ["projectId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "checkInventory",
      description: "Check live unit-level inventory status. Returns UNKNOWN if live stock is not connected.",
      parameters: {
        type: "object",
        properties: { projectId: { type: "string" } },
        required: ["projectId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getProjectAvailability",
      description: "Check published status and live availability summary for a project.",
      parameters: {
        type: "object",
        properties: { projectId: { type: "string" } },
        required: ["projectId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "createLead",
      description: "Create or update a customer lead with verified phone number and stated requirements.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          phone: { type: "string" },
          preferred_language: { type: "string", enum: ["en-IN", "hi-IN", "mr-IN"] },
          preferred_project_id: { type: "string" },
          preferred_locality: { type: "string" },
          preferred_bhk: { type: "string" },
          budget_max_inr: { type: "number" },
          purchase_purpose: { type: "string" },
          purchase_timeline: { type: "string" },
          preferred_visit_date: { type: "string" },
          requirements_notes: { type: "string" },
        },
        required: ["phone"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "updateLead",
      description: "Update an existing customer lead by phone number.",
      parameters: {
        type: "object",
        properties: {
          phone: { type: "string" },
          name: { type: "string" },
          preferred_project_id: { type: "string" },
          preferred_locality: { type: "string" },
          preferred_bhk: { type: "string" },
          budget_max_inr: { type: "number" },
          purchase_purpose: { type: "string" },
          purchase_timeline: { type: "string" },
          preferred_visit_date: { type: "string" },
          requirements_notes: { type: "string" },
        },
        required: ["phone"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getLeadDetails",
      description: "Retrieve lead details by leadId.",
      parameters: {
        type: "object",
        properties: { leadId: { type: "integer" } },
        required: ["leadId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "qualifyLead",
      description: "Score and categorize a lead using Gangotree's internal priority heuristic.",
      parameters: {
        type: "object",
        properties: {
          preferred_project_id: { type: "string" },
          preferred_locality: { type: "string" },
          preferred_bhk: { type: "string" },
          budget_max_inr: { type: "number" },
          purchase_purpose: { type: "string" },
          purchase_timeline: { type: "string" },
          decision_readiness: { type: "string" },
          visit_interest: { type: "string" },
          preferred_visit_date: { type: "string" },
          opt_out: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "createSiteVisit",
      description: "Book a confirmed site visit. Requires explicit caller confirmation.",
      parameters: {
        type: "object",
        properties: {
          leadId: { type: "integer" },
          projectId: { type: "string" },
          salesRepId: { type: "integer" },
          date: { type: "string" },
          startTime: { type: "string" },
          notes: { type: "string" },
          idempotencyKey: { type: "string" },
        },
        required: ["leadId", "projectId", "salesRepId", "date", "startTime"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cancelSiteVisit",
      description: "Cancel a site visit belonging to the current lead. Requires explicit caller confirmation.",
      parameters: {
        type: "object",
        properties: {
          siteVisitId: { type: "integer" },
          reason: { type: "string" },
        },
        required: ["siteVisitId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "escalateToSales",
      description: "Escalate complex queries (pricing, negotiation, legal, RERA, conflicts) to a human sales representative.",
      parameters: {
        type: "object",
        properties: {
          phone: { type: "string" },
          customer_name: { type: "string" },
          project_id: { type: "string" },
          reason: { type: "string" },
          priority: { type: "string", enum: ["urgent", "high", "normal", "low"] },
        },
        required: ["phone", "reason"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "createCallbackRequest",
      description: "Schedule a callback request from the Gangotree Homes sales team.",
      parameters: {
        type: "object",
        properties: {
          phone: { type: "string" },
          customer_name: { type: "string" },
          project_id: { type: "string" },
          preferred_language: { type: "string", enum: ["en-IN", "hi-IN", "mr-IN"] },
          reason: { type: "string" },
          preferred_callback_time: { type: "string" },
          priority: { type: "string", enum: ["urgent", "high", "normal", "low"] },
        },
        required: ["phone", "reason"],
        additionalProperties: false,
      },
    },
  },
]);

const MUTATION_TOOLS = new Set(["createSiteVisit", "cancelSiteVisit"]);

async function executeSalesTool(toolName, rawArgs, ctx = {}, deps = {}) {
  const schema = TOOL_SCHEMAS[toolName];
  if (!schema) {
    return { ok: false, code: "UNKNOWN_TOOL", message: `Unknown tool: ${toolName}` };
  }

  const parsed = schema.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      code: "INVALID_ARGUMENTS",
      message: "Tool arguments failed validation",
      details: parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    };
  }

  const args = parsed.data;
  const svc = {
    project: deps.projectService || projectService,
    lead: deps.leadService || leadService,
    siteVisit: deps.siteVisitService || siteVisitService,
    callback: deps.callbackService || callbackService,
  };

  // Per-turn idempotency guard for mutations
  const executed = ctx.executedMutations || (ctx.executedMutations = new Map());
  if (MUTATION_TOOLS.has(toolName)) {
    const key = `${toolName}:${JSON.stringify(args)}`;
    if (executed.has(key)) {
      return { ok: false, code: "DUPLICATE_TOOL_CALL", message: "Operation already executed in this turn." };
    }
    if (!ctx.confirmationFullyPlayed || !ctx.explicitCallerYes) {
      return {
        ok: false,
        code: "CONFIRMATION_REQUIRED",
        message: "Cannot execute site-visit booking/cancellation before explicit caller YES confirmation.",
      };
    }
  }

  let result;
  try {
    switch (toolName) {
      case "searchProjects":
        result = {
          ok: true,
          projects: svc.project.searchProjects({
            ...args,
            recommendOnly: args.recommendOnly !== false,
            includeAllAdmin: false,
          }),
        };
        break;
      case "getProjectDetails": {
        const project = svc.project.getProjectDetails(args.projectId, { includeAllAdmin: false });
        result = project ? { ok: true, project } : { ok: false, code: "PROJECT_NOT_FOUND", message: "Project not found." };
        break;
      }
      case "getProjectConfigurations": {
        const data = svc.project.getProjectConfigurations(args.projectId, { includeAllAdmin: false });
        result = data ? { ok: true, ...data } : { ok: false, code: "PROJECT_NOT_FOUND", message: "Project not found." };
        break;
      }
      case "getProjectAmenities": {
        const data = svc.project.getProjectAmenities(args.projectId, { includeAllAdmin: false });
        result = data ? { ok: true, ...data } : { ok: false, code: "PROJECT_NOT_FOUND", message: "Project not found." };
        break;
      }
      case "getProjectLocation": {
        const data = svc.project.getProjectLocation(args.projectId, { includeAllAdmin: false });
        result = data ? { ok: true, ...data } : { ok: false, code: "PROJECT_NOT_FOUND", message: "Project not found." };
        break;
      }
      case "getVerifiedPricing": {
        const pricing = svc.project.getVerifiedPricing(args.projectId, { includeUnverifiedAdmin: false });
        if (pricing.quotable && ctx.trustedFacts) {
          ctx.trustedFacts.allowedPrices = [
            ...(ctx.trustedFacts.allowedPrices || []),
            ...pricing.prices.map((p) => String(p.amount_inr)),
          ];
        }
        result = { ok: true, ...pricing };
        break;
      }
      case "checkInventory":
        result = { ok: true, ...svc.project.checkInventory(args.projectId) };
        break;
      case "getProjectAvailability":
        result = { ok: true, ...svc.project.getProjectAvailability(args.projectId) };
        break;
      case "createLead":
      case "updateLead": {
        const saved = await svc.lead.createOrUpdateLead({
          ...args,
          preferred_language: args.preferred_language || ctx.preferredLanguage || "en-IN",
        });
        result = { ok: true, ...saved };
        break;
      }
      case "getLeadDetails": {
        const lead = await svc.lead.getLeadById(args.leadId);
        result = lead ? { ok: true, lead } : { ok: false, code: "LEAD_NOT_FOUND", message: "Lead not found." };
        break;
      }
      case "qualifyLead":
        result = { ok: true, ...svc.lead.scoreLead(args) };
        break;
      case "createSiteVisit": {
        const booked = await svc.siteVisit.createSiteVisit({
          ...args,
          bookingSource: "voice",
        });
        result = { ok: true, ...booked };
        break;
      }
      case "cancelSiteVisit": {
        const cancelled = await svc.siteVisit.cancelSiteVisit({
          siteVisitId: args.siteVisitId,
          expectedLeadId: ctx.verifiedLeadId ?? null,
          reason: args.reason || null,
          source: "voice",
        });
        result = { ok: true, siteVisit: cancelled };
        break;
      }
      case "escalateToSales":
      case "createCallbackRequest": {
        const cb = await svc.callback.createCallbackRequest({
          ...args,
          lead_id: ctx.verifiedLeadId || null,
          call_id: ctx.callId || null,
          preferred_language: args.preferred_language || ctx.preferredLanguage || "en-IN",
          handoff_rule_id: toolName === "escalateToSales" ? "ESCALATION" : "CALLBACK",
        });
        result = { ok: true, callback: cb };
        break;
      }
      default:
        result = { ok: false, code: "UNKNOWN_TOOL", message: `Unknown tool: ${toolName}` };
    }
  } catch (err) {
    result = {
      ok: false,
      code: err?.code || "TOOL_EXECUTION_ERROR",
      message: err?.message || "Tool execution failed",
    };
  }

  if (MUTATION_TOOLS.has(toolName)) {
    executed.set(`${toolName}:${JSON.stringify(args)}`, result);
  }
  return result;
}

module.exports = {
  TOOL_SCHEMAS,
  SALES_TOOL_DEFINITIONS,
  executeSalesTool,
};
