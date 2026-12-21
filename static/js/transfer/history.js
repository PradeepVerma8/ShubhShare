// Compatibility for running servers that publish one upload per batch.
// All state is tab-local. Never resend a previous file to make it visible.
window.createTransferHistory = function (readBatch, headers, signal) {
    const pending = new Map();
    const received = new Map();
    let cursor = 0, downloaded = 0;
    signal.addEventListener("abort", () => {
        pending.clear();
        received.clear();
    }, {once:true});

    function remember(status) {
        for (const file of status.files) pending.set(file.id, file);
    }

    function earlier() {
        return [...new Set(Array.from(pending.values(), file => file.batch))];
    }

    async function sender(status) {
        if (!pending.size && !downloaded) return status;
        // Only receivers can request older lists. A sender can check its own
        // objects with HEAD, which never downloads bytes or creates a receipt.
        const files = [...pending.values()];
        if (files.length && status.connected) {
            const checks = Math.min(files.length, 3);
            await Promise.all(Array.from({length:checks}, async () => {
                const file = files[cursor++ % files.length];
                if (!/^[a-f0-9]{32}$/.test(file.id)) return;
                try {
                    const response = await fetch("/download/" + file.id + "?receiver=0", {
                        method:"HEAD", headers:headers(), signal, cache:"no-store", redirect:"error"
                    });
                    if (response.status === 410 && pending.delete(file.id)) downloaded++;
                } catch { /* Keep pending files visible during network interruptions. */ }
            }));
        }
        return {...status, files:[...pending.values(), ...status.files], related:new Set(earlier()), downloaded};
    }

    async function receiver(status, room, scope, key, pinned) {
        if (!key || !scope) return status;
        const current = status.batch;
        const fallback = () => readBatch(pinned || scope);
        // The sender may be staging the next batch. Keep the previous list
        // until a label authenticated with this tab's key is available.
        if (!current || (!status.sent && current !== scope)) {
            return received.get(key)?.list || fallback();
        }
        let cached = received.get(key);
        if (cached?.batch !== current) {
            const first = status.files.find(file => file.sealedName);
            if (!first) return pinned ? fallback() : status;
            let label;
            try {
                label = await SealedFiles.openLabel(room, first, key);
            } catch {
                // A new sender tab uses a different key. Keep an explicitly
                // opened older link scoped to its own files.
                return pinned ? fallback() : status;
            }
            cached = {batch:current, earlier:label.earlier, snapshots:new Map(), next:0};
            received.clear();
            received.set(key, cached);
        }
        const related = new Set(cached.earlier);
        related.delete(current);
        const batches = [...related];
        // Fetch new references once. On later polls rotate through pending
        // batches so the request rate stays bounded even after many sends.
        let missing = batches.filter(id => !cached.snapshots.has(id));
        if (!missing.length) {
            const pending = batches.filter(id => cached.snapshots.get(id).files.length);
            missing = Array.from({length:Math.min(4,pending.length)}, () => pending[cached.next++ % pending.length]);
        }
        while (missing.length && !signal.aborted) {
            const group = await Promise.all(missing.splice(0,4).map(readBatch));
            for (const result of group) {
                if (related.has(result.batch)) cached.snapshots.set(result.batch, result);
            }
            // A label has a fixed header budget. Follow the oldest label to
            // recover any earlier pending uploads that didn't fit in this one.
            if (!missing.length && !cached.list) {
                const first = batches.map(id => cached.snapshots.get(id)?.files[0]).find(file => file?.sealedName);
                if (!first) break;
                const label = await SealedFiles.openLabel(room, first, key);
                for (const id of label.earlier) {
                    if (id === current || related.has(id)) continue;
                    related.add(id);
                    missing.push(id);
                }
                batches.unshift(...missing);
            }
        }
        cached.earlier = batches;
        const previous = batches.map(id => cached.snapshots.get(id)).filter(Boolean);
        related.add(current);
        const list = {...status, batch:scope, related,
            files:[...previous.flatMap(item => item.files), ...status.files],
            completed:[...previous.flatMap(item => item.completed), ...status.completed]};
        cached.list = list;
        return list;
    }

    return {remember, earlier, sender, receiver};
};
