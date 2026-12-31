/* K-CYPHER responsive premium navigation.
 * Mobile uses a bottom dock; desktop uses a compact left rail.
 * Existing dashboard, account, watchlist, chart and unified-community handlers remain authoritative.
 */
(() => {
  'use strict';

  function mountBottomNavigation() {
    if (document.getElementById('kc-bottom-nav')) return;

    const nav = document.createElement('nav');
    nav.id = 'kc-bottom-nav';
    nav.className = 'kc-bottom-nav';
    nav.setAttribute('aria-label', 'Main navigation');
    nav.innerHTML = `
      <button class="kc-nav-item is-active" type="button" data-kc-nav="home" aria-label="Home" aria-current="page">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg><span>Home</span>
      </button>
      <button class="kc-nav-item" type="button" data-kc-nav="watchlist" aria-label="Watchlist">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/></svg><span>Watchlist</span>
      </button>
      <button class="kc-nav-item" type="button" data-kc-nav="chart" aria-label="Chart">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V5M4 19h17M7 15l4-5 3 3 5-7"/></svg><span>Chart</span>
      </button>
      <button class="kc-nav-item" type="button" data-kc-nav="community" aria-label="Community">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H7l-4 2 1.3-4A7.5 7.5 0 1 1 20 11.5Z"/><path d="M8 11h.01M12 11h.01M16 11h.01"/></svg><span>Community</span>
      </button>
      <button class="kc-nav-item" type="button" data-kc-nav="profile" aria-label="Profile">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c.4-4 3.5-6 8-6s7.6 2 8 6"/></svg><span>Profile</span>
      </button>`;

    const style = document.createElement('style');
    style.id = 'kc-bottom-nav-style';
    style.textContent = `
      .kc-bottom-nav{
        position:fixed;z-index:9000;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));
        display:grid;grid-template-columns:repeat(5,minmax(0,1fr));align-items:center;gap:4px;
        min-height:68px;padding:7px 8px;background:linear-gradient(180deg,#171B23,#0D1016);
        border:1px solid #44371F;border-radius:23px;box-shadow:0 12px 34px rgba(0,0,0,.42),inset 0 1px 0 rgba(255,255,255,.04);
        font-family:Inter,system-ui,sans-serif
      }
      .kc-nav-item{
        min-width:0;min-height:50px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
        padding:5px 2px;border:1px solid transparent;border-radius:15px;background:transparent;color:#A3AAB5;
        text-decoration:none;font:600 10px/1.1 Inter,system-ui,sans-serif;cursor:pointer;
        -webkit-tap-highlight-color:transparent;transition:background .18s ease,color .18s ease,border-color .18s ease
      }
      .kc-nav-item svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
      .kc-nav-item.is-active{color:#F0D58D;background:linear-gradient(145deg,#352B18,#211B11);border-color:#725A2C;box-shadow:inset 0 1px 0 rgba(255,255,255,.05)}
      .kc-nav-item:focus-visible{outline:2px solid #E3BD62;outline-offset:2px}
      nav.tb.hm::before{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
      .mnp{background:linear-gradient(180deg,#171B23,#0D1016)!important;border:1px solid #5A4827!important;box-shadow:0 18px 44px rgba(0,0,0,.55),0 0 0 1px rgba(214,174,85,.08)!important;color:#F4F1E8!important}
      .mnp .mi{background:transparent!important;color:#F4F1E8!important;border:1px solid transparent!important}
      .mnp .mi:active,.mnp .mi:focus-visible{background:#302615!important;border-color:#806329!important}
      .mnp .ic{background:linear-gradient(145deg,#E7C66C,#9A762D)!important;color:#171109!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.2)!important}
      .mnp .ml{color:#D6AE55!important;border-color:#44371F!important}
      #kc-community-section{
        color-scheme:dark!important;background:#0D1016!important;color:#F4F1E8!important;border-color:#44371F!important;
        --bg:#090B0F;--panel:#141820;--line:#39301F;--gold:#D6AE55;--gold2:#9A762D;--muted:#A1A8B3;--text:#F4F1E8;--green:#35C78A
      }
      #kc-community-section .room.active{background:#302615;border-color:#9A762D;color:#F4F1E8}
      #kc-community-section .coin{background:linear-gradient(145deg,#E7C66C,#8A641D);color:#171109}
      #kc-community-section .kc-module-head button{background:#171B23;border-color:#9A762D;color:#E6C56F}
      #kc-community-section .gold-btn{background:linear-gradient(145deg,#E7C66C,#9A762D);border-color:#9A762D;color:#151109}
      #kc-community-section .dm-shell{background:#090B0F;border-color:#39301F}
      #kc-community-section .toast{background:#201A10;border-color:#806329;color:#F4F1E8}
      .kc-bottom-nav-spacer{height:calc(88px + env(safe-area-inset-bottom,0px));width:100%;pointer-events:none}
      @media(min-width:1100px){
        .kc-bottom-nav{left:16px;right:auto;top:100px;bottom:18px;width:82px;min-height:0;height:auto;
          grid-template-columns:1fr;grid-auto-rows:minmax(70px,auto);align-content:center;gap:9px;
          padding:12px 8px;border-radius:22px}
        .kc-nav-item{min-height:64px;gap:6px;font-size:10px}
        .kc-nav-item svg{width:23px;height:23px}
        .kc-bottom-nav-spacer{height:0}
        .w{width:min(1500px,calc(100% - 134px))!important;max-width:1500px!important;margin:0 24px 0 max(110px,calc((100vw - 1500px)/2 + 110px))!important;padding:16px 20px 28px!important}
      }
      @media(max-width:380px){.kc-bottom-nav{left:6px;right:6px;padding:6px 4px}.kc-nav-item{font-size:9px}}
      @media(prefers-reduced-motion:reduce){.kc-nav-item{transition:none}}
    `;
    document.head.appendChild(style);
    document.body.appendChild(nav);

    const wrapper = document.querySelector('.w');
    if (wrapper && !wrapper.querySelector('.kc-bottom-nav-spacer')) {
      const spacer = document.createElement('div');
      spacer.className = 'kc-bottom-nav-spacer';
      spacer.setAttribute('aria-hidden', 'true');
      wrapper.appendChild(spacer);
    }

    const items = [...nav.querySelectorAll('[data-kc-nav]')];
    function activate(key) {
      items.forEach(item => {
        const active = item.dataset.kcNav === key;
        item.classList.toggle('is-active', active);
        if (active) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
      });
    }
    function scrollToElement(element) {
      if (!element) return;
      const card = element.closest('.c') || element;
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    nav.addEventListener('click', event => {
      const item = event.target.closest('[data-kc-nav]');
      if (!item) return;
      const key = item.dataset.kcNav;
      activate(key);

      if (key === 'home') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (key === 'watchlist') {
        const screener = document.getElementById('kc-screener-details');
        if (screener) screener.open = true;
        scrollToElement(document.getElementById('kc-market-screener'));
      } else if (key === 'chart') {
        scrollToElement(document.getElementById('tv'));
      } else if (key === 'community') {
        const communityButton = document.getElementById('kc-community-open');
        if (communityButton) communityButton.click();
      } else if (key === 'profile') {
        const profileButton = document.querySelector('[data-kc="acc"]');
        if (profileButton) profileButton.click();
      }
    });

    window.addEventListener('pageshow', () => {
      if (location.hash === '#community' || location.pathname.endsWith('/community.html')) activate('community');
      else activate('home');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountBottomNavigation, { once: true });
  } else {
    mountBottomNavigation();
  }
})();
