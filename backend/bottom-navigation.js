/* K-CYPHER bottom navigation — additive UI; keeps the existing dashboard and menu intact. */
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
      <a class="kc-nav-item" href="./community.html" data-kc-nav="community" aria-label="Community">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H7l-4 2 1.3-4A7.5 7.5 0 1 1 20 11.5Z"/><path d="M8 11h.01M12 11h.01M16 11h.01"/></svg><span>Community</span>
      </a>
      <button class="kc-nav-item" type="button" data-kc-nav="profile" aria-label="Profile">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c.4-4 3.5-6 8-6s7.6 2 8 6"/></svg><span>Profile</span>
      </button>`;

    const style = document.createElement('style');
    style.id = 'kc-bottom-nav-style';
    style.textContent = `
      .kc-bottom-nav{position:fixed;z-index:9000;left:0;right:0;bottom:0;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));align-items:center;min-height:64px;padding:6px 8px calc(6px + env(safe-area-inset-bottom,0px));background:#fff;border-top:1px solid #E7E3D8;box-shadow:0 -5px 18px rgba(14,21,38,.08);font-family:Inter,system-ui,sans-serif}
      .kc-nav-item{min-width:0;min-height:48px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:4px 2px;border:0;border-radius:12px;background:transparent;color:#647084;text-decoration:none;font:600 10px/1.1 Inter,system-ui,sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent}
      .kc-nav-item svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
      .kc-nav-item.is-active{color:#9A6B12;background:#FBF7EC}
      .kc-nav-item:focus-visible{outline:2px solid #B58A38;outline-offset:2px}
      .kc-bottom-nav-spacer{height:calc(78px + env(safe-area-inset-bottom,0px));width:100%;pointer-events:none}
      @media(min-width:900px){.kc-bottom-nav{left:50%;right:auto;width:min(560px,calc(100% - 32px));transform:translateX(-50%);border:1px solid #E7E3D8;border-bottom:0;border-radius:16px 16px 0 0}}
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
        if (active && item.tagName === 'BUTTON') item.setAttribute('aria-current', 'page');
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
      if (key === 'community') {
        activate(key);
        return;
      }
      event.preventDefault();
      activate(key);
      if (key === 'home') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (key === 'watchlist') {
        const screener = document.getElementById('kc-screener-details');
        if (screener) screener.open = true;
        scrollToElement(document.getElementById('kc-market-screener'));
      } else if (key === 'chart') {
        scrollToElement(document.getElementById('tv'));
      } else if (key === 'profile') {
        const profileButton = document.querySelector('[data-kc="acc"]');
        if (profileButton) profileButton.click();
      }
    });

    window.addEventListener('pageshow', () => {
      if (location.pathname.endsWith('/community.html')) activate('community');
      else activate('home');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountBottomNavigation, { once: true });
  } else {
    mountBottomNavigation();
  }
})();
