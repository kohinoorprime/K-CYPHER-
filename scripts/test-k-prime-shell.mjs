import fs from "node:fs";
import assert from "node:assert/strict";
const html=fs.readFileSync("index.html","utf8");
const shell=fs.readFileSync("k-prime-shell.js","utf8");
const bridge=fs.readFileSync("backend/supabase-app-bridge.js","utf8");
const realtimeSql=fs.readFileSync("database/user-data-realtime.sql","utf8");
assert.match(html,/<script src="\\.\\/k-prime-shell\\.js" defer><\\/script>/);
for (const token of ["kp-prime-launch","kp-prime-overlay","data-kp-feature","market","analysis","studio","community","ai","automation","kp-prime-frame","K-PRIME"]) {
  assert.ok(shell.includes(token), `K-PRIME workspace missing ${token}`);
}
for (const legacy of ['[data-kc="studio"]','./intelligence.html','#kc-community-open','./k-mind-chat.html','#kc-automation-open']) {
  assert.ok(shell.includes(legacy), `K-PRIME must preserve integration ${legacy}`);
}
assert.match(shell,/kp-prime-managed/);
assert.match(shell,/One K-PRIME workspace/);
assert.match(shell,/data-kp-feature="analysis"/);
assert.match(shell,/data-kp-feature="ai"/);
assert.match(shell,/frame.src="\\.\\/intelligence\\.html"/);
assert.match(shell,/frame.src="\\.\\/k-mind-chat\\.html"/);
assert.doesNotMatch(shell,/frame.src="\\.\\/index\\.html/);
assert.match(html,/Live exchange data · one combined analysis view · virtual practice balance only; no order execution\\./);
assert.match(bridge,/kcypher-user-data:/);
assert.match(bridge,/table: "user_data"/);
assert.match(bridge,/filter: "user_id=eq\\." \\+ userId/);
assert.match(bridge,/applyRemoteUserData\\(payload\\.new\\)/);
assert.match(html,/kcypher:cloud-remote-update/);
assert.match(html,/remoteWL/);
assert.match(bridge,/if \\(activeUserId && activeUserId !== user\\.id\\) stopUserDataRealtime\\(\\)/);
assert.match(realtimeSql,/alter publication supabase_realtime add table public\\.user_data/i);
console.log("K-PRIME unified workspace and live cloud sync checks passed.");
