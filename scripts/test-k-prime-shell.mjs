import fs from "node:fs";
import assert from "node:assert/strict";
const html=fs.readFileSync("index.html","utf8");
const shell=fs.readFileSync("k-prime-shell.js","utf8");
assert.match(html,/<script src="\.\/k-prime-shell\.js" defer><\/script>/);
for (const token of ["kp-prime-launch","kp-prime-overlay","data-kp-feature","market","analysis","studio","community","ai","automation","kp-prime-frame","kp-prime-back","showPage"]) {
  assert.ok(shell.includes(token), `K-PRIME shell missing ${token}`);
}
for (const legacy of ['[data-kc="studio"]','./intelligence.html','#kc-community-open','./k-mind-chat.html','#kc-automation-open']) {
  assert.ok(shell.includes(legacy), `K-PRIME shell must preserve and route ${legacy}`);
}
assert.match(shell,/kp-prime-managed/);
assert.match(shell,/planned connections are not shown as live/);
assert.match(shell,/showPage\("\.\/intelligence\.html","K-PRIME Intelligence"\)/);
assert.match(shell,/showPage\("\.\/k-mind-chat\.html","K-PRIME AI Knowledge"\)/);
assert.doesNotMatch(shell,/location\.href="\.\/intelligence\.html"/);
console.log("K-PRIME unified entry-point checks passed.");
