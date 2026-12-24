import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../automation.html", import.meta.url), "utf8");
const expected = [
  "GitHub Automation", "Web Automation", "Android Automation",
  "Trading Automation", "K-MIND Automation", "Community Automation",
  "Security Automation", "System Control"
];
for (const name of expected) assert.ok(html.includes(name), `Missing module: ${name}`);
assert.match(html, /Foundation stage:/);
assert.match(html, /No trades, deployments, bans, or account changes are triggered/);
assert.match(html, /No order execution/);
assert.match(html, /human review/i);
console.log("Automation Hub foundation checks passed (8 modules + safety guardrails).");
