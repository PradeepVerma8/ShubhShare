(() => {
    const picker = document.querySelector('.convert-picker');
    if (!picker) return;

    function closeMenu(restoreFocus) {
        const menu = picker.querySelector('details[open]');
        if (!menu) return;
        menu.open = false;
        if (restoreFocus) menu.querySelector('summary').focus({preventScroll:true});
    }

    document.addEventListener('click', event => {
        if (!picker.contains(event.target)) closeMenu(false);
        else if (event.target.closest('.tool-card')) closeMenu(true);
    });
    document.addEventListener('focusin', event => {
        if (!event.target.closest('.convert-family[open]')) closeMenu(false);
    });
    picker.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeMenu(true);
        if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        const menu = event.target.closest('details');
        menu.open = true;
        const items = [...menu.querySelectorAll('.tool-card:not(:disabled)')];
        const index = items.indexOf(event.target);
        const next = event.key === 'ArrowDown' ? index + 1 : (index <= 0 ? items.length : index) - 1;
        items[next % items.length]?.focus();
    });
})();
