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
        const category = card.closest(".seo-category")?.querySelector("h3")?.textContent || group;
        return {card, href:card.getAttribute("href"), name:normalize(name), group:group.split(" "),
            category:normalize(category), aliases:aliases.map(matchKey),
            keywords:normalize([name, words, search].join(" "))};
    }

    const pdfOrder = ["/merge-pdf", "/split-pdf", "/compress-pdf", "/jpg-to-pdf", "/png-to-pdf",
        "/pdf-to-jpg", "/pdf-to-png", "/pdf-to-image", "/image-to-pdf", "/scanner", "/document-scanner"];
    function ranked(cards, query) {
        const size = query.match(/^(?:photo |image )?(1|10|50|100|200|500) *kb(?: photo| image)?$/);
        for (const {card, href} of cards) {
            if (href !== "/image-compressor") continue;
            const destination = size ? href + "?target=" + Number(size[1])*1024 : href;
            if (card.getAttribute("href") !== destination) card.setAttribute("href", destination);
        }
        if (size) return cards.filter(item => item.href === "/image-compressor");
        if (!query) return cards;
        if (matchKey(query) === "file transfer") {
            return cards.filter(item => item.href === "/send" || item.href === "/file-transfer");
        }
        const key = matchKey(query);
        const terms = query.split(" ");
        const directional = /^(jpg|png|webp|pdf) to /.test(query);
        const matches = [];
        for (const item of cards) {
            if (key === "it support" && !item.name.includes("it support")) continue;
            const exact = matchKey(item.name) === key;
            const alias = item.aliases.includes(key);
            if (key === "qr scanner" && !exact && !alias && !item.name.startsWith("qr scanner")) continue;
            const inName = terms.every(term => item.name.includes(term));
            // A QR export format is not a document conversion tool.
            if (terms.includes("pdf") && !item.name.includes("pdf") && (!alias || query === "pdf")) continue;
            if (directional && !alias && !item.name.startsWith(query)) continue;
            const pdfIndex = query === "pdf" ? pdfOrder.indexOf(item.href) : -1;
            const score = pdfIndex >= 0 ? pdfIndex : item.name === query ? 0 : item.name.startsWith(query) ? 1 :
                exact || inName ? 2 : item.category.includes(query) ? 3 :
                alias ? 4 : terms.every(term => item.keywords.includes(term)) ? 5 : -1;
            if (score < 0) continue;
            matches.push({item, score});
        }
        const seen = new Set();
        return matches.sort((a,b) => a.score - b.score).filter(({item}) => {
            const url = item.card.getAttribute("href");
            const destination = url.replace(/^\/converter(?=\?|$)/, "/image-converter");
            if (seen.has(destination)) return false;
            seen.add(destination);
            return true;
        }).map(match => match.item);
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
