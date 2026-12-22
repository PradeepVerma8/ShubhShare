(() => {
    const {normalize, ranked, indexCard} = window.toolSearch;

    document.addEventListener('DOMContentLoaded', () => {
        const get = id => document.getElementById(id);
        const search = get('qs-query');
        const clear = get('qs-clear');
        const filters = [...document.querySelectorAll('[data-category]')];
        const tools = [...document.querySelectorAll('.qs-item')].map(card => ({
            ...indexCard(card), title:card.querySelector('h3 span')
        }));
        const categories = get('ss-categories');
        get('explore-tools').addEventListener('click', event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            remember();
            if (location.hash !== '#tools') history.pushState(null, '', '#tools');
            search.value = '';
            selectCategory('all');
            setPanel(categories, true);
            remember();
        });
        let visible = [];
        let category = 'primary';
        const compact = matchMedia('(max-width:759px)');
        compact.addEventListener('change', update);

        function update() {
            const query = normalize(search.value);
            const searching = Boolean(search.value.trim());
            visible = searching ? (query ? ranked(tools, query) : []) : tools.filter(({card, group}) =>
                category === 'primary' ? card.hasAttribute('data-primary') : category === 'all' || group.includes(category));
            // The compact layout puts Create QR before Convert files. Keep tab order in sync.
            if (!searching && category === 'primary' && compact.matches) {
                const convert = visible.findIndex(tool => tool.card.dataset.key === 'convert');
                const qr = visible.findIndex(tool => tool.card.dataset.key === 'qr');
                if (convert >= 0 && qr > convert) visible.splice(convert, 0, visible.splice(qr, 1)[0]);
            }
            const count = visible.length;
            const matches = new Set(visible);
            for (const tool of tools) tool.card.hidden = !matches.has(tool);
            const grid = get('ss-results');
            let next = grid.querySelector('.qs-item:not([hidden])');
            for (const {card} of visible) {
                if (card !== next) grid.insertBefore(card, next);
                next = card.nextElementSibling;
                while (next?.hidden) next = next.nextElementSibling;
            }
            clear.hidden = !search.value;
            get('qs-no-results').hidden = count !== 0;
            const feedback = get("qs-feedback");
            feedback.hidden = !searching && category === "primary";
            const sameFormat = query === "jpg to jpg";
            feedback.dataset.hi = count + " शॉर्टकट" + (sameFormat ? " · JPG और JPEG एक ही फ़ॉर्मैट हैं।" : "");
            feedback.textContent = count + (count === 1 ? " shortcut" : " shortcuts") +
                (sameFormat ? " · JPG and JPEG are the same format." : "");
            const heading = get("qs-all").querySelector("span");
            heading.dataset.hi = searching ? "खोज के नतीजे" : category === "primary" ? "लोकप्रिय टूल" : "टूल शॉर्टकट";
            heading.textContent = searching ? "Search results" : category === "primary" ? "Popular tools" : "Tool shortcuts";
            const suggestions = document.querySelector(".qs-suggestions");
            if (suggestions) suggestions.hidden = searching || category !== "primary";
        }
        function selectCategory(key) {
            category = key;
            filters.forEach(button => button.setAttribute('aria-pressed',
                String(!search.value.trim() && button.dataset.category === key)));
            update();
        }
        function setPanel(toggle, open) {
            const panel = get(toggle.getAttribute('aria-controls'));
            panel.hidden = !open;
            toggle.setAttribute('aria-expanded', String(open));
            if (open && toggle === categories) {
                (panel.querySelector('[aria-pressed=true]') || filters[0]).focus({preventScroll:true});
                get('tools').scrollIntoView({block:'start'});
            }
        }
        get('dock-stars').addEventListener('click', () => {
            setPanel(get('qs-access'), true);
            const panel = get('qs-shortcuts');
            panel.tabIndex = -1;
            panel.focus({preventScroll:true});
            panel.scrollIntoView({block:'start'});
        });
        function reset() {
            search.value = '';
            selectCategory('primary');
            setPanel(categories, false);
            search.focus();
        }
        filters.forEach(button => button.addEventListener('click', () => {
            search.value = '';
            selectCategory(button.dataset.category);
        }));
        search.addEventListener('input', () => {
            setPanel(categories, false);
            selectCategory('primary');
        });
        clear.addEventListener('click', reset);
        get('qs-no-results').querySelector('button').addEventListener('click', () => {
            search.value = '';
            selectCategory('all');
            setPanel(categories, true);
        });
        search.addEventListener('keydown', event => {
            if (event.isComposing) return;
            if (event.key === 'Enter' && search.value.trim() && visible.length) {
                event.preventDefault();
                visible[0].card.click();
            } else if (event.key === 'ArrowDown' || event.key === 'Enter') {
                event.preventDefault();
                visible[0]?.card.focus();
            }
        });
        document.addEventListener('keydown', event => {
            if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
            if (['ArrowDown','ArrowUp'].includes(event.key) && event.target.closest('.qs-item')) {
                const position = visible.findIndex(t => t.card === event.target.closest('.qs-item'));
                event.preventDefault();
                const next = position + (event.key === 'ArrowDown' ? 1 : -1);
                if (next < 0) search.focus();
                else visible[Math.min(next, visible.length - 1)]?.card.focus();
            } else if (event.key === 'Escape' && (search.value || category !== 'primary' || !get('ss-filters').hidden)) {
                event.preventDefault();
                reset();
            } else if (event.key === '/' && event.target !== search) {
                event.preventDefault();
                search.focus();
                search.select();
            }
        });

        for (const toggle of [categories, get('qs-access')]) {
            toggle.addEventListener('click', () => {
                setPanel(toggle, toggle.getAttribute('aria-expanded') !== 'true');
            });
        }

        // Use the existing preference IDs, including the single file-transfer shortcut.
        const shortcuts = new Map();
        for (const tool of tools) {
            const {key} = tool.card.dataset;

            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'qs-favorite';
            button.append(get('qs-shortcuts').querySelector('h3 svg').cloneNode(true), document.createElement('span'));
            get('ss-favorites').append(button);
            shortcuts.set(key, {...tool, button});
            button.addEventListener('click', () => {
                const favorites = new Set(window.qsPrefs.read('favorites'));
                const adding = !favorites.has(key);
                if (adding) favorites.add(key);
                else favorites.delete(key);
                window.qsPrefs.write('favorites', [...favorites]);
                refresh();
                get('qs-feedback').hidden = false;
                delete get('qs-feedback').dataset.hi;
                get('qs-feedback').textContent = tool.title.textContent + (adding
                    ? ' added to favorites' : ' removed from favorites');
            });
        }
        function showShortcuts(target, keys, hint) {
            target.replaceChildren();
            for (const key of keys) {
                const tool = shortcuts.get(key);
                if (!tool) continue;
                const link = document.createElement('a');
                link.href = tool.card.href;
                const symbol = tool.card.querySelector('.qs-badge svg').cloneNode(true);
                symbol.setAttribute('width', '18');
                symbol.setAttribute('height', '18');
                link.append(symbol, tool.title.textContent);
                target.append(link);
            }
            if (!target.children.length) target.textContent = hint;
        }
        function refresh() {
            const favorites = window.qsPrefs.read('favorites');
            for (const [key, {button, title}] of shortcuts) {
                button.setAttribute('aria-pressed', String(favorites.includes(key)));
                button.querySelector('span').textContent = title.textContent;
            }
            showShortcuts(get('qs-stars'), favorites, 'Choose tools in Manage favorites.');
            showShortcuts(get('qs-recents'), window.qsPrefs.read('recent'),
                'Your last four tools will appear here.');
            update();
        }
        get("clear-recent").addEventListener("click", () => {
            window.qsPrefs.write("recent", []);
            refresh();
        });
        // Only keep search vocabulary in this entry. Never persist arbitrary
        // pasted strings, URLs, credentials or transfers.
        history.scrollRestoration = 'manual';
        function remember() {
            const value = search.value;
            const known = /^[\p{L}\p{M}\d -]{1,80}$/u.test(value) &&
                normalize(value).split(' ').every(word => word.length <= 20 && tools.some(t => t.keywords.includes(word)));
            history.replaceState({homeTools:{
                query:known ? value : '', category, filters:!get('ss-filters').hidden,
                shortcuts:!get('qs-shortcuts').hidden, scroll:window.scrollY
            }}, '');
        }
        let restoreFrame;
        function restore() {
            cancelAnimationFrame(restoreFrame);
            const saved = history.state?.homeTools;
            if (!saved) return;
            search.value = saved.query;
            selectCategory(saved.category);
            for (const [button, open] of [[categories,saved.filters], [get('qs-access'),saved.shortcuts]]) {
                get(button.getAttribute('aria-controls')).hidden = !open;
                button.setAttribute('aria-expanded', String(open));
            }
            restoreFrame = requestAnimationFrame(() => {
                search.value = saved.query;
                window.scrollTo({top:saved.scroll, behavior:'instant'});
            });
        }
        document.addEventListener('click', event => {
            if (event.target.closest('a[href]')) remember();
        }, true);
        window.addEventListener('pagehide', remember);
        window.addEventListener('pageshow', () => { refresh(); restore(); });
        window.addEventListener('popstate', restore);
        window.addEventListener('storage', refresh);
        if (history.state?.homeTools) restore();
        else if (location.hash === '#tools') {
            selectCategory('all');
            get('ss-filters').hidden = false;
            categories.setAttribute('aria-expanded','true');
        }
        refresh();
    });
})();
