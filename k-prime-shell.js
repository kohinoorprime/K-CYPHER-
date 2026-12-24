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
    #kp-prime-view{display:none;min-height:65vh}
    #kp-prime-view.active{display:block}
    #kp-prime-view-head{display:flex;align-items:center;gap:12px;margin:10px 0 14px}
    #kp-prime-back{min-height:42px;border:1px solid #715a2c;border-radius:10px;background:#211b10;color:#f1d58f;padding:8px 12px;font-weight:800}
    #kp-prime-view-title{color:#e8c875;font-weight:800}
    #kp-prime-frame{display:block;width:100%;height:calc(100dvh - 180px);min-height:480px;border:1px solid #544321;border-radius:14px;background:#fff}
    @media(max-width:560px){#kp-prime-overlay{padding:14px}.kp-prime-item{min-height:84px}#kp-prime-frame{height:calc(100dvh - 170px);min-height:420px}}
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
      <p class="kp-prime-sub">One K-PRIME workspace for the existing K-CYPHER capabilities. Sections stay inside this workspace wherever the current pages support it; planned connections are not shown as live.</p>
      <div class="kp-prime-grid" id="kp-prime-grid" aria-label="K-PRIME features">
        <button class="kp-prime-item" data-kp-feature="market"><strong>K-PRIME Market</strong><span>Market overview, watchlists and public market data.</span></button>
        <button class="kp-prime-item" data-kp-feature="analysis"><strong>K-PRIME Intelligence</strong><span>Indicators, market structure and educational analysis.</span></button>
        <button class="kp-prime-item" data-kp-feature="studio"><strong>K-PRIME Analysis Studio</strong><span>Combined analysis, virtual practice and learning tools.</span></button>
        <button class="kp-prime-item" data-kp-feature="community"><strong>K-PRIME Community</strong><span>One place for discussions and member conversations.</span></button>
        <button class="kp-prime-item" data-kp-feature="ai"><strong>K-PRIME AI Knowledge</strong><span>AI chat and learning resources.</span></button>
        <button class="kp-prime-item" data-kp-feature="automation"><strong>K-PRIME System</strong><span>Automation status and integration roadmap.</span></button>
      </div>
      <section id="kp-prime-view" aria-label="K-PRIME section">
        <div id="kp-prime-view-head"><button type="button" id="kp-prime-back">← K-PRIME Home</button><strong id="kp-prime-view-title">K-PRIME</strong></div>
        <iframe id="kp-prime-frame" title="K-PRIME section" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>
      </section>
    </div>`;
  document.body.appendChild(overlay);
  const grid=overlay.querySelector("#kp-prime-grid");
  const view=overlay.querySelector("#kp-prime-view");
  const frame=overlay.querySelector("#kp-prime-frame");
  const viewTitle=overlay.querySelector("#kp-prime-view-title");
  function showPage(path,title){
    if(!grid||!view||!frame)return;
    grid.style.display="none";
    view.classList.add("active");
    viewTitle.textContent=title;
    frame.title=title;
    frame.src=path;
  }
  function showHome(){
    if(frame)frame.src="about:blank";
    if(view)view.classList.remove("active");
    if(grid)grid.style.display="";
  }
  const close=()=>{showHome();overlay.classList.remove("open");overlay.setAttribute("aria-hidden","true");document.body.style.overflow="";launch.focus()};
  const open=()=>{overlay.classList.add("open");overlay.setAttribute("aria-hidden","false");document.body.style.overflow="hidden";const m=document.getElementById("mnp");if(m)m.classList.remove("open")};
  launch.addEventListener("click",open);
  overlay.querySelector("#kp-prime-close").addEventListener("click",close);
  overlay.querySelector("#kp-prime-back").addEventListener("click",showHome);
  overlay.addEventListener("click",e=>{if(e.target===overlay)close()});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&overlay.classList.contains("open"))close()});
  function activate(selector){const el=document.querySelector(selector);if(el){el.click();return true}return false}
  overlay.addEventListener("click",e=>{
    const item=e.target.closest("[data-kp-feature]");if(!item)return;
    const feature=item.dataset.kpFeature;
    if(feature==="market"){close();return}
    if(feature==="analysis"){showPage("./intelligence.html","K-PRIME Intelligence");return}
    if(feature==="ai"){showPage("./k-mind-chat.html","K-PRIME AI Knowledge");return}
    close();
    if(feature==="studio"){activate('#mnp [data-kc="studio"]');return}
    if(feature==="community"){activate("#kc-community-open");return}
    if(feature==="automation"){activate("#kc-automation-open")}
  });
})();