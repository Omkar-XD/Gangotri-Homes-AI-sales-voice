"use strict";

const crypto = require("crypto");
const { createAudioPreprocessor } = require("../audioProcessor");
const SarvamTtsService = require("../../speech/sarvamTts.service");
const SarvamSttService = require("../stt/sarvamStt.service");
const { detectLanguageFromTranscript } = require("../numberNormalizer");
const { runSalesConversationTurn } = require("../../ai/salesConversation.service");
const { getSalesPrompt } = require("../salesPrompts");
const { assertVoiceTransport } = require("../transport/voiceTransport.interface");

const SUPPORTED_SALES_LANGS = new Set(["en-IN", "hi-IN", "mr-IN"]);
const DUPLICATE_WINDOW_MS = 2000;
const MAX_IDLE_MS = 10 * 60 * 1000;

/**
 * Isolated per-call Voice Session.
 * Guarantees zero shared mutable state between concurrent calls.
 */
class SalesVoiceSession {
  constructor({
    callId = crypto.randomUUID(),
    callerPhone = null,
    preferredLanguage = "en-IN",
    transport,
    deps = {},
  }) {
    this.callId = String(callId);
    this.callerPhone = callerPhone;
    this.preferredLanguage = SUPPORTED_SALES_LANGS.has(preferredLanguage)
      ? preferredLanguage
      : "en-IN";
    this.transport = assertVoiceTransport(transport);

    this.deps = deps;
    this.history = [];
    this.state = "DISCOVERY";
    this.leadContext = {};
    this.isActive = true;
    this.isSpeaking = false;
    this.playbackGenerationId = 0;
    this.seenTranscripts = new Map();
    this.turnQueue = Promise.resolve();
    this.idleTimer = null;

    this.audioPreprocessor = createAudioPreprocessor();
    this.ttsService =
      deps.ttsService ||
      new SarvamTtsService({
        languageCode: this.preferredLanguage,
        onAudioChunk: (chunk) => {
          if (!this.isActive || !this.transport.isOpen()) return;
          this.transport.sendAudio(chunk);
        },
      });

    this.sttService =
      deps.sttService ||
      new SarvamSttService({
        onTranscript: (evt) => this.handleTranscript(evt),
        onError: (err) => {
          console.error(JSON.stringify({ event: "sales_stt_error", callId: this.callId, error: err.message }));
        },
      });

    this.touchIdleTimer();
  }

  touchIdleTimer() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (!this.isActive) return;
    this.idleTimer = setTimeout(() => {
      this.close("idle_timeout");
    }, this.deps.maxIdleMs || MAX_IDLE_MS);
    if (typeof this.idleTimer.unref === "function") {
      this.idleTimer.unref();
    }
  }

  start({ sendGreeting = true, enableStt = false } = {}) {
    if (!this.isActive) return;
    if (enableStt && typeof this.sttService.connect === "function") {
      this.sttService.connect();
    }
    if (sendGreeting) {
      const greeting = getSalesPrompt("greeting", this.preferredLanguage);
      this.history.push({ role: "assistant", content: greeting });
      this.speakSafely(greeting);
    }
  }

  interruptPlayback() {
    this.playbackGenerationId++;
    this.isSpeaking = false;
    this.transport.clearAudio();
    if (this.ttsService && typeof this.ttsService.interrupt === "function") {
      this.ttsService.interrupt();
    }
  }

  handleAudioFrame(base64Pcm) {
    if (!this.isActive) return;
    this.touchIdleTimer();
    const frame = this.audioPreprocessor.processFrame(base64Pcm);
    if (frame?.bargeInTriggered && this.isSpeaking) {
      this.interruptPlayback();
    }
    if (this.sttService && typeof this.sttService.sendAudio === "function") {
      this.sttService.sendAudio(frame?.processedAudioBase64 || base64Pcm);
    }
  }

  isDuplicateTranscript(text, id = null) {
    const now = Date.now();
    for (const [key, ts] of this.seenTranscripts.entries()) {
      if (now - ts > DUPLICATE_WINDOW_MS) {
        this.seenTranscripts.delete(key);
      }
    }
    const dedupKey = id ? `id:${id}` : `txt:${text.toLowerCase().trim()}`;
    if (this.seenTranscripts.has(dedupKey)) return true;
    this.seenTranscripts.set(dedupKey, now);
    return false;
  }

  handleTranscript({ text, id = null, languageCode = null } = {}) {
    if (!this.isActive) return Promise.resolve();
    const clean = String(text || "").trim();
    if (!clean) return Promise.resolve();
    if (this.isDuplicateTranscript(clean, id)) return Promise.resolve();

    this.touchIdleTimer();
    if (this.isSpeaking) {
      this.interruptPlayback();
    }

    const detected =
      languageCode && SUPPORTED_SALES_LANGS.has(languageCode)
        ? languageCode
        : detectLanguageFromTranscript(clean, { currentLanguage: this.preferredLanguage })?.language;
    if (detected && SUPPORTED_SALES_LANGS.has(detected)) {
      this.preferredLanguage = detected;
    }

    const genAtTurn = this.playbackGenerationId;
    const task = this.turnQueue.then(async () => {
      if (!this.isActive || genAtTurn !== this.playbackGenerationId) return;

      this.history.push({ role: "user", content: clean });
      const runTurn = this.deps.runSalesConversationTurn || runSalesConversationTurn;

      const result = await runTurn({
        utterance: clean,
        history: this.history.slice(0, -1),
        state: this.state,
        preferredLanguage: this.preferredLanguage,
        leadContext: this.leadContext,
        toolContext: {
          callId: this.callId,
          preferredLanguage: this.preferredLanguage,
        },
        ...(this.deps.turnOptions || {}),
      });

      if (!this.isActive || genAtTurn !== this.playbackGenerationId) return;

      const reply = result.ok ? result.text : result.fallbackText;
      if (reply) {
        this.history.push({ role: "assistant", content: reply });
        await this.speakSafely(reply, genAtTurn);
      }
      return result;
    });

    this.turnQueue = task.catch((err) => {
      console.error(JSON.stringify({ event: "sales_voice_turn_error", callId: this.callId, error: err.message }));
    });
    return task;
  }

  async speakSafely(text, expectedGen = this.playbackGenerationId) {
    if (!this.isActive || !this.transport.isOpen() || expectedGen !== this.playbackGenerationId) {
      return;
    }
    this.transport.sendText(text, { language: this.preferredLanguage, callId: this.callId });
    if (!process.env.SARVAM_API_KEY && !this.deps.ttsService) {
      return;
    }
    this.isSpeaking = true;
    try {
      await this.ttsService.speak(text);
    } catch (err) {
      console.error(JSON.stringify({ event: "sales_tts_error", callId: this.callId, error: err.message }));
    } finally {
      if (expectedGen === this.playbackGenerationId) {
        this.isSpeaking = false;
      }
    }
  }

  close(reason = "hangup") {
    if (!this.isActive) return;
    this.isActive = false;
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.interruptPlayback();
    this.sttService?.close?.();
    this.ttsService?.close?.();
    this.transport?.hangup?.(reason);
  }
}

module.exports = {
  SalesVoiceSession,
};
