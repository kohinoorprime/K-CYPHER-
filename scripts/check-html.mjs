import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";

const htmlFiles = [
  "index.html",
  "accuracy-lab.html",
  "community.html",
  "chat.html",
  "intelligence.html",
  "k-mind-chat.html",
  "k-mind.html"
];
const backendScripts = [
  "backend/supabase-client.js",
  "backend/supabase-app-bridge.js"
];
let totalScripts = 0;

for (const file of htmlFiles) {
  const html = readFileSync(file, "utf8");
  const htmlOpen = [...html.matchAll(/<html\b/gi)];
  const htmlClose = [...html.matchAll(/<\/html>/gi)];
  const bodyOpen = [...html.matchAll(/<body\b/gi)];
  const bodyClose = [...html.matchAll(/<\/body>/gi)];

  if (
    htmlOpen.length !== 1 ||
    htmlClose.length !== 1 ||
    !/<html\b[^>]*\blang=["'][^"']+["']/i.test(html)
  ) {
    throw new Error(file + ": expected one HTML root with a language attribute");
  }
  if (!/<head\b/i.test(html) || bodyOpen.length !== 1 || bodyClose.length !== 1) {
    throw new Error(file + ": expected one document head and one body");
  }
  if (bodyClose[0].index > htmlClose[0].index) {
    throw new Error(file + ": body must close before the HTML root");
  }
  if (html.slice(htmlClose[0].index + htmlClose[0][0].length).trim()) {
    throw new Error(file + ": content exists after the closing HTML root");
  }

  const completeScriptBlocks = [...html.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/gi)];
  const withoutCompleteScripts = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  if (/<\/?script\b/i.test(withoutCompleteScripts)) {
    throw new Error(file + ": script tags are not properly paired");
  }

  if (!/<meta\s+charset=/i.test(html)) throw new Error(file + ": missing charset");
  if (!/<meta\s+name=["']viewport["']/i.test(html)) throw new Error(file + ": missing viewport");
  if (!/<title>[^<]+<\/title>/i.test(html)) throw new Error(file + ": missing title");
  if (!/<meta\s+name=["']description["']/i.test(html)) throw new Error(file + ": missing meta description");
  if (!/<h1\b/i.test(html)) throw new Error(file + ": missing primary heading");

  const markupOnly = withoutCompleteScripts;
  const ids = [...markupOnly.matchAll(/\bid=["']([^"']+)["']/gi)].map(match => match[1]);
  const seenIds = new Set();
  const duplicateIds = new Set();
  for (const id of ids) {
    if (seenIds.has(id)) duplicateIds.add(id);
    seenIds.add(id);
  }
  if (duplicateIds.size) {
    throw new Error(file + ": duplicate HTML IDs: " + [...duplicateIds].join(", "));
  }

  const localRefs = [...html.matchAll(/\b(?:href|src)=["']\.\/([^"'?#]+)["']/g)];
  for (const ref of localRefs) {
    if (!existsSync(ref[1])) throw new Error(file + ": missing local resource " + ref[1]);
  }

  let inlineCount = 0;
  completeScriptBlocks.forEach((match, index) => {
    const attrs = match[0].slice(0, match[0].indexOf(">")).replace(/^<script\b/i, "");
    if (/\bsrc\s*=/.test(attrs)) return;
    const type = (attrs.match(/\btype=["']([^"']+)["']/i) || [])[1] || "text/javascript";
    if (!/(java|ecma)script|module/i.test(type)) return;
    const code = match[0].slice(match[0].indexOf(">") + 1).replace(/<\/script>$/i, "");
    new vm.Script(code, { filename: file + ":inline-script-" + (index + 1) });
    totalScripts++;
    inlineCount++;
  });
  if (!inlineCount) throw new Error(file + ": no inline JavaScript found");
  console.log("PASS " + file + " (" + inlineCount + " inline script blocks)");
}

for (const file of backendScripts) {
  new vm.Script(readFileSync(file, "utf8"), { filename: file });
  totalScripts++;
  console.log("PASS " + file);
}

console.log("PASS K-CYPHER syntax and resource checks (" + totalScripts + " JavaScript blocks/files)");
