(() => {
  "use strict";
  const id = document.currentScript.dataset.analytics;
  const controls = document.getElementById("privacy-controls");
  const blocked = navigator.globalPrivacyControl === true || navigator.doNotTrack === "1";
  function saved(key) {
    try { return localStorage.getItem("qs-" + key + "-consent") === "yes"; }
    catch { return false; }
  }
  function revoke() {
    if (id) window["ga-disable-" + id] = true;
    for (const pair of document.cookie.split(";")) {
      const key = pair.split("=")[0].trim();
      if (!/^_ga(?:_[A-Za-z0-9]+)?$/.test(key)) continue;
      const clear = key + "=; Max-Age=0; Path=/; SameSite=Lax";
      document.cookie = clear;
      document.cookie = clear + "; Domain=" + location.hostname;
    }
  }
  if (controls) {
    const recent = controls.elements.recent;
    const analytics = controls.elements.analytics;
    const blockAds = controls.elements.blockAds;
    const blockPersonalization = controls.elements.blockPersonalization;
    const status = document.getElementById("choice-status");
    controls.hidden = false;
    function sync() {
      recent.checked = saved("recent");
      if (blockAds) blockAds.checked = saved("block-ads");
      if (blockPersonalization) blockPersonalization.checked = saved("block-personalization");
      if (analytics) {
        analytics.checked = !blocked && saved("analytics");
        analytics.disabled = blocked;
      }
    }
    sync();
    if (blocked) status.textContent = "Your browser privacy signal keeps measurement off.";
    function save(event) {
      event.preventDefault();
      const allow = Boolean(analytics?.checked && !blocked);
      try {
        if (blockAds) localStorage.setItem("qs-block-ads-consent", blockAds.checked ? "yes" : "no");
        if (blockPersonalization) localStorage.setItem("qs-block-personalization-consent", blockPersonalization.checked ? "yes" : "no");
        // Saving an unrelated setting while analytics is unavailable must not reset an earlier choice.
        if (analytics || event.currentTarget.id === "decline-optional") {
          localStorage.setItem("qs-analytics-consent", allow ? "yes" : "no");
          if (!allow) revoke();
        }
        localStorage.setItem("qs-recent-consent", recent.checked ? "yes" : "no");
        if (!recent.checked) localStorage.removeItem("quickshare-recent");
        status.textContent = "Choices saved for this browser.";
      } catch {
        sync();
        status.textContent = "Your browser blocked storage. Check site permissions to save a choice.";
      }
    }
    controls.addEventListener("submit", save);
    document.getElementById("decline-optional").addEventListener("click", event => {
      recent.checked = false;
      if (blockAds) blockAds.checked = true;
      if (blockPersonalization) blockPersonalization.checked = true;
      if (analytics) analytics.checked = false;
      save(event);
    });
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", sync);
  }
  // Only an eligible anonymous public response can supply a measurement ID.
  if (!id || blocked || !saved("analytics") || location.protocol !== "https:" ||
      window.top !== window.self || location.search || location.hash) return;
  const disable = () => {
    if (!saved("analytics")) revoke();
  };
  window.addEventListener("storage", disable);
  window.addEventListener("pageshow", disable);
  window.addEventListener("hashchange", () => { window["ga-disable-" + id] = true; });
  window.dataLayer = window.dataLayer || [];
  function tag() { window.dataLayer.push(arguments); }
  tag("consent", "default", {
    analytics_storage: "granted", ad_storage: "denied",
    ad_user_data: "denied", ad_personalization: "denied"
  });
  tag("js", new Date());
  tag("config", id, {
    send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
    cookie_domain: location.hostname, cookie_expires: 0, cookie_flags: "SameSite=Lax;Secure",
    page_location: location.origin + location.pathname, page_referrer: ""
  });
  tag("event", "page_view", {page_location: location.origin + location.pathname, page_referrer: ""});
  const script = document.createElement("script");
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
  script.referrerPolicy = "no-referrer";
  document.head.append(script);
})();
