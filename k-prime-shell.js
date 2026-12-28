(()=> {
  "use strict";
  const menu=document.getElementById("mnp");
  if(!menu || document.getElementById("kp-prime-launch")) return;
  const targets=[
    menu.querySelector('[data-kc="studio"]'),
    menu.querySelector('[data-kc="acc"]'),
    menu.querySelector('a[href="./intelligence.html"]'),
    menu.querySelector("#kc-community-open"),
    menu.querySelector('a[href="./k-mind-chat.html"]'),
    menu.querySelector('a[href="./k-mind.html"]'),
    menu.querySelector("#kc-kmind-launch"),
    [...menu.querySelectorAll(".ml")].find(el=>el.textContent.trim()==="K-MIND WORKSPACE"),
    menu.querySelector("#kc-automation-open")
  ].filter(Boolean);
  targets.forEach(el=>el.classList.add("kp-prime-managed"));
  const style=document.createElement("style");
  style.id="kp-prime-shell-style";
  style.textContent=`
    #mnp .kp-prime-managed{display:none!important}
    #kp-prime-overlay{position:fixed;inset:0;z-index:12000;display:none;background:#080808f5;color:#f4efdf;padding:clamp(12px,2vw,24px);overflow:auto}
    #kp-prime-overlay.open{display:block}
    #kp-prime-shell{max-width:1180px;margin:0 auto}
    #kp-prime-head{display:flex;align-items:center;gap:12px;border-bottom:1px solid #60491f;padding:8px 0 14px}
    #kp-prime-title{font-size:clamp(25px,4vw,36px);font-weight:900;letter-spacing:.06em;color:#e6c477;margin-right:auto}
    .kp-prime-sub{color:#c7bda7;margin:12px 0;line-height:1.5}
    #kp-prime-nav{display:flex;gap:8px;overflow-x:auto;padding:4px 0 12px;scrollbar-width:none}
    #kp-prime-nav::-webkit-scrollbar{display:none}
    .kp-prime-tab{flex:0 0 auto;min-height:44px;border:1px solid #544321;border-radius:11px;background:#15130f;color:#e8c875;padding:9px 14px;font-weight:800;cursor:pointer}
    .kp-prime-tab[aria-current="page"]{background:linear-gradient(145deg,#e8c875,#a77b24);border-color:#e8c875;color:#151108}
    .kp-prime-close{min-height:44px;border:1px solid #715a2c;border-radius:10px;background:#211b10;color:#f1d58f;padding:8px 14px;font-weight:800}
    #kp-prime-view{display:block;min-height:70vh;border:1px solid #544321;border-radius:14px;background:#fff;overflow:hidden}
    #kp-prime-view-head{display:flex;align-items:center;gap:12px;padding:10px 14px;background:#15130f;border-bottom:1px solid #544321}
    #kp-prime-view-title{color:#e8c875;font-weight:800}
    #kp-prime-home{min-height:calc(100dvh - 240px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:28px;text-align:center;background:#0d0c09;color:#f4efdf}
    #kp-prime-home[hidden],#kp-prime-frame[hidden]{display:none!important}
    #kp-prime-home p{max-width:620px;color:#c7bda7;line-height:1.6;margin:0}
    #kp-prime-open-market{min-height:44px;border:1px solid #e8c875;border-radius:10px;background:linear-gradient(145deg,#e8c875,#a77b24);color:#151108;padding:10px 18px;font-weight:900;cursor:pointer}
    #kp-prime-frame{display:block;width:100%;height:calc(100dvh - 190px);min-height:480px;border:0;background:#fff}
    @media(max-width:560px){#kp-prime-overlay{padding:10px}#kp-prime-nav{margin:0 -2px}#kp-prime-view{min-height:70vh}#kp-prime-frame{height:calc(100dvh - 190px);min-height:420px}}
  `;
  document.head.appendChild(style);
  const launch=document.createElement("button");
  launch.type="button";launch.id="kp-prime-launch";launch.className="mi";
  launch.innerHTML='<i class="ic" aria-hidden="true">✦</i><span class="kt">K-PRIME · Unified System</span>';
  const account=menu.querySelector('[data-kc="acc"]');
  if(account)account.insertAdjacentElement("afterend",launch);else menu.prepend(launch);
  const overlay=document.createElement("section");
  overlay.id="kp-prime-overlay";overlay.setAttribute("aria-hidden","true");
  overlay.innerHTML=`
    <div id="kp-prime-shell">
      <header id="kp-prime-head"><div id="kp-prime-title">✦ K-PRIME</div><button type="button" class="kp-prime-close" id="kp-prime-close">Close</button></header>
      <p class="kp-prime-sub">One K-PRIME workspace. All connected capabilities use the same identity and navigation; market data and account services remain on their existing live sources.</p>
      <nav id="kp-prime-nav" aria-label="K-PRIME workspace">
        <button class="kp-prime-tab" type="button" data-kp-feature="market" aria-current="page">Market</button>
        <button class="kp-prime-tab" type="button" data-kp-feature="trading">Trading</button>
        <button class="kp-prime-tab" type="button" data-kp-feature="signals">Signals</button>
        <button class="kp-prime-tab" type="button" data-kp-feature="intelligence">Insights</button>
        <button class="kp-prime-tab" type="button" data-kp-feature="research">Research &amp; Risk</button>
        <button class="kp-prime-tab" type="button" data-kp-feature="community">Community</button>
        <button class="kp-prime-tab" type="button" data-kp-feature="ai">K-MIND</button>
        <button class="kp-prime-tab" type="button" data-kp-feature="automation">System</button>
        <button class="kp-prime-tab" type="button" data-kp-feature="account">Account</button>
      </nav>
      <section id="kp-prime-view" aria-label="K-PRIME workspace view">
        <div id="kp-prime-view-head"><strong id="kp-prime-view-title">K-PRIME Market Dashboard</strong></div>
        <div id="kp-prime-home"><strong>One workspace. One intelligence system.</strong><p>Choose a module above. Market returns to the live dashboard; Insights and Research &amp; Risk open here. Trading, Community and K-MIND keep using their existing unified screens.</p><button type="button" id="kp-prime-open-market">Return to Market Dashboard</button></div>
        <iframe id="kp-prime-frame" title="K-PRIME workspace" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" hidden></iframe>
      </section>
    </div>`;
  document.body.appendChild(overlay);
  const frame=overlay.querySelector("#kp-prime-frame");
  const home=overlay.querySelector("#kp-prime-home");
  const viewTitle=overlay.querySelector("#kp-prime-view-title");
  const tabs=[...overlay.querySelectorAll("[data-kp-feature]")];
  let active="market";
  function restoreDashboard(){
    if(typeof window.KCypherCommunityView==="function")window.KCypherCommunityView(false);
  }
  function openExisting(target){
    restoreDashboard();
    close();
    if(target&&typeof target.click==="function")target.click();
  }
  function selectTab(feature){
    active=feature;
    tabs.forEach(tab=>tab.setAttribute("aria-current",tab.dataset.kpFeature===feature?"page":"false"));
    if(feature==="market"){
      restoreDashboard();
      viewTitle.textContent="K-PRIME Market Dashboard";
      close();
      window.scrollTo({top:0,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
      return;
    }
    if(feature==="trading"){
      openExisting(menu.querySelector('[data-kc="studio"]'));
      return;
    }
    if(feature==="signals"){
      restoreDashboard();
      close();
      const target=document.querySelector("#trend-engine");
      if(target)target.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
      return;
    }
    if(feature==="intelligence"||feature==="research"){
      restoreDashboard();
      viewTitle.textContent=feature==="intelligence"
        ?"K-CYPHER · Market Intelligence"
        :"K-PRIME · Research, Risk & Backtesting";
      home.hidden=true;frame.hidden=false;
      frame.title=feature==="intelligence"?"K-CYPHER Market Intelligence":"K-PRIME Research & Risk";
      frame.src=feature==="intelligence"?"./intelligence.html":"./k-prime-research.html";
      return;
    }
    if(feature==="community"){
      openExisting(menu.querySelector("#kc-community-open"));
      return;
    }
    if(feature==="ai"){
      const target=document.getElementById("kc-kmind-launch")
        ||menu.querySelector('a[href="./k-mind-chat.html"]');
      openExisting(target);
      return;
    }
    if(feature==="automation"){
      openExisting(document.querySelector("#kc-automation-open"));
      return;
    }
    if(feature==="account"){
      openExisting(menu.querySelector('[data-kc="acc"]'));
    }
  }
  frame.addEventListener("load",()=>{
    try{
      const doc=frame.contentDocument;
      if(!doc)return;
      doc.addEventListener("click",event=>{
        const link=event.target.closest('a[href="./index.html"],a[href="index.html"]');
        if(!link)return;
        event.preventDefault();
        restoreDashboard();
        close();
      },true);
    }catch(_){}
  });
  function open(){
    overlay.classList.add("open");
    overlay.setAttribute("aria-hidden","false");
    document.body.style.overflow="hidden";
    const m=document.getElementById("mnp");if(m)m.classList.remove("open");
  }
  function close(){
    overlay.classList.remove("open");
    overlay.setAttribute("aria-hidden","true");
    document.body.style.overflow="";
    frame.src="about:blank";
    home.hidden=false;frame.hidden=true;
    launch.focus();
  }
  overlay.querySelector("#kp-prime-open-market").addEventListener("click",()=>selectTab("market"));
  launch.addEventListener("click",open);
  overlay.querySelector("#kp-prime-close").addEventListener("click",close);
  tabs.forEach(tab=>tab.addEventListener("click",()=>selectTab(tab.dataset.kpFeature)));
  overlay.addEventListener("click",e=>{if(e.target===overlay)close()});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&overlay.classList.contains("open"))close()});
})();
