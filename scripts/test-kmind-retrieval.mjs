import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile("backend/kmind-retrieval.js", "utf8");
const sandbox = { window: {} };
vm.runInNewContext(source, sandbox, { filename: "backend/kmind-retrieval.js" });
const search = sandbox.window.KMindRetrieval?.search;
assert.equal(typeof search, "function", "retrieval API is exposed");

const lessons = [
  { id: "ema", title: "EMA 9/21 crossover", content: "Exponential moving average compares recent price trends." },
  { id: "rsi", title: "RSI basics", content: "Relative strength index measures momentum." },
  { id: "hindi", title: "जोखिम प्रबंधन", content: "पूंजी सुरक्षा और जोखिम प्रबंधन सीखें।" },
  { id: "unrelated", title: "A small garden", content: "The rose garden needs water and sunlight." },
  { id: "substring", title: "Market basics", content: "A garden has roses; no indicator terminology is used." }
];

assert.equal(search("EMA", lessons)[0].lesson.id, "ema", "indicator alias finds the correct lesson");
assert.equal(search("आरएसआई क्या है", lessons)[0].lesson.id, "rsi", "Hindi alias finds RSI lesson");
assert.equal(search("जोखिम प्रबंधन", lessons)[0].lesson.id, "hindi", "Hindi phrase retrieves Hindi content");
assert.equal(search("xyz", lessons).length, 0, "unmatched query returns no fabricated result");
assert.equal(search("EMA", lessons, 1).length, 1, "result limit is respected");
assert.equal(search("कृपया बताओ", lessons).length, 0, "stop-word-only query returns no results");
console.log("PASS K-MIND bilingual retrieval precision tests");
