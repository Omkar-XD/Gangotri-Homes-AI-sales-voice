"use strict";

const WebSocket = require("ws");

/**
 * Modular Sarvam Realtime STT WebSocket client (`saaras:v4`, 8kHz linear16).
 * Extracted cleanly from the legacy `plivoStream.js` monolith.
 */
class SarvamSttService {
  constructor({ onTranscript, onError, onClose, apiKey = process.env.SARVAM_API_KEY, wsFactory } = {}) {
    if (typeof onTranscript !== "function") {
      throw new Error("onTranscript callback is required");
    }
    this.onTranscript = onTranscript;
    this.onError = onError || (() => {});
    this.onClose = onClose || (() => {});
    this.apiKey = apiKey;
    this.wsFactory = wsFactory || null;
    this.ws = null;
    this.closed = false;
  }

  connect() {
    if (this.closed) return;
    if (!this.apiKey && !this.wsFactory) {
      this.onError(new Error("SARVAM_API_KEY is not configured"));
      return;
    }

    if (this.wsFactory) {
      this.ws = this.wsFactory();
    } else {
      const url = new URL("wss://api.sarvam.ai/speech-to-text-realtime/ws");
      url.searchParams.set("language_code", "auto");
      url.searchParams.set("model", "saaras:v4");
      url.searchParams.set("stream_type", "fast");
      url.searchParams.set("encoding", "linear16");
      url.searchParams.set("sample_rate", "8000");
      url.searchParams.set("endpointing", "vad");

      this.ws = new WebSocket(url, {
        headers: {
          "Api-Subscription-Key": this.apiKey,
        },
      });
    }

    this.ws.on("message", (raw) => {
      if (this.closed) return;
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      const transcript =
        msg.transcript || msg.text || msg.data?.transcript || msg.data?.text || "";
      const isFinal =
        msg.is_final === true ||
        msg.type === "final" ||
        msg.data?.is_final === true ||
        Boolean(transcript && msg.type !== "partial");

      if (transcript && isFinal) {
        this.onTranscript({
          text: String(transcript).trim(),
          id: msg.id || msg.request_id || msg.data?.id || null,
          languageCode: msg.language_code || msg.data?.language_code || null,
        });
      }
    });

    this.ws.on("error", (err) => {
      if (!this.closed) this.onError(err);
    });

    this.ws.on("close", (code, reason) => {
      if (!this.closed) this.onClose(code, reason?.toString() || "");
    });
  }

  sendAudio(base64Pcm) {
    if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(
      JSON.stringify({
        audio: {
          data: base64Pcm,
          sample_rate: 8000,
          encoding: "audio/wav",
        },
      })
    );
    return true;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    const ws = this.ws;
    this.ws = null;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      ws.close();
    }
  }
}

module.exports = SarvamSttService;
