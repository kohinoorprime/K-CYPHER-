import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";

const splashScript = await readFile(resolve(process.cwd(), "kcypher-splash.js"));
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body>
  <button id="account" data-kc="acc" type="button">Account</button>
  <script>
    const mode = new URLSearchParams(location.search).get("mode");
    window.accountOpened = false;
    document.getElementById("account").addEventListener("click", () => { window.accountOpened = true; });
    window.KCypherCloud = { client: { auth: { getSession: () => {
      if (mode === "late") return new Promise(resolve => { window.resolveSession = resolve; });
      if (mode === "signed-in") return Promise.resolve({ data: { session: { user: { id: "user-1" } } } });
      return Promise.resolve({ data: { session: null } });
    } } } };
  </script>
  <script src="/kcypher-splash.js"></script>
</body></html>`;

const server = createServer((req, res) => {
  const pathname = new URL(req.url, "http://127.0.0.1").pathname;
  if (pathname === "/") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }
  if (req.url === "/kcypher-splash.js") {
    res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
    res.end(splashScript);
    return;
  }
  res.writeHead(404);
  res.end("Not found");
});
await new Promise(resolveListen => server.listen(0, "127.0.0.1", resolveListen));
const address = server.address();
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${address.port}/?mode=signed-in`);
  await page.waitForSelector("#kc-launch-splash");
  assert.equal(await page.locator("#kc-launch-video").evaluate(video => video.controls), false);
  await page.locator("#kc-launch-video").evaluate(video => video.dispatchEvent(new Event("ended")));
  await page.waitForSelector("#kc-launch-splash", { state: "detached" });
  assert.equal(await page.locator("#kc-launch-login").count(), 0);
  console.log("PASS saved Supabase session skips the login prompt after the logo animation");

  await page.goto(`http://127.0.0.1:${address.port}/?mode=signed-out`);
  await page.waitForSelector("#kc-launch-splash");
  await page.locator("#kc-launch-video").evaluate(video => video.dispatchEvent(new Event("ended")));
  await page.waitForFunction(() => {
    const element = document.querySelector("#kc-launch-login");
    if (!element || !element.classList.contains("kc-ready")) return false;
    const style = getComputedStyle(element);
    return style.display !== "none" && style.visibility === "visible" && Number(style.opacity) >= 0.99;
  });
  const loginState = await page.locator("#kc-launch-login").evaluate(element => ({
    className: element.className,
    visibility: getComputedStyle(element).visibility,
    display: getComputedStyle(element).display,
    opacity: getComputedStyle(element).opacity,
    splashClass: element.parentElement.className,
    splashDisplay: getComputedStyle(element.parentElement).display
  }));
  if (loginState.visibility !== "visible" || loginState.display === "none" ||
      loginState.splashClass.includes("kc-leaving")) {
    throw new Error("Signed-out login prompt did not become visible: " + JSON.stringify(loginState));
  }
  await page.locator("#kc-launch-login").click();
  await page.waitForFunction(() => window.accountOpened === true);
  console.log("PASS signed-out users see Login only after the logo animation and can open account sign-in");

  await page.goto(`http://127.0.0.1:${address.port}/?mode=late`);
  await page.waitForSelector("#kc-launch-splash");
  await page.locator("#kc-launch-video").evaluate(video => video.dispatchEvent(new Event("ended")));
  await page.waitForFunction(() => document.querySelector("#kc-launch-login")?.classList.contains("kc-ready"), { timeout: 7000 });
  await page.evaluate(() => {
    document.dispatchEvent(new Event("kcypher:cloud-ready"));
  });
  await page.waitForSelector("#kc-launch-splash", { state: "detached" });
  assert.equal(await page.locator("#kc-launch-login").count(), 0);
  console.log("PASS delayed authenticated cloud restore upgrades the temporary Login state");
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
