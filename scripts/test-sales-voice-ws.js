"use strict";

const WebSocket = require("ws");

const port = process.env.PORT || 5000;
const text = process.argv[2] || "Hello, I am looking for a 3 BHK in Erandwane. What is the price?";
const language = process.argv[3] || "en-IN";
const url = `ws://127.0.0.1:${port}/api/sales/voice/ws`;

console.log(`Connecting to ${url} (lang=${language})...`);
const ws = new WebSocket(url);

ws.on("open", () => {
  ws.send(JSON.stringify({ type: "start", language, enableStt: false }));
  setTimeout(() => {
    console.log(`Sending: "${text}"`);
    ws.send(JSON.stringify({ type: "text", text }));
  }, 500);
});

ws.on("message", (raw) => {
  const msg = JSON.parse(raw.toString());
  if (msg.type === "assistant_text") {
    console.log(`[ASSISTANT | ${msg.language}]: ${msg.text}`);
  } else if (msg.type === "audio") {
    console.log(`[AUDIO CHUNK]: ${msg.data.length} base64 chars`);
  } else {
    console.log(`[EVENT]:`, msg);
  }
});

ws.on("error", (err) => {
  console.error("WebSocket error:", err.message);
  process.exit(1);
});

setTimeout(() => {
  ws.send(JSON.stringify({ type: "stop" }));
  ws.close();
  process.exit(0);
}, 12000);
