/* Android UMP privacy-options menu integration. Hidden on ordinary web browsers. */
(() => {
  "use strict";
  const button = document.getElementById("kc-privacy-options");
  const bridge = window.KCypherPrivacyBridge;
  if (!button || !bridge ||
      typeof bridge.isPrivacyOptionsRequired !== "function" ||
      typeof bridge.openPrivacyOptions !== "function") {
    if (button) { button.hidden = true; button.style.display = "none"; }
    return;
  }

  const refresh = () => {
    try {
      button.hidden = !bridge.isPrivacyOptionsRequired();
      button.style.display = button.hidden ? "none" : "flex";
    } catch (_) {
      button.hidden = true;
      button.style.display = "none";
    }
  };

  button.addEventListener("click", () => {
    try {
      bridge.openPrivacyOptions();
    } catch (_) {
      refresh();
    }
  });

  window.KCypherPrivacyOptions = { refresh };
  refresh();
})();
