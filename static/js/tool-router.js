// Workspace controls only supply modes from the server-rendered tool registry.
// User inputs, File objects and secrets never enter history or public links.
(() => {
    const links = Array.from(document.querySelectorAll("#tool-menu [data-tool-id]"));
    const family = document.querySelector("[data-current-tool]").dataset.currentTool;
    const byMode = new Map();
    for (const link of links) {
        const mode = family === "qr" ? link.dataset.toolId : link.dataset.mode;
        if (mode && (family !== "photo" || link.classList.contains("tone-photo")) &&
            (family !== "convert" || link.classList.contains("tone-convert"))) byMode.set(mode,link);
    }
    const metadata = 'meta[name="description"],meta[name="robots"],meta[property^="og:"],meta[name^="twitter:"],link[rel="canonical"],script[type="application/ld+json"]';
    const initial = {
        title:document.title,
        head:Array.from(document.head.querySelectorAll(metadata)),
        intro:document.querySelector(".qs-tool").cloneNode(true),
        help:document.getElementById("route-help").cloneNode(true)
    };
    function render(page) {
        document.title = page.title;
        document.head.querySelectorAll(metadata).forEach(node => node.remove());
        for (const node of page.head) document.head.append(node.cloneNode(true));
        for (const selector of [".seo-breadcrumb",".qs-steps",".qs-tool-heading > div"]) {
            const next = page.intro.querySelector(selector);
            const current = document.querySelector(".qs-tool "+selector);
            if (next && current) current.replaceWith(next.cloneNode(true));
        }
        document.getElementById("route-help").replaceWith(page.help.cloneNode(true));
    }
    let pending;
    async function sync(page,link) {
        pending?.abort();
        pending = null;
        document.getElementById("share-feedback").textContent = "";
        window.publicToolPath = page.url;
        window.dispatchEvent(new Event("toolchange"));
        if (page.original) return render(initial);
        const controller = pending = new AbortController();
        const timeout = setTimeout(()=>controller.abort(),10000);
        const heading = document.getElementById("qs-title");
        const crumb = document.querySelector(".seo-breadcrumb [aria-current]");
        if (crumb) crumb.textContent = link.textContent.trim();
        heading.textContent = link.textContent.trim();
        document.title = heading.textContent + " | SHUBH SHARE";
        const help = document.getElementById("route-help");
        help.hidden = true;
        try {
            const response = await fetch(page.url,{signal:controller.signal,redirect:"error",referrerPolicy:"no-referrer"});
            if (!response.ok) throw Error("Tool information unavailable");
            const doc = new DOMParser().parseFromString(await response.text(),"text/html");
            if (controller !== pending) return;
            const intro = doc.querySelector(".qs-tool");
            const help = doc.getElementById("route-help");
            if (!intro || !help) throw Error("Missing tool information");
            render({title:doc.title,head:doc.head.querySelectorAll(metadata),intro,help});
        } catch {
            if (controller !== pending) return;
            const status = document.getElementById("share-feedback");
            status.textContent = "Could not load instructions. ";
            const retry = document.createElement("button");
            retry.type = "button";
            retry.textContent = "Retry";
            retry.onclick = () => sync(page,link);
            status.append(retry);
        } finally { clearTimeout(timeout); }
    }
    window.bindToolRoutes = function(mode, activate) {
        const route = byMode.get(mode);
        const clean = location.pathname;
        const alias = ["/qr-generator","/converter","/passport"].includes(clean);
        let current = {mode, url:alias && route ? route.getAttribute("href") : clean, original:true, position:0};
        window.publicToolPath = current.url;
        history.replaceState({workspace:current},"");
        function visit(next,restore=false,internal=false) {
            const link = byMode.get(next.mode);
            if (!link || (!restore && next.mode === current.mode)) return;
            if (!internal && activate(next.mode, next.original) === false) {
                if (restore) history.go(current.position - next.position);
                return;
            }
            current = next;
            if (!restore) history.pushState({workspace:next},"",next.url);
            sync(next,link);
        }
        window.addEventListener("popstate", event => {
            const next = event.state?.workspace;
            if (next && next.position !== current.position) visit(next,true);
        });
        return (mode,internal=false) => {
            const link = byMode.get(mode);
            if (link) visit({mode,url:link.getAttribute("href"),position:current.position+1},false,internal);
        };
    };
})();