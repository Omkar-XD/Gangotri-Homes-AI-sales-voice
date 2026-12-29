"use strict";

const assert = require("assert");
const { assertVoiceTransport } = require("../src/voice/transport/voiceTransport.interface");
const { SalesVoiceSession } = require("../src/voice/orchestrator/voiceOrchestrator");

function createMockTransport() {
  return {
    open: true,
    sentAudio: [],
    sentText: [],
    clearedCount: 0,
    hangupReason: null,
    isOpen() {
      return this.open;
    },
    sendAudio(chunk) {
      this.sentAudio.push(chunk);
    },
    sendText(text, meta) {
      this.sentText.push({ text, meta });
    },
    clearAudio() {
      this.clearedCount++;
    },
    hangup(reason) {
      this.hangupReason = reason;
      this.open = false;
    },
  };
}

function createMockTts() {
  return {
    spoken: [],
    interrupted: 0,
    closed: false,
    async speak(text) {
      this.spoken.push(text);
    },
    interrupt() {
      this.interrupted++;
      return true;
    },
    close() {
      this.closed = true;
    },
  };
}

function createMockStt() {
  return {
    connected: false,
    audioFrames: 0,
    closed: false,
    connect() {
      this.connected = true;
    },
    sendAudio() {
      this.audioFrames++;
      return true;
    },
    close() {
      this.closed = true;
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

  await check("assertVoiceTransport rejects incomplete adapters", async () => {
    assert.throws(() => assertVoiceTransport({ sendAudio: () => {} }), /missing method/);
    assert.ok(assertVoiceTransport(createMockTransport()));
  });

  await check("Concurrent SalesVoiceSession instances are completely isolated", async () => {
    const tA = createMockTransport();
    const tB = createMockTransport();
    const sA = new SalesVoiceSession({
      callId: "call-A",
      preferredLanguage: "en-IN",
      transport: tA,
      deps: {
        ttsService: createMockTts(),
        sttService: createMockStt(),
        runSalesConversationTurn: async ({ utterance }) => ({ ok: true, text: `A:${utterance}` }),
      },
    });
    const sB = new SalesVoiceSession({
      callId: "call-B",
      preferredLanguage: "mr-IN",
      transport: tB,
      deps: {
        ttsService: createMockTts(),
        sttService: createMockStt(),
        runSalesConversationTurn: async ({ utterance }) => ({ ok: true, text: `B:${utterance}` }),
      },
    });

    await Promise.all([
      sA.handleTranscript({ text: "3 BHK in Erandwane", id: "t1" }),
      sB.handleTranscript({ text: "कोथरूड मध्ये २ बीएचके हवे आहे", id: "t2" }),
    ]);

    assert.strictEqual(sA.history.length, 2);
    assert.strictEqual(sB.history.length, 2);
    assert.ok(tA.sentText[0].text.startsWith("A:"));
    assert.ok(tB.sentText[0].text.startsWith("B:"));
    assert.strictEqual(sA.preferredLanguage, "en-IN");
    assert.strictEqual(sB.preferredLanguage, "mr-IN");

    sA.close("done");
    assert.strictEqual(sA.isActive, false);
    assert.strictEqual(sB.isActive, true);
    sB.close("done");
  });

  await check("Duplicate transcript within dedup window is ignored", async () => {
    let calls = 0;
    const s = new SalesVoiceSession({
      callId: "call-dedup",
      transport: createMockTransport(),
      deps: {
        ttsService: createMockTts(),
        sttService: createMockStt(),
        runSalesConversationTurn: async () => {
          calls++;
          return { ok: true, text: "Sure!" };
        },
      },
    });
    await s.handleTranscript({ text: "Hello", id: "dup-1" });
    await s.handleTranscript({ text: "Hello", id: "dup-1" });
    assert.strictEqual(calls, 1);
    s.close();
  });

  await check("Barge-in increments playbackGenerationId and calls clearAudio + tts.interrupt", async () => {
    const transport = createMockTransport();
    const tts = createMockTts();
    const s = new SalesVoiceSession({
      callId: "call-barge",
      transport,
      deps: { ttsService: tts, sttService: createMockStt() },
    });
    const before = s.playbackGenerationId;
    s.interruptPlayback();
    assert.strictEqual(s.playbackGenerationId, before + 1);
    assert.strictEqual(transport.clearedCount, 1);
    assert.strictEqual(tts.interrupted, 1);
    s.close();
  });

  await check("Session close cleanly disposes STT, TTS, and transport", async () => {
    const transport = createMockTransport();
    const tts = createMockTts();
    const stt = createMockStt();
    const s = new SalesVoiceSession({
      callId: "call-close",
      transport,
      deps: { ttsService: tts, sttService: stt },
    });
    s.close("caller_hangup");
    assert.strictEqual(s.isActive, false);
    assert.strictEqual(tts.closed, true);
    assert.strictEqual(stt.closed, true);
    assert.strictEqual(transport.hangupReason, "caller_hangup");
  });

  await check("TTS failure is caught cleanly without crashing session", async () => {
    const transport = createMockTransport();
    const failingTts = {
      async speak() {
        throw new Error("TTS provider timeout");
      },
      interrupt() {},
      close() {},
    };
    const s = new SalesVoiceSession({
      callId: "call-tts-fail",
      transport,
      deps: {
        ttsService: failingTts,
        sttService: createMockStt(),
        runSalesConversationTurn: async () => ({ ok: true, text: "Hello from Gangotree Homes." }),
      },
    });
    await s.handleTranscript({ text: "Hi" });
    assert.strictEqual(s.isActive, true);
    assert.strictEqual(transport.sentText.length, 1);
    s.close();
  });

  console.log(`\nVOICE_ORCHESTRATOR_PASSED=${passed}/6`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
