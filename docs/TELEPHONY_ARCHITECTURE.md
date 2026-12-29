# TELEPHONY_ARCHITECTURE.md — Modular Voice Transport & Provider Constraints

**Document Date:** 2026-12-28  
**Status:** Design Specification (Telephony provider selection pending)

---

## 1. Current State (Legacy Appointfy)

In the existing repository, telephony is **hardcoded to Plivo**:
- **Inbound webhook:** `POST /api/voice/incoming` in `src/routes/voice.routes.js` validates `X-Plivo-Signature-V3` and returns Plivo XML `<Stream bidirectional="true" contentType="audio/x-l16;rate=8000">`.
- **Media stream:** `src/voice/plivoStream.js` (8,142 lines) expects Plivo WebSocket event envelopes (`start`, `media`, `stop`, `clearAudio`) and calls Plivo REST hangup APIs.
- **Public ingress:** `.env` currently references an ngrok URL (`PUBLIC_BASE_URL`).

---

## 2. Target Logical Architecture

All real estate sales logic, lead qualification, site-visit booking, and Sarvam AI orchestration must remain **100% independent of the telephony carrier**.

```mermaid
flowchart TD
    Customer["Customer Phone / Browser"] --> Carrier["Telephony Provider / SIP Gateway\n(Plivo / Exotel / SIP / Local WebSocket)"]
    Carrier <-->|"Audio Stream + Call Events"| Adapter["Voice Transport Adapter\n(implements VoiceTransport interface)"]
    Adapter <-->|"Normalized Audio (PCM 8kHz linear16) & Lifecycle"| Orchestrator["Node.js Voice Orchestrator\n(per-call isolated session)"]
    Orchestrator --> Preproc["Audio Preprocessor & VAD\n(src/voice/audioProcessor.js)"]
    Preproc --> STT["Sarvam Realtime STT\n(saaras:v4, WS)"]
    STT --> Conv["Conversation Engine\n(Sarvam LLM + Tool Loop)"]
    Conv --> Tools["Validated Backend Tools\n(Zod + Business Rules)"]
    Tools --> MySQL[("MySQL 8: gangotree_ai")]
    Conv --> TTS["Sarvam TTS\n(bulbul:v4-flash, WS)"]
    TTS --> Orchestrator
```

---

## 3. Provider-Agnostic Transport Interface

Every telephony adapter must implement the same minimal contract so swapping carriers never requires touching business logic:

- **Inbound Call Init:** Normalize `providerCallId`, `callerPhone`, `direction`, and `metadata` → create/resume idempotent call session.
- **Normalized Inbound Events:**
  - `onStart({ streamId, callId, sampleRate, encoding })`
  - `onAudio(pcmBase64)` (8kHz mono `linear16` — adapter handles transcoding such as μ-law/A-law if needed)
  - `onStop({ reason })`
- **Outbound Control Methods:**
  - `sendAudio(pcmBase64)`
  - `clearAudio()` (mandatory for barge-in interruption)
  - `hangup(reason)`
- **Security:** Adapter validates provider webhook signatures and rejects forged or replayed events.

Planned adapters:
1. **`webTest.adapter.js` (MVP development & QA):** Direct WebSocket adapter for testing end-to-end STT → LLM → Tools → TTS in a browser or test script with zero telephony spend.
2. **`plivo.adapter.js` (Optional legacy compatibility):** Extracted cleanly from `voice.routes.js` and `plivoStream.js` if Plivo is retained.
3. **Future SIP / programmable carrier adapter:** Added as a single file implementing the interface above once carrier procurement is finalized.

---

## 4. Unresolved Provider Constraints & Assumptions We Do NOT Make

1. **Sarvam-rented phone numbers:** Do **not** assume a Sarvam-rented phone number can directly stream raw bidirectional audio (`linear16`/PCM) to our custom Node.js WebSocket server. Confirm exact media routing capabilities directly with Sarvam documentation/support before designing around it.
2. **Plivo retention:** Do **not** assume Plivo must be retained for Gangotree Homes production calls. No new Plivo credentials or routing rules should be assumed.
3. **Alternative carrier selection:** Do **not** silently configure another carrier (e.g., Exotel, Twilio, Knowlarity, Asterisk/FreeSWITCH). Carrier selection requires explicit business, DLT/TRAI compliance, latency, and cost approval.
4. **Audio codec & sample rate:** Sarvam STT (`saaras:v4`) and TTS (`bulbul:v4-flash`) are currently configured for `linear16` at `8000 Hz`. If a chosen SIP gateway or carrier uses `mulaw` (G.711u) or `alaw` (G.711a), transcoding must live inside that carrier's transport adapter.
5. **Human call transfer (warm/cold transfer):** True mid-call PSTN transfer (`<Dial>` / SIP `REFER`) is carrier-dependent. Until a carrier is selected, human handoff must gracefully fall back to creating a prioritized `callback_requests` record in MySQL and notifying the sales team.
6. **Public HTTPS/WSS endpoint:** Inbound carrier webhooks require a stable TLS endpoint in production (ngrok is strictly for local dev).

---

## 5. Reliability Requirements for the Voice Transport Layer

- **Per-call isolation:** One isolated session object per `callId`; no shared mutable conversation state across calls.
- **Idempotency:** Duplicate webhook/start events must not create duplicate call sessions or double-greet callers.
- **Barge-in & interruption:** Calling `clearAudio()` must immediately cancel active TTS playback (`ttsService.interrupt()`) and increment `playbackGenerationId` so stale chunks are discarded.
- **Disconnection safety:** If `isCallActive === false` or the transport socket closes mid-turn, abort pending DB mutations (site-visit booking) and clean up Sarvam STT/TTS WebSockets and timers.
- **Graceful shutdown:** Enforce max idle timeout and hard cleanup of abandoned sessions.
