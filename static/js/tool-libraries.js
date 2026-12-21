// Keep large export-only libraries off the initial path. Only local, pinned assets.
(() => {
    const paths = new Map([
        ["jspdf", "jspdf.umd.min.js"],
        ["jsQR", "jsqr/jsQR.js"],
        ["JSZip", "jszip/jszip.min.js"],
        ["PDFLib", "pdf-lib/pdf-lib.min.js"]
    ]);
    const requests = new Map();
    window.toolLibrary = name => {
        if (!paths.has(name)) throw new Error("Unsupported library");
        if (window[name]) return Promise.resolve(window[name]);
        if (!requests.has(name)) {
            const pending = new Promise((resolve, reject) => {
                const script = document.createElement("script");
                script.src = "/static/vendor/" + paths.get(name);
                script.onerror = () => {
                    script.remove();
                    reject(new Error("Could not load the export tools. Check your connection and retry."));
                };
                script.onload = () => window[name] ? resolve(window[name]) : script.onerror();
                document.head.append(script);
            });
            requests.set(name, pending);
            pending.catch(() => requests.delete(name));
        }
        return requests.get(name);
    };
})();
