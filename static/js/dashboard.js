(() => {
    // Keep the homepage tab consistent even when older HTML is still being served.
    const brand = document.querySelector('.qs-home .qs-top .brand > span:last-child')?.textContent.trim();
    if (brand && document.title !== brand) document.title = brand;

    const search = document.querySelector('#qs-query');
    const clear = document.querySelector('#qs-clear');
    const cards = [...document.querySelectorAll('.qs-item')];
    const filters = [...document.querySelectorAll('[data-category]')];
    const empty = document.querySelector('#qs-no-results');
    const feedback = document.querySelector('#qs-feedback');
    const shortcuts = document.querySelector('#qs-shortcuts');
    const access = document.querySelector('#qs-access');
    let category = 'all';
    let favorites;

    function update() {
        const terms = search.value.toLowerCase().trim().split(/\s+/);
        let count = 0;
        for (const card of cards) {
            const {group, words, name} = card.dataset;
            const haystack = (name + ' ' + words + ' ' + card.querySelector('p').textContent).toLowerCase();
            card.hidden = !(category === 'all' || group.split(' ').includes(category)) ||
                !terms.every(term => haystack.includes(term));
            if (!card.hidden) count++;
        }
        clear.hidden = !search.value;
        clear.previousElementSibling.hidden = !clear.hidden;
        empty.hidden = count > 0;
        feedback.textContent = count === 1 ? '1 matching tool' : count + ' matching tools';
    }
    function selectCategory(key) {
        category = key;
        filters.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.category === key)));
        update();
    }
    function focusResult() {
        cards.find(card => !card.hidden)?.querySelector('a').focus();
    }
    filters.forEach(button => button.addEventListener('click', () => selectCategory(button.dataset.category)));
    search.addEventListener('input', update);
    search.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === 'ArrowDown') {
            e.preventDefault();
            focusResult();
        }
    });
    document.addEventListener('keydown', e => {
        if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && e.target !== search) {
            e.preventDefault();
            search.focus();
            search.select();
        }
    });
    clear.addEventListener('click', () => {
        search.value = '';
        search.focus();
        update();
    });
    empty.querySelector('button').addEventListener('click', () => {
        search.value = '';
        selectCategory('all');
        search.focus();
    });
    function showShortcuts(selector, keys, hint) {
        const target = document.querySelector(selector);
        target.replaceChildren();
        for (const key of keys) {
            const card = cards.find(item => item.dataset.key === key);
            if (!card) continue;
            const link = document.createElement('a');
            link.href = card.querySelector('a').href;
            link.textContent = card.dataset.name;
            target.append(link);
        }
        if (!target.children.length) target.textContent = hint;
    }
    function refresh() {
        favorites = new Set(window.qsPrefs.read('favorites'));
        cards.forEach(card => {
            const button = card.querySelector('.qs-favorite');
            const active = favorites.has(card.dataset.key);
            button.setAttribute('aria-pressed', String(active));
            button.title = active ? 'Remove from favorites' : 'Add to favorites';
        });
        showShortcuts('#qs-stars', favorites, 'Select a star to save a tool here.');
        showShortcuts('#qs-recents', window.qsPrefs.read('recent'), 'Your last four tools will appear here.');
        update();
    }
    access.addEventListener('click', () => {
        shortcuts.hidden = !shortcuts.hidden;
        access.setAttribute('aria-expanded', String(!shortcuts.hidden));
    });
    for (const card of cards) {
        card.querySelector('.qs-favorite').addEventListener('click', () => {
            const {key, name} = card.dataset;
            if (favorites.has(key)) favorites.delete(key);
            else favorites.add(key);
            window.qsPrefs.write('favorites', [...favorites]);
            refresh();
            feedback.textContent = name + (favorites.has(key) ? ' added to favorites in Quick Access' : ' removed from favorites');
        });
    }
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', refresh);
    refresh();
})();
