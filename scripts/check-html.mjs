import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";

const htmlFiles = ["index.html", "accuracy-lab.html", "community.html", "chat.html", "intelligence.html"];
const backendScripts = ["backend/supabase-client.js", "backend/supabase-app-bridge.js"];
let totalScripts = 0;

for (const file of htmlFiles) {
  const html = readFileSync(file, "utf8");
  if (!/<html\b[^>]*\blang=["'][^"']+["']/i.test(html) || !/<\/html>/i.test(html)) {
    throw new Error(file + ": missing HTML root or language");
  }
  if (!/<head\b/i.test(html) || !/<body\b/i.test(html) || !/<\/body>/i.test(html)) {
    throw new Error(file + ": missing document head or body");
  }
  if (!/<meta\s+charset=/i.test(html)) throw new Error(file + ": missing charset");
  if (!/<meta\s+name=["']viewport["']/i.test(html)) throw new Error(file + ": missing viewport");
  if (!/<title>[^<]+<\/title>/i.test(html)) throw new Error(file + ": missing title");
  if (!/<meta\s+name=["']description["']/i.test(html)) throw new Error(file + ": missing meta description");
  if (!/<h1\b/i.test(html)) throw new Error(file + ": missing primary heading");

  const localRefs = [...html.matchAll(/\b(?:href|src)=["']\.\/([^"'?#]+)["']/g)];
  for (const ref of localRefs) {
    if (!existsSync(ref[1])) throw new Error(file + ": missing local resource " + ref[1]);
  }

  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  let inlineCount = 0;
  scripts.forEach((match, index) => {
    const attrs = match[1] || "";
    if (/\bsrc\s*=/.test(attrs)) return;
    const type = (attrs.match(/\btype=["']([^"']+)["']/i) || [])[1] || "text/javascript";
    if (!/(java|ecma)script|module/i.test(type)) return;
    new vm.Script(match[2], { filename: file + ":inline-script-" + (index + 1) });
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
