import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";

const root = process.cwd();
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8" };
const server = createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, "http://127.0.0.1").pathname;
    const name = pathname === "/" ? "index.html" : pathname.slice(1);
    if (!["index.html", "intelligence.html", "backend/k-prime-engine.js"].includes(name)) {
      res.writeHead(404); res.end("Not found"); return;
    }
    const body = await readFile(resolve(root, name));
    res.writeHead(200, { "content-type": mime[extname(name)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(500); res.end("Test server error");
  }
});

const spot = Array.from({ length: 100 }, (_, i) => ({
  symbol: `COIN${String(i).padStart(2, "0")}USDT`,
  lastPrice: String(1 + i / 100),
  priceChangePercent: String(i % 2 === 0 ? 3.25 - i / 100 : -2.75 + i / 100),
  quoteVolume: String(1000000 + i * 10000)
}));
const futures = ["BTCUSDT", "ETHUSDT"].map((symbol, i) => ({
  symbol, lastPrice: String(90000 - i * 1000), priceChangePercent: "1.25",
  quoteVolume: "1250000000"
}));
const premium = ["BTCUSDT", "ETHUSDT"].map((symbol, i) => ({
  symbol, lastFundingRate: i ? "-0.0001" : "0.0002",
  nextFundingTime: String(Date.now() + 3600000)
}));
const oi = [
  { sumOpenInterestValue: "1000000000", timestamp: Date.now() - 3600000 },
  { sumOpenInterestValue: "1020000000", timestamp: Date.now() }
];
const errors = [];

await new Promise(resolveListen => server.listen(0, "127.0.0.1", resolveListen));
const address = server.address();
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1365, height: 900 }, acceptDownloads: true });
  page.on("pageerror", error => errors.push(error.message));
  await page.route("https://**/*", async route => {
    const url = route.request().url();
    let body;
    if (url.includes("api.binance.com/api/v3/ticker/24hr")) body = spot;
    else if (url.includes("fapi.binance.com/fapi/v1/ticker/24hr")) body = futures;
    else if (url.includes("fapi.binance.com/fapi/v1/premiumIndex")) body = premium;
    else if (url.includes("fapi.binance.com/futures/data/openInterestHist")) body = oi;
    else if (url.includes("api.alternative.me/fng/")) body = { data: [{ value: "63", value_classification: "Greed", timestamp: "1797940800" }] };
    else if (url.includes("api.coinpaprika.com/v1/global")) body = {
      market_cap_usd: 3200000000000, volume_24h_usd: 95000000000,
      bitcoin_dominance_percentage: 58.4, cryptocurrencies_number: 12000,
      market_cap_change_24h: 1.8, volume_24h_change_24h: -2.1,
      last_updated: "2026-12-22T12:00:00Z"
    };
    else { await route.continue(); return; }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });

  const base = `http://127.0.0.1:${address.port}`;
  await page.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
  if (await page.locator('a[href="./intelligence.html"]').count() !== 1) throw new Error("Home navigation link is missing or duplicated");
  await page.waitForFunction(() => document.querySelector("#mode")?.textContent === "LIVE", { timeout: 10000 });
  await page.waitForFunction(() => document.querySelectorAll("#kprime-scan-table tr").length > 1, { timeout: 12000 });
  await page.waitForFunction(() => document.querySelectorAll("#coins .chip").length === 100, { timeout: 10000 });
  await page.waitForFunction(() => document.querySelectorAll("#mtf tr").length === 7, { timeout: 12000 });
  if (await page.locator("#kprime-scan-table tr").count() < 2) throw new Error("K-PRIME Top 100 scanner did not render a live signal row");
  if (await page.locator("#coins .chip").count() !== 100) throw new Error("Live Top 100 coin cards did not render 100 ranked symbols");
  if (await page.locator("#mtf tr").count() !== 7) throw new Error("K-PRIME unified six-timeframe table did not render");
  console.log("PASS live Top 100 ranking renders 100 symbols");
  console.log("PASS K-PRIME Top 100 scanner renders unified engine signals");
  console.log("PASS K-PRIME unified six-timeframe table renders");

  await page.goto(base + "/intelligence.html", { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Crypto Intelligence Dashboard" }).waitFor();
  await page.waitForFunction(() => document.querySelector("#spot-count")?.textContent === "100");
  await page.waitForFunction(() => document.querySelector("#btc-dominance")?.textContent === "58.40%");
  await page.waitForFunction(() => document.querySelector("#fng-value")?.textContent === "63/100");
  if (await page.locator("#gainers tr").count() !== 8) throw new Error("Top gainers table did not render 8 rows");
  if (await page.locator("#losers tr").count() !== 8) throw new Error("Top decliners table did not render 8 rows");
  if (await page.locator("#futures tr").count() !== 2) throw new Error("Futures table did not render expected rows");
  if (await page.locator("#oi tr").count() !== 5) throw new Error("Open-interest table did not render expected rows");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV snapshot" }).click();
  const download = await downloadPromise;
  if (download.suggestedFilename() !== "k-cypher-market-snapshot.csv") throw new Error("CSV export filename is incorrect");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth
  }));
  if (dimensions.document > dimensions.viewport + 2) throw new Error("Mobile layout overflows horizontally: " + JSON.stringify(dimensions));
  if (errors.length) throw new Error("Browser console errors: " + errors.join("; "));
  console.log("PASS home navigation link");
  console.log("PASS dashboard heading and mocked market-feed rendering");
  console.log("PASS spot Top 100, gainers/decliners, futures and open-interest tables");
  console.log("PASS global metrics and Fear & Greed rendering");
  console.log("PASS CSV download");
  console.log("PASS 390px mobile layout without page-level horizontal overflow");
  console.log("PASS no uncaught browser page errors");
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
