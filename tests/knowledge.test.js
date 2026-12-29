"use strict";

const assert = require("assert");
const {
  loadKnowledgeBundle,
  isDateExpired,
  searchProjects,
  getProjectDetails,
  getVerifiedPricing,
  checkInventory,
  searchFaqs,
} = require("../src/services/knowledgeLoader.service");

async function runTests() {
  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`PASS ${passed}: ${name}`);
  };

  const bundle = loadKnowledgeBundle();

  await check("Loads exact record counts from extracted Gangotree knowledge base", async () => {
    assert.strictEqual(bundle.sources.length, 46);
    assert.strictEqual(bundle.projects.length, 34);
    assert.strictEqual(bundle.configurations.length, 45);
    assert.strictEqual(bundle.pricing.length, 53);
    assert.strictEqual(bundle.locations.length, 34);
    assert.strictEqual(bundle.legal.length, 34);
    assert.strictEqual(bundle.amenities.length, 169);
    assert.strictEqual(bundle.faqs.length, 135);
    assert.strictEqual(bundle.companyFacts.length, 26);
    assert.strictEqual(bundle.missingInfo.length, 20);
  });

  await check("searchProjects hides all 6 portal-only projects from customer view", async () => {
    const customerAll = searchProjects({}, bundle);
    assert.strictEqual(customerAll.length, 28);
    assert.ok(!customerAll.some((p) => p.project_id.startsWith("GH-EXT-")));

    const adminAll = searchProjects({ includeAllAdmin: true }, bundle);
    assert.strictEqual(adminAll.length, 34);
  });

  await check("searchProjects recommendOnly returns exactly 15 safe projects and holds Ganeshdeep & Siddharth", async () => {
    const recs = searchProjects({ recommendOnly: true }, bundle);
    assert.strictEqual(recs.length, 15);
    assert.ok(!recs.some((p) => p.project_id === "GH-GANESHDEEP"));
    assert.ok(!recs.some((p) => p.project_id === "GH-SIDDHARTH"));
    assert.ok(recs.some((p) => p.project_id === "GH-NAVRAHUL"));
    assert.ok(recs.some((p) => p.project_id === "GH-PREET"));
  });

  await check("getProjectDetails refuses portal-only project for customer calls and returns it for admin", async () => {
    assert.strictEqual(getProjectDetails("GH-EXT-PRANALI", {}, bundle), null);
    const adminView = getProjectDetails("GH-EXT-PRANALI", { includeAllAdmin: true }, bundle);
    assert.ok(adminView);
    assert.strictEqual(adminView.may_mention, false);
  });

  await check("getProjectDetails filters by BHK and locality cleanly", async () => {
    const kothrud2Bhk = searchProjects({ locality: "Kothrud", bhk: "2 BHK", recommendOnly: true }, bundle);
    assert.ok(kothrud2Bhk.length >= 2);
    assert.ok(kothrud2Bhk.every((p) => p.may_recommend === true));
  });

  await check("getVerifiedPricing enforces quote_allowed=false across all 53 records (0 quotable)", async () => {
    for (const project of bundle.projects) {
      const res = getVerifiedPricing(project.project_id, {}, bundle);
      assert.strictEqual(res.quotable, false, `Expected ${project.project_id} not quotable`);
      assert.strictEqual(res.prices.length, 0, `Expected 0 leaked prices for ${project.project_id}`);
    }
  });

  await check("Expired price_valid_until is treated as missing/unquotable", async () => {
    assert.strictEqual(isDateExpired("2026-12-01", "2026-12-28"), true);
    assert.strictEqual(isDateExpired("2026-12-31", "2026-12-28"), false);

    const cloned = {
      ...bundle,
      pricing: [
        ...bundle.pricing,
        {
          price_id: "TEST-EXPIRED",
          project_id: "GH-NAVRAHUL",
          amount_inr: 15000000,
          quote_allowed: true,
          price_valid_until: "2026-01-01",
        },
      ],
    };
    const expiredRes = getVerifiedPricing("GH-NAVRAHUL", { todayYmd: "2026-12-28" }, cloned);
    assert.strictEqual(expiredRes.quotable, false);

    const validRes = getVerifiedPricing("GH-NAVRAHUL", { todayYmd: "2025-12-15" }, cloned);
    assert.strictEqual(validRes.quotable, true);
    assert.strictEqual(validRes.prices.length, 1);
  });

  await check("checkInventory never converts unknown stock into available units", async () => {
    const inv = checkInventory("GH-NAVRAHUL", bundle);
    assert.strictEqual(inv.status, "UNKNOWN");
    assert.strictEqual(inv.availableUnits, null);
    assert.strictEqual(inv.requires_handoff, true);
  });

  await check("Legal details preserve maharera_verified=false honestly", async () => {
    const details = getProjectDetails("GH-NAVRAHUL", {}, bundle);
    assert.ok(details.legal);
    assert.strictEqual(details.legal.maharera_verified, false);
    assert.deepStrictEqual(details.legal.rera_numbers, ["PR1260002600558"]);
  });

  await check("searchFaqs distinguishes answerable (82) vs handoff (53)", async () => {
    const allFaqs = searchFaqs({ answerableOnly: false }, bundle);
    const answerable = searchFaqs({ answerableOnly: true }, bundle);
    assert.strictEqual(allFaqs.length, 135);
    assert.strictEqual(answerable.length, 82);
  });

  console.log(`\nKNOWLEDGE_PASSED=${passed}/10`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
