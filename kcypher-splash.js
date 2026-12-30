(()=> {
  "use strict";
  if (document.getElementById("kc-launch-splash")) return;

  const style=document.createElement("style");
  style.id="kc-launch-splash-style";
  style.textContent=`
    #kc-launch-splash{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;padding:24px;background:#030303;color:#f4f0e7;opacity:1;transition:opacity .35s ease}
    #kc-launch-splash.kc-leaving{opacity:0;pointer-events:none}
    #kc-launch-splash video{display:block;width:min(100%,760px);max-height:68dvh;object-fit:contain;background:#030303}
    #kc-launch-splash .kc-login{min-width:210px;min-height:52px;border:1px solid #d8b45b;border-radius:999px;background:linear-gradient(135deg,#f0d58a,#a77b24);color:#171208;font:800 15px/1 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.12em;box-shadow:0 8px 28px #c69b3d2b;cursor:pointer;opacity:0;transform:translateY(10px);transition:opacity .35s ease,transform .35s ease}
    #kc-launch-splash .kc-login.kc-ready{opacity:1;transform:translateY(0)}
    #kc-launch-splash .kc-caption{margin:0;color:#9c927f;font:600 10px/1.5 system-ui,sans-serif;letter-spacing:.24em;text-align:center}
    #kc-launch-splash .kc-fallback{display:none;color:#e8d6a4;font:800 clamp(30px,8vw,62px)/1.1 system-ui,sans-serif;letter-spacing:.17em;text-shadow:0 0 18px #d4b45a66;animation:kc-logo-reveal 1.8s ease both}
    #kc-launch-splash.kc-video-error .kc-fallback{display:block}
    @keyframes kc-logo-reveal{0%{opacity:0;transform:scale(.82);filter:brightness(2)}60%{opacity:1;transform:scale(1.04)}100%{opacity:1;transform:scale(1);filter:brightness(1)}}
    @media(prefers-reduced-motion:reduce){#kc-launch-splash,#kc-launch-splash .kc-login{transition:none}#kc-launch-splash .kc-fallback{animation:none}}
  `;
  document.head.appendChild(style);

  const splash=document.createElement("section");
  splash.id="kc-launch-splash";
  splash.setAttribute("role","dialog");
  splash.setAttribute("aria-label","K-CYPHER opening animation");
  splash.innerHTML='<video id="kc-launch-video" autoplay muted playsinline preload="auto" aria-label="K-CYPHER logo animation"><source src="./kcypher-intro.mp4" type="video/mp4"></video><div class="kc-fallback" aria-hidden="true">K-CYPHER</div><button class="kc-login" id="kc-launch-login" type="button">LOGIN / SIGN IN</button><p class="kc-caption">KOHINOOR CYPHER · MARKET INTELLIGENCE</p>';
  document.body.appendChild(splash);

  const video=splash.querySelector("#kc-launch-video");
  const login=splash.querySelector("#kc-launch-login");
  let finished=false;
  function revealLogin(){
    if(finished)return;
    finished=true;
    login.classList.add("kc-ready");
    login.focus({preventScroll:true});
  }
  video.addEventListener("ended",revealLogin,{once:true});
  video.addEventListener("error",()=>{
    splash.classList.add("kc-video-error");
    window.setTimeout(revealLogin,1900);
  },{once:true});
  const playPromise=video.play();
  if(playPromise&&typeof playPromise.catch==="function"){
    playPromise.catch(()=>{
      splash.classList.add("kc-video-error");
      window.setTimeout(revealLogin,1900);
    });
  }
  window.setTimeout(revealLogin,9000);

  login.addEventListener("click",()=>{
    splash.classList.add("kc-leaving");
    window.setTimeout(()=>{
      splash.remove();
      const account=document.querySelector('[data-kc="acc"]');
      if(account)account.click();
    },360);
  });
})();