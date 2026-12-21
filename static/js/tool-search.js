(() => {
    // Mix Latin format names and Hindi spellings in the same query.
    const spellings = new Map(Object.entries({
        'jpeg':'jpg', 'jpgs':'jpg', 'jpe':'jpg', 'jepg':'jpg', 'webp':'webp',
        'recieve':'receive', 'receve':'receive', 'tranfer':'transfer', 'transfar':'transfer',
        'scannner':'scanner', 'scaner':'scanner', 'convertor':'converter', 'compres':'compress', 'marge':'merge', 'merg':'merge', 'splitt':'split', 'backround':'background', 'remuver':'remover', 'comprss':'compress',
        'watsapp':'whatsapp', 'whatsap':'whatsapp', 'pasport':'passport', 'gallary':'gallery',
        'qrcode':'qr code', 'upiid':'upi', 'fotography':'photography', 'जेपीजी':'jpg', 'जेपीईजी':'jpg', 'पीएनजी':'png', 'पीडीएफ':'pdf',
        'क्यूआर':'qr', 'कोड':'code', 'यूपीआई':'upi', 'फोटो':'photo', 'इमेज':'image',
        'स्कैन':'scan', 'स्कैनर':'scanner', 'से':'to', 'पेमेंट':'payment',
        'कंप्रेस':'compress', 'कम्प्रेस':'compress', 'रिसाइज':'resize', 'साइज':'size'
    }));
    function clean(value) {
        return value.normalize('NFKC').toLowerCase()
            .replace(/\bu[ .-]*p[ .-]*i\b/g, 'upi').replace(/\bq[ .-]+r\b/g, 'qr')
            .replace(/\bwhats[\s-]*app\b/g, 'whatsapp').replace(/\bwi[\s‐‑–-]*fi\b/g, 'wifi').replace(/\u093c/g, '')
            .replace(/\binto\b/g, 'to').replace(/\bupi(?=qr|pay)/g, 'upi ').replace(/\bqr(?=code|scanner)/g, 'qr ')
            .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
    }
    function normalize(value) {
        return clean(value).split(' ').map(word => spellings.get(word) || word).join(' ');
    }
    // Keep conversion directions distinct, even when the same formats appear in both names.
    function matchKey(value) {
        return value.includes(' to ') ? value : value.split(' ').sort().join(' ');
    }
    function indexCard(card) {
        const {name, words = "", search = "", group = ""} = card.dataset;
        const aliases = words.split("|").map(normalize);
        return {card, name:normalize(name), group:group.split(" "),
            exact:[name, ...aliases].map(value => matchKey(normalize(value))),
            keywords:normalize([name, words, search].join(" "))};
    }

    function ranked(cards, query) {
        if (!query) return cards;
        const key = matchKey(query);
        const terms = query.split(" ");
        const directional = /^(jpg|png|webp|pdf) to /.test(query);
        const matches = [];
        for (const item of cards) {
            const exact = item.exact.includes(key);
            if (!exact && !(directional ? item.name.startsWith(query) :
                terms.every(term => item.keywords.includes(term)))) continue;
            const score = item.name === query ? 0 : exact ? 1 : item.name.startsWith(query) ? 2 :
                terms.every(term => item.name.includes(term)) ? 3 : 4;
            matches.push({item, score});
        }
        return matches.sort((a,b) => a.score - b.score).map(match => match.item);
    }
    window.toolSearch = {clean, normalize, matchKey, indexCard, ranked};
    const input = document.getElementById("directory-query");
    if (!input) return;
    const section = input.closest(".seo-directory");
    const clear = document.getElementById("directory-clear");
    const feedback = document.getElementById("directory-count");
    const cards = Array.from(section.querySelectorAll(".seo-related-card"), indexCard);
    const groups = [...section.querySelectorAll(".seo-category")];
    let visible;
    function filter() {
        const query = normalize(input.value);
        const matches = ranked(cards, query);
        const ordered = new Set();
        cards.forEach(({card}) => { card.hidden = true; });
        for (const {card} of matches) {
            card.hidden = false;
            card.parentElement.append(card);
            ordered.add(card.closest(".seo-category"));
        }
        for (const group of groups) group.hidden = !ordered.has(group);
        for (const group of ordered) group.parentElement.append(group);
        visible = [...section.querySelectorAll(".seo-related-card:not([hidden])")];
        clear.hidden = !input.value;
        const sameFormat = query === "jpg to jpg";
        feedback.dataset.hi = visible.length ? visible.length + (visible.length === 1 ? " प्रविष्टि" : " प्रविष्टियाँ") +
            (sameFormat ? " · JPG और JPEG एक ही फ़ॉर्मैट हैं।" : "") :
            "कोई नतीजा नहीं मिला। PDF, PNG या QR खोजें।";
        feedback.textContent = visible.length ? visible.length + (visible.length === 1 ? " directory entry" : " directory entries") +
            (sameFormat ? " · JPG and JPEG are the same format." : "") :
            "No matches. Try a format such as PDF, PNG or QR.";
    }
    input.addEventListener("input",filter);
    clear.onclick = () => { input.value = ""; filter(); input.focus(); };
    section.addEventListener("keydown", e => {
        if (e.isComposing) return;
        const item = e.target.closest(".seo-related-card");
        if (e.key === "Escape") { clear.click(); return; }
        if (!item && e.target !== input) return;
        if (e.key === "Enter" && e.target === input && input.value.trim() && visible.length) visible[0].click();
        else if (["ArrowDown","ArrowUp"].includes(e.key)) {
            e.preventDefault();
            const index = visible.indexOf(item) + (e.key === "ArrowDown" ? 1 : -1);
            (visible[index] || input).focus();
        }
    });
    filter();
})();
