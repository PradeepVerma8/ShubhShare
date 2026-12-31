// First script in <head>. Strip the fragment synchronously, before any library or page code.
(() => {
    "use strict";
    let fragment = location.hash.slice(1);
    const reloaded = performance.getEntriesByType("navigation")[0]?.type === "reload";
    const previous = reloaded ? history.state : null;
    if (reloaded) history.scrollRestoration = "manual";
    if (location.hash) history.replaceState(null, "", location.pathname);
    // An HTTP redirect can carry the original fragment to the new host. Start
    // a clean navigation here instead, before initializing a transfer.
    const securePage = document.currentScript?.dataset.securePage;
    if (location.protocol === "http:" && securePage?.startsWith("https://")) {
        fragment = "";
        location.replace(securePage);
        return;
    }
    const get = id => document.getElementById(id);
    const put = (id, message) => { get(id).textContent = message; };
    const bytes = n => n < 1024 ? n + " B" : n < 1048576 ?
        (n/1024).toFixed(1) + " KB" : n < 1073741824 ? (n/1048576).toFixed(2) + " MB" : (n/1073741824).toFixed(2) + " GB";
    let room, batch, pairing, cipher, upload, channel, poll, downloads, linkedBatch;
    let closed = false, busy = false, checking = false;
    let cancelled = false, initializing = false, starting = false;
    let failures = 0, generation = 0, stopScan, pendingStart, pendingUpload;
    let uploadNumber = 1, uploadConflict = false;
    let numbered = false, past;
    let hadReceiver = false;
    let access, automatic;
    function clearDownloadChoice() {
        automatic?.abort();
        automatic = null;
        if (get("autoDownload")) get("autoDownload").checked = false;
    }
    const uploaded = "Uploaded successfully — Waiting for receiver.";
    const retry = () => get("retryConnection");
    const retryable = e => !e.status || [408, 425, 500, 502, 503, 504].includes(e.status);
    const delay = attempt => Math.min(8000, 500 * 2 ** attempt) + Math.random() * 150;
    function state(message, offline = false) {
        get("connection").dataset.state = offline ? "offline" : "active";
        put("connection", message);
        const updated = get("lastTransferUpdate");
        if (updated) updated.textContent = "Last updated " + new Date().toLocaleTimeString();
    }
    let selected = [], uploadState = "";
    const keys = new Map();
    const localNames = new Map();
    const life = new AbortController();

    function error(message = "", field = null) {
        const notice = get("secureError");
        const code = get("connection-code");
        code?.removeAttribute("aria-invalid");
        code?.removeAttribute("aria-describedby");
        const anchor = field || (get("workspace")?.hidden === false && get("uploadBtn"));
        if (message && !closed) {
            if (anchor) anchor.after(notice);
            else get("retryConnection").before(notice);
        }
        notice.hidden = !message;
        put("secureError", message);
        if (message && field === code && code) {
            code.setAttribute("aria-invalid", "true");
            code.setAttribute("aria-describedby", notice.id);
            code.focus({preventScroll:true});
        }
        if (message && anchor) notice.scrollIntoView({block:"nearest"});
    }
    function teardown(message) {
        if (closed) return;
        closed = true;
        clearDownloadChoice();
        clearTimeout(poll);
        retry().hidden = true;
        retry().onclick = null;
        stopScan?.();
        pendingStart = pendingUpload = null;
        life.abort();
        channel?.close();
        upload?.abort();
        downloads?.stop();
        keys.clear();
        localNames.clear();
        selected = [];
        releasePreviews();
        if (get("restartTransfer")) get("restartTransfer").hidden = false;
        cipher = pairing = batch = fragment = room = access = null;
        if (get("files")) get("files").value = "";
        get("retryConnection").before(get("secureError"));
        get("workspace").replaceChildren();
        error();
        get("protection").hidden = true;
        put("connection", message);
        const updated = get("lastTransferUpdate");
        if (updated) updated.textContent = "Last updated " + new Date().toLocaleTimeString();
    }
    window.addEventListener("pagehide", () => teardown("Page closed. Reconnect using a fresh code or your secure link."));
    // Scanning a second link while already on /pair can be a same-document navigation.
    window.addEventListener("hashchange", () => {
        if (!location.hash) return;
        const next = location.hash;
        history.replaceState(null, "", location.pathname);
        if (location.pathname === "/pair" && /^#(v1|p1)\./.test(next)) {
            location.replace("/receive" + next);
        } else if (location.pathname === "/receive" && /^#(v1|p1)\./.test(next)) {
            location.replace("/pair" + next);
        }
    });
    window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });

    function pause(ms) {
        return new Promise((resolve, reject) => {
            const stop = () => { clearTimeout(timer); reject(new Error("Session ended")); };
            const timer = setTimeout(() => {
                life.signal.removeEventListener("abort", stop);
                resolve();
            }, ms);
            life.signal.addEventListener("abort", stop, {once:true});
        });
    }

    function headers() {
        const values = {"X-Transfer-CSRF":document.body.dataset.transferCsrf};
        if (room) values["X-Transfer-ID"] = room;
        return values;
    }
    async function api(url, data, requestedBatch) {
        if (closed) throw new Error("Session ended");
        const controller = new AbortController();
        const abort = () => controller.abort();
        life.signal.addEventListener("abort", abort, {once:true});
        const timer = setTimeout(abort, 10000);
        const options = {cache:"no-store", redirect:"error", signal:controller.signal,
            headers:headers(), credentials:"same-origin"};
        if (url === "/transfer/session") options.headers["X-Transfer-Bootstrap"] = "1";
        if (requestedBatch) options.headers["X-Batch-ID"] = requestedBatch;
        if (data) {
            options.method = "POST";
            options.headers["Content-Type"] = "application/json";
            options.body = JSON.stringify(data);
        }
        try {
            const response = await fetch(url, options);
            if (!response.ok) {
                const {reason} = await response.json().catch(() => ({}));
                throw Object.assign(new Error("Request failed"), {status:response.status, reason});
            }
            return await response.json();
        } finally {
            clearTimeout(timer);
            life.signal.removeEventListener("abort", abort);
        }
    }

    // Retry only bootstrap and read requests. Never replay an upload or a PIN guess.
    async function bootstrap(url, data) {
        let refreshed = false;
        for (let attempt = 0; ; attempt++) {
            try { return await api(url, data); }
            catch (ex) {
                if (closed || attempt >= 4) throw ex;
                if (ex.status === 403 && !room && !refreshed && url === "/transfer/start") {
                    refreshed = true;
                    const session = await api("/transfer/session");
                    if (!session.csrf) throw ex;
                    document.body.dataset.transferCsrf = session.csrf;
                    continue;
                }
                if (!retryable(ex) || !navigator.onLine) throw ex;
                state("Connecting securely… " + (attempt + 2) + "/5");
                await pause(delay(attempt));
            }
        }
    }

    function connectionLost() {
        state(navigator.onLine ? "Unable to reconnect. Retry the connection." : "Connection lost · Offline", true);
        retry().hidden = false;
        selectionControls();
    }
    function complete(title, message) {
        get("transferDone").hidden = false;
        const heading = get("transferDone").querySelector("h2");
        if (heading) heading.textContent = title;
        put("transferSummary", message);
    }
    function resetBatch() {
        get("transferDone").hidden = true;
        put("transferSummary", "");
        put("batchStatus", "");
        error();
        if (get("progress")) {
            get("progress").value = 0;
            put("uploadPercent", "0%");
            showUploadProgress(false);
            put("copyFeedback", "");
        }
    }

    // Renewing a code keeps the batch and active downloads alive. Hide only
    // receipts already displayed before the new code was issued.
    const previousReceipts = new Set();
    let shownReceipts = [];
    function showBatch(data, sender) {
        // A batch contains all uploads made with this sender tab's key.
        const belongs = file => file.batch === batch || data.related?.has(file.batch);
        const files = data.files.filter(belongs);
        if (sender) showSenderFiles(files);
        const current = file => belongs(file) && !(sender && previousReceipts.has(file.id));
        if (sender) shownReceipts = [...data.completed, ...(data.cancelled || [])].filter(current).map(file => file.id);
        const count = data.completed.filter(current).length + (data.downloaded || 0);
        const declined = (data.cancelled || []).filter(current).length;
        const total = files.length + count + declined;
        const finished = total > 0 && !files.length;
        const partial = declined ? [
            count && count + (count === 1 ? " download acknowledged" : " downloads acknowledged"),
            declined + " cancelled",
            files.length && files.length + " pending"
        ].filter(Boolean).join(" · ") : count + " of " + total + " downloads acknowledged.";
        const outcome = !count ? "All files cancelled" : declined ? "Transfer finished" :
            sender ? "Transfer acknowledged" : "Download acknowledged";
        if (!files.length) put("emptyFiles", finished ? "No files pending." : "Waiting for files…");
        if (files.length && !get("transferDone").hidden) resetBatch();
        if (sender) {
            if (data.connected) hadReceiver = true;
            const disconnected = hadReceiver && !data.connected;
            put("batchStatus", count || declined ? partial : "");
            if (!total || busy || selected.length) {
                state(uploadState || (busy ? "Preparing upload…" : disconnected ? "Receiver disconnected" :
                    data.connected ? "Receiver connected · Ready to upload" :
                    "Waiting for receiver…"));
                return;
            }
            const started = files.some(file => file.started);
            const message = finished ? outcome :
                disconnected ? "Receiver disconnected · Waiting for receiver" :
                started ? "Receiver download started · Waiting for acknowledgement" : uploaded;
            put("status", message);
            state(message);
            if (finished) complete(outcome, declined ? partial :
                partial + " The receiver’s browser started the download. Check the saved copies on that device.");
        } else {
            const activity = downloads.activity(batch);
            if (activity) return state(activity);
            if (data.uploadError) {
                const reason = data.uploadError === 507 ? "Temporary storage is full." : "Upload failed.";
                if (!files.length) put("emptyFiles", reason + " The sender can retry.");
                return state(reason + " Waiting for sender to retry.", true);
            }
            if (!keys.has(batch) && !finished) {
                if (access?.failed) return state("Connection interrupted", true);
                return state(batch ? "Connecting securely…" : "Connected · Waiting for sender");
            }
            if (finished) {
                state(outcome);
                if (declined) complete(outcome, partial);
                else complete("Download started in browser", partial + " Check the receiving browser’s Downloads.");
            } else if (!batch) state("Connected · Transfer cancelled. Waiting for files…");
            else if (!files.length) state("Connected · Waiting for files…");
            else {
                state((count || declined ? partial : "Files available") + " · Ready to download");
            }
        }
    }

    function showSenderFiles(files) {
        const list = get("liveFiles");
        const active = new Set(files.map(f => f.id));
        for (const id of localNames.keys()) if (!active.has(id)) localNames.delete(id);
        // The status poll can see a published file before its upload response arrives.
        if (pendingUpload) {
            for (const [id, name] of pendingUpload) if (active.has(id)) localNames.set(id, name);
        }
        const contents = document.createDocumentFragment();
        for (const file of files) {
            const line = document.createElement("p");
            line.textContent = (localNames.get(file.id) || file.name) + " · " +
                bytes(file.plainSize ?? file.size - 2090);
            contents.append(line);
        }
        list.replaceChildren(contents);
        get("emptyFiles").hidden = files.length > 0;
    }
    function pairingLife(seconds, used = false) {
        if (seconds > 0 && (used || !pairing?.code)) {
            if (pairing) pairing.code = null;
            put("pairCode", "Used");
            put("pairLife", "This code was used. Keep both tabs open for more files.");
            get("copyCode").disabled = true;
            get("renew").hidden = false;
        } else if (seconds > 0) {
            put("pairLife", "");
        } else {
            pairing = null;
            put("pairLife", "Pairing expired. Already connected devices can continue.");
            get("secureQR").replaceChildren();
            put("pairCode", "Expired");
            get("renew").hidden = false;
            get("copyCode").disabled = get("copyLink").disabled = true;
        }
    }
    function readBatch(id) {
        return api(get("liveFiles").dataset.statusUrl, undefined, id);
    }
    async function checkAccess(data) {
        if (keys.has(batch)) return;
        if (!batch || ((data.completed.length || data.cancelled?.length) && !data.files.length)) {
            get("unlock").hidden = true;
            return;
        }
        if (access?.failed) return;
        const target = batch;
        try {
            if (!access) {
                const request = await devicePairing.requestAccess(api, room, target);
                if (closed || target !== batch || keys.has(target)) return;
                access = request;
                get("unlock").hidden = false;
                put("keyStatus", "Connecting securely… Keep Send files open on the other device.");
                return;
            }
            const exchange = data.exchange;
            if (!exchange || exchange.id !== access.id) throw new Error("Connection expired");
            if (!exchange.envelope) return;
            const key = await access.open(exchange.envelope);
            if (closed || target !== batch || keys.has(target)) return;
            keys.set(target,key);
            access = null;
            get("protection").hidden = false;
            get("unlock").hidden = true;
            downloads.revealNames();
        } catch {
            if (closed || target !== batch || keys.has(target)) return;
            access = {failed:true};
            get("unlock").hidden = false;
            put("keyStatus", "Keep the original Send files tab open and retry, or reconnect with a fresh code.");
            get("requestAgain").hidden = false;
        }
    }
    async function refresh() {
        if (checking || closed || document.hidden || starting || !room) return;
        clearTimeout(poll);
        if (!navigator.onLine) return connectionLost();
        const current = generation;
        checking = true;
        const sender = !!get("files");
        try {
            let data = await readBatch();
            if (closed || generation !== current) return;
            if (sender) {
                numbered = Number.isInteger(data.uploadNumber);
                data = await past.sender(data);
            } else if (!("uploadNumber" in data)) {
                data = await past.receiver(data, room, batch, keys.get(batch), linkedBatch);
            } else if (linkedBatch) {
                data = await readBatch(linkedBatch);
            }
            if (closed || generation !== current) return;
            failures = 0;
            retry().hidden = true;
            get("connection").dataset.state = "active";
            put("reportCode", data.reportCode);
            if (sender) {
                if (data.batch !== batch) {
                    if (!busy) teardown("Another sender tab is active. Use that tab.");
                    return;
                }
                if (data.uploadNumber < uploadNumber - 1) return;
                selectionControls();
                if (pendingUpload && !busy) {
                    if (uploadConflict) put("status", "");
                    if (data.uploadNumber === uploadNumber || (!numbered && data.sent)) {
                        const published = new Set([...data.files, ...data.completed, ...(data.cancelled || [])].map(file => file.id));
                        if (pendingUpload.every(([id]) => published.has(id))) {
                            accepted(pendingUpload);
                            error();
                        } else {
                            // A different upload used this number. Keep the selection for a retry.
                            uploadNumber++;
                            pendingUpload = null;
                            error("Check Available files. Choose Retry upload to send the selected files.");
                        }
                    } else if (uploadConflict) {
                        error("Upload interrupted. Your selection is still here. Choose Retry upload.");
                    }
                    uploadConflict = false;
                }
                pairingLife(data.pairSeconds, data.codeUsed);
                showBatch(data, true);
                if (data.pending) {
                    // A malformed or disconnected peer must not stop owner polling.
                    try { await devicePairing.complete(api, data.pending, room, batch, cipher); }
                    catch (ex) {
                        if (ex.status && ex.status !== 409) throw ex;
                    }
                }
            } else {
                if (data.batch !== batch) {
                    resetBatch();
                    if (batch) clearDownloadChoice();
                    access = null;
                    get("requestAgain").hidden = true;
                    // A new sender tab has a fresh key. A pairing-only invitation
                    // can also arrive before the first sender tab opens.
                    const key = !batch && keys.get(batch);
                    batch = data.batch;
                    keys.clear();
                    if (key) keys.set(batch, key);
                    get("protection").hidden = !key;
                    put("keyStatus", "");
                    get("unlock").hidden = true;
                }
                await checkAccess(data);
                if (closed || generation !== current) return;
                downloads.update(data);
                showBatch(data, false);
                if (automatic && keys.has(batch) && data.files.length) {
                    downloads.saveIncoming(automatic.signal);
                }
            }
        } catch (ex) {
            if (closed) return;
            if (generation !== current) return;
            if ((ex.status === 403 || ex.status === 410) && get("dropzone")?.matches(".ms-frozen,.ms-sharing")) {
                // MultiScan has its own deadline and credentials. An idle single room can expire first.
                failures = 4;
                return;
            }
            if (ex.status === 403 || ex.status === 410) teardown(
                ex.reason === "ended" ? "Transfer closed." :
                ex.reason === "expired" ? "Transfer expired. Reconnect to continue." :
                "Unable to reconnect. Check the other device.");
            else {
                failures++;
                if (failures >= 5 || !navigator.onLine) connectionLost();
                else state("Connection lost. Retrying automatically… " + failures + "/5");
            }
        } finally {
            checking = false;
            if (!closed && !document.hidden && navigator.onLine && failures < 5) {
                poll = setTimeout(refresh, failures ? delay(failures - 1) : 2000);
            }
        }
    }
    function connected() {
        get("connected").hidden = false;
        stopScan?.();
        retry().hidden = true;
        retry().onclick = () => { failures = 0; refresh(); };
        refresh();
        document.addEventListener("visibilitychange", refresh, {signal: life.signal});
        window.addEventListener("online", retry().onclick, {signal: life.signal});
        window.addEventListener("offline", () => {
            generation++; // Ignore a status response that started before we went offline.
            connectionLost();
        }, {signal: life.signal});
    }

    function link() {
        return new URL(pairing.receiverUrl, location.origin).href + "#v1." + pairing.ticket + "." + batch + "." + cipher.secret;
    }
    async function prepare(renew = false) {
        if (starting) return;
        starting = true;
        generation++;
        let info, next;
        try {
            if (!pendingStart || pendingStart.renew !== renew) {
                const operation = Array.from(crypto.getRandomValues(new Uint8Array(16)),
                    n => n.toString(16).padStart(2, "0")).join("");
                // One batch, key and nonce registry per open sender tab.
                pendingStart = {renew, operation, cipher:cipher || await SealedFiles.createBatch()};
            }
            if (closed) return;
            next = pendingStart.cipher;
            info = await bootstrap("/transfer/start", {begin:!renew, renew, operation:pendingStart.operation,
                resetBatch:previous?.senderBatch});
            if (closed) return;
            if (!info.id || !info.batch || !info.ticket || !(info.sessionSeconds > 0)) throw new Error();
            pendingStart = null;
        } finally {
            starting = false;
            if (room && !closed) { clearTimeout(poll); poll = setTimeout(refresh, 0); }
        }
        if (room && (room !== info.id || (renew && batch !== info.batch))) {
            teardown("Session changed. Reload to start again.");
            return;
        }
        if (renew) {
            for (const id of shownReceipts) if (id) previousReceipts.add(id);
            resetBatch();
            put("status", "");
        } else {
            previousReceipts.clear();
            shownReceipts = [];
            resetBatch();
            uploadNumber = 1;
            pendingUpload = null;
        }
        room = info.id;
        batch = info.batch;
        history.replaceState({...history.state, senderBatch:batch}, "", location.href);
        cipher = next;
        pairing = info;
        put("pairCode", info.code || "Used");
        get("copyCode").disabled = get("copyLink").disabled = false;
        get("renew").hidden = true;
        get("secureQR").replaceChildren();
        get("protection").hidden = false;
        pairingLife(info.pairSeconds);
        try {
            // Only draw the code in this document. No image URL or external service.
            const qr = new QRCodeStyling({width:420, height:420, type:"canvas", data:link(),
                margin:44, qrOptions:{errorCorrectionLevel:"M"}, dotsOptions:{color:"#19152c"}});
            qr.append(get("secureQR"));
        } catch {
            error("QR unavailable. Copy the secure link instead.");
        }
    }
    // Keep File objects in this tab only. Never store names or thumbnails in storage.
    const previews = new Set();
    function releasePreviews() {
        for (const url of previews) URL.revokeObjectURL(url);
        previews.clear();
    }
    function selectionControls() {
        if (closed || !get("files")) return;
        const invalid = !selected.length || selected.length > 1000;
        get("uploadBtn").disabled = busy || invalid || !navigator.onLine ||
            get("connection").dataset.state === "offline";
        get("browseBtn").disabled = busy;
        for (const button of document.querySelectorAll("#selected button,#clearSelection,#addSelection")) {
            button.disabled = busy;
        }
    }
    function renderSelection(note = "") {
        if (uploadState) {
            uploadState = "";
            pendingUpload = null;
            error();
            put("uploadLabel", "Upload Files");
            if (!busy) refresh();
        }
        releasePreviews();
        const list = get("selected");
        const template = get("selectedRow");
        const total = selected.reduce((sum, file) => sum + file.size, 0);
        list.replaceChildren();
        const summary = selected.length ? selected.length + (selected.length === 1 ? " file" : " files") +
            " · " + bytes(total) : "";
        if (template) {
            put("selectionSummary", summary);
            const more = get("dropzone").matches(".live-sent,.ms-sharing");
            get("browseBtn").hidden = !!selected.length || more;
            get("addSelection").hidden = !selected.length && !more;
            get("clearSelection").hidden = !selected.length;
        } else list.append(summary);
        selected.forEach((file, index) => {
            const detail = (file.type || "Unknown type") + " · " + bytes(file.size);
            if (!template) {
                list.append("\n" + file.name + " · " + detail);
                return;
            }
            const row = template.content.firstElementChild.cloneNode(true);
            row.querySelector("strong").textContent = file.name;
            row.querySelector("small").textContent = detail;
            const remove = row.querySelector("button");
            remove.setAttribute("aria-label", "Remove " + file.name);
            remove.onclick = () => {
                if (busy || closed || get("liveMode") && get("dropzone").classList.contains("ms-frozen")) return;
                selected.splice(index, 1);
                renderSelection();
            };
            const kind = file.type.split("/")[0];
            const icon = row.querySelector(".pick-icon");
            const category = file.type === "application/pdf" || /\.pdf$/i.test(file.name) ? "pdf" : kind;
            if (["image","video","pdf"].includes(category)) {
                icon.replaceChildren(get("fileKinds").content.querySelector('[data-kind="'+category+'"]').cloneNode(true));
            }
            if (index < 12 && file.size <= 16 * 1024 ** 2 && /^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
                const image = new Image();
                image.alt = "";
                image.onload = () => { if (row.isConnected) icon.replaceChildren(image); };
                image.src = URL.createObjectURL(file);
                previews.add(image.src);
            }
            list.append(row);
        });
        put("status", note);
        selectionControls();
    }
    async function identical(a, b) {
        const step = 1024 * 1024;
        for (let offset = 0; offset < a.size; offset += step) {
            if (closed) return false;
            const left = new Uint8Array(await a.slice(offset, offset+step).arrayBuffer());
            const right = new Uint8Array(await b.slice(offset, offset+step).arrayBuffer());
            if (left.some((byte, i) => byte !== right[i])) return false;
        }
        return true;
    }
    async function choose(files) {
        if (busy || closed || !files.length) return;
        if (get("dropzone")?.classList.contains("ms-frozen")) {
            if (selected.length + files.length > 1000) return errorLimit();
            if (get("liveMode")) put("liveNote", "Stop sharing before selecting different files.");
            return;
        }
        const incoming = Array.from(files);
        get("files").value = "";
        const next = selected.slice();
        let skipped = 0;
        busy = true;
        selectionControls();
        try {
            for (const file of incoming) {
                if (closed) return;
                if (!(file instanceof File) || !file.name || !file.size ||
                    new TextEncoder().encode(JSON.stringify([file.name,file.type])).length > 1900) {
                    return error("Choose non-empty files with shorter names.");
                }
                const same = next.filter(f => f.name === file.name && f.size === file.size);
                let duplicate = false;
                for (const other of same) {
                    if (await identical(other, file)) { duplicate = true; break; }
                }
                if (duplicate) {
                    skipped++;
                    continue;
                }
                if (next.length >= 1000) return errorLimit();
                next.push(file);
            }
            if (closed) return;
            selected = next;
            if (uploadNumber > 1) resetBatch();
            error();
            put("uploadLabel", "Upload Files");
            renderSelection(skipped ? "Skipped " + skipped + " duplicate file(s)." : "");

        } catch (ex) {
            if (!closed) error("Unable to read a selected file. Choose it again from your device.");
            if (!(ex instanceof DOMException)) throw ex;
        } finally {
            busy = false;
            selectionControls();
        }
        function errorLimit() {
            if (!closed) put("status", "Selection unchanged. Choose up to 1,000 files at a time.");
            if (!closed && get("liveMode")) put("liveNote", get("status").textContent);
        }
    }
    function showUploadProgress(visible) {
        // The bar sits outside the details panel in older pages.
        get("progress").hidden = get("uploadDetails").hidden = !visible;
    }
    function updateMeter(progress, loaded, count, complete = false) {
        const percent = complete ? 100 : Math.min(99, Math.floor(100 * loaded / progress.total));
        const seconds = Math.max(.001, (performance.now() - progress.start) / 1000);
        showUploadProgress(!complete);
        get("progress").value = percent;
        put("uploadPercent", percent + "%");
        put("uploadSpeed", loaded ? bytes(Math.round(loaded / seconds)) + "/s" : "—");
        put("uploadedSize", bytes(loaded));
        put("totalUploadSize", bytes(progress.total));
        if (get("uploadedCount")) put("uploadedCount", count + " / " + selected.length);
    }
    let activeProgress;
    function transmit(form, file, position, index, progress, sealedName) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            upload = xhr;
            xhr.open("POST", "/upload");
            for (const [name, value] of Object.entries(headers())) xhr.setRequestHeader(name, value);
            xhr.setRequestHeader("X-Batch-ID", batch);
            xhr.setRequestHeader("X-Upload-Number", String(uploadNumber));
            xhr.setRequestHeader("X-Transfer-Version", "2");
            if (sealedName) xhr.setRequestHeader("X-Encrypted-Name", sealedName);
            xhr.setRequestHeader("X-File-Index", String(position));
            xhr.setRequestHeader("X-Part-Index", String(index));
            xhr.setRequestHeader("X-File-Size", String(file.size));
            xhr.setRequestHeader("X-File-Count", String(selected.length));
            xhr.responseType = "json";
            xhr.timeout = 0;
            xhr.upload.onprogress = e => {
                if (closed || !e.lengthComputable) return;
                if (uploadState !== "Uploading…") state(uploadState = "Uploading…");
                const loaded = progress.done + Math.floor(progress.size * e.loaded / e.total);
                // Reserve 100% for the server's publication acknowledgement.
                updateMeter(progress, loaded, position);
            };
            xhr.onload = () => xhr.status === 200 && xhr.response?.success &&
                xhr.response.count === selected.length ? resolve(xhr.response.published) : reject(xhr.status);
            xhr.onerror = xhr.ontimeout = xhr.onabort = () => reject(0);
            xhr.send(form);
        });
    }
    function accepted(names) {
        generation++;
        uploadNumber++;
        pendingUpload = null;
        for (const [id, name] of names) localNames.set(id, name);
        updateMeter(activeProgress, activeProgress.total, names.length, true);
        selected = [];
        get("files").value = "";
        renderSelection();
        put("status", uploaded);
        state(uploaded);
        put("uploadLabel", "Upload Files");
    }
    async function send() {
        if (closed || busy || !selected.length) return;
        busy = true;
        const retrying = !!uploadState;
        state(uploadState = retrying ? "Retrying upload…" : "Preparing upload…");
        selectionControls();
        get("browseBtn").disabled = get("uploadBtn").disabled = get("renew").disabled = true;
        error();
        try {
            showUploadProgress(false);
            cancelled = false;
            uploadConflict = false;
            if (uploadNumber > 1 && !numbered) {
                const current = await readBatch();
                if (current.batch !== batch) return teardown("Another sender tab is active. Use that tab.");
                numbered = Number.isInteger(current.uploadNumber);
                if (!numbered) {
                    past.remember(current);
                    await prepare();
                }
            }
            if (!closed && !pairing) await prepare(true);
            if (closed) return;
            get("cancelUpload").hidden = false;
            const step = Number(document.body.dataset.partBytes);
            const names = [];
            const earlier = past.earlier();
            const progress = {done:0, start:performance.now(), total:selected.reduce((n,f) => n+f.size, 0)};
            activeProgress = progress;
            updateMeter(progress, 0, 0);
            let published = false;
            for (const [position, file] of selected.entries()) {
                let id;
                const counter = (position + 1) + " of " + selected.length;
                for (let offset=0, index=0; offset < file.size; offset+=step, index++) {
                    const piece = new File([file.slice(offset, offset+step)], file.name, {type:file.type});
                    put("status", "Encrypting file " + counter);
                    const sealed = await cipher.seal(piece, room, batch, {id, index, length:file.size, earlier});
                    if (closed) return;
                    if (cancelled) throw 0;
                    if (!id) {
                        id = sealed.id;
                        names.push([id, file.name]);
                    }
                    const form = new FormData();
                    form.append("files", sealed.blob, sealed.part);
                    progress.size = piece.size;
                    pendingUpload = names;
                    state(uploadState = !position && !index ? "Checking storage…" : "Uploading…");
                    put("status", "Uploading file " + counter);
                    published = await transmit(form, file, position, index, progress, sealed.sealedName);
                    if (closed) return;
                    if (cancelled) throw 0;
                    progress.done += piece.size;
                    updateMeter(progress, progress.done, position + Number(offset + piece.size === file.size));
                }
            }
            if (!published) throw 409;
            uploadState = "";
            accepted(names);
            refresh();
        } catch (code) {
            if (closed) return;
            put("status", "");
            showUploadProgress(false);
            uploadState = cancelled ? "" : code === 507 ? "Insufficient storage" : "Upload failed";
            if (uploadState) state(uploadState);
            put("uploadLabel", "Retry upload");
            if (cancelled) {
                pendingUpload = null;
                get("cancelUpload").hidden = true;
                try {
                    if (upload) {
                        await api("/transfer/cancel", {batch, uploadNumber});
                        if (numbered) {
                            uploadNumber++;
                            generation++;
                        } else await prepare();
                        refresh();
                    }
                    if (!closed) put("status", "Transfer cancelled. You can upload again.");
                } catch {
                    teardown("Cancellation could not be confirmed. Reload and check available files.");
                }
            } else if (code === 409 && pendingUpload) {
                // A conflict alone is not a receipt. Check the actual file IDs.
                uploadConflict = true;
                generation++;
                put("status", "Checking upload status…");
                refresh();
            } else if (code === 403 || code === 410) teardown("Transfer failed. Check the session and reconnect.");
            else error(code === 413 ? "The server rejected the upload size. Send fewer files at a time." :
                code === 429 ? "Too many uploads. Wait a minute, then retry while the session is active." :
                code === 507 ? "Temporary storage is full. Wait for space to clear or choose fewer files." :
                "Upload could not be confirmed. Check Available Files on both devices before retrying.");
        } finally {
            upload = null;
            busy = false;
            if (!closed) {
                get("cancelUpload").hidden = true;
                selectionControls();
                get("renew").disabled = false;
            }
        }
    }
    async function sender() {
        put("status", "Preparing files…");
        if (reloaded) {
            get("files").value = "";
            for (const input of document.querySelectorAll("#msMode input,#msMode select")) {
                if (input.tagName === "SELECT") input.selectedIndex = [...input.options].findIndex(o=>o.defaultSelected);
                else if (["checkbox","radio"].includes(input.type)) input.checked = input.defaultChecked;
                else input.value = input.defaultValue;
            }
        }
        const live = get("liveMode");
        if (live) {
            if (!window.setupLive || !window.RTCPeerConnection) return error("Direct sharing requires a WebRTC browser.");
            await window.setupLive(() => {selected = []; renderSelection();});
        } else await prepare();
        if (closed) return;
        put("status", "Upload after the receiver connects.");
        if (live) { put("connection","Ready"); get("protection").hidden=false; }
        const input = get("files");
        // Older templates used a bare text node. Keep the SVG and bind the
        // label before change, drop and local tool handoff can select files.
        const button = get("uploadBtn");
        if (!button.querySelector("#uploadLabel")) {
            const label = document.createElement("span");
            label.id = "uploadLabel";
            label.textContent = "Upload Files";
            for (const node of [...button.childNodes]) if (node.nodeType === Node.TEXT_NODE) node.remove();
            button.append(label);
        }
        get("browseBtn").onclick = () => input.click();
        if (get("selectedRow")) {
            const add = get("addSelection");
            const clear = get("clearSelection");
            // Cached sender templates put both controls directly in the column.
            if (add.parentElement === get("dropzone")) {
                const row = document.createElement("div");
                row.className = "selection-actions";
                add.before(row);
                row.append(add, clear);
            }
            add.onclick = () => input.click();
            clear.onclick = () => {
                selected = [];
                error();
                renderSelection();
            };
        }
        input.onchange = () => choose(input.files);
        get("uploadBtn").onclick = live ? async () => {
            if (busy || closed || !selected.length || zone.classList.contains("ms-frozen")) return;
            busy = true;
            selectionControls();
            try { await window.startLive(selected.slice()); }
            finally { busy = false; selectionControls(); }
        } : send;
        if (get("msMode")) await window.setupMultiScan?.(() => busy ? [] : selected.slice(), () => {
            selected = [];
            input.value = "";
            renderSelection();
        }, previous?.multiSender);
        get("cancelUpload").onclick = () => {
            if (!busy || cancelled) return;
            cancelled = true;
            upload?.abort();
            put("status", "Cancelling…");
        };
        const zone = get("dropzone");
        zone.ondragover = e => { e.preventDefault(); zone.classList.add("active"); };
        zone.ondragleave = () => zone.classList.remove("active");
        zone.ondrop = e => {
            e.preventDefault();
            zone.classList.remove("active");
            choose(e.dataTransfer.files);
        };
        if (!live) get("renew").onclick = async () => {
            if (busy || closed) return;
            busy = true;
            selectionControls();
            get("renew").disabled = true;
            try { await prepare(true); } catch { if (!closed) error("Could not renew pairing. Check your connection."); }
            finally { busy = false; if (!closed) get("renew").disabled = false; selectionControls(); }
        };
        if (!live) for (const [id, value] of [["copyCode", () => pairing.code], ["copyLink", link]]) {
            get(id).onclick = async () => {
                try {
                    await navigator.clipboard.writeText(value());
                    if (!closed) put("copyFeedback", "Copied. Keep your clipboard private.");
                } catch { if (!closed) put("copyFeedback", "Clipboard unavailable. Use the secure QR."); }
            };
        }
        if (!live) connected();
        if (/^tool\.[0-9a-f]{64}$/.test(fragment)) {
            if (!window.BroadcastChannel) return error("Save your file locally, then choose it here.");
            channel = new BroadcastChannel(fragment);
            channel.onmessage = e => {
                if (closed || !Array.isArray(e.data) || !e.data.every(f => f instanceof File)) return;
                channel.close();
                choose(e.data);
            };
            channel.postMessage("ready");
            setTimeout(() => channel?.close(), 60000);
        }
    }

    async function receiver() {
        // A restored form value is not consent. Only a user change grants this tab permission.
        clearDownloadChoice();
        const choice = get("autoDownload");
        // A scripted click can produce a browser-generated change event.
        choice.onclick = event => {
            if (!event.isTrusted) return event.preventDefault();
            const enable = event.isTrusted && choice.checked && !closed;
            clearDownloadChoice();
            if (enable) {
                choice.checked = true;
                automatic = new AbortController();
            }
        };
        window.addEventListener("pageshow", () => { choice.checked = !!automatic; }, {signal:life.signal});
        const code = get("connection-code");
        code.addEventListener("input", () => {
            if (code.hasAttribute("aria-invalid")) error();
        });
        get("requestAgain").onclick = () => {
            access = null;
            get("requestAgain").hidden = true;
            put("keyStatus", "Connecting securely…");
            refresh();
        };
        get("disconnectDevice").onclick = async () => {
            const auth = headers();
            history.replaceState(null, "", location.pathname);
            // Release secrets even if the network is unavailable.
            teardown("Disconnecting…");
            try {
                const response = await fetch("/disconnect", {method:"POST", headers:auth, redirect:"error", cache:"no-store"});
                if (!response.ok) throw new Error();
                put("connection", "Disconnected");
            } catch {
                error("Local keys cleared. Could not confirm disconnection. Reconnect and try again.");
            }
        };
        function ask(message, target) {
            if (closed || (target && target !== batch)) return;
            get("unlock").hidden = false;
            put("keyStatus", message);
        }
        function paired(info) {
            room = info.id;
            // Older links open only their own files. A live receiver follows the sender.
            const link = keys.keys().next().value;
            linkedBatch = link && link !== info.batch ? link : null;
            batch = linkedBatch || info.batch;
            history.replaceState({receiverRoom:room}, "", location.pathname);
            code.value = "";
            get("pairPanel").hidden = true;
            get("connected").prepend(get("downloadChoice"));
            get("unlock").hidden = true;
            get("protection").hidden = !keys.size;
            put("connection", "Connected");
            downloads = window.startDownloads({headers, room, refresh, ask, keys,
                unlocked: id => { if (!closed && id === batch) get("unlock").hidden = true; },
                activity: (id, message) => { if (!closed && id === batch) state(message); }});
            connected();
        }
        async function join(credentials) {
            if (closed || room || get("connectDevice").disabled) return;
            stopScan?.();
            get("scanPair").disabled = get("connectDevice").disabled = true;
            put("connection", "Connecting securely…");
            error();
            try {
                if (credentials.code) {
                    const live = await api("/transfer/live/api", {op:"resolve",code:credentials.code});
                    if (live.room && live.ticket) {
                        code.value = "";
                        location.assign("/transfer/live#" + live.room + "." + live.ticket);
                        return;
                    }
                }
                const info = await api("/connect", credentials);
                if (!closed) paired(info);
            } catch (ex) {
                if (closed) return;
                put("connection", "Not connected");
                clearDownloadChoice();
                keys.clear();
                get("scanPair").disabled = get("connectDevice").disabled = false;
                error(ex.status === 429 ? "Too many attempts. Wait five minutes." :
                    ex.status === 403 ? "Invalid or expired connection. Ask for a fresh code or QR." :
                    "Unable to connect. Check your internet connection and try again.", credentials.code ? code : get("connectDevice"));
            }
        }
        get("connectDevice").onclick = () => {
            if (!/^[0-9]{6}$/.test(code.value)) return error("Enter the sender’s six-digit code.", code);
            join({code:code.value});
        };
        code.onkeydown = e => { if (e.key === "Enter") get("connectDevice").click(); };
        put("connection", "Waiting for connection");
        async function acceptLink(valuePart, scanned = false) {
            clearDownloadChoice();
            if (/^multi\.[a-f0-9]{32}\.[a-zA-Z0-9_-]{43}$/.test(valuePart)) {
                if (closed || room || get("connectDevice").disabled) return;
                stopScan?.();
                error();
                return window.setupMultiReceiver(valuePart.slice(6), scanned);
            }
            const [, ticket, bid, value] = valuePart.split(".");
            if (/^v1\.[\w-]{32}\.[a-f0-9]{32}\.[\w-]{43}$/.test(valuePart)) {
                try { const key = await SealedFiles.readKey(value); if (closed) return; keys.set(bid, key); }
                catch { return error("Invalid secure link. Ask the sender for a new one."); }
            } else if (!/^p1\.[\w-]{32}$/.test(valuePart)) {
                return error("Invalid secure link. Ask the sender for a new one.");
            }
            await join({ticket});
        }
        stopScan = window.setupPairScanner?.(acceptLink, life.signal);
        if (location.pathname === "/transfer/multi" && fragment) await acceptLink("multi."+fragment);
        else if (fragment) await acceptLink(fragment);
        else if (reloaded) {
            history.replaceState(null, "", "/receive");
            code.value = "";
            if (previous?.receiverRoom) {
                await fetch("/disconnect", {method:"POST", redirect:"error", signal:AbortSignal.timeout(5000),
                    headers:{...headers(), "X-Transfer-ID":previous.receiverRoom}}).catch(()=>{});
            }
        }
    }

    async function initialize() {
        if (initializing || closed || room) return;
        initializing = true;
        retry().hidden = true;
        error();
        state("Connecting securely…");
        try {
            if (location.protocol !== "https:") {
                put("connection", "Unavailable");
                return error("Secure file transfer requires HTTPS.");
            }
            if (!document.body.dataset.transferCsrf) {
                put("connection", "Unavailable");
                return error("The server could not start a transfer session. Reload this page. If this continues, ask the site owner to restart QuickShare.");
            }
            if (!window.isSecureContext || !window.crypto?.subtle || !window.crypto.getRandomValues || !window.SealedFiles) {
                put("connection", "Unavailable");
                return error("Your browser does not support secure encryption.");
            }
            if (!get("liveMode")) past ||= window.createTransferHistory(readBatch, headers, life.signal);
            if (document.body.dataset.direction === "send") await sender();
            else await receiver();
            if (!closed) get("workspace").hidden = false;
        } catch (ex) {
            if (closed) return;
            connectionLost();
            error(ex.status === 429 ? "Too many attempts. Wait a minute before retrying." :
                ex.status === 403 ? "Session unavailable. Allow cookies for this site and retry." :
                ex.status === 409 ? "Another tab started a transfer. Open that tab or reload." :
                "Secure connection unavailable. Check your network and retry.");
        } finally {
            initializing = false;
            fragment = "";
        }
    }
    document.addEventListener("DOMContentLoaded", () => {
        // A rolling deployment can serve a cached v3 template with this script.
        if (!retry()) {
            const button = document.createElement("button");
            button.type = "button";
            button.id = "retryConnection";
            button.className = "btn secondary";
            button.textContent = "Retry connection";
            get("secureError").after(button);
            for (const id of ["transferDone","transferSummary","scanPair"]) {
                const node = document.createElement("span");
                node.id = id;
                node.hidden = true;
                get("connection").after(node);
            }
        }
        retry().onclick = initialize;
        window.addEventListener("online", () => {
            if (!room && !retry().hidden) initialize();
        }, {signal:life.signal});
        initialize();
    }, {once:true});
})();
