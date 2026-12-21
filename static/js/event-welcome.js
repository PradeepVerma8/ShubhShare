import config from "./event-config.js";

const dialog = document.querySelector(".ss-event-dialog");
const pending = new AbortController();
const {signal} = pending;
let delay;
function cancel() {
    clearTimeout(delay);
    pending.abort();
}

function timestamp(value) {
    const day = value.split("T")[0];
    if (new Date(day).toISOString().slice(0, 10) !== day ||
        !/T.*(Z|[+-]\d\d:\d\d)$/.test(value)) return NaN;
    return Date.parse(value);
}

function openEvent() {
    cancel();
    if (config.enabled !== true || location.pathname !== "/" || location.search || location.hash || document.hidden ||
        document.activeElement !== document.body || document.querySelector("dialog[open], [aria-busy=true]") ||
        [...document.querySelectorAll('[role=dialog], [aria-modal=true]:not(dialog)')].some(el => el.getClientRects().length)) return;

    const start = timestamp(config.startTime);
    const end = timestamp(config.endTime);
    if (!(start < end && Date.now() < end) || !config.eventId.trim()) return;
    const key = "ss-event:" + config.eventId;
    let storage;
    for (const name of ["localStorage", "sessionStorage"]) {
        try {
            if (config.showOncePerEvent && window[name].getItem(key)) return;
            storage = window[name];
            break;
        } catch { /* Storage can be blocked. The module runs once per document. */ }
    }

    const format = options => new Intl.DateTimeFormat("en-IN", {
        timeZone: config.timezone, ...options
    }).format(start);
    const date = format({day:"numeric", month:"short", year:"numeric"}) + ", " + format({weekday:"long"});
    const time = format({hour:"numeric", minute:"2-digit", hour12:true, timeZoneName:"short"})
        .replace(/am|pm/i, value => value.toUpperCase()) + " \u2022 " + config.duration;
    const fields = {...config, date, time};
    for (const label of dialog.querySelectorAll("[data-event]")) {
        const value = fields[label.dataset.event];
        if (typeof value !== "string" || !value.trim()) return;
        label.textContent = value;
    }
    const join = dialog.querySelector(".ss-event-join");
    try {
        const url = new URL(config.eventUrl);
        if (url.protocol === "https:" && !url.username && !url.password) join.href = url.href;
    } catch { /* Keep registration disabled. */ }
    if (!join.hasAttribute("href")) {
        join.setAttribute("role", "link");
        join.setAttribute("aria-disabled", "true");
        join.querySelector("span").textContent = config.unavailable;
    }
    if (/^[\w.-]+\.(svg|webp|png|jpe?g)$/i.test(config.image)) {
        const image = new URL("../images/" + config.image, import.meta.url);
        dialog.querySelector(".ss-event-art").style.backgroundImage = 'url("' + image.href + '"), var(--ss-event-gradient)';
    }

    const previous = document.activeElement;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    const active = new AbortController();
    const options = {signal:active.signal};
    let closing, expiry;
    function finish() {
        clearTimeout(closing);
        clearTimeout(expiry);
        active.abort();
        root.style.overflow = overflow;
        dialog.close();
        previous.focus({preventScroll:true});
    }
    function dismiss() {
        if (closing) return;
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return finish();
        dialog.classList.add("ss-event-leaving");
        closing = setTimeout(finish, 200);
    }
    function checkExpiry() {
        const remaining = end - Date.now();
        if (remaining <= 0) finish();
        else expiry = setTimeout(checkExpiry, Math.min(remaining, 2147483647));
    }

    dialog.showModal();
    root.style.overflow = "hidden";
    window.addEventListener("pagehide", finish, options);
    dialog.addEventListener("close", finish, options);
    dialog.addEventListener("cancel", event => {
        event.preventDefault();
        dismiss();
    }, options);
    dialog.addEventListener("click", event => {
        if (event.target === dialog || event.target.closest(".ss-event-close,.ss-event-skip,.ss-event-join[href]")) dismiss();
    }, options);
    dialog.addEventListener("keydown", event => {
        event.stopPropagation();
        if (event.key !== "Tab") return;
        const first = dialog.querySelector(".ss-event-close");
        const last = dialog.querySelector(".ss-event-skip");
        if (event.target === (event.shiftKey ? first : last)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
        }
    }, options);
    checkExpiry();
    try {
        if (config.showOncePerEvent) storage?.setItem(key, "1");
    } catch { /* This document still shows the event only once. */ }
}

if (config.enabled === true && dialog?.showModal) {
    for (const type of ["pointerdown","keydown","dragenter","paste","pagehide","hashchange","wheel","click"]) {
        window.addEventListener(type, cancel, {capture:true, signal});
    }
    delay = setTimeout(() => {
        try { openEvent(); }
        catch (error) { console.warn("Event welcome unavailable", error); }
    }, config.displayDelay);
}
