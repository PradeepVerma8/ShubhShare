(() => {
    const bar = document.querySelector('.qs-top');
    const menu = document.querySelector('#qs-menu');
    const nav = document.querySelector('#qs-nav');
    const toggle = document.getElementById("tool-toggle");
    const panel = document.getElementById("tool-menu");
    const mobile = matchMedia("(max-width:759px)");
    const steps = document.querySelector(".workflow-steps");
    if (steps) {
        if (mobile.matches || matchMedia("(max-height:800px)").matches) steps.open = false;
        else steps.replaceWith(steps.querySelector(".qs-steps"));
    }
    function setPanel(open) {
        panel.hidden = !open;
        toggle.setAttribute("aria-expanded", String(open));
        if (open) {
            const active = panel.querySelector("[aria-current]");
            for (const group of panel.querySelectorAll("details")) {
                group.open = !mobile.matches || group.contains(active);
            }
            panel.scrollTop = 0;
            const first = mobile.matches ? panel.querySelector("summary, a") : panel.querySelector("a");
            first.focus({ preventScroll: true });
            if (mobile.matches) first.scrollIntoView({block:"nearest"});
        }
    }
    function setOpen(open) {
        menu.setAttribute("aria-expanded", String(open));
        nav.classList.toggle("is-open", open);
        document.documentElement.classList.toggle("nav-open", open && mobile.matches);
        if (!open) setPanel(false);
    }
    function positionPanel() {
        setOpen(false);
        if (mobile.matches) toggle.after(panel);
        else nav.after(panel);
    }
    positionPanel();
    mobile.addEventListener("change", positionPanel);
    menu.addEventListener("click", e => {
        const open = !nav.classList.contains("is-open");
        setOpen(open);
        if (open && e.detail === 0) nav.querySelector("[data-section]").focus({ preventScroll: true });
    });
    toggle.addEventListener("click", () => setPanel(panel.hidden));
    toggle.addEventListener("keydown", e => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setPanel(true);
        }
    });
    panel.addEventListener("keydown", e => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const items = [...panel.querySelectorAll("summary, a")].filter(item => item.getClientRects().length);
        const index = items.indexOf(document.activeElement);
        const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 :
            (index + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items[next].focus();
    });
    document.addEventListener("click", e => {
        if (menu.contains(e.target) || toggle.contains(e.target)) return;
        if (!panel.contains(e.target) || e.target.closest("a")) setOpen(false);
    });
    document.addEventListener("keydown", e => {
        if (e.key !== "Escape") return;
        if (!panel.hidden) { setPanel(false); toggle.focus(); }
        else if (nav.classList.contains("is-open")) { setOpen(false); menu.focus({ preventScroll: true }); }
    });
    document.addEventListener("focusin", e => {
        if (!bar.contains(e.target)) setOpen(false);
        else if (!panel.hidden && !toggle.contains(e.target) && !panel.contains(e.target)) setPanel(false);
    });
    window.addEventListener("pagehide", () => setOpen(false));
    document.querySelector('#qs-theme').addEventListener('click', () => {
        window.setQuickShareTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    });
    if (bar.dataset.home === 'yes') {
        const tools = document.querySelector('#tools');
        const links = nav.querySelectorAll('[data-section]');
        let previous;
        const highlight = current => {
            if (current === previous) return;
            previous = current;
            for (const link of links) {
                if (link.dataset.section === current) link.setAttribute('aria-current', 'location');
                else link.removeAttribute('aria-current');
            }
        };
        // Track a one-pixel band below the sticky header. Reading geometry on
        // pageshow forced a full layout before the first paint on cold loads.
        if ('IntersectionObserver' in window && 'ResizeObserver' in window) {
            let observer, headerHeight, margin;
            function observeSection() {
                if (headerHeight === undefined) return;
                const top = headerHeight + 90;
                const next = `-${top}px 0px ${top + 1 - innerHeight}px 0px`;
                if (margin === next) return;
                margin = next;
                observer?.disconnect();
                observer = new IntersectionObserver(entries => {
                    const entry = entries[entries.length - 1];
                    highlight(entry.isIntersecting ? 'tools' : 'home');
                }, {rootMargin: margin});
                observer.observe(tools);
            }
            new ResizeObserver(([entry]) => {
                headerHeight = Math.round(entry.borderBoxSize?.[0]?.blockSize ?? bar.offsetHeight);
                observeSection();
            }).observe(bar);
            window.addEventListener('resize', observeSection);
        } else {
            const measure = () => {
                const threshold = bar.offsetHeight + 90;
                const bounds = tools.getBoundingClientRect();
                highlight(bounds.top <= threshold && bounds.bottom > threshold ? 'tools' : 'home');
            };
            window.addEventListener('pageshow', measure);
            window.addEventListener('scroll', measure, { passive: true });
            window.addEventListener('resize', measure);
        }
    }
    if (location.hash === "#organizer-login") document.getElementById("organizer-login")?.focus();
    function recordTool() {
        const path = window.publicToolPath || location.pathname + location.search;
        let active;
        for (const link of panel.querySelectorAll("a[data-tool-id]")) {
            const current = link.getAttribute("href") === path;
            if (current) { link.setAttribute("aria-current","page"); active = link.dataset.toolId; }
            else link.removeAttribute("aria-current");
        }
        const workspace = document.querySelector("[data-current-tool]");
        const id = active || bar.dataset.toolKey || workspace?.dataset.currentTool;
        if (!id) return;
        if (bar.hasAttribute("data-privacy-choices")) {
            try { if (localStorage.getItem("qs-recent-consent") !== "yes") return; }
            catch { return; }
        }
        window.qsPrefs.write("recent", [id,...window.qsPrefs.read("recent").filter(key => key !== id)].slice(0,4));
    }
    recordTool();
    window.addEventListener("toolchange", recordTool);
    document.getElementById("share-tool")?.addEventListener("click", async () => {
        const status = document.getElementById("share-feedback");
        const url = location.origin + (window.publicToolPath || (location.pathname === "/pair" || location.pathname === "/connect" ? "/receive" : location.pathname));
        try { await navigator.clipboard.writeText(url); status.textContent = "Tool link copied"; }
        catch { status.textContent = url; }
    });
    document.querySelectorAll('[data-confirm]').forEach(form => {
        form.addEventListener('submit', e => {
            if (!window.confirm(form.dataset.confirm)) e.preventDefault();
        });
    });
})();
