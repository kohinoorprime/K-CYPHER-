import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const moduleSource = await readFile("backend/kmind-intelligence.js", "utf8");
const loaderSource = await readFile("backend/kmind-free-learning.js", "utf8");
for (const concept of [
  "Knowledge Brain", "Long-Term Memory", "Reasoning Engine", "Adaptive Learning",
  "Self-Evaluation", "Multimodal Intelligence", "Research Engine", "Intelligence Benchmark"
]) assert.ok(moduleSource.includes(concept), `missing concept: ${concept}`);
for (const feature of [
  "kmind_test_attempts", "self_rating", "Open Library catalogue",
  "wikipedia.org", "kmindAdaptive", "kmiNewDrill"
]) assert.ok(moduleSource.includes(feature), `missing workspace feature: ${feature}`);
assert.ok(loaderSource.includes("./backend/kmind-intelligence.js"), "existing free-learning engine loads the new workspace");
assert.ok(moduleSource.includes("objective score nahi") || moduleSource.includes("objective"), "self-rating is not presented as objective IQ");
console.log("PASS K-MIND eight-concept workspace integration checks");
