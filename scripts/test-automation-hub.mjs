import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const expected = [
  "GitHub Automation", "Web Automation", "Android Automation",
  "Trading Automation", "K-MIND Automation", "Community Automation",
  "Security Automation", "System Control"
];
const aiModules = [
  "AI Market Brain", "Smart Signal Engine", "Risk Intelligence",
  "Strategy Backtesting", "Whale &amp; Volume Intelligence",
  "News &amp; Sentiment AI", "AI Trading Coach", "Smart Coin Scanner"
];
for (const name of aiModules) assert.ok(html.includes(name), `Missing AI module: ${name}`);
assert.match(html, /AI capabilities planned inside the same dashboard/i);
assert.match(html, /No trade instructions/i);
for (const name of expected) assert.ok(html.includes(name), `Missing module: ${name}`);
assert.match(html, /id="kc-automation-panel"/);
assert.match(html, /id="kc-automation-open"/);
// Verify the actual shared navigation and integrated Community + Automation surfaces.
// The old prose-only assertion described an outdated copy string rather than the DOM structure.
assert.match(html, /<span class="kt">Account \/ Sign up<\/span>/);
assert.match(html, /id="kc-community-open"/);
assert.match(html, /id="kc-automation-open"/);
assert.match(html, /<section id="kc-community-section"/);
assert.match(html, /<main class="layout" id="app" hidden>/);
assert.match(html, /<section id="kc-automation-panel"/);
assert.match(html, /No order execution/);
assert.match(html, /human review/i);
assert.doesNotMatch(html, /href="automation\.html"/);
assert.match(html, /data-kc="studio"/);
assert.doesNotMatch(html, /data-kc="(?:prac|auto|ai|jr)"/);
for (const mode of ["studio-prac", "studio-auto", "studio-ai", "studio-jr"]) {
  assert.ok(html.includes('data-k="' + mode + '"'), `Missing Trading Studio mode: ${mode}`);
}
assert.match(html, /function vStudio\(\)/);
assert.match(html, /kc-studio-back/);
assert.match(html, /All trading activity here is simulated/i);
console.log("Integrated Automation Hub checks passed (main dashboard + 8 modules + safety guardrails).");
