(() => {
  "use strict";
  const { status, csrf, login, timeout } = document.currentScript.dataset;
  let deadline = Date.now() + Number(timeout) * 1000;
  let timer, trailing, activeRequest;
  let lastSent = 0;
  let checking = false;
  let leaving = false;

  function lock() {
    document.documentElement.style.visibility = "hidden";
  }

  function signIn() {
    if (leaving) return;
    leaving = true;
    lock();
    location.replace(login);
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => check(false), Math.max(0, deadline - Date.now()));
  }

  // Only real input sends a POST. A GET can see activity in another tab or an
  // ongoing upload without keeping an unattended gallery logged in.
  async function check(activity) {
    if (leaving || checking) return;
    checking = true;
    const started = Date.now();
    if (started >= deadline) {
      activity = false;
      lock();
    }
    if (activity) lastSent = started;
    const controller = new AbortController();
    activeRequest = controller;
    const abort = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(status, {
        method: activity ? "POST" : "GET",
        cache: "no-store",
        headers: { "X-CSRF-Token": csrf },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) return signIn();
      if (!response.ok) throw new Error("Session check failed");
      const data = await response.json();
      if (!data.active || !(data.remaining > 0)) return signIn();
      deadline = started + data.remaining * 1000;
      document.documentElement.style.visibility = "";
      schedule();
    } catch {
      if (Date.now() >= deadline) return signIn();
      schedule();
    } finally {
      clearTimeout(abort);
      activeRequest = null;
      checking = false;
    }
  }

  function interacted(event) {
    if (!event.isTrusted || document.hidden || leaving) return;
    if (Date.now() >= deadline) return void check(false);
    clearTimeout(trailing);
    if (!checking && Date.now() - lastSent >= 15000) {
      void check(true);
    } else {
      trailing = setTimeout(() => check(true), 750);
    }
  }

  for (const type of ["pointerdown", "pointermove", "keydown", "input", "wheel", "touchmove"]) {
    document.addEventListener(type, interacted, { passive: true, capture: true });
  }
  // Native dashboard and first-album forms. Workspace handles its own fetch submissions.
  document.addEventListener("submit", event => {
    const form = event.target;
    if (event.defaultPrevented || !form.matches('form[action$="/album"],form[action$="/events/create"]')) return;
    if (form.hasAttribute("aria-busy")) return event.preventDefault();
    const key = document.createElement("input");
    key.type = "hidden";
    key.name = "idempotency_key";
    key.value = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    form.append(key);
    const button = event.submitter || form.querySelector("button[type=submit]");
    if (!button) return;
    const progress = document.createElement("span");
    progress.textContent = " ...";
    button.append(progress);
    form.setAttribute("aria-busy", "true");
    button.disabled = true;
    window.addEventListener("pageshow", () => {
      form.removeAttribute("aria-busy");
      button.disabled = false;
      progress.remove();
      key.remove();
    }, {once:true});
  });
  // Let the logout form finish its redirect, even if a pending activity check
  // would otherwise read the just-deleted session as an idle timeout.
  document.addEventListener("submit", event => {
    if (event.defaultPrevented || !event.target.matches('form[action="/quickevent/logout"]')) return;
    clearTimeout(trailing);
    activeRequest?.abort();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() >= deadline) void check(false);
  });
  window.addEventListener("pagehide", (event) => {
    clearTimeout(trailing);
    if (event.persisted) lock();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) void check(false);
  });
  schedule();
  void check(false);
})();
