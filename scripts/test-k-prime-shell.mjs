import fs from "node:fs";
import assert from "node:assert/strict";
const html=fs.readFileSync("index.html","utf8");
const shell=fs.readFileSync("k-prime-shell.js","utf8");
const bridge=fs.readFileSync("backend/supabase-app-bridge.js","utf8");
const realtimeSql=fs.readFileSync("database/user-data-realtime.sql","utf8");
assert.ok(html.includes('<script src="./k-prime-shell.js" defer></script>'));
for (const token of ["kp-prime-launch","kp-prime-overlay","data-kp-feature","market","signals","ai","automation","kp-prime-frame","K-PRIME"]) {
  assert.ok(shell.includes(token), `K-PRIME workspace missing ${token}`);
}
for (const legacy of ['#trend-engine','#kc-community-open','./k-mind-chat.html','#kc-automation-open']) {
  assert.ok(shell.includes(legacy), `K-PRIME must preserve integration ${legacy}`);
}
assert.ok(shell.includes("kp-prime-managed"));
assert.ok(shell.includes("One K-PRIME workspace"));
assert.ok(shell.includes('id="kp-prime-home"'), "workspace home panel must not be blank");
assert.ok(shell.includes('id="kp-prime-open-market"'), "workspace must provide a market dashboard action");
assert.ok(shell.includes('id="kp-prime-frame" title="K-PRIME workspace" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" hidden'), "K-MIND iframe must stay hidden until selected");
assert.ok(shell.includes('home.hidden=true;frame.hidden=false'), "K-MIND selection must reveal its frame");
assert.ok(shell.includes('home.hidden=false;frame.hidden=true'), "closing K-PRIME must reset the home panel");
assert.ok(shell.includes('data-kp-feature="signals"'));
assert.ok(shell.includes('data-kp-feature="ai"'));
assert.ok(shell.includes('data-kp-feature="community"'));
assert.ok(shell.includes('target.scrollIntoView'));
assert.ok(shell.includes('target.click()'));
assert.ok(!shell.includes('data-kp-feature="studio"'));
assert.ok(shell.includes('frame.src="./k-mind-chat.html"'));
assert.ok(!shell.includes('frame.src="./index.html'));
assert.ok(html.includes("Live exchange data · one combined analysis view · virtual practice balance only; no order execution."));
assert.ok(html.includes('<script src="./backend/k-prime-engine.js"></script>'));
assert.ok(html.includes("renderKPrimeLive(c)"));
assert.ok(html.includes("cacheAt[key]"));
assert.ok(html.includes("STALE / OFFLINE"));
assert.ok(html.includes("window.KPrimeEngine"));
assert.ok(bridge.includes("kcypher-user-data:"));
assert.ok(bridge.includes('table: "user_data"'));
assert.ok(bridge.includes('filter: "user_id=eq." + userId'));
assert.ok(bridge.includes("applyRemoteUserData(payload.new)"));
assert.ok(html.includes("kcypher:cloud-remote-update"));
assert.ok(html.includes("remoteWL"));
assert.ok(bridge.includes("if (activeUserId && activeUserId !== user.id) stopUserDataRealtime()"));
assert.ok(realtimeSql.toLowerCase().includes("alter publication supabase_realtime add table public.user_data"));
console.log("K-PRIME unified workspace and live cloud sync checks passed.");
