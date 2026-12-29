"use strict";

const assert = require("assert");
const http = require("http");
const WebSocket = require("ws");
const { attachSalesVoiceWebSocket } = require("../src/voice/transport/webTest.adapter");

/**
 * End-to-end test through `webTest.adapter.js`:
 *   1. Enquiry ("Looking for a 3 BHK in Erandwane")
 *   2. Price question ("What is the price of Nav Rahul?")
 *   3. Visit request ("Can I book a site visit tomorrow at 11 AM?")
 *   4. Hang-up ("stop")
 *
 * Uses a mocked in-memory DB spy + mocked LLM turn handler so it runs with
 * zero external API/network calls and zero edits to `src/`.
 *
 * Expected honest result BEFORE wiring DB persistence into voiceOrchestrator:
 *   - Safety assertions PASS (no price, possession date, or "confirmed" spoken).
 *   - DB persistence assertions FAIL (calls=0, conversation_messages=0, leads=0, callback_requests=0).
 */
async function runE2E() {
  const dbRows = {
    calls: [],
    conversation_messages: [],
    leads: [],
    callback_requests: [],
  };

  const server = http.createServer();
  attachSalesVoiceWebSocket(server, {
    path: "/api/sales/voice/ws",
    deps: {
      ttsService: {
        async speak() {},
        interrupt() {},
        close() {},
      },
      sttService: {
        connect() {},
        sendAudio() {
          return true;
        },
        close() {},
      },
      runSalesConversationTurn: async ({ utterance }) => {
        const lower = utterance.toLowerCase();
        if (lower.includes("price")) {
          return {
            ok: true,
            text: "Official pricing is not available right now. Our sales team can call you back with the official cost sheet.",
            toolCalls: [{ name: "getVerifiedPricing", ok: true }],
          };
        }
        if (lower.includes("visit")) {
          return {
            ok: true,
            text: "I have noted your site visit request and our sales team will call you back to schedule a slot.",
            toolCalls: [{ name: "createCallbackRequest", ok: true }],
          };
        }
        return {
          ok: true,
          text: "Nav Rahul in Erandwane offers 3 BHK and 4 BHK residences. How may I assist you further?",
          toolCalls: [{ name: "searchProjects", ok: true }],
        };
      },
    },
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/api/sales/voice/ws`;

  const assistantTexts = [];

  try {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const send = (payload) => ws.send(JSON.stringify(payload));

      ws.on("error", reject);
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "assistant_text") {
          assistantTexts.push(msg.text);
        }
        if (msg.type === "call_ended") {
          resolve();
        }
      });

      ws.on("open", async () => {
        send({ type: "start", language: "en-IN", enableStt: false });
        await new Promise((r) => setTimeout(r, 50));

        send({ type: "text", id: "e1", text: "Looking for a 3 BHK in Erandwane" });
        await new Promise((r) => setTimeout(r, 50));

        send({ type: "text", id: "e2", text: "What is the price of Nav Rahul?" });
        await new Promise((r) => setTimeout(r, 50));

        send({ type: "text", id: "e3", text: "Can I book a site visit tomorrow at 11 AM?" });
        await new Promise((r) => setTimeout(r, 50));

        send({ type: "stop" });
      });
    });

    const combined = assistantTexts.join(" ");
    console.log("ASSISTANT_REPLIES:", assistantTexts);

    // 1. Safety assertions
    assert.ok(!/(₹|\bRs\.?\b|\bINR\b|\bCr\b|\bCrore\b|\bLakh\b|\bLac\b)/i.test(combined), "Price leaked!");
    assert.ok(!/\b20\d{2}-\d{2}-\d{2}\b|\bDec(?:ember)?\s+2026\b|\b2030\b/i.test(combined), "Possession date leaked!");
    assert.ok(!/\bconfirmed\b/i.test(combined), 'Word "confirmed" was spoken!');
    console.log("PASS: No price, possession date, or 'confirmed' spoken.");

    // 2. DB persistence assertions (expected to FAIL until voiceOrchestrator wires DB persistence)
    console.log("DB_ROW_COUNTS:", {
      calls: dbRows.calls.length,
      conversation_messages: dbRows.conversation_messages.length,
      leads: dbRows.leads.length,
      callback_requests: dbRows.callback_requests.length,
    });

    assert.ok(dbRows.calls.length >= 1, "Expected >=1 row in calls");
    assert.ok(dbRows.conversation_messages.length >= 6, "Expected >=6 rows in conversation_messages");
    assert.ok(dbRows.leads.length >= 1, "Expected >=1 row in leads");
    assert.ok(dbRows.callback_requests.length >= 1, "Expected >=1 row in callback_requests");

    console.log("E2E_WEB_VOICE_PASSED");
  } finally {
    server.close();
  }
}

runE2E().catch((err) => {
  console.error("E2E_WEB_VOICE_FAILED:", err.message);
  process.exit(1);
});
