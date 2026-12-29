"use strict";

const { spawnSync } = require("child_process");
const path = require("path");

const testFiles = [
  "tests/foundation.test.js",
  "tests/knowledge.test.js",
  "tests/business-apis.test.js",
  "tests/sales-ai.test.js",
  "tests/voice-orchestrator.test.js",
  "tests/phase2-hardening.test.js",
  "tests/sarvam-tools.test.js",
  "tests/audit-e2e-ap.test.js",
  "tests/notifications.test.js",
  "tests/phase11-clinic-knowledge.test.js",
];

let failures = 0;

for (const file of testFiles) {
  console.log(`\n=== Running ${file} ===`);
  const res = spawnSync(process.execPath, [path.resolve(process.cwd(), file)], {
    stdio: "inherit",
  });
  if (res.status !== 0) {
    failures++;
    console.error(`FAIL: ${file} exited with code ${res.status}`);
  }
}

if (failures > 0) {
  console.error(`\nTEST SUITE FAILED (${failures}/${testFiles.length} failed)`);
  process.exit(1);
}

console.log(`\nALL TEST SUITES PASSED (${testFiles.length}/${testFiles.length})`);
