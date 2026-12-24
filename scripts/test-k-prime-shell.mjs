import fs from "node:fs";
import assert from "node:assert/strict";
const html=fs.readFileSync("index.html","utf8");
const shell=fs.readFileSync("k-prime-shell.js","utf8");
const bridge=fs.readFileSync("backend/supabase-app-bridge.js","utf8");
const realtimeSql=fs.readFileSync("database/user-data-realtime.sql","utf8");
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
assert.match(html,/Live exchange data · one combined analysis view · virtual practice balance only; no order execution\./);
assert.match(bridge,/kcypher-user-data:/);
assert.match(bridge,/table: "user_data"/);
assert.match(bridge,/filter: "user_id=eq\." \+ userId/);
assert.match(bridge,/applyRemoteUserData\(payload\.new\)/);
assert.match(html,/kcypher:cloud-remote-update/);
assert.match(html,/remoteWL/);
assert.match(bridge,/if \(activeUserId && activeUserId !== user\.id\) stopUserDataRealtime\(\)/);
assert.match(realtimeSql,/alter publication supabase_realtime add table public\.user_data/i);
console.log("K-PRIME unified entry point and live cloud sync checks passed.");
