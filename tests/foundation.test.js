"use strict";

const assert = require("assert");
const { z } = require("zod");
const { validateEnv, parseCorsOrigins } = require("../src/config/env");
const {
  VERIFICATION_STATUSES,
  SUPPORTED_SALES_LANGUAGES,
  LEAD_CATEGORIES,
  getCompanyConfig,
} = require("../src/config/company");
const { validateRequest } = require("../src/middleware/validate");
const { requireAdminAuth, redactPhone } = require("../src/middleware/auth");
const { notFoundHandler, errorHandler } = require("../src/middleware/errorHandler");

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function createMockReq({ body = {}, query = {}, params = {}, headers = {}, method = "GET", originalUrl = "/test" } = {}) {
  const normalized = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
  );
  return {
    body,
    query,
    params,
    method,
    originalUrl,
    get(name) {
      return normalized[String(name).toLowerCase()];
    },
  };
}

async function runTests() {
  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`PASS ${passed}: ${name}`);
  };

  await check("Company config enforces Gangotree identity and verification policies", async () => {
    const cfg = getCompanyConfig();
    assert.strictEqual(cfg.projectName, "Gangotree Homes AI Sales Assistant");
    assert.strictEqual(cfg.companyName, "Gangotree Homes");
    assert.strictEqual(cfg.websiteUrl, "https://gangotreehomes.com/");
    assert.strictEqual(cfg.timezone, "Asia/Kolkata");
    assert.deepStrictEqual(SUPPORTED_SALES_LANGUAGES, ["en-IN", "hi-IN", "mr-IN"]);
    assert.deepStrictEqual(LEAD_CATEGORIES, ["hot", "warm", "cold", "unqualified"]);
    assert.strictEqual(VERIFICATION_STATUSES.VERIFIED, "verified");
    assert.strictEqual(VERIFICATION_STATUSES.UNVERIFIED_RESEARCH, "unverified_research");
    assert.strictEqual(cfg.policies.allowUnverifiedPricing, false);
    assert.strictEqual(cfg.policies.allowUnverifiedReraClaim, false);
  });

  await check("validateEnv applies defaults and flags missing DB vars without crashing when non-strict", async () => {
    const result = validateEnv({ PORT: "", DB_PORT: "" }, { strict: false });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.env.PORT, 5000);
    assert.strictEqual(result.env.DB_PORT, 3306);
    assert.ok(result.warnings.some((w) => w.includes("DB_HOST")));
  });

  await check("validateEnv rejects invalid port and throws in strict mode when DB vars missing", async () => {
    const badPort = validateEnv({ PORT: "99999" }, { strict: false });
    assert.strictEqual(badPort.ok, false);
    assert.ok(badPort.errors.some((e) => e.startsWith("PORT:")));

    assert.throws(
      () => validateEnv({}, { strict: true }),
      (err) => err.code === "INVALID_ENV"
    );
  });

  await check("validateEnv warns when DB_NAME points to legacy appointfy database", async () => {
    const res = validateEnv({ DB_HOST: "127.0.0.1", DB_USER: "root", DB_NAME: "appointfy" }, { strict: false });
    assert.ok(res.warnings.some((w) => w.includes("appointfy")));
  });

  await check("parseCorsOrigins parses comma-separated origins with safe local defaults", async () => {
    assert.deepStrictEqual(parseCorsOrigins(""), ["http://localhost:3000", "http://127.0.0.1:3000"]);
    assert.deepStrictEqual(
      parseCorsOrigins("https://a.example.com, https://b.example.com "),
      ["https://a.example.com", "https://b.example.com"]
    );
  });

  await check("validateRequest accepts valid input and rejects invalid input with 400", async () => {
    const mw = validateRequest({
      body: z.object({
        name: z.string().min(2),
        budget: z.number().positive(),
      }),
    });

    let nextCalled = false;
    const okRes = createMockRes();
    mw(createMockReq({ body: { name: "Amit", budget: 5000000 } }), okRes, () => {
      nextCalled = true;
    });
    assert.strictEqual(nextCalled, true);

    const badRes = createMockRes();
    let badNext = false;
    mw(createMockReq({ body: { name: "A", budget: -10 } }), badRes, () => {
      badNext = true;
    });
    assert.strictEqual(badNext, false);
    assert.strictEqual(badRes.statusCode, 400);
    assert.strictEqual(badRes.body.code, "VALIDATION_ERROR");
    assert.strictEqual(badRes.body.details.length, 2);
  });

  await check("requireAdminAuth returns 503 unconfigured, 401 missing/invalid, and passes valid key", async () => {
    const prev = process.env.ADMIN_API_KEY;
    try {
      delete process.env.ADMIN_API_KEY;
      const r503 = createMockRes();
      requireAdminAuth(createMockReq(), r503, () => {});
      assert.strictEqual(r503.statusCode, 503);

      process.env.ADMIN_API_KEY = "test-secret-key-123";
      const r401Missing = createMockRes();
      requireAdminAuth(createMockReq(), r401Missing, () => {});
      assert.strictEqual(r401Missing.statusCode, 401);

      const r401Bad = createMockRes();
      requireAdminAuth(createMockReq({ headers: { "x-admin-api-key": "wrong-key" } }), r401Bad, () => {});
      assert.strictEqual(r401Bad.statusCode, 401);

      let allowed = false;
      const rOk = createMockRes();
      requireAdminAuth(createMockReq({ headers: { Authorization: "Bearer test-secret-key-123" } }), rOk, () => {
        allowed = true;
      });
      assert.strictEqual(allowed, true);
    } finally {
      if (prev === undefined) delete process.env.ADMIN_API_KEY;
      else process.env.ADMIN_API_KEY = prev;
    }
  });

  await check("redactPhone masks all digits except last 4", async () => {
    assert.strictEqual(redactPhone("+919876543210"), "********3210");
    assert.strictEqual(redactPhone("12"), "****");
  });

  await check("notFoundHandler and errorHandler return structured JSON and hide stack in production", async () => {
    const nfRes = createMockRes();
    notFoundHandler(createMockReq({ method: "GET", originalUrl: "/missing" }), nfRes);
    assert.strictEqual(nfRes.statusCode, 404);
    assert.strictEqual(nfRes.body.code, "NOT_FOUND");

    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "production";
      const errRes = createMockRes();
      errorHandler(new Error("DB boom"), createMockReq(), errRes, () => {});
      assert.strictEqual(errRes.statusCode, 500);
      assert.strictEqual(errRes.body.message, "Internal server error");
      assert.strictEqual(errRes.body.stack, undefined);
    } finally {
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
    }
  });

  console.log(`\nFOUNDATION_PASSED=${passed}/9`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
