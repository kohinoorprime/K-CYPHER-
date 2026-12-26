/* K-CYPHER mobile menu reliability fix.
 * Isolated enhancement: preserves existing dashboard and menu actions.
 */
(() => {
  "use strict";
  const button = document.getElementById("mn");
  const menu = document.getElementById("mnp");
  if (!button || !menu || button.dataset.kcMenuFix === "1") return;
  button.dataset.kcMenuFix = "1";

  const style = document.createElement("style");
  style.id = "kc-mobile-menu-fix";
  style.textContent = [
    "#mn{position:relative!important;z-index:10002!important;min-width:44px!important;min-height:44px!important;touch-action:manipulation!important;pointer-events:auto!important}",
    "#mnp{z-index:10001!important;max-width:min( min(92vw,360px), calc(100vw - 24px) )!important;max-height:calc(100dvh - 84px)!important;overflow-y:auto!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important}",
    "#mnp.open{display:block!important;visibility:visible!important;opacity:1!important;pointer-events:auto!important}",
    "#mnp button.mi,#mnp a.mi{min-height:44px!important;touch-action:manipulation!important}"
  ].join("\n");
  document.head.appendChild(style);

  const setOpen = (open) => {
    menu.classList.toggle("open", open);
    button.setAttribute("aria-expanded", String(open));
    menu.setAttribute("aria-hidden", String(!open));
  };
  setOpen(false);

  // Capture the trigger before older document-level handlers or overlays can swallow it.
  document.addEventListener("click", (event) => {
    const trigger = event.target && event.target.closest
      ? event.target.closest("#mn")
      : null;
    if (trigger) {
      event.preventDefault();
      event.stopImmediatePropagation();
      setOpen(!menu.classList.contains("open"));
      return;
    }
    if (menu.contains(event.target)) {
      if (event.target.closest("a, [data-act], [data-kc], [data-go]")) {
        setOpen(false);
      }
      return;
    }
    if (menu.classList.contains("open")) setOpen(false);
  }, true);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.classList.contains("open")) {
      setOpen(false);
      button.focus();
    }
  });
})();
