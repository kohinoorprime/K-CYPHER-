import { readFileSync } from "node:fs";
import vm from "node:vm";

const files = ["index.html", "accuracy-lab.html"];
let totalScripts = 0;

for (const file of files) {
  const html = readFileSync(file, "utf8");
  if (!/<html\\b/i.test(html) || !/<\\/html>/i.test(html)) {
    throw new Error(file + ": missing HTML document root");
  }
  if (!/<body\\b/i.test(html) || !/<\\/body>/i.test(html)) {
    throw new Error(file + ": missing body element");
  }

  const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)];
  if (!scripts.length) throw new Error(file + ": no inline scripts found");

  scripts.forEach((match, index) => {
    const attrs = match[1] || "";
    const type = (attrs.match(/\\btype=["']([^"']+)["']/i) || [])[1] || "text/javascript";
    if (!/(java|ecma)script|module/i.test(type)) return;
    new vm.Script(match[2], { filename: file + ":inline-script-" + (index + 1) });
    totalScripts++;
  });

  console.log("PASS " + file + " (" + scripts.length + " inline script blocks)");
}

console.log("PASS JavaScript syntax check (" + totalScripts + " script blocks)");
