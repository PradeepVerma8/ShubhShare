(function () {
    "use strict";

    const transferLimitMB = Number(document.currentScript.dataset.transferMb) || 10;
    const transferLimitBytes = transferLimitMB * 1024 * 1024;

    function validInputSize(file) {
        if (!file) return false;
        if (file.size <= transferLimitBytes) return true;
        toast("Choose a file of " + transferLimitMB + " MB or less.", "error");
        return false;
    }
    const state = {
        type: "url",
        payload: "",
        qr: null,
        logo: null,
        bulkItems: [],
        cameraStream: null,
        cameraDevices: [],
        cameraIndex: 0,
        scanResult: "",
        scanTimer: null,
        scanActive: false
    };

    function toggleQuickQRTheme() {
        const current = document.documentElement.getAttribute("data-theme") || "dark";
        window.setQuickShareTheme(current === "dark" ? "light" : "dark");
    }
    window.toggleQuickQRTheme = toggleQuickQRTheme;

    function toast(message, kind) {
        const region = document.getElementById("toastRegion");
        const item = document.createElement("div");
        item.className = "toast " + (kind || "");
        item.setAttribute("role", kind === "error" ? "alert" : "status");
        item.textContent = message;
        region.replaceChildren(item);
        setTimeout(() => item.remove(), 4200);
    }

    function escapeHtml(value) {
        const span = document.createElement("span");
        span.textContent = String(value);
        return span.innerHTML;
    }

    function normalizeUrl(value) {
        let text = value.trim();
        if (/\s|\\/.test(text) || (/^[a-z][a-z\d+.-]*:/i.test(text) &&
                !/^https?:\/\/[^/]/i.test(text) && !/^[\w.-]+\.\w+:\d+(?:\/|$)/i.test(text))) {
            throw new Error("Enter an HTTP or HTTPS web address.");
        }
        if (!/^https?:\/\//i.test(text)) text = "https://" + text;
        let url;
        try { url = new URL(text); } catch { throw new Error("Enter a valid web address."); }
        if (url.username || url.password || !url.hostname.includes(".") ||
                url.hostname.split(".").some(part => !/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(part))) {
            throw new Error("Enter a valid website address without login details.");
        }
        if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only HTTP or HTTPS URLs are supported.");
        return url.toString();
    }

    function isSafeUrl(value) {
        try {
            const url = new URL(value);
            return ["http:", "https:"].includes(url.protocol);
        } catch (_) {
            return false;
        }
    }

    function escapePayload(value) {
        return String(value).replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");
    }



    function phoneDigits(value) {
        return String(value).replace(/[^\d]/g, "");
    }

    function internationalNumber(country, input) {
        const code = country.replace(/^\+/, "");
        if (!/^[1-9]\d{0,2}$/.test(code) || !/^\+?[\d ()-]+$/.test(input)) {
            throw new Error("Enter a valid country code and phone number.");
        }
        let digits = phoneDigits(input);
        const international = input.startsWith("+") || digits.startsWith("00");
        if (!input.startsWith("+") && international) digits = digits.slice(2);
        // A bare ten-digit national number can itself begin with the country code.
        const fixedLength = code === "1" || code === "91";
        if (international || (digits.length === 10 + code.length && digits.startsWith(code))) {
            if (!digits.startsWith(code)) throw new Error("Check the country code against the international number.");
            digits = digits.slice(code.length);
        }
        if ((fixedLength && digits.length !== 10) || digits.length < 5 ||
            code.length + digits.length > 15 || /^0+$/.test(digits)) {
            throw new Error("Enter a valid phone number.");
        }
        return "+" + code + digits;
    }

    function validatePayload(type) {
        const get = (id) => {
            const el = document.getElementById(id);
            return el ? el.value.trim() : "";
        };

        if (type === "url") {
            if (!get("websiteUrl")) throw new Error("Enter a website URL.");
            return normalizeUrl(get("websiteUrl"));
        }
        if (type === "text") {
            const value = document.getElementById("plainText").value;
            if (!value.trim()) throw new Error("Enter text.");
            return value;
        }
        if (type === "wifi") {
            const ssid = get("wifiSsid");
            if (!ssid) throw new Error("Enter a Wi-Fi network name.");
            const security = document.querySelector('input[name="wifiSecurity"]:checked').value;
            const password = document.getElementById("wifiPassword").value;
            if (security !== "nopass" && !password) throw new Error("Enter the Wi-Fi password.");
            return "WIFI:T:" + security + ";S:" + escapePayload(ssid) + ";P:" +
                (security === "nopass" ? "" : escapePayload(password)) + ";H:" +
                (document.getElementById("wifiHidden").checked ? "true" : "false") + ";;";
        }
        if (type === "whatsapp") {
            const number = internationalNumber(get("whatsappCountry"), get("whatsappNumber")).slice(1);
            if (number.length < 8) throw new Error("Enter a valid phone number.");
            const message = get("whatsappMessage");
            return "https://wa.me/" + number + (message ? "?text=" + encodeURIComponent(message) : "");
        }
        if (type === "email") {
            const email = get("emailAddress");
            const [local, domain] = email.split("@");
            if (!document.getElementById("emailAddress").validity.valid || !domain?.includes(".") ||
                /^\.|\.$|\.\./.test(local)) throw new Error("Enter a valid email address.");
            const subject = document.getElementById("emailSubject").value;
            const body = document.getElementById("emailMessage").value;
            if (/[\x00-\x1f\x7f]/.test(subject)) throw new Error("Enter a single-line subject.");
            const params = [];
            if (subject) params.push("subject=" + encodeURIComponent(subject));
            if (body) params.push("body=" + encodeURIComponent(body.replace(/\r?\n/g, "\r\n")));
            const recipient = encodeURIComponent(local).replace(/%2B/g, "+") + "@" + domain;
            return "mailto:" + recipient + (params.length ? "?" + params.join("&") : "");
        }
        if (type === "phone") {
            const input = get("phoneNumber").replace(/[\s()-]/g, "");
            if (!/^\+?\d{5,15}$/.test(input) || !/[1-9]/.test(input)) {
                throw new Error("Enter a valid phone number.");
            }
            return "tel:" + input;
        }
        if (type === "sms") {
            const number = internationalNumber(get("smsCountry"), get("smsNumber"));
            const message = document.getElementById("smsMessage").value;
            if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(message)) throw new Error("Check the SMS message.");
            return "SMSTO:" + number + ":" + message;
        }
        if (type === "contact") {
            const first = get("contactFirst"), last = get("contactLast");
            const phone = get("contactPhone"), email = get("contactEmail");
            if (!first && !last) throw new Error("Enter at least a contact name.");
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
            return window.buildQRCard({first,last,phone,email,company:get("contactCompany"),role:get("contactTitle"),
                website:get("contactWebsite") && normalizeUrl(get("contactWebsite")),address:get("contactAddress")});
        }
        if (type === "location") {
            const lat = get("locationLat"), lng = get("locationLng");
            const pasted = get("locationUrl");
            let latitude, longitude;
            if (pasted) {
                const invalid = new Error("Paste a Google Maps place or share link, or enter coordinates.");
                let url;
                try {
                    url = new URL(/^https?:\/\//i.test(pasted) ? pasted : "https://" + pasted);
                } catch { throw invalid; }
                if (url.username || url.password || url.port) throw invalid;
                url.protocol = "https:";
                const host = url.hostname, path = url.pathname;
                if ((host === "maps.app.goo.gl" && /^\/[\w-]+\/?$/.test(path)) ||
                    (host === "goo.gl" && /^\/maps\/[\w-]+\/?$/.test(path))) return url.href;
                const mapsHost = /^maps\.google\.(com|co\.in|co\.uk|com\.au|ca|de|fr|in)$/.test(host);
                if (!(mapsHost || /^(www\.)?google\.(com|co\.in|co\.uk|com\.au|ca|de|fr|in)$/.test(host)) ||
                    !(/^\/maps(?:\/|$)/.test(path) || (mapsHost && path === "/"))) throw invalid;
                // Keep place IDs and pins intact. The @ coordinates can be the camera centre.
                if (/^\/maps\/(place|dir|search)\/[^/]+/.test(path) || url.searchParams.has("query_place_id")) return url.href;
                const query = url.searchParams.get("query") || url.searchParams.get("q") || url.searchParams.get("ll");
                const match = query?.match(/^\s*([+-]?[\d.]+)\s*,\s*([+-]?[\d.]+)\s*$/);
                if (!match) {
                    if (query?.trim() || /^\/maps\/@-?[\d.]+,-?[\d.]+/.test(path) || url.searchParams.get("cid")) return url.href;
                    throw invalid;
                }
                latitude = match[1]; longitude = match[2];
            } else {
                latitude = lat; longitude = lng;
            }
            if (![latitude, longitude].every(value => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value))) throw new Error("Enter both coordinates.");
            if (!isFinite(Number(latitude)) || Number(latitude) < -90 || Number(latitude) > 90) throw new Error("Latitude must be from -90 to 90.");
            if (!isFinite(Number(longitude)) || Number(longitude) < -180 || Number(longitude) > 180) throw new Error("Longitude must be from -180 to 180.");
            return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(latitude + "," + longitude);
        }
        if (type === "upi") {
            let pa = get("upiId");
            const pn = get("upiName");
            if (/^\d{8,10}$/.test(pa)) {
                const handle = get("upiHandle").replace(/^@/, "");
                if (!handle) throw new Error("Enter the exact @handle shown after this number in your UPI app.");
                pa += "@" + handle;
            }
            if (!pa || !/^[a-z\d][a-z\d._-]{1,254}@[a-z][a-z\d.-]{1,63}$/i.test(pa)) throw new Error("Enter a valid UPI ID.");
            if (!pn) throw new Error("Enter the payee name.");
            const params = new URLSearchParams({ pa: pa, pn: pn, cu: "INR" });
            const amount = get("upiAmount");
            if (amount) {
                const numeric = Number(amount);
                if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(amount) || numeric <= 0) throw new Error("Enter a valid payment amount.");
                params.set("am", numeric.toFixed(2));
            }
            if (get("upiNote")) params.set("tn", get("upiNote"));
            if (get("upiReference")) params.set("tr", get("upiReference"));
            return "upi://pay?" + params.toString().replaceAll("+", "%20");
        }
        if (type === "social") {
            const platform = get("socialPlatform");
            const entry = get("socialProfile");
            if (!entry) throw new Error("Enter a username or profile URL.");
            if (/^https?:\/\//i.test(entry) && isSafeUrl(entry)) return entry;
            const base = {
                instagram: "https://instagram.com/",
                youtube: "https://youtube.com/",
                linkedin: "https://linkedin.com/in/",
                facebook: "https://facebook.com/",
                telegram: "https://t.me/",
                github: "https://github.com/", pinterest: "https://www.pinterest.com/", snapchat: "https://www.snapchat.com/add/", whatsapp: "https://wa.me/", twitter: "https://x.com/"
            };
            if (!base[platform]) throw new Error("Choose a social media platform.");
            return base[platform] + entry.replace(/^@/, "");
        }
        if (type === "quickshare") {
            if (!window.QUICKQR_CONNECTION || !window.QUICKQR_CONNECTION.url) throw new Error("Connect a device before creating a transfer QR code.");
            return window.QUICKQR_CONNECTION.url;
        }
        throw new Error("Unknown QR type.");
    }

    const formDefinitions = {
        url: {
            heading: "Website URL QR Code", description: "Enter a web address to generate a scannable QR code.",
            html: '<label>Website URL<input id="websiteUrl" type="url" placeholder="https://example.com" autocomplete="url"></label>'
        },
        text: {
            heading: "Text QR Code", description: "Text, notes, messages and Unicode are supported.",
            html: '<label>Text<textarea id="plainText" placeholder="Enter your text here..."></textarea></label><div class="bulk-meta"><span id="textCharCount">0 characters</span></div>'
        },
        wifi: {
            heading: "Wi-Fi QR Code", description: "Generate a standards-compatible Wi-Fi connection payload.",
            html: '<label>Network Name (SSID)<input id="wifiSsid" type="text" placeholder="Enter Wi-Fi network name"></label><label>Wi-Fi Password<div class="password-row"><input id="wifiPassword" type="password" placeholder="Enter Wi-Fi password"><button id="toggleWifiPassword" type="button" class="btn secondary">Show</button></div></label><div><strong>Security Type</strong><div class="radio-row"><label class="radio-option"><input type="radio" name="wifiSecurity" value="WPA" checked> WPA/WPA2</label><label class="radio-option"><input type="radio" name="wifiSecurity" value="WEP"> WEP</label><label class="radio-option"><input type="radio" name="wifiSecurity" value="nopass"> Open</label></div></div><label class="checkbox-row"><input id="wifiHidden" type="checkbox"> Hidden Network</label><p class="privacy-warning">Anyone with this QR code may be able to read your Wi-Fi password. Automatic connection support depends on the scanning device.</p>'
        },
        whatsapp: {
            heading: "WhatsApp QR Code", description: "Create a WhatsApp click-to-chat link.",
            html: '<div class="field-row"><label>Country code<input list="callingCodes" id="whatsappCountry" type="tel" value="+91"></label><label>Mobile number<input id="whatsappNumber" type="tel" placeholder="9876543210"></label></div><label>Optional message<textarea id="whatsappMessage" placeholder="Hello"></textarea></label>'
        },
        email: {
            heading: "Email QR Code", description: "Open the device email app with prefilled fields.",
            html: '<label>Email address<input id="emailAddress" type="email" placeholder="name@example.com"></label><label>Subject<input id="emailSubject" type="text" placeholder="Subject"></label><label>Message<textarea id="emailMessage" placeholder="Message"></textarea></label>'
        },
        contact: {
            heading: "Contact Card QR Code", description: "Encode contact details as a vCard.",
            html: '<div class="field-row"><label>First name<input id="contactFirst" type="text"></label><label>Last name<input id="contactLast" type="text"></label></div><div class="field-row"><label>Phone number<input id="contactPhone" type="tel"></label><label>Email address<input id="contactEmail" type="email"></label></div><div class="field-row"><label>Company name<input id="contactCompany" type="text"></label><label>Job title<input id="contactTitle" type="text"></label></div><label>Website<input id="contactWebsite" type="url" placeholder="https://example.com"></label><label>Address<textarea id="contactAddress"></textarea></label>'
        },
        location: {
            heading: "Location QR Code", description: "Paste a Google Maps share link, enter coordinates or use your current location.",
            html: '<label>Location name<input id="locationName" type="text" placeholder="Office"></label><div class="field-row"><label>Latitude<input id="locationLat" type="number" min="-90" max="90" step="any"></label><label>Longitude<input id="locationLng" type="number" min="-180" max="180" step="any"></label></div><label>Google Maps URL<input id="locationUrl" type="url" placeholder="https://maps.google.com/..."></label><button id="useLocation" type="button" class="btn secondary">Use My Location</button>'
        },
        upi: {
            heading: "UPI Payment QR Code", description: "Enter your UPI ID and payee name for an automatic QR preview. QuickQR cannot verify accounts or process payments.",
            html: '<label>UPI ID or number<input id="upiId" type="text" autocapitalize="none" placeholder="name@bank or 10-digit number"></label><div id="upiNumberFields" hidden><label>UPI handle<input id="upiHandle" type="text" autocapitalize="none" placeholder="@bank"></label><p class="privacy-warning">Use this only if your UPI ID starts with this number. Otherwise paste your full UPI ID above. Check the exact address in your payment app.</p><output id="upiAddress"></output></div><label>Payee name<input id="upiName" type="text" placeholder="Example"></label><label>Amount in INR (optional)<input id="upiAmount" type="number" min="0.01" step="0.01"></label><label>Payment note<input id="upiNote" type="text" placeholder="Payment note"></label><p class="privacy-warning">Do not enter UPI PIN, bank passwords, debit card details or sensitive credentials.</p>'
        },
        phone: {
            heading: "Phone QR Code", description: "Scan to open the dialpad. No country code is added automatically.",
            html: '<label>Phone number<input id="phoneNumber" type="tel" placeholder="9876543210"></label>'
        },
        sms: {
            heading: "SMS QR Code", description: "Generate an SMS payload without sending it automatically.",
            html: '<div class="field-row"><label>Country code<input id="smsCountry" type="tel" value="+91"></label><label>Mobile number<input id="smsNumber" type="tel" placeholder="9876543210"></label></div><label>Message<textarea id="smsMessage" placeholder="Message"></textarea></label>'
        },
        social: {
            heading: "Social Media QR Code", description: "Create a profile or social page link.",
            html: '<label>Platform<select id="socialPlatform"><option value="instagram">Instagram</option><option value="youtube">YouTube</option><option value="linkedin">LinkedIn</option><option value="facebook">Facebook</option><option value="telegram">Telegram</option><option value="twitter">X / Twitter</option><option value="github">GitHub</option><option value="pinterest">Pinterest</option><option value="snapchat">Snapchat</option><option value="whatsapp">WhatsApp</option><option value="web">Website (full URL)</option></select></label><label>Username or profile URL<input id="socialProfile" type="text" placeholder="@username or https://..."></label>'
        },
        quickshare: {
            heading: "File Transfer QR", description: "Scan this code to connect to the sender.",
            html: '<p id="transferInvitation" class="field-warning">Preparing a pairing code…</p>'
        }
    };

    // Standalone QuickQR creates a pairing-only invitation. Never put a file key in its previews.
    let invitationVersion = 0, invitationTimer;
    async function pairingInvitation() {
        const attempt = ++invitationVersion;
        const label = document.getElementById("transferInvitation");
        window.QUICKQR_CONNECTION = null;
        if (location.protocol !== "https:") {
            label.textContent = "Pairing requires HTTPS. Open the secure site to create a transfer QR.";
            return;
        }
        const csrf = document.querySelector('meta[name="transfer-csrf"]')?.content;
        if (!csrf) {
            label.textContent = "The server could not start a transfer session. Reload this page. If this continues, ask the site owner to restart QuickShare.";
            return;
        }
        try {
            const response = await fetch("/transfer/start", {method:"POST", redirect:"error",
                headers:{"Content-Type":"application/json", "X-Transfer-CSRF":csrf},
                body:"{}"});
            if (response.status === 429) {
                label.textContent = "Too many pairing requests. Wait a minute and try again.";
                return;
            }
            if (!response.ok) throw new Error();
            const info = await response.json();
            if (!label.isConnected || attempt !== invitationVersion) return;
            window.QUICKQR_CONNECTION = {url:new URL(info.receiverUrl, location.origin).href + "#p1." + info.ticket};
            const deadline = performance.now() + info.pairSeconds * 1000;
            function tick() {
                if (!label.isConnected || attempt !== invitationVersion) return;
                const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
                if (seconds) {
                    label.textContent = (info.code ? "One-time code " + info.code + ". " : "") +
                        "Share privately. Keep Send files open. Expires in " + seconds + " s.";
                    invitationTimer = setTimeout(tick, 1000);
                    return;
                }
                window.QUICKQR_CONNECTION = null;
                invalidate();
                label.textContent = "Invitation expired. ";
                const renew = document.createElement("button");
                renew.type = "button";
                resultAction(renew, "qrOpenIcon", "Generate new code");
                renew.onclick = () => {
                    label.textContent = "Preparing a pairing code…";
                    pairingInvitation();
                };
                label.append(renew);
            }
            tick();
            debouncedPayloadUpdate();
        } catch {
            label.textContent = "Could not create a pairing code. Check your connection and reload the page.";
        }
    }

    function setType(type) {
        ++invitationVersion;
        clearTimeout(invitationTimer);
        state.type = type;
        window.QUICKQR_CONNECTION = null;
        document.querySelectorAll(".qr-type-card").forEach(card => {
            card.classList.toggle("active", card.dataset.type === type);
            card.setAttribute("aria-pressed", String(card.dataset.type === type));
        });
        const def = formDefinitions[type];
        document.getElementById("payloadHeading").textContent = def.heading;
        document.getElementById("payloadDescription").textContent = def.description;
        // Keep the shared live region when replacing a type-specific field.
        const formRoot = document.getElementById("dynamicForm");
        const notice = document.getElementById("qrValidation");
        if (notice && formRoot.contains(notice)) formRoot.after(notice);
        formRoot.innerHTML = def.html;
        const extra = {
            upi: '<label>Transaction reference (optional)<input id="upiReference" maxlength="35"></label><p>Confirm the recipient in your payment app. A QR code does not confirm payment. Never share a PIN or OTP.</p>',
            whatsapp: '<label>Message template<select id="messagePreset"><option value="">Custom</option><option>I would like to place an order.</option><option>I need customer support.</option><option>Can I book an appointment?</option><option>Can you share product details?</option></select></label>',
            social: '<a href="/qr/multi-action">Create a multi-link profile</a>',
            contact: '<a href="/qr/digital-card">Publish a digital visiting card</a>'
        };
        if (extra[type]) document.getElementById("dynamicForm").insertAdjacentHTML("beforeend", extra[type]);
        document.getElementById("messagePreset")?.addEventListener("input", e => {
            document.getElementById("whatsappMessage").value = e.target.value;
        });
        bindDynamicForm();
        if (type === "quickshare") pairingInvitation();
        debouncedPayloadUpdate();
    }

    function bindDynamicForm() {
        const form = document.getElementById("dynamicForm");
        form.querySelectorAll("input, textarea, select").forEach(control => {
            control.autocomplete = "off";
            control.spellcheck = false;
            control.addEventListener("input", debouncedPayloadUpdate);
            control.addEventListener("change", debouncedPayloadUpdate);
        });
        const text = document.getElementById("plainText");
        if (text) text.addEventListener("input", () => document.getElementById("textCharCount").textContent = text.value.length + " characters");
        const toggle = document.getElementById("toggleWifiPassword");
        if (toggle) toggle.addEventListener("click", () => {
            const password = document.getElementById("wifiPassword");
            password.type = password.type === "password" ? "text" : "password";
            toggle.textContent = password.type === "password" ? "Show" : "Hide";
        });
        document.querySelectorAll('input[name="wifiSecurity"]').forEach(radio => radio.addEventListener("change", () => {
            const open = document.querySelector('input[name="wifiSecurity"]:checked').value === "nopass";
            document.getElementById("wifiPassword").disabled = open;
        }));
        const upi = form.querySelector("#upiId");
        if (upi) {
            const fields = form.querySelector("#upiNumberFields");
            const handle = form.querySelector("#upiHandle");
            const address = form.querySelector("#upiAddress");
            const updateAddress = () => {
                fields.hidden = !/^\d{8,10}$/.test(upi.value.trim());
                const suffix = handle.value.trim().replace(/^@/, "");
                address.textContent = !fields.hidden && suffix ? upi.value.trim() + "@" + suffix : "";
            };
            upi.addEventListener("input", () => {
                handle.value = "";
                updateAddress();
            });
            handle.addEventListener("input", updateAddress);
        }
        const locationButton = form.querySelector("#useLocation");
        if (!locationButton) return;
        const lat = form.querySelector("#locationLat"), lng = form.querySelector("#locationLng");
        const url = form.querySelector("#locationUrl");
        url.addEventListener("input", () => {
            if (url.value.trim()) lat.value = lng.value = "";
        });
        for (const coord of [lat, lng]) coord.addEventListener("input", () => { url.value = ""; });
        let attempt = 0;
        locationButton.addEventListener("click", () => {
            if (!navigator.geolocation) return toast("Geolocation is not supported by this browser.", "error");
            const version = revision, request = ++attempt;
            const current = () => locationButton.isConnected && revision === version && request === attempt;
            navigator.geolocation.getCurrentPosition(position => {
                if (!current()) return;
                url.value = "";
                lat.value = position.coords.latitude.toFixed(7);
                lng.value = position.coords.longitude.toFixed(7);
                debouncedPayloadUpdate();
                toast("Location added.");
            }, () => {
                if (current()) toast("Location unavailable. Paste a Google Maps link or enter coordinates.", "error");
            }, { enableHighAccuracy: true, timeout: 10000 });
        });
    }

    const outputs = document.querySelectorAll("[data-export], #copyQrImage, #copyPayload, #sendQuickShare, #testQrBtn, #posterSave, #alphaSave");
    let revision = 0, payloadTimer, live = false, logoTask = 0;
    function validation(message = "", payloadError = false) {
        const label = document.getElementById("qrValidation");
        if (!label) return;
        const previous = document.querySelector('#dynamicForm [aria-errormessage="qrValidation"]');
        previous?.removeAttribute("aria-invalid");
        previous?.removeAttribute("aria-errormessage");
        const form = document.getElementById("dynamicForm");
        if (form.contains(label)) form.after(label);
        if (payloadError) {
            const inputs = document.querySelectorAll("#dynamicForm input:not([type=hidden]), #dynamicForm textarea");
            const field = state.type === "wifi" ?
                document.getElementById(document.getElementById("wifiSsid").value.trim() ? "wifiPassword" : "wifiSsid") :
                inputs.length === 1 ? inputs[0] : [...inputs].find(input => !input.validity.valid);
            if (field) {
                field.setAttribute("aria-invalid","true");
                field.setAttribute("aria-errormessage",label.id);
                (field.closest("label") || field).after(label);
            }
        }
        label.hidden = !message;
        label.textContent = message;
    }
    function invalidate() {
        document.getElementById("qrDetails")?.replaceChildren();
        validation();
        ++revision;
        clearTimeout(payloadTimer);
        state.qr = null;
        state.payload = "";
        outputs.forEach(button => button.disabled = true);
        document.getElementById("qrPreview").replaceChildren();
        document.getElementById("qrStatus").hidden = true;
        document.getElementById("qrStatus").textContent = "";
        const result = document.getElementById("testResult");
        result.textContent = "";
        result.className = "test-result";
        document.querySelectorAll("#toastRegion .success, #toastRegion .error").forEach(item => item.remove());
    }

    function debouncedPayloadUpdate() {
        invalidate();
        if (!live && !document.getElementById("autoPreview")?.checked && !(state.type === "upi" && document.getElementById("upiName")?.value.trim() &&
            document.getElementById("upiId")?.value.trim())) return;
        const version = revision;
        payloadTimer = setTimeout(() => {
            if (version === revision && !document.getElementById("generateBtn").disabled) generateQR(false);
        }, 220);
    }

    function dotStyleValue(value) {
        return value;
    }

    const capacityError = "Content exceeds QR capacity. Shorten the text or choose a lower error correction level.";
    const encodingError = "Cannot encode this text as UTF-8. Check for incomplete characters or try a current browser.";

    function createQR(payload, size) {
        const options = qrOptions(payload, size);
        // The pinned renderer takes a byte string, truncating each code unit
        // to 8 bits. It has no ECI option. Keep the original text for verification.
        if (/[^\x00-\x7f]/.test(payload)) {
            if (typeof TextEncoder !== "function" || /[\uD800-\uDFFF]/u.test(payload)) throw new Error(encodingError);
            const bytes = new TextEncoder().encode(payload);
            if (bytes.length > 2953) throw new Error(capacityError);
            options.data = String.fromCharCode(...bytes);
            options.qrOptions.mode = "Byte";
        } else if (payload.length > 7089) throw new Error(capacityError);
        try {
            return new QRCodeStyling(options);
        } catch (error) {
            if (/overflow|code length/i.test(String(error))) throw new Error(capacityError);
            throw new Error("The QR renderer could not start. Reload the page and try again.");
        }
    }

    function qrOptions(payload, size = Number(document.getElementById("resolution").value)) {
        const foreground = document.getElementById("foregroundPicker").value;
        const background = document.getElementById("backgroundPicker").value;
        const gradientType = document.getElementById("gradientType").value;
        // The smallest QR is 21 modules wide. Reserve at least four modules per side.
        const margin = Math.max(Math.ceil(size * 4 / 29), Math.min(64, Number(document.getElementById("qrMargin").value) || 4));
        const dotsType = dotStyleValue(document.getElementById("dotStyle").value);
        const options = {
            width: size,
            height: size,
            data: payload,
            margin: margin,
            qrOptions: {
                errorCorrectionLevel: document.getElementById("errorCorrection").value
            },
            dotsOptions: { type: dotsType, color: foreground },
            backgroundOptions: { color: background },
            cornersSquareOptions: { type: document.getElementById("cornerStyle").value, color: foreground },
            cornersDotOptions: { type: document.getElementById("cornerDotStyle").value, color: foreground }
        };
        if (gradientType !== "solid") {
            options.dotsOptions.gradient = {
                type: gradientType,
                rotation: 0,
                colorStops: [
                    { offset: 0, color: document.getElementById("gradientStart").value },
                    { offset: 1, color: document.getElementById("gradientEnd").value }
                ]
            };
        }
        if (state.logo) {
            options.image = state.logo;
            options.imageOptions = {
                hideBackgroundDots: true,
                imageSize: Number(document.getElementById("logoSize").value) / 100,
                margin: Number(document.getElementById("logoMargin").value),
                crossOrigin: "anonymous"
            };
            const correction = document.getElementById("errorCorrection");
            correction.value = options.qrOptions.errorCorrectionLevel = "H";
        }
        return options;
    }

    function generateQR(showToast) {
        invalidate();
        let payload;
        try {
            payload = validatePayload(state.type);
        } catch (error) {
            const message = error instanceof URIError ? encodingError : error.message;
            validation(message, true);
            if (showToast) {
                const invalid = document.querySelector('#dynamicForm [aria-invalid="true"]');
                invalid?.focus({preventScroll:true});
                document.getElementById("qrValidation").scrollIntoView({block:"nearest"});
            }
            return;
        }
        try {
            const previewSize = Math.min(1024, Number(document.getElementById("resolution").value));
            const qr = createQR(payload, previewSize);
            // Render into a disposable element. Late canvas paints stay detached after a change.
            const mount = document.createElement("div");
            qr.append(mount);
            document.getElementById("qrPreview").replaceChildren(mount);
            state.qr = qr;
            state.payload = payload;
            live = true;
            const details = document.getElementById("qrDetails");
            if (details && ["whatsapp","location","upi"].includes(state.type)) {
                details.textContent = payload;
                if (state.type !== "upi" && isSafeUrl(payload)) {
                    const link = document.createElement("a");
                    link.href = payload;
                    link.rel = "noopener noreferrer";
                    link.target = "_blank";
                    link.textContent = state.type === "location" ? "Open map" : "Open WhatsApp";
                    details.append(document.createElement("br"), link);
                }
            }
            document.getElementById("qrStatus").textContent = "QR code generated";
            document.getElementById("qrStatus").hidden = false;
            outputs.forEach(button => button.disabled = false);
            if (showToast) {
                if (matchMedia("(max-width: 800px)").matches) {
                    document.querySelector(".quickqr-preview-card").scrollIntoView({block:"start"});
                }
            }
        } catch (error) {
            invalidate();
            validation(error.message);
            if (showToast) document.getElementById("qrValidation").scrollIntoView({block:"nearest"});
        }
    }

    function luminance(hex) {
        const rgb = hex.match(/[a-f\d]{2}/gi).map(value => parseInt(value, 16) / 255);
        const linear = rgb.map(value => value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4));
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    }

    function updateContrast() {
        const foreground = document.getElementById("foregroundPicker").value;
        const background = document.getElementById("backgroundPicker").value;
        const colors = [foreground];
        if (document.getElementById("gradientType").value !== "solid") {
            colors.push(...["gradientStart", "gradientEnd"].map(id => document.getElementById(id).value));
        }
        document.getElementById("contrastWarning").hidden = colors.every(color =>
            (luminance(background) + .05) / (luminance(color) + .05) >= 4);
        document.querySelectorAll("#foregroundPresets .active").forEach(el => el.classList.remove("active"));
    }

    function safeFilename() {
        const name = document.getElementById("qrFilename").value.trim() || "QuickQR_Code";
        return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").replace(/\s+/g, "_").slice(0, 120);
    }

    async function rawBlob(format) {
        if (!state.qr) throw new Error("Generate a QR code first.");
        const version = revision;
        const size = Number(document.getElementById("resolution").value);
        const qr = size <= 1024 && format === "png" ? state.qr : createQR(state.payload);
        let blob;
        try {
            blob = await verifiedBlob(qr, state.payload, format);
        } catch (error) {
            if (version === revision) showQRFailure(error);
            throw error;
        }
        if (version !== revision) throw new Error("QR settings changed.");
        return blob;
    }

    async function verifiedBlob(qr, expected, format = "png") {
        let blob;
        try {
            blob = await qr.getRawData(format);
            // Some print renderers ignore clip paths. Paint solid layers as actual shapes.
            if (format === "svg" && document.getElementById("gradientType").value === "solid") {
                const doc = new DOMParser().parseFromString(await blob.text(), "image/svg+xml");
                for (const rect of doc.querySelectorAll("svg > rect[clip-path]")) {
                    const id = rect.getAttribute("clip-path").match(/#([\w-]+)/)?.[1];
                    const clip = doc.getElementById(id);
                    if (!clip) continue;
                    const group = doc.createElementNS("http://www.w3.org/2000/svg", "g");
                    group.setAttribute("fill",rect.getAttribute("fill"));
                    group.append(...clip.children);
                    clip.remove();
                    rect.replaceWith(group);
                }
                blob = new Blob([new XMLSerializer().serializeToString(doc)], {type:"image/svg+xml"});
            }
            if (!blob?.size) throw new Error();
        } catch {
            throw new Error("QR export failed. Try a lower resolution or another format.");
        }
        await toolLibrary("jsQR");
        const url = URL.createObjectURL(blob);
        let decoded;
        try { decoded = decodeImage(await loadImage(url)); }
        catch { throw new Error("Could not check the exported image. Try PNG or a lower resolution."); }
        finally { URL.revokeObjectURL(url); }
        if (!decoded) {
            if (!document.getElementById("contrastWarning").hidden) throw new Error("Low contrast. Choose darker dots on a lighter background.");
            if (state.logo && Number(document.getElementById("logoSize").value) >= 32) throw new Error("The logo may be too large. Reduce it and test again.");
            throw new Error("Could not decode this QR image. Try a higher resolution or simpler dot style.");
        }
        if (decoded.data !== expected) throw new Error("Decoded content does not match your input. Do not use this QR code. Export blocked.");
        return blob;
    }

    function showQRFailure(error) {
        const result = document.getElementById("testResult");
        result.className = "test-result error";
        result.textContent = error.message;
        document.querySelectorAll("#toastRegion .success").forEach(item => item.remove());
    }

    function downloadBlob(blob, filename) {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
            URL.revokeObjectURL(link.href);
            link.remove();
        }, 1000);
    }

    async function extraPNG(transparent) {
        const get = id => document.getElementById(id).value.trim();
        const version = revision;
        const expected = state.payload;
        if (transparent && (state.logo || get("backgroundPicker").toLowerCase() !== "#ffffff" ||
            get("gradientType") !== "solid" || !document.getElementById("contrastWarning").hidden)) {
            throw Error("Choose white behind solid dark dots and remove the logo first.");
        }
        const image = await createImageBitmap(await rawBlob("png"));
        const side = image.width;
        const pad = transparent ? 0 : Math.round(side * .14);
        const page = document.createElement("canvas");
        page.width = side;
        page.height = side + 2 * pad;
        const ctx = page.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0,0,page.width,page.height);
        ctx.drawImage(image,0,pad);
        image.close();
        if (!transparent) {
            ctx.fillStyle = get("posterFrame")==="Brand" ? "#51309a" : "#151824";
            ctx.textAlign = "center";
            ctx.font = "bold "+Math.round(side*.056)+"px sans-serif";
            ctx.fillText(get("posterTitle"),side/2,pad*.75,side*.90);
            ctx.fillText(get("posterCaption"),side/2,side+pad*1.55,side*.90);
            if (get("posterFrame")!=="None") {
                ctx.strokeStyle = ctx.fillStyle;
                ctx.lineWidth = side*.025;
                ctx.strokeRect(0,0,side,page.height);
            }
        } else {
            const pixels = ctx.getImageData(0,0,side,side);
            const d = pixels.data;
            for(let i=0;i<d.length;i+=4) if(d[i]===255 && d[i+1]===255 && d[i+2]===255)d[i+3]=0;
            ctx.putImageData(pixels,0,0);
        }
        const result = await new Promise(resolve=>page.toBlob(resolve));
        if(!result || version!==revision)throw Error("Settings changed or image export failed.");
        const rendered = await createImageBitmap(result);
        ctx.fillStyle = "white";
        ctx.fillRect(0,0,page.width,page.height);
        ctx.drawImage(rendered,0,0);
        rendered.close();
        if(version!==revision || decodeImage(page)?.data!==expected)throw Error("Could not verify this design. Choose a simpler style.");
        downloadBlob(result,safeFilename()+(transparent?"_transparent.png":"_poster.png"));
    }
    for(const id of ["posterSave","alphaSave"]) {
        document.getElementById(id)?.addEventListener("click",()=>extraPNG(id==="alphaSave").catch(showQRFailure));
    }

    async function pdfBlob(version) {
        const {jsPDF} = await toolLibrary("jspdf");
        if (version !== revision) return;
        const png = await rawBlob("png");
        const bytes = new Uint8Array(await png.arrayBuffer());
        if (version !== revision) return;
        const doc = new jsPDF({orientation:"portrait", unit:"pt", format:"a4"});
        const size = 360;
        doc.addImage(bytes, "PNG", (doc.internal.pageSize.getWidth() - size) / 2, 120, size, size);
        return doc.output("blob");
    }

    async function exportQR(format) {
        if (!state.qr) return;
        const version = revision;
        try {
            if (format === "pdf") {
                const pdf = await pdfBlob(version);
                if (version !== revision) return;
                downloadBlob(pdf, safeFilename() + ".pdf");
            } else if (format === "print") {
                const blob = await rawBlob("png");
                const url = URL.createObjectURL(blob);
                const printWindow = window.open("", "_blank");
                if (!printWindow) { URL.revokeObjectURL(url); throw new Error("Allow popups to print the QR code."); }
                printWindow.document.write('<html><head><title>' + escapeHtml(safeFilename()) + '</title></head><body style="margin:0;display:grid;place-items:center;height:100vh"><img src="' + url + '" style="width:min(80vw,80vh)"></body></html>');
                printWindow.document.close();
                printWindow.onload = () => { if (version === revision) printWindow.print(); else printWindow.close(); URL.revokeObjectURL(url); };
            } else {
                const blob = await rawBlob(format);
                const extension = format === "jpeg" ? "jpg" : format;
                downloadBlob(blob, safeFilename() + "." + extension);
            }
            if (version === revision && format !== "print") toast("Download started", "success");
        } catch (error) {
            if (version === revision) toast(resultMessage(error), "error");
        }
    }

    function resultMessage(error) {
        return document.getElementById("testResult").classList.contains("error")
            ? document.getElementById("testResult").textContent
            : error.message?.startsWith("Allow popups") ? error.message : "QR export failed. Try PNG or a lower resolution.";
    }

    function loadImage(src) {
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error("Could not prepare the QR image."));
            image.src = src;
        });
    }

    // A large raster can defeat a decoder's thresholding. Retry the same pixels
    // at camera-like scales, never a regenerated or simplified QR.
    function decodeImage(image) {
        const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height;
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        const largest = Math.max(width, height);
        for (const edge of new Set([Math.min(2400, largest), 640, 384])) {
            if (edge > largest) continue;
            canvas.width = Math.max(1, Math.round(width * edge / largest));
            canvas.height = Math.max(1, Math.round(height * edge / largest));
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(pixels.data, pixels.width, pixels.height);
            if (decoded) return decoded;
        }
        return null;
    }

    async function testQR() {
        if (!state.qr) return;
        const result = document.getElementById("testResult");
        const version = revision;
        result.className = "test-result";
        result.textContent = "Checking QR code…";
        try {
            await verifiedBlob(state.qr, state.payload);
            if (version !== revision) return;
            result.textContent = "QR decoding test passed." +
                (state.type === "url" ? " Decoded address: " + state.payload : "");
            result.className = "test-result success";
        } catch (error) {
            if (version === revision) showQRFailure(error);
        }
    }

    async function copyQRImage() {
        const version = revision;
        try {
            const blob = await rawBlob("png");
            if (!navigator.clipboard || !window.ClipboardItem) throw new Error("Image clipboard is not supported.");
            await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
            if (version === revision) toast("Copied Successfully", "success");
        } catch (error) {
            if (version === revision) toast(error.message || "Copy failed.", "error");
        }
    }

    async function copyPayload() {
        const version = revision;
        try {
            await navigator.clipboard.writeText(state.payload);
            if (version === revision) toast("Copied Successfully", "success");
        } catch (_) {
            if (version === revision) prompt("Copy encoded text:", state.payload);
        }
    }

    async function sendViaQuickShare() {
        const version = revision;
        if (!state.qr) return;
        const choice = prompt("Export format (png, jpeg, svg, pdf):", "png");
        if (!choice) return;
        const format = choice.trim().toLowerCase();
        if (!["png", "jpeg", "svg", "pdf"].includes(format)) return toast("Choose png, jpeg, svg or pdf.", "error");
        if (state.type === "wifi") {
            if (!confirm("This QR contains Wi-Fi credentials. Upload it for transfer?")) return;
        } else if (["upi", "contact", "whatsapp", "email"].includes(state.type)) {
            if (!confirm("This QR contains private information. Upload it for transfer?")) return;
        }
        if (!confirm("Open Send files with this QR code?")) return;

        try {
            let file;
            if (format === "pdf") {
                const pdf = await pdfBlob(version);
                if (version !== revision) return;
                file = new File([pdf], safeFilename() + ".pdf", {type:"application/pdf"});
            } else {
                const blob = await rawBlob(format);
                const ext = format === "jpeg" ? "jpg" : format;
                file = new File([blob], safeFilename() + "." + ext, { type: blob.type || (format === "svg" ? "image/svg+xml" : "image/png") });
            }
            if (file.size > transferLimitBytes) throw new Error("QR export exceeds the " + transferLimitMB + " MB transfer limit.");
            window.forwardFiles([file]);
        } catch (error) {
            if (version === revision) toast("Could not prepare this QR for transfer.", "error");
        }
    }

    function formatSize(bytes) {
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
        return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    }

    function bindCustomization() {
        // Bulk generation shares the style settings with the single generator.
        const styleChanged = () => {
            clearBulkResults();
            updateContrast();
            debouncedPayloadUpdate();
        };
        document.querySelectorAll("#foregroundPresets .color-preset").forEach(button => {
            button.addEventListener("click", () => {
                document.querySelectorAll("#foregroundPresets .color-preset").forEach(el => el.classList.remove("active"));
                button.classList.add("active");
                document.getElementById("foregroundPicker").value = button.dataset.color;
                document.getElementById("gradientStart").value = button.dataset.color;
                styleChanged();
            });
        });
        ["foregroundPicker", "backgroundPicker", "gradientType", "gradientStart", "gradientEnd", "dotStyle", "cornerStyle", "cornerDotStyle", "resolution", "qrMargin", "errorCorrection", "logoSize", "logoMargin"].forEach(id => {
            for (const event of ["input", "change"]) {
                document.getElementById(id).addEventListener(event, styleChanged);
            }
        });
        document.getElementById("logoSize").addEventListener("input", event => document.getElementById("logoSizeValue").textContent = event.target.value + "%");
        document.getElementById("logoMargin").addEventListener("input", event => document.getElementById("logoMarginValue").textContent = event.target.value + " px");
        document.getElementById("logoSize").addEventListener("change", () => {
            if (Number(document.getElementById("logoSize").value) >= 32) toast("A large logo may cover essential QR data.", "error");
        });
        document.getElementById("resetSettings").addEventListener("click", () => {
            clearBulkResults();
            document.getElementById("foregroundPicker").value = "#111827";
            document.getElementById("backgroundPicker").value = "#FFFFFF";
            for (const id of ["dotStyle","cornerStyle","cornerDotStyle"]) {
                document.getElementById(id).value = "square";
            }
            document.getElementById("gradientType").value = "solid";
            document.getElementById("gradientStart").value = "#111827";
            document.getElementById("gradientEnd").value = "#6366F1";
            document.getElementById("errorCorrection").value = "M";
            document.getElementById("resolution").value = "1024";
            document.getElementById("qrMargin").value = "4";
            document.getElementById("qrFilename").value = "QuickQR_Code";
            for (const id of ["posterTitle","posterCaption"]) document.getElementById(id).value = "";
            document.getElementById("posterFrame").selectedIndex=0;
            ++logoTask;
            state.logo = null;
            document.getElementById("generateBtn").disabled = false;
            document.getElementById("logoInput").value = "";
            document.getElementById("logoPreview").removeAttribute("src");
            debouncedPayloadUpdate();
            document.getElementById("logoPreview").hidden = true;
            document.getElementById("removeLogo").hidden = true;
            updateContrast();
            toast("Settings reset.");
        });
    }

    function bindLogo() {
        const input = document.getElementById("logoInput");
        const drop = document.getElementById("logoDrop");
        document.getElementById("logoBrowse").addEventListener("click", () => input.click());
        input.addEventListener("change", () => loadLogoFile(input.files[0]));
        ["dragenter", "dragover"].forEach(name => drop.addEventListener(name, event => {
            event.preventDefault();
            drop.classList.add("active");
        }));
        ["dragleave", "drop"].forEach(name => drop.addEventListener(name, event => {
            event.preventDefault();
            drop.classList.remove("active");
        }));
        drop.addEventListener("drop", event => loadLogoFile(event.dataTransfer.files[0]));
        document.getElementById("removeLogo").addEventListener("click", () => {
            clearBulkResults();
            ++logoTask;
            state.logo = null;
            document.getElementById("generateBtn").disabled = false;
            document.getElementById("logoInput").value = "";
            document.getElementById("logoPreview").removeAttribute("src");
            debouncedPayloadUpdate();
            input.value = "";
            document.getElementById("logoPreview").hidden = true;
            document.getElementById("removeLogo").hidden = true;
            toast("Logo removed.");
        });
    }

    async function loadLogoFile(file) {
        if (!file) return;
        const task = ++logoTask;
        clearBulkResults();
        invalidate();
        const generate = document.getElementById("generateBtn");
        generate.disabled = true;
        state.logo = null;
        const preview = document.getElementById("logoPreview");
        preview.hidden = document.getElementById("removeLogo").hidden = true;
        let bitmap;
        try {
            if (!validInputSize(file)) return;
            if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error();
            bitmap = await createImageBitmap(file);
            if (task !== logoTask) return;
            const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            preview.src = state.logo = canvas.toDataURL("image/png");
            preview.hidden = document.getElementById("removeLogo").hidden = false;
            document.getElementById("errorCorrection").value = "H";
            debouncedPayloadUpdate();
            toast("Logo added locally.");
        } catch {
            if (task === logoTask) toast("Choose a readable PNG, JPEG or WebP logo.", "error");
        } finally {
            bitmap?.close();
            if (task === logoTask) generate.disabled = false;
        }
    }

    function detectQRType(payload) {
        if (/^WIFI:/i.test(payload)) return "Wi-Fi";
        if (/^BEGIN:VCARD/i.test(payload)) return "Contact";
        if (/^upi:/i.test(payload)) return "UPI";
        if (/^mailto:/i.test(payload)) return "Email";
        if (/^tel:/i.test(payload)) return "Phone";
        if (/^smsto:/i.test(payload)) return "SMS";
        if (/^https?:\/\/wa\.me\//i.test(payload)) return "WhatsApp";
        if (/^https?:\/\//i.test(payload)) return "URL";
        return "Text";
    }

    function parseWifiPayload(payload) {
        const ssid = (payload.match(/(?:^|;)S:((?:\\.|[^;])*)/i) || [])[1] || "";
        const pass = (payload.match(/(?:^|;)P:((?:\\.|[^;])*)/i) || [])[1] || "";
        const security = (payload.match(/(?:^|;)T:([^;]*)/i) || [])[1] || "nopass";
        const unescape = value => value.replace(/\\([\\;,])/g, "$1");
        return { ssid: unescape(ssid), pass: unescape(pass), security: security === "nopass" ? "Open" : security };
    }

    function resultAction(button, template, label) {
        // Older templates have the export icon but no action templates.
        const source = document.getElementById(template);
        const icon = source ? source.content : document.querySelector('[data-export="png"] svg');
        button.append(icon.cloneNode(true), label);
    }

    function setScanResult(payload) {
        state.scanResult = payload;
        const type = detectQRType(payload);

        document.getElementById("scanType").textContent = type;
        const body = document.getElementById("scanResultBody");
        body.replaceChildren();

        if (type === "Wi-Fi") {
            const wifi = parseWifiPayload(payload);
            const grid = document.createElement("div");
            grid.className = "scan-detail-grid";
            grid.innerHTML = '<div class="scan-detail"><span>Network name</span><strong>' + escapeHtml(wifi.ssid) + '</strong></div><div class="scan-detail"><span>Security</span><strong>' + escapeHtml(wifi.security) + '</strong></div><div class="scan-detail"><span>Password</span><strong id="maskedWifi">••••••••</strong></div>';
            body.appendChild(grid);
            const controls = document.createElement("div");
            controls.className = "camera-buttons";
            controls.innerHTML = '<button id="showWifiPassword" type="button" class="btn secondary">Show Password</button><button id="copyWifiPassword" type="button" class="btn secondary">Copy Password</button>';
            body.appendChild(controls);
            document.getElementById("showWifiPassword").addEventListener("click", event => {
                const field = document.getElementById("maskedWifi");
                const showing = field.textContent !== "••••••••";
                field.textContent = showing ? "••••••••" : wifi.pass;
                event.currentTarget.textContent = showing ? "Show Password" : "Hide Password";
            });
            document.getElementById("copyWifiPassword").addEventListener("click", async () => {
                await navigator.clipboard.writeText(wifi.pass);
                toast("Copied Successfully", "success");
            });
        } else if (type === "Phone" && /^tel:\+?\d{5,15}$/i.test(payload)) {
            const number = payload.slice(4);
            state.scanResult = number;
            const content = document.createElement("pre");
            content.className = "scan-result-content";
            content.textContent = number;
            const link = document.createElement("a");
            link.className = "btn secondary";
            link.href = "tel:" + number;
            resultAction(link, "qrOpenIcon", "Open dialpad");
            body.append(content, link);
        } else if (type === "URL") {
            const content = document.createElement("pre");
            content.className = "scan-result-content";
            content.textContent = payload;
            body.appendChild(content);
            const button = document.createElement("button");
            button.type = "button";
            button.className = "btn secondary";
            resultAction(button, "qrOpenIcon", "Open Website");
            button.addEventListener("click", () => {
                if (isSafeUrl(payload)) window.open(payload, "_blank", "noopener,noreferrer");
                else toast("Unsafe URL scheme.", "error");
            });
            body.appendChild(button);
        } else if (type === "UPI") {
            const params = new URLSearchParams(payload.split("?")[1] || "");
            const grid = document.createElement("div");
            grid.className = "scan-detail-grid";
            grid.innerHTML = '<div class="scan-detail"><span>UPI ID</span><strong>' + escapeHtml(params.get("pa") || "") + '</strong></div><div class="scan-detail"><span>Payee name</span><strong>' + escapeHtml(params.get("pn") || "") + '</strong></div><div class="scan-detail"><span>Amount</span><strong>' + escapeHtml(params.get("am") || "Not specified") + '</strong></div>';
            body.appendChild(grid);
        } else if (type === "Contact") {
            const content = document.createElement("pre");
            content.className = "scan-result-content";
            content.textContent = payload;
            body.appendChild(content);
            const button = document.createElement("button");
            button.type = "button";
            button.className = "btn secondary";
            resultAction(button, "qrDownloadIcon", "Download vCard");
            button.addEventListener("click", () => downloadBlob(new Blob([payload], { type: "text/vcard" }), "QuickQR_Contact.vcf"));
            body.appendChild(button);
        } else {
            const content = document.createElement("pre");
            content.className = "scan-result-content";
            content.textContent = payload;
            body.appendChild(content);
        }
        document.getElementById("scanResultCard").hidden = false;
        document.getElementById("qrScanStatus").textContent = "QR code scanned successfully.";
        toast("QR Scan Successful", "success");
    }

    let cameraVersion = 0;
    function clearScanResult() {
        ++cameraVersion;
        state.scanResult = "";
        document.getElementById("scanResultBody").replaceChildren();
        document.getElementById("scanResultCard").hidden = true;
        document.querySelectorAll("#toastRegion .success, #toastRegion .error").forEach(item => item.remove());
    }

    async function startCamera() {
        stopCamera(false);
        clearScanResult();
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            document.getElementById("qrScanStatus").textContent = window.isSecureContext
                ? "Camera access is unavailable in this browser. Try another browser or upload a QR image."
                : "Camera access needs a secure connection. Use HTTPS or upload a QR image.";
            return;
        }
        stopCamera(false);
        const version = cameraVersion;
        try {
            await toolLibrary("jsQR");
            if (version !== cameraVersion) return;
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: state.cameraIndex % 2 ? "user" : "environment" },
                audio: false
            });
            const video = document.getElementById("qrVideo");
            if (version !== cameraVersion) return stream.getTracks().forEach(track => track.stop());
            video.srcObject = state.cameraStream = stream;
            const track = stream.getVideoTracks()[0];
            track?.addEventListener("ended", () => {
                if (version === cameraVersion) stopCamera();
            }, {once:true});
            await video.play();
            if (version !== cameraVersion) return;
            if (track?.readyState !== "live" || !video.videoWidth) throw new Error();
            document.getElementById("qrCameraPlaceholder").hidden = true;
            document.getElementById("stopQrCamera").disabled = false;
            document.getElementById("switchQrCamera").disabled = false;
            document.getElementById("qrScanStatus").textContent = "Camera active. Point it at a QR code.";
            const devices = await navigator.mediaDevices.enumerateDevices?.().catch(() => []) || [];
            if (version !== cameraVersion) return;
            state.cameraDevices = devices.filter(device => device.kind === "videoinput");
            state.scanActive = true;
            scanFrame();
        } catch (error) {
            if (version !== cameraVersion) return;
            stopCamera(false);
            document.getElementById("qrScanStatus").textContent = "Camera permission denied or unavailable. Upload a QR image as a fallback.";
        }
    }

    function stopCamera(showMessage) {
        ++cameraVersion;
        document.getElementById("qrVideo").srcObject = null;
        state.scanActive = false;
        if (state.scanTimer) cancelAnimationFrame(state.scanTimer);
        if (state.cameraStream) {
            state.cameraStream.getTracks().forEach(track => track.stop());
            state.cameraStream = null;
        }
        document.getElementById("qrCameraPlaceholder").hidden = false;
        document.getElementById("stopQrCamera").disabled = true;
        document.getElementById("switchQrCamera").disabled = true;
        document.getElementById("flashQrCamera").disabled = true;
        if (showMessage !== false) document.getElementById("qrScanStatus").textContent = "Camera stopped.";
    }

    function scanFrame() {
        if (!state.scanActive) return;
        const video = document.getElementById("qrVideo");
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
            const canvas = document.getElementById("qrScanCanvas");
            const scale = Math.min(1, 800 / Math.max(video.videoWidth, video.videoHeight));
            canvas.width = Math.round(video.videoWidth * scale);
            canvas.height = Math.round(video.videoHeight * scale);
            const context = canvas.getContext("2d", { willReadFrequently: true });
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            const decoded = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
            if (decoded) {
                setScanResult(decoded.data);
                stopCamera(false);
                return;
            }
        }
        state.scanTimer = requestAnimationFrame(scanFrame);
    }

    async function scanImage(file) {
        stopCamera(false);
        clearScanResult();
        const version = cameraVersion;
        const status = document.getElementById("qrScanStatus");
        if (!validInputSize(file)) {
            status.textContent = file ? "Choose an image up to " + transferLimitMB + " MB." : "Select a QR image.";
            return;
        }
        status.textContent = "Reading image...";
        const url = URL.createObjectURL(file);
        let decoded;
        try {
            const image = await loadImage(url);
            await toolLibrary("jsQR");
            if (version !== cameraVersion) return;
            if (image.naturalWidth * image.naturalHeight > 40000000) {
                status.textContent = "Choose a smaller image under 40 megapixels.";
                return;
            }
            decoded = decodeImage(image);
        } catch {
            if (version === cameraVersion) status.textContent = "Choose a readable image and try again.";
            return;
        } finally { URL.revokeObjectURL(url); }
        if (!decoded) {
            status.textContent = "No code found. Try a clear image with all four corners.";
            return;
        }
        // Rendering failures must never be reported as unreadable images.
        setScanResult(decoded.data);
    }

    async function toggleFlash() {
        if (!state.cameraStream) return;
        const track = state.cameraStream.getVideoTracks()[0];
        const capabilities = track.getCapabilities ? track.getCapabilities() : {};
        if (!capabilities.torch) return toast("Flashlight is not supported on this device.", "error");
        const enabled = track.getSettings().torch === true;
        try {
            await track.applyConstraints({ advanced: [{ torch: !enabled }] });
            toast(!enabled ? "Flashlight enabled." : "Flashlight disabled.");
        } catch (_) {
            toast("Flashlight could not be changed.", "error");
        }
    }

    function bindScanner() {
        document.getElementById("startQrCamera").addEventListener("click", startCamera);
        document.getElementById("stopQrCamera").addEventListener("click", () => stopCamera(true));
        document.getElementById("switchQrCamera").addEventListener("click", () => {
            state.cameraIndex++;
            startCamera();
        });
        document.getElementById("flashQrCamera").addEventListener("click", toggleFlash);
        document.getElementById("uploadQrImage").addEventListener("click", () => document.getElementById("qrImageInput").click());
        document.getElementById("qrImageInput").addEventListener("change", event => {
            scanImage(event.target.files[0]);
            event.target.value = "";
        });
        document.getElementById("copyScanResult").addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText(state.scanResult);
                toast("Copied Successfully", "success");
            } catch { toast("Clipboard unavailable. Select the result to copy it.", "error"); }
        });
        document.getElementById("clearScanResult").addEventListener("click", () => {
            stopCamera(false);
            clearScanResult();
            document.getElementById("qrScanStatus").textContent = "Start the camera or choose another image.";
        });
        document.getElementById("scanAgain").addEventListener("click", () => {
            document.getElementById("scanResultCard").hidden = true;
            startCamera();
        });
        document.addEventListener("visibilitychange", () => { if (document.hidden) stopCamera(false); });
    }

    document.getElementById("cancelBatch")?.addEventListener("click", () => {
        clearBulkResults();
        document.getElementById("bulkProgress").textContent = "Cancelled.";
    });
    let batchMetadata = [];
    function bindColumnMapping(input) {
        const file = document.getElementById("batchFile");
        if (!file) return;
        const mapping = document.getElementById("batchMapping");
        const grid = document.getElementById("batchCells");
        const selects = [...mapping.querySelectorAll("select")];
        const status = document.getElementById("batchReport");
        input.addEventListener("input", () => {
            batchMetadata = [];
            status.textContent = "";
        });
        file.onchange = async () => {
            const source = file.files[0];
            mapping.hidden = true;
            if (!source || !validInputSize(source)) return;
            try {
                const lines = (await source.text()).trimEnd().split(/\r?\n/);
                if (lines.length < 2 || lines.length > 101) throw Error("Use a header and 1–100 rows.");
                const [headers,...rows] = lines.map((line,i) => {
                    if (line.length > 12000 || !/^(?:"(?:[^"]|"")*"|[^",]*)(?:,(?:"(?:[^"]|"")*"|[^",]*))*$/.test(line)) {
                        throw Error("Check CSV line " + (i+1));
                    }
                    return [...(","+line).matchAll(/,("(?:[^"]|"")*"|[^",]*)/g)].map(m =>
                        m[1].startsWith('"') ? m[1].slice(1,-1).replaceAll('""','"') : m[1]);
                });
                if (headers.length > 40 || rows.some(r=>r.length!==headers.length)) throw Error("Use the same 1–40 columns on each line.");
                function preview() {
                    grid.replaceChildren();
                    rows.forEach((row,i)=>{
                        const line = document.createElement("div");
                        line.className = "row";
                        selects.forEach(select=>{
                            const field = document.createElement("input");
                            field.value = row[Number(select.value)] || "";
                            field.setAttribute("aria-label","Row "+(i+1)+" "+select.parentElement.firstChild.textContent);
                            line.append(field);
                        });
                        grid.append(line);
                    });
                }
                selects.forEach((select,i)=>{
                    select.replaceChildren();
                    if(i) select.add(new Option("None","-1"));
                    headers.forEach((name,n)=>select.add(new Option(name,String(n))));
                    select.onchange = preview;
                });
                preview();
                mapping.hidden = false;
                status.textContent = "Review each row before applying.";
            } catch(error) { status.textContent = error.message; }
        };
        document.getElementById("applyColumns").onclick = () => {
            const rows = [...grid.children].map(row=>[...row.children].map(el=>el.value));
            if(rows.some(r=>!r[0].trim())) { status.textContent="Each row needs a value."; return; }
            input.value = rows.map(row=>row[0]).join("\n");
            input.dispatchEvent(new Event("input"));
            batchMetadata = rows.map(([,name,label])=>({name:name.replace(/[^\p{L}\p{N}_ -]/gu,"_").trim().slice(0,75),label}));
            status.textContent="Rows applied. Editing the plain text resets custom labels and filenames.";
        };
        document.getElementById("clearBulk").addEventListener("click",()=>{
            mapping.hidden=true;
            grid.replaceChildren();
            file.value="";
        });
    }
    let bulkVersion = 0;
    function clearBulkResults() {
        ++bulkVersion;
        document.querySelectorAll("#toastRegion .success, #toastRegion .error").forEach(item => item.remove());
        state.bulkItems = [];
        document.getElementById("bulkResults").replaceChildren();
        document.getElementById("bulkProgress").textContent = "";
        document.getElementById("downloadBulkZip").disabled = true;
    }

    // One CSV cell becomes one label. Never join an adjacent column into a QR.
    function readLabels(text) {
        const labels = [];
        for (const [index, line] of text.replace(/^\uFEFF/, "").split(/\r\n?|\n/).entries()) {
            const row = line.trim();
            if (!row) continue;
            if (!/^(?:"(?:[^"]|"")*"|[^",]*)$/.test(row)) {
                throw new Error("Check row " + (index + 1) + ". Use one CSV column and quote values containing commas.");
            }
            const value = row.startsWith('"') ? row.slice(1, -1).replace(/""/g, '"') : line;
            if (value) labels.push(value);
            if (labels.length > 100) throw new Error("Split the CSV into files with at most 100 values each.");
        }
        if (!labels.length) throw new Error("The CSV has no values to encode.");
        return labels.join("\n");
    }

    function bindBulk() {
        document.getElementById("bulkLimit").addEventListener("input", clearBulkResults);
        const input = document.getElementById("bulkInput");
        input.addEventListener("input", () => {
            clearBulkResults();
            const count = input.value.split(/\r?\n/).filter(value => value.trim()).length;
            document.getElementById("bulkCount").textContent = count + (count === 1 ? " value" : " values");
        });
        bindColumnMapping(input);
        document.getElementById("importCsv").addEventListener("click", () => document.getElementById("csvInput").click());
        document.getElementById("csvInput").addEventListener("change", event => {
            const file = event.target.files[0];
            event.target.value = "";
            if (!file) return;
            clearBulkResults();
            if (!validInputSize(file)) return;
            const reader = new FileReader();
            const version = bulkVersion;
            const progress = document.getElementById("bulkProgress");
            reader.onerror = () => {
                if (version === bulkVersion) progress.textContent = "Could not read this CSV. Try a UTF-8 file.";
            };
            reader.onload = () => {
                if (version !== bulkVersion) return;
                try {
                    input.value = readLabels(String(reader.result));
                } catch (error) {
                    progress.textContent = "Import skipped. " + error.message + " The text box is unchanged.";
                    return;
                }
                input.dispatchEvent(new Event("input"));
                progress.textContent = "CSV imported. Check each line and remove any column heading.";
            };
            reader.readAsText(file);
        });
        document.getElementById("clearBulk").addEventListener("click", () => {
            input.value = "";
            input.dispatchEvent(new Event("input"));
            document.getElementById("bulkResults").replaceChildren();
            state.bulkItems = [];
            document.getElementById("downloadBulkZip").disabled = true;
        });
        document.getElementById("generateBulk").addEventListener("click", () => generateBulk().catch(() => {
            clearBulkResults();
            toast("Check each entry for invalid URLs or oversized content.", "error");
        }));
        document.getElementById("downloadBulkZip").addEventListener("click", downloadBulkZip);
    }

    async function generateBulk() {
        clearBulkResults();
        const version = bulkVersion;
        const input = document.getElementById("bulkInput");
        const limit = Number(document.getElementById("bulkLimit").value);
        const progress = document.getElementById("bulkProgress");
        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
            progress.textContent = "Choose a whole number from 1 to 100 for the batch limit.";
            return;
        }
        const values = input.value.split(/\r?\n/).filter(value => value.trim());
        if (!values.length) { progress.textContent = "Enter at least one value."; return; }
        if (values.length > limit) {
            progress.textContent = values.length + " values exceed the batch limit of " + limit + ". Raise the limit to at most 100 or split the list.";
            return;
        }
        const results = document.getElementById("bulkResults");
        results.replaceChildren();
        state.bulkItems = [];
        for (let index = 0; index < values.length; index++) {
            if (version !== bulkVersion) return;
            document.getElementById("bulkProgress").textContent = "Generating QR " + (index + 1) + " of " + values.length;
            let payload = values[index];
            if (/^https?:/i.test(payload) || /^(?:www\.|[^\s:/@]+\.[a-z]{2,}(?:[/?#:]|$))/i.test(payload)) {
                try {
                    payload = normalizeUrl(payload);
                } catch (error) {
                    clearBulkResults();
                    progress.textContent = "Check value " + (index + 1) + ". " + error.message;
                    return;
                }
            }
            const card = document.createElement("article");
            card.className = "bulk-result-card";
            const preview = document.createElement("div");
            preview.className = "bulk-result-preview";
            const label = document.createElement("p");
            const meta = batchMetadata[index];
            label.textContent = meta?.label ? meta.label + " · " + payload : payload;
            const button = document.createElement("button");
            button.type = "button";
            button.className = "btn secondary";
            resultAction(button, "qrDownloadIcon", "Download");
            card.append(preview, label, button);
            results.appendChild(card);
            let blob;
            button.disabled = true;
            try {
                const qr = createQR(payload, 512);
                qr.append(preview);
                blob = await verifiedBlob(qr, payload);
                if (version !== bulkVersion) return;
            } catch (error) {
                if (version !== bulkVersion) return;
                clearBulkResults();
                progress.textContent = "Value " + (index + 1) + ". " + error.message;
                return;
            }
            const item = { blob, filename: (meta?.name || safeFilename()) + "_" + (index + 1) };
            state.bulkItems.push(item);
            button.disabled = false;
            button.addEventListener("click", () => {
                try {
                    if (version !== bulkVersion) return;
                    downloadBlob(blob, item.filename + ".png");
                } catch (_) {
                    toast("Could not download this QR code.", "error");
                }
            });
            await new Promise(resolve => setTimeout(resolve, 25));
        }
        if (version !== bulkVersion) return;
        document.getElementById("bulkProgress").textContent = "Generated " + values.length + (values.length === 1 ? " QR code." : " QR codes.");
        document.getElementById("downloadBulkZip").disabled = state.bulkItems.length === 0;
        toast("QR Code Generated", "success");
    }

    async function downloadBulkZip() {
        const button = document.getElementById("downloadBulkZip");
        if (!state.bulkItems.length || button.disabled) return;
        button.disabled = true;
        const version = bulkVersion;
        try {
            await toolLibrary("JSZip");
            if (version !== bulkVersion) return;
            const zip = new JSZip();
            for (let index = 0; index < state.bulkItems.length; index++) {
                document.getElementById("bulkProgress").textContent = "Preparing ZIP " + (index + 1) + " of " + state.bulkItems.length;
                const bytes = await state.bulkItems[index].blob.arrayBuffer();
                if (version !== bulkVersion) return;
                zip.file(state.bulkItems[index].filename + ".png", bytes);
            }
            const zipBlob = await zip.generateAsync({ type: "blob" });
            if (version !== bulkVersion) return;
            downloadBlob(zipBlob, safeFilename() + "_Bulk.zip");
            document.getElementById("bulkProgress").textContent = "ZIP ready.";
            toast("Download started", "success");
        } catch (_) {
            if (version === bulkVersion) document.getElementById("bulkProgress").textContent = "Could not create the ZIP file. Try fewer labels.";
        } finally {
            if (version === bulkVersion) button.disabled = false;
        }
    }

    const drafts = new Map();
    function activateQR(key) {
        const tab = key === "qr-scan" ? "scan" : key === "bulk-qr" ? "bulk" : "generate";
        if (tab !== "scan") stopCamera(false);
        document.querySelectorAll(".quickqr-tab").forEach(el => {
            el.classList.toggle("active", el.dataset.tab === tab);
            el.setAttribute("aria-pressed", String(el.dataset.tab === tab));
        });
        document.querySelectorAll(".quickqr-panel").forEach(el => el.classList.toggle("active", el.id === tab + "Panel"));
        if (tab !== "generate") return;
        const type = key === "qr" ? "url" : key.slice(3);
        const form = document.getElementById("dynamicForm");
        if (state.type === type && form.children.length) return;
        // Retain form nodes locally so passwords and drafts never enter browser history.
        if (form.children.length && state.type !== "quickshare") drafts.set(state.type, [...form.childNodes]);
        setType(type);
        if (drafts.has(type)) {
            form.replaceChildren(...drafts.get(type));
            drafts.delete(type);
            debouncedPayloadUpdate();
        }
    }

    document.getElementById("generateBtn").addEventListener("click", () => generateQR(true));
    document.querySelectorAll("[data-export]").forEach(button => button.addEventListener("click", () => exportQR(button.dataset.export)));
    document.getElementById("copyQrImage").addEventListener("click", copyQRImage);
    document.getElementById("copyPayload").addEventListener("click", copyPayload);
    document.getElementById("testQrBtn").addEventListener("click", testQR);
    document.getElementById("sendQuickShare").addEventListener("click", sendViaQuickShare);

    window.addEventListener("pagehide", () => {
        ++invitationVersion;
        clearTimeout(invitationTimer);
        window.QUICKQR_CONNECTION = null;
        stopCamera(false);
        invalidate();
        ++logoTask;
        document.getElementById("generateBtn").disabled = false;
        document.querySelectorAll("#dynamicForm input, #dynamicForm textarea, #bulkInput").forEach(field => {
            if (!["checkbox", "radio", "button"].includes(field.type)) field.value = "";
        });
        document.getElementById("clearBulk").click();
        document.getElementById("clearScanResult").click();
    });
    bindCustomization();
    bindLogo();
    bindScanner();
    bindBulk();
    const initial = document.body.dataset.qrKey || "qr";
    activateQR(initial);
    const navigateTool = window.bindToolRoutes(initial, activateQR);
    document.querySelectorAll(".quickqr-tab").forEach(tab => tab.addEventListener("click", () => {
        const key = tab.dataset.tab === "scan" ? "qr-scan" : tab.dataset.tab === "bulk" ? "bulk-qr" :
            state.type === "url" ? "qr" : "qr-" + state.type;
        navigateTool(key);
    }));
    document.querySelectorAll(".qr-type-card").forEach(card => card.addEventListener("click", () => {
        if (card.dataset.type === "quickshare" && state.type === "quickshare" &&
                document.querySelector("#generatePanel.active #transferInvitation") && !window.QUICKQR_CONNECTION) {
            pairingInvitation();
        } else navigateTool("qr-" + card.dataset.type);
    }));
    window.addEventListener("pagehide", () => drafts.clear());
    updateContrast();
})();
