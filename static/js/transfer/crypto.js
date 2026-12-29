// SHUBH SHARE v1: a fixed COSE_Encrypt0 profile (RFC 9052 §5.2–5.3, RFC 9053 §4.1).
// No general CBOR parser: accept exactly one tag, algorithm, IV and byte-string layout.
(() => {
    "use strict";
    const encoder = new TextEncoder();
    const decoder = new TextDecoder("utf-8", {fatal: true});
    const prefix = Uint8Array.of(0xd0, 0x83, 0x43, 0xa1, 1, 3, 0xa1, 5, 0x4c);
    const metaSize = 2048;
    const headerSize = 26;
    const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
    const random = size => window.crypto.getRandomValues(new Uint8Array(size));
    const encode = bytes => btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

    function requireValid(value) {
        if (!value) throw new Error("Invalid encrypted file");
    }
    function params(room, batch, id, iv) {
        for (const part of [room, batch, id]) requireValid(/^[0-9a-f]{32}$/.test(part));
        // Enc_structure = ["Encrypt0", h'a10103', bstr("SS1" || room || batch || file)].
        // Three fixed-width ASCII hex IDs. External AAD is always 99 bytes.
        const additionalData = Uint8Array.of(0x83, 0x68, ...encoder.encode("Encrypt0"),
            0x43, 0xa1, 1, 3, 0x58, 99, ...encoder.encode("SS1" + room + batch + id));
        return {name: "AES-GCM", iv, additionalData, tagLength: 128};
    }
    async function importRaw(bytes, usages) {
        try {
            return await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, usages);
        } finally {
            bytes.fill(0);
        }
    }
    async function readKey(value) {
        requireValid(/^[A-Za-z0-9_-]{43}$/.test(value));
        const raw = Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/") + "="),
            c => c.charCodeAt(0));
        if (raw.length !== 32 || encode(raw) !== value) { raw.fill(0); requireValid(false); }
        return importRaw(raw, ["decrypt"]);
    }
    // A separate authenticated label lets a paired browser show a name without
    // fetching any file bytes or generating a download receipt.
    function nameParams(room, batch, id, iv) {
        return {name:"AES-GCM", iv, additionalData:encoder.encode("SS1-name/" + room + "/" + batch + "/" + id)};
    }
    async function openLabel(room, file, key) {
        const value = file.sealedName;
        requireValid(typeof value === "string" && /^[A-Za-z0-9_-]{123,2600}$/.test(value));
        const bytes = Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
        const params = nameParams(room, file.batch, file.id, bytes.subarray(0, 12));
        const plain = new Uint8Array(await crypto.subtle.decrypt(params, key, bytes.subarray(12)));
        try {
            const label = JSON.parse(decoder.decode(plain));
            const [name, ...earlier] = Array.isArray(label) ? label : [label];
            requireValid(typeof name === "string" && name.length > 0);
            requireValid(earlier.every(id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id)));
            return {name:name.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, "_"), earlier};
        } finally {
            plain.fill(0);
        }
    }
    async function openName(room, file, key) {
        return (await openLabel(room, file, key)).name;
    }
    async function createBatch() {
        const raw = random(32);
        const secret = encode(raw);
        const key = await importRaw(raw, ["encrypt"]);
        const issued = new Set();
        function nextIV() {
            const iv = random(12);
            requireValid(!issued.has(hex(iv)));
            issued.add(hex(iv));
            return iv;
        }
        async function sealName(name, room, batch, id, earlier) {
            const iv = nextIV();
            let text = encoder.encode(JSON.stringify(name));
            // Older servers publish one batch per upload. Keep the references
            // inside the authenticated label and within the existing header budget.
            if (earlier?.length) {
                const fit = Math.floor((1920 - text.length - 2) / 35);
                if (fit > 0) text = encoder.encode(JSON.stringify([name, ...earlier.slice(-fit)]));
            }
            const padded = new Uint8Array(Math.ceil(text.length / 64) * 64).fill(32);
            padded.set(text);
            text.fill(0);
            try {
                const sealed = await crypto.subtle.encrypt(nameParams(room, batch, id, iv), key, padded);
                return encode(new Uint8Array([...iv, ...new Uint8Array(sealed)]));
            } finally {
                padded.fill(0);
            }
        }
        return {
            secret,
            async seal(file, room, batch, part = null) {
                const id = part?.id || hex(random(16));
                const iv = nextIV();
                const proof = encode(random(24));
                const commitment = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(proof))));
                const metadata = encoder.encode(JSON.stringify({name:file.name, type:file.type, proof, ...(part && {index:part.index, length:part.length})}));
                requireValid(metadata.length <= metaSize);
                const plain = new Uint8Array(metaSize + file.size);
                try {
                    plain.fill(32, 0, metaSize);
                    plain.set(metadata);
                    const source = new Uint8Array(await file.arrayBuffer());
                    plain.set(source, metaSize);
                    source.fill(0);
                    const ciphertext = await crypto.subtle.encrypt(params(room, batch, id, iv), key, plain);
                    const header = new Uint8Array(headerSize);
                    header.set(prefix);
                    header.set(iv, 9);
                    header[21] = 0x5a;
                    new DataView(header.buffer).setUint32(22, ciphertext.byteLength);
                    const blob = new Blob([header, ciphertext], {type:"application/octet-stream"});
                const sealedName = part?.index === 0 ? await sealName(file.name, room, batch, id, part.earlier) : null;
                    return {id, part:id + "." + commitment, blob, sealedName};
                } finally {
                    metadata.fill(0);
                    plain.fill(0);
                }
            }
        };
    }

    function safeName(name) {
        // Preserve the sender's spelling and extension, including long Unicode names.
        let clean = name.replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]/gu, ch =>
            ch === "\u200c" || ch === "\u200d" ? ch : "_").replace(/[. ]+$/g, "") || "download";
        if (/^(con|prn|aux|nul|com\d|lpt\d|__proto__|constructor|prototype)(\.|$)/i.test(clean)) clean = "_" + clean;
        if (/\.(?:html?|xhtml|svgz?|js|cjs|mjs|hta|exe|cmd|bat|ps1|vbs|scr|lnk|url|scf|desktop|jar|msi|sh|app|php|xml|reg|wsf|com|msix|dll|pif|cpl|iso|dmg|pkg|apk|vbe|jse|wsh|psm1|docm|xlsm|pptm)$/i.test(clean)) clean += ".download";
        return clean;
    }
    async function open(payload, room, file, key) {
        const bytes = new Uint8Array(payload);
        requireValid(file.version === 1 && bytes.length === file.size && bytes.length >= headerSize + metaSize + 16);
        requireValid(prefix.every((b, i) => bytes[i] === b) && bytes[21] === 0x5a &&
            new DataView(bytes.buffer).getUint32(22) === bytes.length - headerSize);
        const options = params(room, file.batch, file.id, bytes.slice(9, 21));
        // Web Crypto returns no plaintext on a failed tag check.
        const plain = new Uint8Array(await crypto.subtle.decrypt(options, key, bytes.subarray(headerSize)));
        try {
            const meta = JSON.parse(decoder.decode(plain.subarray(0, metaSize)));
            requireValid(typeof meta.name === "string" && typeof meta.type === "string" &&
                typeof meta.proof === "string" && /^[A-Za-z0-9_-]{32}$/.test(meta.proof));
            if (file.index !== undefined) {
                requireValid(meta.index === file.index && meta.length === file.length);
            } else {
                requireValid(meta.index === undefined && meta.length === undefined);
            }
            return {name:safeName(meta.name), proof:meta.proof,
                blob:new Blob([plain.subarray(metaSize)], {type:"application/octet-stream"})};
        } finally {
            plain.fill(0);
        }
    }
    window.SealedFiles = Object.freeze({createBatch, readKey, open, openName, openLabel, safeName});
})();
