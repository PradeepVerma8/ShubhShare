(() => {
  "use strict";
  const button = document.getElementById("guide-privacy");
  const status = document.getElementById("guide-consent-status");
  const container = document.getElementById("guide-unit");
  const {account, slot, adapter} = document.currentScript.dataset;
  const blocked = () => location.protocol !== "https:" || location.search || location.hash ||
    navigator.globalPrivacyControl || navigator.doNotTrack === "1" || window.top !== window.self;
  if (!button || !container || !status || blocked()) return;

  // The bridge is local. Do not even initialize it on a private fragment or embed.
  let loaded = false, stopped = false, live = "", decision = null, loader;
  function localVeto(includePersonalization = true) {
    try {
      return localStorage.getItem("qs-block-ads-consent") === "yes" ||
        (includePersonalization && decision?.personalized === true &&
         localStorage.getItem("qs-block-personalization-consent") === "yes");
    } catch { return true; }
  }
  if (localVeto() || container.dataset.initialized) return;
  container.dataset.initialized = "true";
  function stop() {
    if (stopped) return;
    stopped = true;
    container.hidden = true;
    container.replaceChildren();
    // Remove the frames and pending loader. Never refresh or refill this page.
    loader?.remove();
    if (loaded) status.textContent = "The ad was removed. No more ads will be requested on this page. Close this tab to unload previously loaded scripts.";
  }
  function reconcile() {
    if (stopped) return;
    if (blocked() || localVeto(false)) return stop();
    if (localVeto() || !live || live !== decision?.tcString ||
        decision.status !== "complete" || decision.tcfReady !== true ||
        decision.googleAdsAllowed !== true || typeof decision.personalized !== "boolean") {
      if (loaded) stop();
      return;
    }
    if (loaded) return;
    loaded = true;
    const unit = document.createElement("ins");
    unit.className = "adsbygoogle";
    unit.style.display = "block";
    Object.assign(unit.dataset, {adClient:account, adSlot:slot, adFormat:"auto", fullWidthResponsive:"true"});
    container.append(unit);
    container.hidden = false;
    loader = document.createElement("script");
    loader.async = true;
    loader.crossOrigin = "anonymous";
    loader.referrerPolicy = "no-referrer";
    loader.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(account);
    loader.onerror = () => { container.hidden = true; };
    document.head.append(loader);
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  }
  function unavailable() {
    status.textContent = "Consent settings are unavailable. Advertising is blocked.";
    stop();
  }
  function initialize() {
    if (stopped || blocked() || localVeto()) return stop();
    const provider = window.quickShareCMP;
    if (typeof window.__tcfapi !== "function" || typeof provider?.open !== "function" ||
        typeof provider.subscribe !== "function") return unavailable();
    button.hidden = false;
    button.onclick = async () => {
      try { await provider.open(); } catch { unavailable(); }
    };
    try {
      // Match both notifications to the same provider record, regardless of delivery order.
      window.__tcfapi("addEventListener", 2, (data, success) => {
        if (success && data?.eventStatus === "cmpuishown") {
          live = "";
          decision = null;
          return;
        }
        live = success === true && data?.cmpStatus === "loaded" &&
          ["tcloaded","useractioncomplete"].includes(data.eventStatus) &&
          typeof data.tcString === "string" && data.purpose?.consents?.[1] === true
          ? data.tcString.trim() : "";
        if (!live) decision = null;
        reconcile();
      });
      provider.subscribe(value => {
        decision = value;
        reconcile();
      });
    } catch { unavailable(); }
  }
  window.addEventListener("pagehide", stop);
  window.addEventListener("storage", event => {
    if (!event.key || (event.key === "qs-block-ads-consent" && event.newValue === "yes")) stop();
    else reconcile();
  });
  for (const event of ["pageshow","hashchange","popstate"]) window.addEventListener(event, reconcile);
  if (adapter) {
    const bridge = document.createElement("script");
    bridge.src = adapter;
    bridge.onload = initialize;
    bridge.onerror = unavailable;
    document.head.append(bridge);
  } else initialize();
})();
