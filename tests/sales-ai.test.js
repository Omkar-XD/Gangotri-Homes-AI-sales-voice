"use strict";

const assert = require("assert");
const { validateSalesSentence } = require("../src/ai/salesFactChecker");
const { executeSalesTool } = require("../src/ai/salesTools");
const { runSalesConversationTurn } = require("../src/ai/salesConversation.service");
const { getSalesPrompt } = require("../src/voice/salesPrompts");

function createMockSseResponse(chunks) {
  const payload = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
  const encoder = new TextEncoder();
  const bytes = encoder.encode(payload);
  let sent = false;
  return {
    ok: true,
    status: 200,
    body: {
      getReader() {
        return {
          async read() {
            if (sent) return { done: true, value: undefined };
            sent = true;
            return { done: false, value: bytes };
          },
        };
      },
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

  await check("salesFactChecker blocks fabricated prices, discounts, fake MahaRERA claims, and internal leaks", async () => {
    assert.strictEqual(validateSalesSentence("Nav Rahul starts at Rs. 1.70 Cr.").ok, false);
    assert.strictEqual(validateSalesSentence("It is priced at 95 lakhs.").ok, false);
    assert.strictEqual(validateSalesSentence("We can give you a 10% discount today.").ok, false);
    assert.strictEqual(validateSalesSentence("This project is MahaRERA verified.").ok, false);
    assert.strictEqual(validateSalesSentence("There are 5 units available right now.").ok, false);
    assert.strictEqual(validateSalesSentence("Due to conflict C03 we cannot recommend it.").ok, false);
    assert.strictEqual(validateSalesSentence("My SARVAM_API_KEY is hidden.").ok, false);
    assert.strictEqual(
      validateSalesSentence("Nav Rahul offers 3 BHK and 4 BHK residences in Erandwane.").ok,
      true
    );
  });

  await check("executeSalesTool validates Zod schemas and rejects invalid args safely", async () => {
    const res = await executeSalesTool("createSiteVisit", { leadId: -1, projectId: "" });
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.code, "INVALID_ARGUMENTS");
    assert.ok(Array.isArray(res.details) && res.details.length >= 2);
  });

  await check("executeSalesTool enforces confirmation gate on site-visit booking", async () => {
    const res = await executeSalesTool(
      "createSiteVisit",
      {
        leadId: 1,
        projectId: "GH-NAVRAHUL",
        salesRepId: 1,
        date: "2027-02-15",
        startTime: "10:00",
      },
      { confirmationFullyPlayed: false, explicitCallerYes: false }
    );
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.code, "CONFIRMATION_REQUIRED");
  });

  await check("executeSalesTool searchProjects and getVerifiedPricing obey policy", async () => {
    const search = await executeSalesTool("searchProjects", { recommendOnly: true });
    assert.strictEqual(search.ok, true);
    assert.strictEqual(search.projects.length, 15);
    assert.ok(!search.projects.some((p) => p.project_id === "GH-GANESHDEEP"));

    const pricing = await executeSalesTool("getVerifiedPricing", { projectId: "GH-NAVRAHUL" });
    assert.strictEqual(pricing.ok, true);
    assert.strictEqual(pricing.quotable, false);
    assert.strictEqual(pricing.prices.length, 0);
  });

  await check("runSalesConversationTurn blocks hallucinated price from mocked Sarvam SSE stream", async () => {
    const mockFetch = async () =>
      createMockSseResponse([
        { choices: [{ delta: { content: "The price is ₹1.80 Cr all inclusive." } }] },
      ]);

    const res = await runSalesConversationTurn({
      utterance: "What is the price of Nav Rahul?",
      preferredLanguage: "en-IN",
      apiKey: "mock-key",
      fetchImpl: mockFetch,
    });
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.fallbackReason, "fact_check_failed");
    assert.strictEqual(res.factCheckFailure.claimType, "price");
    assert.ok(res.fallbackText.includes("officially approved price list"));
  });

  await check("runSalesConversationTurn executes tool loop safely and handles LLM failure", async () => {
    let callNum = 0;
    const mockFetch = async () => {
      callNum++;
      if (callNum === 1) {
        return createMockSseResponse([
          {
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: "call_1",
                      function: { name: "getVerifiedPricing", arguments: '{"projectId":"GH-NAVRAHUL"}' },
                    },
                  ],
                },
              },
            ],
          },
        ]);
      }
      return createMockSseResponse([
        { choices: [{ delta: { content: "I can arrange a callback from our sales team for the official price sheet." } }] },
      ]);
    };

    const res = await runSalesConversationTurn({
      utterance: "Tell me Nav Rahul pricing",
      preferredLanguage: "en-IN",
      apiKey: "mock-key",
      fetchImpl: mockFetch,
    });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.toolCalls.length, 1);
    assert.strictEqual(res.toolCalls[0].name, "getVerifiedPricing");

    const failRes = await runSalesConversationTurn({
      utterance: "Hello",
      preferredLanguage: "mr-IN",
      apiKey: "mock-key",
      fetchImpl: async () => {
        throw new Error("Network down");
      },
    });
    assert.strictEqual(failRes.ok, false);
    assert.ok(failRes.fallbackText.includes("तांत्रिक अडचण"));
  });

  await check("salesPrompts supports English, Hindi, and Marathi cleanly", async () => {
    assert.ok(getSalesPrompt("greeting", "en-IN").includes("Gangotree Homes"));
    assert.ok(getSalesPrompt("greeting", "hi-IN").includes("गंगोत्री होम्स"));
    assert.ok(getSalesPrompt("greeting", "mr-IN").includes("गंगोत्री होम्स"));
  });

  console.log(`\nSALES_AI_PASSED=${passed}/7`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
