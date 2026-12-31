"use strict";
window.assignTransferZipPaths = function (items) {
    // Keep every basename intact, even on case-insensitive filesystems.
    const canonical = name => name.normalize("NFC").toLowerCase();
    const reserved = new Set(items.map(item => canonical(item.name)));
    const seen = new Set();
    let copy = 2;
    for (const item of items) {
        const name = canonical(item.name);
        if (seen.has(name)) {
            while (reserved.has("copy " + copy)) copy++;
            item.path = "Copy " + copy++ + "/" + item.name;
        } else {
            seen.add(name);
            item.path = item.name;
        }
    }
};

window.startDownloads = function ({headers, room, refresh, ask, keys, activity, unlocked}) {
    const urls = new Set();
    let stopped = false;

    const list = document.getElementById("liveFiles");
    const template = document.getElementById("fileRow");
    const empty = document.getElementById("emptyFiles");
    const downloadAll = document.getElementById("downloadAll");
    const batchLabel = downloadAll.querySelector("span");
    const batchStatus = document.getElementById("batchStatus");
    const rows = new Map();
    const dismissed = new Set();
    let batching = false;
    let currentBatch;

    function announce(row, message) {
        row.phase = message;
        if (!stopped) activity?.(row.scope, message);
    }

    function formatSize(bytes) {
        if (bytes < 1024) return bytes.toFixed(0) + " B";
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + " KB";
        if (bytes >= 1024 ** 3) return (bytes / 1024 ** 3).toFixed(2) + " GB";
        return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    }

    function updateControls() {
        let count = 0, visible = 0;
        for (const row of rows.values()) {
            if (row.scope !== currentBatch) continue;
            visible++;
            if (row.state !== "idle") continue;
            count++;
            row.button.disabled = batching || !keys.has(currentBatch);
            const label = formatSize(row.file.plainSize ?? row.file.size - 2090);
            if (row.timer.textContent !== label) row.timer.textContent = label;
        }
        empty.hidden = visible > 0;
        downloadAll.disabled = batching || !count || !keys.has(currentBatch);
        const label = batching ? "Preparing ZIP…" : "Download All" + (count ? " (" + count + ")" : "");
        if (batchLabel.textContent !== label) batchLabel.textContent = label;
    }

    function removeRow(row) {
        row.el.remove();
        if (rows.get(row.file.id) === row) rows.delete(row.file.id);
    }

    function labelFile(row, name) {
        row.name.textContent = name;
        row.name.title = name;
        row.bar.setAttribute("aria-label", "Download progress for " + name);
        row.button.title = (row.saveName ? "Save " : "Download ") + name;
        row.button.setAttribute("aria-label", row.button.title);
        row.cancel.title = "Cancel " + name + " for everyone";
        row.cancel.setAttribute("aria-label", row.cancel.title);
    }

    async function revealName(row) {
        const {file} = row;
        const key = keys.get(row.scope);
        if (!key || !file.sealedName || row.nameKey === key) return;
        row.nameKey = key;
        const current = () => !stopped && rows.get(file.id) === row &&
            currentBatch === row.scope && keys.get(row.scope) === key;
        try {
            const name = await SealedFiles.openName(room, file, key);
            if (!current()) return;
            labelFile(row, name);
            unlocked?.(row.scope);
        } catch {
            if (current()) ask("Unable to open file names. Reconnect using a fresh code or secure link.", row.scope);
        }
    }
    function revealNames() {
        updateControls();
        for (const row of rows.values()) revealName(row);
    }

    function addFile(file) {
        const el = template.content.firstElementChild.cloneNode(true);
        const row = {
            file, el, scope:currentBatch, state: "idle",
            timer: el.querySelector(".timer"),
            bar: el.querySelector("progress"),
            details: el.querySelector(".transfer-details"),
            actions: el.querySelector(".file-actions"),
            button: el.querySelector(".btn"),
            name: el.querySelector(".file-name"),
            cancel: el.querySelector(".cancel-file")
        };
        labelFile(row, file.name);
        row.button.addEventListener("click", () => download([row], false));
        row.cancel.addEventListener("click", () => cancelFile(row));
        rows.set(file.id, row);
        list.append(el);
        revealName(row);
        return row;
    }

    function finish(row) {
        if (row.state === "done") return;
        row.state = "done";
        dismissed.add(row.file.id);
        removeRow(row);
        updateControls();
    }

    async function cancelFile(row) {
        if (stopped || !["idle", "busy"].includes(row.state)) return;
        row.state = "cancelling";
        row.autoAttempted = true;
        row.controller?.abort();
        row.cancel.disabled = row.button.disabled = true;
        row.details.textContent = "Cancelling…";
        updateControls();
        try {
            const response = await fetch("/transfer/decline", {
                method:"POST", keepalive:true, signal:AbortSignal.timeout?.(10000), redirect:"error",
                headers:{...headers(), "Content-Type":"application/json"},
                body:JSON.stringify({batch:row.file.batch, id:row.file.id})
            });
            if (!response.ok || !(await response.json()).success) throw new Error();
            if (!stopped) {
                finish(row);
                refresh();
            }
        } catch {
            // Keep the file available for a retry unless polling already resolved it.
            if (stopped || row.state !== "cancelling") return;
            row.cancel.disabled = false;
            reset(row, "Could not confirm cancellation. Check your connection and try × again.");
            updateControls();
            refresh();
        }
    }

    function reset(row, message) {
        if (row.scope !== currentBatch) return removeRow(row);
        row.state = "idle";
        row.phase = "";
        row.bar.hidden = true;
        row.details.textContent = message;
    }

    async function receiveFile(row, key, asZip) {
        const { file, controller } = row;
        const chunked = file.version === 2;
        const stride = chunked ? file.stride : file.size;
        const overhead = 2090;
        const count = Math.ceil(file.size / stride);
        const length = file.size - overhead * count;
        if (!/^[a-f0-9]{32}$/.test(file.id) || file.url !== "/download/" + file.id + "?receiver=1" ||
            !Number.isSafeInteger(file.size) || !Number.isSafeInteger(stride) ||
            stride <= overhead || stride > Number(document.body.dataset.transferLimit) + overhead ||
            length <= 0 || (chunked ? length !== file.plainSize : file.version !== 1)) {
            throw new Error("Invalid encrypted file");
        }
        if (!key) {
            ask("Keep the sender tab open while the devices connect.", row.scope);
            throw new Error("Connection not ready");
        }
        // A file picker needs a user gesture. Authenticate the original name on
        // the first click, then stream directly to the chosen file on the second.
        const direct = !asZip && length > 32 * 1024 ** 2 && typeof window.showSaveFilePicker === "function";
        let writer, receipt, name, proof;
        const blobs = [];
        try {
            if (direct && row.saveName) {
                if (/\.download$/i.test(row.saveName) && !confirm("This file may be unsafe. Save it only if you trust the sender. Keep the .download extension.")) {
                    reset(row, "Save cancelled.");
                    return;
                }
                const handle = await window.showSaveFilePicker({suggestedName:row.saveName});
                writer = await handle.createWritable();
            }
            row.bar.hidden = false;
            row.bar.value = 0;
            const start = performance.now();
            for (let index = 0; index < count; index++) {
                announce(row, "Downloading…");
                row.timer.textContent = "Downloading and verifying encrypted file...";
                const size = Math.min(stride, file.size - index * stride);
                const url = file.url + (chunked ? "&part=" + index : "");
                const response = await fetch(url, {headers:headers(), redirect:"error", cache:"no-store", signal:controller.signal});
                if (!response.ok) throw new Error("File unavailable");
                receipt = response.headers.get("X-QuickShare-Receipt");
                if (index === count-1 && !receipt) throw new Error("Missing receipt");
                const reader = response.body.getReader();
                const buffer = new Uint8Array(size);
                let offset = 0;
                while (true) {
                    const part = await reader.read();
                    if (part.done) break;
                    if (offset + part.value.length > size) {
                        await reader.cancel();
                        throw new Error("Invalid size");
                    }
                    buffer.set(part.value, offset);
                    offset += part.value.length;
                    const loaded = index * stride + offset;
                    const speed = loaded / Math.max(.001, (performance.now()-start)/1000);
                    row.bar.value = Math.floor(100 * loaded / file.size);
                    row.details.textContent = row.bar.value + "% | " + formatSize(speed) + "/s | " +
                        formatSize(loaded) + " / " + formatSize(file.size);
                }
                if (offset !== size || controller.signal.aborted) throw new Error("Incomplete download");
                let result;
                try {
                    announce(row, "Decrypting and verifying…");
                    const record = chunked ? {...file, version:1, size, index, length} : file;
                    result = await SealedFiles.open(buffer.buffer, room, record, key);
                } catch {
                    if (!controller.signal.aborted) ask("Unable to decrypt " + file.name + ". Reconnect with a fresh code or secure link.", row.scope);
                    throw new Error("Unable to decrypt this file. Check your key.");
                }
                if (controller.signal.aborted || (name && name !== result.name) || (writer && result.name !== row.saveName)) {
                    throw new Error("Unexpected file");
                }
                name = result.name;
                proof = result.proof;
                if (!file.sealedName) labelFile(row, name);
                if (direct && !writer) {
                    row.saveName = name;
                    row.button.querySelector("span").textContent = "Save as";
                    row.button.setAttribute("aria-label", "Save " + name);
                    reset(row, "Choose Save as to download directly to disk.");
                    return;
                }
                if (writer) await writer.write(result.blob);
                else blobs.push(result.blob);
            }
            if (controller.signal.aborted) throw new Error();
            if (writer) {
                row.cancel.disabled = true;
                await writer.close();
            }
            return {row, receipt, proof, name, saved:!!writer, blob:writer ? null : new Blob(blobs)};
        } catch (error) {
            if (writer) {
                if (row.state === "busy") row.cancel.disabled = false;
                await writer.abort().catch(()=>{});
            }
            if (error.name === "AbortError" && !controller.signal.aborted) {
                reset(row, "Save cancelled.");
                return;
            }
            throw error;
        }
    }

    function save(blob, name) {
        if (stopped) throw new Error();
        const url = URL.createObjectURL(blob);
        urls.add(url);
        const link = document.createElement("a");
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => { if (urls.delete(url)) URL.revokeObjectURL(url); }, 60000);
    }

    async function saveZip(received, large) {
        // A file can be cancelled while another is loading or while building the ZIP.
        const cancelled = item => item.row.controller.signal.aborted;
        while (true) {
            received = received.filter(item => !cancelled(item));
            if (!received.length) return [];
            window.assignTransferZipPaths(received);
            let archive;
            if (large) {
                archive = await window.buildLargeZip(received);
            } else {
                const zip = new JSZip();
                for (const {path, blob} of received) zip.file(path, blob, {createFolders:false});
                archive = await zip.generateAsync({type: "blob"});
            }
            if (received.some(cancelled)) continue;
            save(archive, "QuickShare.zip");
            return received;
        }
    }

    async function confirmDownloads(items) {
        for (let i = 0; i < 8 && !stopped; i++) {
            items = items.filter(({row}) => row.state !== "done");
            if (!items.length) return;
            const receipts = items.map(({receipt, proof}) => ({receipt, proof}));
            try {
                const ack = await fetch("/confirm-download", {
                    // A refresh just after saving should not cancel this small receipt.
                    method: "POST", keepalive: true, signal: AbortSignal.timeout?.(10000),
                    redirect:"error", headers: {...headers(), "Content-Type": "application/json", "X-QuickShare-Confirm": "1"},
                    body: JSON.stringify(items.length === 1 ? receipts[0] : {receipts})
                });
                if (stopped) return;
                if (ack.ok) {
                    for (const {row} of items) finish(row);
                    return;
                }
                if (items.length > 1 && [400, 403, 413].includes(ack.status)) {
                    // An expired receipt or an older server must not block other files.
                    for (const item of items) await confirmDownloads([item]);
                    return;
                }
            } catch {
                // A later retry or the next status poll can confirm the receipt.
            }
            await new Promise(resolve => setTimeout(resolve, 750));
        }
        if (!stopped && items.some(({row}) => row.state !== "done")) {
            if (items[0].row.scope === currentBatch) {
                batchStatus.textContent = "Save started. Server confirmation failed. Check Downloads before retrying.";
            }
            for (const {row} of items) finish(row);
        }
    }

    // Limit simultaneous requests even when the sender uploads hundreds of files.
    async function runQueue(items, task, concurrency = 4) {
        const queue = items.values();
        async function worker() {
            for (const item of queue) await task(item);
        }
        await Promise.all(Array.from({length: Math.min(concurrency, items.length)}, worker));
    }

    async function download(selected, asZip, key = keys.get(currentBatch), consent) {
        if (stopped || !selected.length || batching || selected.some(row => row.state !== "idle")) return;
        const batch = selected[0].scope;
        const large = asZip && (selected.length >= 65535 ||
            selected.reduce((sum, row) => sum + row.file.size, 0) > 32 * 1024 ** 2);
        if (asZip) {
            if (large ? !window.buildLargeZip : !window.JSZip) {
                batchStatus.textContent = "ZIP unavailable. Download files individually or reload the page.";
                return;
            }
            batching = true;
            batchStatus.textContent = "";
        }
        for (const row of selected) {
            row.timedOut = false;
            row.controller = new AbortController();
            row.state = "busy";
            row.button.disabled = true;
            if (asZip) row.timer.textContent = "Queued for ZIP…";
            row.details.textContent = "";
        }
        updateControls();

        // Revocation stops only this automatic queue. It must never decline a
        // file on the server or interrupt a manual save or an existing receipt.
        const interrupt = () => {
            for (const row of selected) if (row.state === "busy") row.controller.abort();
        };
        consent?.addEventListener("abort", interrupt, {once:true});
        let received = [];
        let failed = 0;
        try {
            const results = new Map();
            await runQueue(selected, async row => {
                if (row.controller.signal.aborted) return;
                try {
                    const item = await receiveFile(row, key, asZip);
                    if (!item || row.controller.signal.aborted) return;
                    results.set(row, item);
                    if (asZip) row.timer.textContent = "Ready for ZIP";
                } catch (error) {
                    if (row.controller.signal.aborted && !row.timedOut) return;
                    failed++;
                    reset(row, error?.message?.startsWith("Unable to decrypt") || error?.message === "Connection not ready"
                        ? error.message : "Download interrupted. Check your connection and retry.");
                }
            }, large ? 1 : 4);

            if (stopped || consent?.aborted) return;
            received = selected.map(row => results.get(row)).filter(item => item && !item.row.controller.signal.aborted);
            // Use the safe save name from the authenticated file, never a preview.
            // A declined item must never enter the ZIP or produce a receipt.
            const flagged = received.filter(item => !item.saved && /\.download$/i.test(item.name));
            if (flagged.length && !window.confirm(
                "This transfer includes a potentially unsafe file such as a program, script or macro. " +
                "The service cannot scan encrypted files. Only save files you expected from a trusted sender. " +
                "Save the selection with risky names ending in .download?")) {
                for (const {row} of received) reset(row, "Save cancelled. No receipt sent.");
                if (asZip && currentBatch === batch) batchStatus.textContent = "ZIP cancelled. Save trusted files individually.";
                return;
            }
            if (asZip) {
                received = await saveZip(received, large);
                const fileCount = n => n + (n === 1 ? " file" : " files");
                const summary = [];
                if (received.length) summary.push("Check Downloads for QuickShare.zip (" + fileCount(received.length) + ").");
                if (failed) summary.push(fileCount(failed) + " failed. Retry available files below.");
                if (currentBatch === batch) batchStatus.textContent = summary.join(" ");
            } else if (received.length && !received[0].saved) {
                save(received[0].blob, received[0].name);
            }
        } catch {
            for (const {row} of received) reset(row, "Could not save download. Try again.");
            if (asZip && currentBatch === batch) batchStatus.textContent = "Could not save the ZIP. Retry or download files individually.";
            return;
        } finally {
            consent?.removeEventListener("abort", interrupt);
            if (consent?.aborted && !stopped) {
                for (const row of selected) {
                    if (row.state === "busy") reset(row, "Automatic download stopped. Choose Download to save.");
                }
            }
            if (asZip) batching = false;
            updateControls();
        }
        if (consent?.aborted) return;

        // Confirmation deletes the temporary server copy. Only confirm files handed to the browser.
        for (const item of received) {
            item.blob = null;
            item.row.state = "confirming";
            announce(item.row, "Download started in browser · Confirming…");
            item.row.actions.remove();
            item.row.timer.textContent = "Confirming download…";
        }
        // Send up to four small requests at a time within the keepalive budget.
        const groups = [];
        for (let i = 0; i < received.length; i += 48) groups.push(received.slice(i, i + 48));
        await runQueue(groups, confirmDownloads);
        if (!stopped && received.length) refresh();
    }

    function update(data) {
        if (stopped) return;
        if (currentBatch !== data.batch) {
            currentBatch = data.batch;
            batchStatus.textContent = "";
            dismissed.clear();
            for (const row of rows.values()) {
                if (row.state === "idle") removeRow(row);
                else row.el.remove(); // Let an in-progress save finish off the new list.
            }
        }
        // Group the rows for this tab, but keep each file's actual batch for decryption.
        const files = data.files.filter(file => file.batch === currentBatch || data.related?.has(file.batch));
        const available = new Set(files.map(file => file.id));
        for (const id of dismissed) {
            if (!available.has(id)) dismissed.delete(id);
        }
        for (const event of data.cancelled || []) {
            const row = rows.get(event.id);
            if (!row) continue;
            row.controller?.abort();
            finish(row);
        }
        for (const event of data.completed) {
            const row = rows.get(event.id);
            if (row && row.state !== "busy") finish(row);
        }
        for (const file of files) {
            if (dismissed.has(file.id)) continue;
            if (!rows.has(file.id)) addFile(file);
        }
        for (const [id, row] of rows) {
            if (!available.has(id) && row.state === "idle") removeRow(row);
        }
        updateControls();
    }

    downloadAll.addEventListener("click", () => {
        const selected = Array.from(rows.values())
            .filter(row => row.state === "idle" && row.scope === currentBatch);
        return download(selected, true);
    });
    document.getElementById("refreshFiles").addEventListener("click", refresh);
    return {
        update,
        revealNames,
        saveIncoming(consent) {
            if (!consent || consent.aborted || stopped || batching || [...rows.values()].some(row => row.state !== "idle")) return;
            const files = [...rows.values()].filter(row => row.scope === currentBatch && !row.autoAttempted);
            if (!files.length) return;
            // A blocked save, cancellation or failed download must not start again on each poll.
            for (const row of files) row.autoAttempted = true;
            if (files.reduce((sum,row) => sum + row.file.size,0) > 32 * 1024 ** 2) {
                batchStatus.textContent = "Large transfer ready. Choose Download to save it on this device.";
                return;
            }
            download(files, files.length > 1, keys.get(currentBatch), consent);
        },
        activity(batch) {
            for (const row of rows.values()) {
                if (row.scope === batch && ["busy","confirming"].includes(row.state) && row.phase) return row.phase;
            }
            return "";
        },
        stop() {
            stopped = true;
            for (const row of rows.values()) row.controller?.abort();
            rows.clear();
            for (const url of urls) URL.revokeObjectURL(url);
            urls.clear();
        }
    };
};
