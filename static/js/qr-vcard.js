window.buildQRCard = function({first,last="",phone,email,company,role,website,address}) {
    function escapeVCard(value) {
        return String(value).replace(/\\/g, "\\\\").replace(/\r\n?|\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
    }
    const lines = [
        "BEGIN:VCARD", "VERSION:3.0",
        "N:" + escapeVCard(last) + ";" + escapeVCard(first) + ";;;",
        "FN:" + escapeVCard((first + " " + last).trim())
    ];
    if (phone) lines.push("TEL:" + escapeVCard(phone));
    if (email) lines.push("EMAIL:" + escapeVCard(email));
    if (company) lines.push("ORG:" + escapeVCard(company));
    if (role) lines.push("TITLE:" + escapeVCard(role));
    if (website) lines.push("URL:" + escapeVCard(website));
    if (address) lines.push("ADR;TYPE=HOME:;;" + escapeVCard(address) + ";;;;");
    lines.push("END:VCARD");
    return lines.join("\r\n");
}
