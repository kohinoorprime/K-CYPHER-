import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const server = createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, "http://127.0.0.1").pathname;
    if (pathname === "/backend/supabase-client.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      res.end(mockCloud);
      return;
    }
    if (pathname === "/backend/kmind-free-learning.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      res.end(await readFile(resolve("backend/kmind-free-learning.js")));
      return;
    }
    if (pathname === "/backend/kmind-intelligence.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      res.end(await readFile(resolve("backend/kmind-intelligence.js")));
      return;
    }
    if (pathname !== "/k-mind.html") { res.writeHead(404); res.end("Not found"); return; }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(await readFile(resolve("k-mind.html")));
  } catch { res.writeHead(500); res.end("Test server error"); }
});
const mockCloud = `
(() => {
  const user = { id: "test-user-123" };
  const lessons = [], tests = [], uploads = [], removed = [];
  function query(table) {
    let action = "select", payload = null, filters = [];
    const api = {
      select() { action = "select"; return api; },
      insert(value) { action = "insert"; payload = value; return api; },
      update(value) { action = "update"; payload = value; return api; },
      delete() { action = "delete"; return api; },
      eq(key, value) { filters.push(row => row[key] === value); return api; },
      in(key, values) { filters.push(row => values.includes(row[key])); return api; },
      order() { return api; }, limit() { return api; },
      then(resolve, reject) {
        try {
          const rows = table === "kmind_lessons" ? lessons : tests;
          let result = { data: null, error: null };
          if (action === "insert") {
            for (const value of (Array.isArray(payload) ? payload : [payload])) rows.push({ id: "lesson-" + (rows.length + 1), created_at: new Date().toISOString(), ...value });
          } else {
            const matched = rows.filter(row => filters.every(fn => fn(row)));
            if (action === "select") result.data = matched;
            if (action === "update") matched.forEach(row => Object.assign(row, payload));
            if (action === "delete") for (const row of matched) rows.splice(rows.indexOf(row), 1);
          }
          resolve(result);
        } catch (error) { reject(error); }
      }
    };
    return api;
  }
  window.__mockKmind = { lessons, tests, uploads, removed };
  window.KCypherCloud = {
    currentUser: async () => user,
    client: {
      from: query,
      auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
      storage: { from: () => ({
        upload: async (path, file, options) => { uploads.push({ path, name: file.name, type: file.type, size: file.size, options }); return { error: null }; },
        createSignedUrl: async path => ({ data: { signedUrl: "https://storage.test/signed/" + encodeURIComponent(path) }, error: null }),
        remove: async paths => { removed.push(...paths); return { data: paths, error: null }; }
      }) }
    }
  };
})();
`;
await new Promise(resolveListen => server.listen(0, "127.0.0.1", resolveListen));
const address = server.address();
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push("console: " + message.text()); });
  await page.route("https://cdn.jsdelivr.net/**", route => route.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  await page.addInitScript(mockCloud);
  await page.goto(`http://127.0.0.1:${address.port}/k-mind.html`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "K-MIND", exact: true }).waitFor();
  await page.locator("#cloudStatus, .warning").first().waitFor({ timeout: 10000 }).catch(() => {});
  const startup = await page.evaluate(() => ({ hasCloud: !!window.KCypherCloud, cloudStatus: !!document.querySelector("#cloudStatus"), warning: document.querySelector(".warning")?.textContent || "", scripts: [...document.scripts].map(s => s.src).filter(Boolean) }));
  if (!startup.cloudStatus) throw new Error("K-MIND cloud startup failed: " + JSON.stringify(startup));
  await page.waitForFunction(() => document.querySelector("#cloudStatus")?.textContent.includes("Signed in · K-MIND cloud library synced."));

  let alertText = "";
  page.once("dialog", async dialog => { alertText = dialog.message(); await dialog.accept(); });
  await page.locator("#lessonPhoto").setInputFiles({ name: "too-large.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  if (!alertText.includes("5 MB")) throw new Error("Oversized photo was not rejected");
  if (await page.locator("#lessonPhoto").evaluate(el => el.files.length) !== 0) throw new Error("Oversized photo input was not cleared");

  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=", "base64");
  await page.locator("#lessonPhoto").setInputFiles({ name: "learning-chart.png", mimeType: "image/png", buffer: png });
  await page.locator("#photoNotes").fill("Demo note: chart ke labels ko samajhna.");
  await page.getByRole("button", { name: "Save Photo Note as Pending" }).click();
  await page.getByText("Photo private cloud mein save ho gayi.", { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector("#pendingList img[data-photo-path]")?.src.startsWith("https://storage.test/signed/"));

  const result = await page.evaluate(() => ({
    uploads: window.__mockKmind.uploads,
    lessons: window.__mockKmind.lessons,
    preview: document.querySelector("#pendingList img[data-photo-path]")?.src || "",
    pendingTitle: document.querySelector("#pendingList h3")?.textContent || ""
  }));
  if (result.uploads.length !== 1) throw new Error("Expected exactly one private photo upload");
  if (!result.uploads[0].path.startsWith("test-user-123/")) throw new Error("Photo path is not scoped to the signed-in user");
  if (result.lessons.length !== 1 || result.lessons[0].attachment_path !== result.uploads[0].path) throw new Error("Photo lesson metadata was not saved with its storage path");
  if (!result.preview.startsWith("https://storage.test/signed/")) throw new Error("Private signed preview URL was not rendered");
  if (result.pendingTitle !== "learning-chart.png") throw new Error("Photo lesson did not appear in Pending Approval");
  if (errors.length) throw new Error("Browser errors: " + errors.join("; "));

  console.log("PASS K-MIND loads with a mocked signed-in account");
  console.log("PASS images larger than 5 MB are rejected");
  console.log("PASS valid photo uploads to the signed-in user's private folder");
  console.log("PASS photo lesson metadata is saved as Pending");
  console.log("PASS private signed preview is rendered");
  console.log("PASS no uncaught browser page errors");
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
