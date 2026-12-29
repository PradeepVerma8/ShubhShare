(() => {
    const button = document.getElementById("qsBackTop");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = window.matchMedia("(max-width: 759px)");
    const controls = "a, button, input, select, textarea, label, summary, video, [role=button], .toast, .preview-modal";
    let pending = false;
    const sheet = document.getElementById("policy-sheet");
    const trigger = document.querySelector(".footer-policies");
    if (sheet?.showModal && trigger && document.querySelector(".mobile-dock")) {
        const links = sheet.nextElementSibling;
        function layoutPolicies() {
            if (mobile.matches) sheet.append(links);
            else {
                sheet.close();
                sheet.after(links);
            }
            trigger.hidden = !mobile.matches;
        }
        trigger.onclick = () => sheet.showModal();
        sheet.addEventListener("click", event => {
            if (event.target.closest("a")) sheet.close();
            if (event.target !== sheet) return;
            const box = sheet.getBoundingClientRect();
            if (event.clientY < box.top || event.clientX < box.left || event.clientX > box.right) sheet.close();
        });
        mobile.addEventListener("change", layoutPolicies);
        layoutPolicies();
    }

    // Keep the floating control out of the way of tool actions and notifications.
    function updatePosition() {
        pending = false;
        const scrollRange = document.documentElement.scrollHeight - window.innerHeight;
        // On phones, wait until the first screen has scrolled away. A keyboard
        // can otherwise lift the fixed button into the middle of the page.
        const threshold = mobile.matches ? window.innerHeight : Math.min(320, window.innerHeight / 2);
        const editing = mobile.matches && document.activeElement?.matches("input, textarea, [contenteditable=true]");
        const show = !editing && window.scrollY > Math.min(threshold, scrollRange / 2);
        if (show) {
            const rect = button.getBoundingClientRect();
            const x = rect.left + rect.width / 2;
            const y = rect.top + rect.height / 2;
            const avoid = mobile.matches ? controls + ", .qs-footer-grid, .qs-footer-base nav" : controls;
            const blocked = [[0, 0], [-17, -17], [17, -17], [-17, 17], [17, 17]].some(([dx, dy]) =>
                document.elementsFromPoint(x + dx, y + dy).some(element =>
                    !button.contains(element) && element.closest(avoid)));
            button.classList.toggle("is-visible", !blocked || button === document.activeElement);
        } else {
            button.classList.remove("is-visible");
        }
    }

    function scheduleUpdate() {
        if (!pending) {
            pending = true;
            requestAnimationFrame(updatePosition);
        }
    }

    button.addEventListener("click", () => {
        const start = document.querySelector("header .brand, main input");
        start?.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: motion.matches ? "instant" : "smooth" });
    });
    button.hidden = false;
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("pageshow", scheduleUpdate);
    document.addEventListener("focusin", scheduleUpdate);
    document.addEventListener("focusout", scheduleUpdate);
    document.body.addEventListener("animationend", scheduleUpdate, { once: true });
    if ("ResizeObserver" in window) new ResizeObserver(scheduleUpdate).observe(document.body);
    const toast = document.querySelector(".toast-region");
    if (toast) new MutationObserver(scheduleUpdate).observe(toast, { childList: true });
    // CSS already hides the button at the top. The initial ResizeObserver
    // notification and pageshow cover first layout and history restoration.
})();
