"use strict";

const WebSocket = require("ws");
const { SalesVoiceSession } = require("../orchestrator/voiceOrchestrator");

/**
 * Local/browser WebSocket test adapter for Gangotree Homes AI Sales Assistant.
 * Mounted at `/api/sales/voice/ws` so STT/LLM/Tools/TTS can be tested end-to-end
 * without any telephony carrier dependency.
 *
 * Client messages (JSON):
 *   { type: "start", language?: "en-IN"|"hi-IN"|"mr-IN", enableStt?: boolean }
 *   { type: "text", text: "Looking for 3 BHK in Kothrud" }
 *   { type: "audio", data: "<base64 linear16 8kHz PCM>" }
 *   { type: "barge_in" }
 *   { type: "stop" }
 */
function attachSalesVoiceWebSocket(server, { path = "/api/sales/voice/ws", deps = {} } = {}) {
  const wss = new WebSocket.Server({ noServer: true });
  const activeSessions = new Map();

  server.on("upgrade", (request, socket, head) => {
    const reqPath = (request.url || "").split("?")[0];
    if (reqPath !== path) return;

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, request);
    });
  });

  wss.on("connection", (ws) => {
    let session = null;

    const transport = {
      isOpen: () => ws.readyState === WebSocket.OPEN,
      sendAudio: (base64Pcm) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "audio", data: base64Pcm }));
        }
      },
      sendText: (text, meta = {}) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "assistant_text", text, ...meta }));
        }
      },
      clearAudio: () => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "clear_audio" }));
        }
      },
      hangup: (reason) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "call_ended", reason }));
          ws.close();
        }
      },
    };

    ws.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === "start") {
        if (session) return; // Idempotent start
        session = new SalesVoiceSession({
          preferredLanguage: msg.language || "en-IN",
          transport,
          deps,
        });
        activeSessions.set(session.callId, session);
        session.start({ sendGreeting: true, enableStt: Boolean(msg.enableStt) });
        return;
      }

      if (!session) {
        session = new SalesVoiceSession({ transport, deps });
        activeSessions.set(session.callId, session);
        session.start({ sendGreeting: false, enableStt: false });
      }

      if (msg.type === "text" && msg.text) {
        session.handleTranscript({ text: msg.text, id: msg.id || null, languageCode: msg.language || null });
      } else if (msg.type === "audio" && msg.data) {
        session.handleAudioFrame(msg.data);
      } else if (msg.type === "barge_in") {
        session.interruptPlayback();
      } else if (msg.type === "stop") {
        session.close("client_stop");
      }
    });

    ws.on("close", () => {
      if (session) {
        activeSessions.delete(session.callId);
        session.close("ws_closed");
        session = null;
      }
    });
  });

  return { wss, activeSessions };
}

module.exports = {
  attachSalesVoiceWebSocket,
};
