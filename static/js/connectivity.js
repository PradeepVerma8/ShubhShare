(() => {
    const banner = document.createElement("div");
    banner.className = "network-notice";
    banner.setAttribute("role", "status");
    banner.hidden = true;
    document.body.append(banner);
    let timer;
    function update() {
        clearTimeout(timer);
        banner.hidden = false;
        banner.textContent = navigator.onLine ? "Back online. Retry any interrupted requests." :
            "Connection lost. Reconnect to send or receive files.";
        if (navigator.onLine) timer = setTimeout(() => { banner.hidden = true; }, 4500);
    }
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    if (!navigator.onLine) update();
    const install = document.getElementById("install-app");
    if (!install || !("serviceWorker" in navigator) || !window.isSecureContext) return;
    window.addEventListener("beforeinstallprompt", event => {
        event.preventDefault();
        install.hidden = false;
        install.onclick = async () => {
            install.hidden = true;
            try { await event.prompt(); }
            catch { banner.textContent = "Use your browser menu to install this app."; banner.hidden = false; }
        };
    });
    window.addEventListener("appinstalled", () => { install.hidden = true; });
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("/sw.js").catch(() => { install.hidden = true; });
    });
})();
