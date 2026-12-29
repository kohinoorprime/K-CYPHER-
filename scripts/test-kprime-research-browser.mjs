import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";

const root = process.cwd();
const allowed = new Set([
  "k-prime-research.html",
  "backend/k-prime-engine.js",
  "backend/kprime-history.js",
  "backend/kprime-backtest.js",
  "backend/kprime-benchmark.js",
  "backend/kprime-regime.js",
  "backend/kprime-strategies.js",
  "backend/kprime-indicators.js",
  "backend/kprime-data-trust.js",
  "backend/kprime-signal-evidence.js",
  "backend/kprime-strategy-league.js",
  "backend/kprime-shadow-mode.js",
  "backend/kprime-patterns.js",
  "backend/kprime-market-structure.js",
  "backend/kprime-smc.js",
  "backend/kprime-volume-orderflow.js",
  "backend/k-prime-research.js"
]);
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    const name = pathname.replace(/^\/+/, "");
    if (!allowed.has(name)) {
      res.writeHead(404); res.end("Not found"); return;
    }
    const body = await readFile(resolve(root, name));
    const type = extname(name) === ".html" ? "text/html; charset=utf-8" : "text/javascript; charset=utf-8";
    res.writeHead(200, { "content-type": type });
    res.end(body);
  } catch {
    res.writeHead(500); res.end("Test server error");
  }
});

const errors = [];
const step = 15 * 60 * 1000;
const now = Date.now();
const latestOpen = Math.floor(now / step) * step - step;
const klines = Array.from({ length: 120 }, (_, index) => {
  const openTime = latestOpen - (119 - index) * step;
  const open = 100 + index * 0.18 + Math.sin(index / 5) * 0.35;
  const close = open + 0.08 + Math.cos(index / 7) * 0.03;
  const high = Math.max(open, close) + 0.12;
  const low = Math.min(open, close) - 0.12;
  const volume = 1200 + (index % 15) * 20;
  return [openTime, String(open), String(high), String(low), String(close),
    String(volume), openTime + step - 1, String(volume * close), 10,
    String(volume * 0.55), String(volume * close * 0.55), "0"];
});
const info = {
  symbols: [{ symbol: "BTCUSDT", baseAsset: "BTC", quoteAsset: "USDT", status: "TRADING" }]
};
const tickers = [{
  symbol: "BTCUSDT", lastPrice: String(klines.at(-1)[4]),
  quoteVolume: "1000000000", volume: "10000"
}];

await new Promise(resolveListen => server.listen(0, "127.0.0.1", resolveListen));
const address = server.address();
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
  page.on("pageerror", error => errors.push(error.message));
  const trades = [
    { a:1,p:"121.5",q:"2",T:now-3000,m:false },
    { a:2,p:"121.5",q:"1",T:now-2000,m:true },
    { a:3,p:"121.6",q:"3",T:now-1000,m:false }
  ];
  const depth = { bids:[["121.4","5"],["121.3","4"]], asks:[["121.6","3"],["121.7","2"]] };
  const premiumIndex = {
    symbol:"BTCUSDT",markPrice:"121.5",indexPrice:"121.4",
    lastFundingRate:"0.0001",nextFundingTime:now+3600000
  };
  const openInterest = { symbol:"BTCUSDT",openInterest:"1000",time:now };
  const openInterestHistory = [
    { sumOpenInterest:"990",sumOpenInterestValue:"120000",timestamp:now-900000 },
    { sumOpenInterest:"1000",sumOpenInterestValue:"121000",timestamp:now }
  ];

  await page.route("https://**/*", async route => {
    const url = route.request().url();
    let body = null;
    if (url.includes("/api/v3/klines")) body = klines;
    else if (url.includes("/api/v3/exchangeInfo")) body = info;
    else if (url.includes("/api/v3/ticker/24hr")) body = tickers;
    else if (url.includes("/api/v3/aggTrades")) body = trades;
    else if (url.includes("/api/v3/depth")) body = depth;
    else if (url.includes("/fapi/v1/premiumIndex")) body = premiumIndex;
    else if (url.includes("/fapi/v1/openInterest")) body = openInterest;
    else if (url.includes("/futures/data/openInterestHist")) body = openInterestHistory;
    else { await route.continue(); return; }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });

  const base = "http://127.0.0.1:" + address.port;
  await page.goto(base + "/k-prime-research.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => document.querySelector("#status")?.textContent.includes("Research complete."),
    { timeout: 15000 }
  );

  const trustText = await page.locator("#data-trust").innerText();
  if (!trustText.includes("TRUSTED") || !trustText.includes("100 / 100")) {
    throw new Error("Data Trust panel did not render the expected trusted fixture: " + trustText);
  }
  if (await page.locator("#indicator-matrix .metric").count() < 20) {
    throw new Error("Unified indicator matrix did not render the expected indicator cards.");
  }
  const evidenceText = await page.locator("#signal-evidence").innerText();
  if (!evidenceText.includes("Raw engine:")) throw new Error("Signal Evidence Card did not render its raw engine reading.");
  const patternText = await page.locator("#candlestick-patterns").innerText();
  if (patternText.includes("Waiting for candle analysis.")) throw new Error("Candlestick pattern panel did not initialize.");
  const structureText = await page.locator("#market-structure").innerText();
  if (structureText.includes("Waiting for structure analysis.")) throw new Error("Market structure panel did not initialize.");
  const smcText = await page.locator("#smc-analysis").innerText();
  if (smcText.includes("Waiting for SMC analysis.")) throw new Error("SMC panel did not initialize.");
  const profileText = await page.locator("#volume-profile").innerText();
  if (!profileText.includes("POC") && !profileText.includes("Point of Control")) throw new Error("Estimated Volume Profile did not render.");
  const flowText = await page.locator("#order-flow").innerText();
  if (!flowText.includes("CVD") || !flowText.includes("Footprint")) throw new Error("CVD / Footprint panel did not render.");
  const derivativesText = await page.locator("#derivatives").innerText();
  if (!derivativesText.includes("Funding rate") || !derivativesText.includes("Open interest")) throw new Error("Derivatives context did not render.");
  const leagueText = await page.locator("#strategy-league").innerText();
  if (leagueText.includes("Waiting for research.")) throw new Error("Strategy League panel did not leave its initial state.");
  const shadowText = await page.locator("#shadow-mode").innerText();
  if (shadowText.includes("Waiting for shadow observations.")) throw new Error("Shadow Mode panel did not leave its initial state.");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth
  }));
  if (dimensions.document > dimensions.viewport + 2) {
    throw new Error("K-PRIME research page overflows on mobile: " + JSON.stringify(dimensions));
  }
  if (errors.length) throw new Error("Browser page errors: " + errors.join("; "));

  console.log("PASS K-PRIME Research workspace loads mocked closed OHLCV history");
  console.log("PASS Data Trust Score renders TRUSTED 100/100");
  console.log("PASS unified indicator matrix renders");
  console.log("PASS Signal Evidence Card renders current engine evidence");
  console.log("PASS candlestick pattern, confirmed market structure and SMC panels initialize");
  console.log("PASS estimated volume profile, exchange-volume CVD, recent footprint and derivatives context render");
  console.log("PASS Strategy League and Shadow Mode panels initialize");
  console.log("PASS 390px mobile research workspace has no page-level horizontal overflow");
  console.log("PASS no uncaught K-PRIME research browser errors");
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
