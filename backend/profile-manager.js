/* K-CYPHER User Profile — uses the existing authenticated account and community-media bucket. */
(() => {
  "use strict";
  const cloud = window.KCypherCloud;
  const accountRoot = document.getElementById("kcx");
  if (!cloud || !accountRoot) return;

  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
  const state = { user: null, profile: {}, avatarPath: "", oldAvatarPath: "", busy: false };

  function status(message, kind) {
    const el = $("kc-profile-msg");
    if (!el) return;
    el.textContent = message || "";
    el.style.color = kind === "error" ? "#B42318" : kind === "success" ? "#067647" : "#475569";
  }

  async function signedAvatar(path) {
    if (!path || !state.user || !path.startsWith(state.user.id + "/avatars/")) return "";
    const { data, error } = await cloud.client.storage.from("community-media").createSignedUrl(path, 3600);
    if (error) throw error;
    return data && data.signedUrl ? data.signedUrl : "";
  }

  async function renderProfile() {
    if (state.busy) return;
    state.busy = true;
    try {
      const user = await cloud.currentUser();
      if (!user) return;
      const [cloudData, chatResult] = await Promise.all([
        cloud.loadCloudData(),
        cloud.client.from("chat_profiles").select("display_name,avatar_url").eq("user_id", user.id).maybeSingle()
      ]);
      const profile = cloudData.profile && typeof cloudData.profile === "object" ? cloudData.profile : {};
      const chatProfile = chatResult.error ? {} : (chatResult.data || {});
      const name = String(profile.name || chatProfile.display_name || (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || (user.email || "").split("@")[0] || "K-CYPHER User").slice(0, 40);
      const path = String(profile.avatar_path || chatProfile.avatar_url || "");
      state.user = user;
      state.profile = profile;
      localStorage.setItem("kc_market_notifications", profile.preferences && profile.preferences.marketNotifications ? "on" : "off");
      state.avatarPath = path.startsWith(user.id + "/avatars/") ? path : "";
      state.oldAvatarPath = state.avatarPath;
      const avatar = state.avatarPath ? await signedAvatar(state.avatarPath).catch(() => "") : "";
      const initials = name.trim().slice(0, 1).toUpperCase() || "K";
      const body = $("kcb");
      if (!body) return;
      body.innerHTML =
        '<section class="kc-k" data-profile-ui="1">' +
          '<div class="kc-h">MY K-CYPHER PROFILE</div>' +
          '<div style="display:flex;align-items:center;gap:14px;margin:4px 0 14px">' +
            (avatar
              ? '<img id="kc-profile-avatar" src="' + esc(avatar) + '" alt="Profile photo" style="width:76px;height:76px;object-fit:cover;border-radius:50%;border:2px solid #C79A2E">'
              : '<div id="kc-profile-avatar-fallback" aria-label="Profile initials" style="width:76px;height:76px;border-radius:50%;display:grid;place-items:center;background:#F3F0E6;border:2px solid #C79A2E;color:#7A570E;font-size:28px;font-weight:800">' + esc(initials) + '</div>') +
            '<div style="min-width:0"><div style="font-size:19px;font-weight:800;overflow-wrap:anywhere">' + esc(name) + '</div><div class="kc-m">Signed-in K-CYPHER member</div>' +
            '<button class="kc-b kc-o kc-sm" type="button" data-profile-action="choose-photo" style="margin-top:8px">Change photo</button>' +
            '<input id="kc-profile-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden></div>' +
          '</div>' +
          '<label for="kc-profile-name">Display name</label><input id="kc-profile-name" maxlength="40" autocomplete="name" value="' + esc(name) + '">' +
          '<label for="kc-profile-bio">Bio</label><textarea id="kc-profile-bio" maxlength="160" placeholder="A short introduction (max 160 characters)">' + esc(profile.bio || "") + '</textarea>' +
          '<label for="kc-profile-website">Website (optional)</label><input id="kc-profile-website" type="url" maxlength="120" placeholder="https://example.com" value="' + esc(profile.website || "") + '">' +
          '<label for="kc-profile-email">Email address</label><input id="kc-profile-email" type="email" value="' + esc(user.email || "") + '" disabled>' +
          '<div id="kc-profile-msg" class="kc-msg" role="status" aria-live="polite"></div>' +
          '<button class="kc-b kc-w" type="button" data-profile-action="save">Save profile</button>' +
        '</section>' +
        '<section class="kc-k" data-settings-ui="1"><div class="kc-h">SETTINGS &amp; PREFERENCES</div>' +
          '<div class="kc-row"><div><b>Market price notifications</b><div class="kc-m">Browser alerts when a saved price alert is reached.</div></div><label style="display:flex;align-items:center;gap:8px;margin:0"><input id="kc-market-notifications" type="checkbox" style="width:22px;height:22px;min-height:22px" ' + (profile.preferences && profile.preferences.marketNotifications ? 'checked' : '') + '><span>On</span></label></div>' +
          '<div class="kc-m" id="kc-notification-status" role="status" aria-live="polite">' + (("Notification" in window) ? ('Browser permission: ' + esc(Notification.permission)) : 'Browser notifications are not supported here.') + '</div>' +
          '<div class="kc-note">Enable the switch, then allow notifications in your browser prompt. This setting controls browser price alerts only; Android push notifications need a separate native setup.</div>' +
          '<div class="kc-row"><div><b>Language</b><div class="kc-m">Choose English or Hindi from the main menu language setting.</div></div></div>' +
          '<div class="kc-row"><div><b>Theme</b><div class="kc-m">The existing approved dashboard design is preserved. Theme switching is not enabled yet.</div></div></div>' +
        '</section>' +
        '<section class="kc-k"><div class="kc-h">ACCOUNT SECURITY</div>' +
          '<label for="kc-profile-password">New password</label><input id="kc-profile-password" type="password" minlength="8" maxlength="72" autocomplete="new-password" placeholder="At least 8 characters">' +
          '<button class="kc-b kc-w kc-o" type="button" data-profile-action="password">Update password</button>' +
          '<div class="kc-note">Your email is shown for reference. Passwords are never displayed or stored in your profile.</div>' +
        '</section>' +
        '<section class="kc-k"><div class="kc-h">ACCOUNT ACTIONS</div>' +
          '<div class="kc-m">Your watchlist, alerts, practice and journal remain connected to your signed-in account.</div>' +
          '<button class="kc-b kc-w kc-o" type="button" data-profile-action="sync">Sync now</button>' +
          '<button class="kc-b kc-w" type="button" data-profile-action="signout" style="margin-top:10px">Sign out</button>' +
        '</section>';
    } catch (error) {
      console.warn("K-CYPHER profile load:", error);
      status(error && error.message ? error.message : "Could not load your profile.", "error");
    } finally {
      state.busy = false;
    }
  }

  async function saveProfile() {
    const name = ($("kc-profile-name")?.value || "").trim();
    const bio = ($("kc-profile-bio")?.value || "").trim();
    const website = ($("kc-profile-website")?.value || "").trim();
    if (!name || name.length > 40) return status("Enter a display name of 1–40 characters.", "error");
    if (bio.length > 160) return status("Bio must be 160 characters or fewer.", "error");
    if (website && !/^https:\/\/[^\s]+$/i.test(website)) return status("Website must be a valid HTTPS address.", "error");
    status("Saving profile…", "info");
    try {
      const profile = Object.assign({}, state.profile, {
        name, bio, website, avatar_path: state.avatarPath,
        updated_at: new Date().toISOString()
      });
      const { error: profileError } = await cloud.saveCloudData({ profile });
      if (profileError) throw profileError;
      const { error: chatError } = await cloud.client.from("chat_profiles").upsert({
        user_id: state.user.id,
        display_name: name,
        avatar_url: state.avatarPath || null
      }, { onConflict: "user_id" });
      if (chatError) throw chatError;
      const { error: metadataError } = await cloud.client.auth.updateUser({ data: { full_name: name } });
      if (metadataError) throw metadataError;
      if (state.oldAvatarPath && state.oldAvatarPath !== state.avatarPath) {
        const { error: removeError } = await cloud.client.storage.from("community-media").remove([state.oldAvatarPath]);
        if (removeError) console.warn("K-CYPHER old avatar cleanup:", removeError);
      }
      state.profile = profile;
      state.oldAvatarPath = state.avatarPath;
      status("Profile saved successfully.", "success");
    } catch (error) {
      status(error && error.message ? error.message : "Profile could not be saved.", "error");
    }
  }

  async function uploadPhoto(file) {
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowed.includes(file.type)) return status("Choose a JPG, PNG, WEBP or GIF image.", "error");
    if (file.size > 5 * 1024 * 1024) return status("Photo must be 5 MB or smaller.", "error");
    status("Uploading profile photo…", "info");
    try {
      const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" })[file.type];
      const path = state.user.id + "/avatars/" + Date.now() + "." + ext;
      const { error } = await cloud.client.storage.from("community-media").upload(path, file, {
        cacheControl: "3600", contentType: file.type, upsert: false
      });
      if (error) throw error;
      state.avatarPath = path;
      const url = await signedAvatar(path);
      const old = $("kc-profile-avatar") || $("kc-profile-avatar-fallback");
      if (old) {
        const img = document.createElement("img");
        img.id = "kc-profile-avatar";
        img.alt = "Profile photo";
        img.src = url;
        img.style.cssText = "width:76px;height:76px;object-fit:cover;border-radius:50%;border:2px solid #C79A2E";
        old.replaceWith(img);
      }
      status("Photo uploaded. Tap Save profile to finish.", "success");
    } catch (error) {
      status(error && error.message ? error.message : "Photo upload failed.", "error");
    }
  }

  accountRoot.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-profile-action]");
    if (!button) return;
    const action = button.dataset.profileAction;
    if (action === "choose-photo") $("kc-profile-file")?.click();
    else if (action === "save") await saveProfile();
    else if (action === "password") {
      const password = $("kc-profile-password")?.value || "";
      if (password.length < 8) return status("New password must contain at least 8 characters.", "error");
      status("Updating password…", "info");
      try {
        const { error } = await cloud.client.auth.updateUser({ password });
        if (error) throw error;
        $("kc-profile-password").value = "";
        status("Password updated successfully.", "success");
      } catch (error) {
        status(error && error.message ? error.message : "Password could not be updated.", "error");
      }
    } else if (action === "sync") {
      status("Syncing account data…", "info");
      try {
        const id = state.user.id;
        await cloud.saveCloudData({
          prac: JSON.parse(localStorage.getItem("kc_" + id + "_prac") || "{}"),
          journal: JSON.parse(localStorage.getItem("kc_" + id + "_jr") || "[]"),
          watchlist: JSON.parse(localStorage.getItem("kp_wl") || "[]"),
          alerts: JSON.parse(localStorage.getItem("kp_al") || "[]"),
          settings: { cardOrder: JSON.parse(localStorage.getItem("kc_order") || "[]") }
        });
        status("Sync completed.", "success");
      } catch (error) {
        status(error && error.message ? error.message : "Sync failed.", "error");
      }
    } else if (action === "signout") {
      status("Signing out…", "info");
      const { error } = await cloud.signOut();
      if (error) status(error.message || "Sign out failed.", "error");
    }
  });

  accountRoot.addEventListener("change", async (event) => {
    if (event.target && event.target.id === "kc-profile-file") {
      uploadPhoto(event.target.files && event.target.files[0]);
      return;
    }
    if (event.target && event.target.id === "kc-market-notifications") {
      const toggle = event.target;
      let enabled = !!toggle.checked;
      if (enabled) {
        if (!("Notification" in window)) {
          enabled = false;
          status("Browser notifications are not supported on this device.", "error");
        } else if (Notification.permission !== "granted") {
          try {
            const permission = await Notification.requestPermission();
            if (permission !== "granted") {
              enabled = false;
              status("Notification permission was not granted. You can enable it in browser site settings.", "error");
            }
          } catch (error) {
            enabled = false;
            status("Could not request notification permission.", "error");
          }
        }
      }
      toggle.checked = enabled;
      localStorage.setItem("kc_market_notifications", enabled ? "on" : "off");
      const preferences = Object.assign({}, state.profile.preferences || {}, { marketNotifications: enabled });
      const nextProfile = Object.assign({}, state.profile, { preferences });
      try {
        const { error } = await cloud.saveCloudData({ profile: nextProfile });
        if (error) throw error;
        state.profile = nextProfile;
        const label = $("kc-notification-status");
        if (label) label.textContent = "Browser permission: " + (("Notification" in window) ? Notification.permission : "unsupported") + " · Preference: " + (enabled ? "On" : "Off");
        status("Notification preference saved.", "success");
      } catch (error) {
        toggle.checked = !!(state.profile.preferences && state.profile.preferences.marketNotifications);
        localStorage.setItem("kc_market_notifications", toggle.checked ? "on" : "off");
        status(error && error.message ? error.message : "Could not save notification preference.", "error");
      }
    }
  });

  const body = $("kcb");
  if (!body) return;
  const observer = new MutationObserver(() => {
    const signedInPanel = body.textContent.includes("SUPABASE ACCOUNT");
    if (!signedInPanel) return;
    if (body.querySelector("[data-profile-ui='1']")) return;
    renderProfile();
  });
  observer.observe(body, { childList: true, subtree: true });
  if (body.textContent.includes("SUPABASE ACCOUNT")) renderProfile();
})();