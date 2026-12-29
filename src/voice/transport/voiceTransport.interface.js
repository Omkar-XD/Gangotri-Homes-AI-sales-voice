"use strict";

/**
 * Provider-agnostic Voice Transport contract.
 * Any telephony adapter (local WebSocket test harness, Plivo, SIP gateway, etc.)
 * implements this normalized interface so Gangotree's sales logic never depends
 * on carrier-specific webhooks or audio envelopes.
 */
function assertVoiceTransport(transport) {
  const required = ["sendAudio", "sendText", "clearAudio", "hangup", "isOpen"];
  for (const method of required) {
    if (!transport || typeof transport[method] !== "function") {
      throw new Error(`Invalid voice transport: missing method '${method}'`);
    }
  }
  return transport;
}

module.exports = {
  assertVoiceTransport,
};
