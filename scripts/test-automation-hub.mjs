import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const expected = [
  "GitHub Automation", "Web Automation", "Android Automation",
  "Trading Automation", "K-MIND Automation", "Community Automation",
  "Security Automation", "System Control"
];
for (const name of expected) assert.ok(html.includes(name), `Missing module: ${name}`);
assert.match(html, /id="kc-automation-panel"/);
assert.match(html, /id="kc-automation-open"/);
assert.match(html, /shares the main dashboard, account and navigation/i);
assert.match(html, /No order execution/);
assert.match(html, /human review/i);
assert.doesNotMatch(html, /href="automation\.html"/);
console.log("Integrated Automation Hub checks passed (main dashboard + 8 modules + safety guardrails).");
