// Tool outputs cross only a short-lived, unguessable, same-origin channel.
// Encryption keys and the upload itself stay on the dedicated Send page.
(() => {
    let cancel;
    window.forwardFiles = files => {
        if (location.protocol !== "https:" || !window.isSecureContext || !crypto.subtle ||
                !window.BroadcastChannel) {
            throw new Error("Secure sending needs HTTPS and a current browser. Save locally and use Send files.");
        }
        cancel?.();
        const id = "tool." + Array.from(crypto.getRandomValues(new Uint8Array(32)),
            b => b.toString(16).padStart(2, "0")).join("");
        const port = new BroadcastChannel(id);
        const link = document.createElement("a");
        link.href = "/send#" + id;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className = "btn";
        link.textContent = "Continue to Send files";
        // A user-activated fallback if the browser blocks a tab after async export.
        const button = document.activeElement?.closest("button") || document.getElementById("sendQuickShare");
        (button?.parentElement || document.body).append(link);
        const timer = setTimeout(close, 60000);
        function close() {
            clearTimeout(timer);
            port.close();
            port.onmessage = null;
            link.remove();
            cancel = undefined;
            window.removeEventListener("pagehide", close);
        }
        cancel = close;
        window.addEventListener("pagehide", close);
        port.onmessage = event => {
            if (event.data === "ready") {
                port.postMessage(files);
                close();
            }
        };
        link.click();
    };
})();
