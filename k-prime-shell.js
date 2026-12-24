(()=> {
  "use strict";
  const menu=document.getElementById("mnp");
  if(!menu || document.getElementById("kp-prime-launch")) return;
  const targets=[
    menu.querySelector('[data-kc="studio"]'),
    menu.querySelector('a[href="./intelligence.html"]'),
    menu.querySelector("#kc-community-open"),
    menu.querySelector('a[href="./k-mind-chat.html"]'),
    menu.querySelector('a[href="./k-mind.html"]'),
    menu.querySelector("#kc-automation-open")
  ].filter(Boolean);
  targets.forEach(el=>el.classList.add("kp-prime-managed"));
  const style=document.createElement("style");
  style.id="kp-prime-shell-style";
  style.textContent=`
    #mnp .kp-prime-managed{display:none!important}
    #kp-prime-overlay{position:fixed;inset:0;z-index:12000;display:none;background:#080808f5;color:#f4efdf;padding:clamp(14px,3vw,32px);overflow:auto}
    #kp-prime-overlay.open{display:block}
    #kp-prime-shell{max-width:1000px;margin:0 auto}
    #kp-prime-head{display:flex;align-items:center;gap:12px;border-bottom:1px solid #60491f;padding:8px 0 18px}
    #kp-prime-title{font-size:clamp(25px,4vw,36px);font-weight:900;letter-spacing:.06em;color:#e6c477;margin-right:auto}
    .kp-prime-sub{color:#c7bda7;margin:14px 0 22px;line-height:1.55}
    .kp-prime-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:12px}
    .kp-prime-item{min-height:94px;text-align:left;border:1px solid #544321;border-radius:14px;background:#15130f;color:#f4efdf;padding:16px;cursor:pointer}
    .kp-prime-item strong{display:block;color:#e8c875;font-size:16px;margin-bottom:6px}
    .kp-prime-item span{display:block;color:#c4bba9;font-size:13px;line-height:1.4}
    .kp-prime-close{min-height:44px;border:1px solid #715a2c;border-radius:10px;background:#211b10;color:#f1d58f;padding:8px 14px;font-weight:800}
    #kp-prime-launch{--c1:#d6ad55}
    @media(max-width:560px){#kp-prime-overlay{padding:14px}.kp-prime-item{min-height:84px}}
  `;
  document.head.appendChild(style);
  const launch=document.createElement("button");
  launch.type="button";launch.id="kp-prime-launch";launch.className="mi";
  launch.innerHTML='<i class="ic" aria-hidden="true">✦</i><span class="kt">K-PRIME · Unified System</span>';
  const account=menu.querySelector('[data-kc="acc"]');
  if(account) account.insertAdjacentElement("afterend",launch); else menu.prepend(launch);
  const overlay=document.createElement("section");
  overlay.id="kp-prime-overlay";overlay.setAttribute("aria-hidden","true");
  overlay.innerHTML=`
    <div id="kp-prime-shell">
      <header id="kp-prime-head"><div id="kp-prime-title">✦ K-PRIME</div><button type="button" class="kp-prime-close" id="kp-prime-close">Close</button></header>
      <p class="kp-prime-sub">One unified K-CYPHER system. All existing capabilities are accessed here; this hub does not claim planned services are already live.</p>
      <div class="kp-prime-grid" aria-label="K-PRIME features">
        <button class="kp-prime-item" data-kp-feature="market"><strong>Market Dashboard</strong><span>Market overview, watchlists and public market data.</span></button>
        <button class="kp-prime-item" data-kp-feature="analysis"><strong>Crypto Intelligence</strong><span>Indicators, market structure and educational analysis.</span></button>
        <button class="kp-prime-item" data-kp-feature="studio"><strong>Unified Analysis Studio</strong><span>Analysis, simulated practice and learning tools.</span></button>
        <button class="kp-prime-item" data-kp-feature="community"><strong>Community &amp; Chat</strong><span>One place for discussions and member conversations.</span></button>
        <button class="kp-prime-item" data-kp-feature="ai"><strong>AI Knowledge</strong><span>AI chat and learning resources.</span></button>
        <button class="kp-prime-item" data-kp-feature="automation"><strong>System Automation</strong><span>Automation status and integration roadmap.</span></button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const close=()=>{overlay.classList.remove("open");overlay.setAttribute("aria-hidden","true");document.body.style.overflow="";launch.focus()};
  const open=()=>{overlay.classList.add("open");overlay.setAttribute("aria-hidden","false");document.body.style.overflow="hidden";const m=document.getElementById("mnp");if(m)m.classList.remove("open")};
  launch.addEventListener("click",open);
  overlay.querySelector("#kp-prime-close").addEventListener("click",close);
  overlay.addEventListener("click",e=>{if(e.target===overlay)close()});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&overlay.classList.contains("open"))close()});
  function activate(selector){const el=document.querySelector(selector);if(el){el.click();return true}return false}
  overlay.addEventListener("click",e=>{
    const item=e.target.closest("[data-kp-feature]");if(!item)return;
    const feature=item.dataset.kpFeature;close();
    if(feature==="market")return;
    if(feature==="analysis"){location.href="./intelligence.html";return}
    if(feature==="studio"){activate('#mnp [data-kc="studio"]');return}
    if(feature==="community"){activate("#kc-community-open");return}
    if(feature==="ai"){activate('#mnp a[href="./k-mind-chat.html"]');return}
    if(feature==="automation"){activate("#kc-automation-open")}
  });
})();