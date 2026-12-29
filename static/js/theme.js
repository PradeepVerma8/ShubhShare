(() => {
    const root = document.documentElement;
    const fallback = new Map();
    function get(key) {
        try { return localStorage.getItem('quickshare-' + key); }
        catch { return fallback.get(key); }
    }
    function put(key, value) {
        try { localStorage.setItem('quickshare-' + key, value); }
        catch { fallback.set(key, value); }
    }
    function known(ids) {
        const keys = new Set(document.querySelector(".qs-top")?.dataset.registry?.split(" ") || []);
        // Older favorites and recent lists used the generic converter alias.
        return [...new Set(Array.from(ids, id => id === "convert" ? "image-converter" : id))]
            .filter(id => keys.has(id));
    }
    window.qsPrefs = {
        read(key) {
            try {
                if (key === 'recent' && document.querySelector('[data-privacy-choices]') &&
                    localStorage.getItem('qs-recent-consent') !== 'yes') return [];
                return known(JSON.parse(fallback.get(key) ?? get(key) ?? '[]'));
            } catch { return []; }
        },
        write(key, ids) {
            if (key === 'favorites' || key === 'recent') put(key, JSON.stringify(known(ids)));
        }
    };
    function label() {
        const title = root.dataset.theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
        document.querySelectorAll('[data-theme-toggle]').forEach(button => {
            button.setAttribute('aria-label', title);
            button.title = title;
        });
    }
    root.dataset.theme = get('theme') === 'light' ? 'light' : 'dark';
    document.addEventListener('DOMContentLoaded', label);
    window.setQuickShareTheme = theme => {
        root.dataset.theme = theme === 'light' ? 'light' : 'dark';
        put('theme', root.dataset.theme);
        label();
    };
})();
