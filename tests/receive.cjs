// Run with node --test tests/receive.cjs. No browser or live transfer is needed.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const {test} = require("node:test");
const {setImmediate: nextTurn} = require("node:timers/promises");
const vm = require("node:vm");
const source = readFileSync(join(__dirname, "../static/js/receive.js"), "utf8");

function element() {
    const children = new Map();
    return {
        classList: {add() {}}, setAttribute() {},
        remove() { this.removed = true; },
        addEventListener(event, fn) { this[event] = fn; },
        querySelector(key) {
            if (!children.has(key)) children.set(key, element());
            return children.get(key);
        }
    };
}

async function receiver(names, getFile, buildZip = files => files, initialCount = names.length) {
    const files = names.map((name, index) => {
        const id = index.toString(16).padStart(32, "0");
        return {id, name, version:1, url: "/download/" + id + "?receiver=1", batch:"batch", remaining:60, size:2091};
    });
    const saved = [], confirmed = [], rows = [], groups = [], cancellations = [];
    const network = {offline:false};
    const root = element();
    const find = key => root.querySelector(key);
    find("fileRow").content = {firstElementChild: {cloneNode: element}};
    find("liveFiles").append = row => rows.push(row);
    const document = {
        getElementById: find, body: {dataset:{transferLimit:10485760}, appendChild() {}},
        createElement: () => ({click() { saved.push(this.href); }, remove() {}})
    };
    class JSZip {
        files = [];
        file(name) { this.files.push(name); }
        generateAsync() { return buildZip(this.files); }
    }
    async function fetch(url, options) {
        if (url === "/transfer/decline") {
            assert.equal(options.method, "POST");
            assert.equal(options.keepalive, true);
            assert.equal(options.headers["X-Transfer-ID"], "room");
            assert.equal(options.headers["X-Transfer-CSRF"], "token");
            if (network.offline) throw Error("Offline");
            cancellations.push(JSON.parse(options.body));
            return {ok:true, json:async () => ({success:true})};
        }
        if (url === "/confirm-download") {
            assert.equal(options.keepalive, true);
            const data = JSON.parse(options.body);
            const receipts = data.receipts || [data];
            confirmed.push(...receipts.map(item => item.receipt));
            groups.push(receipts.length);
            return {ok: true};
        }
        const {name} = files.find(f => f.url === url);
        await getFile(name, options.signal);
        return new Response(new Uint8Array(2091), {headers: {"X-QuickShare-Receipt": name}});
    }
    const warnings = [];
    const window = {JSZip, confirm(message) {warnings.push(message);return false;}};
    vm.runInNewContext(source, {
        document, fetch, window, JSZip, AbortController, AbortSignal, clearTimeout, Blob, performance,
        SealedFiles: {open: async (data, room, file) => ({name:file.name, blob:new Blob([data]), proof:"proof"})},
        URL: {createObjectURL: value => value}, setTimeout() {}, setInterval() {}
    });
    let latest = {files:files.slice(0,initialCount), batch:"batch", completed: []};
    const refresh = () => controller.update(latest);
    const update = data => { latest = data; refresh(); };
    const keys = new Map([["batch", {}]]);
    const controller = window.startDownloads({keys, refresh, headers:()=>({"X-Transfer-ID":"room","X-Transfer-CSRF":"token"})});
    refresh();
    await nextTurn();
    return {controller, rows, saved, confirmed, cancellations, network, groups, warnings, files, keys, update, all: find("downloadAll"), refresh: find("refreshFiles").click,
        cancel: index => rows[index].querySelector(".cancel-file").click()};
}

test("revoking an automatic ZIP during assembly leaves all files available", async () => {
    let release;
    const page = await receiver(["a.txt", "b.txt"], () => {}, files => new Promise(resolve => {
        release = () => resolve(files);
    }));
    const consent = new AbortController();
    page.controller.saveIncoming(consent.signal);
    await nextTurn();
    assert.equal(typeof release, "function");
    consent.abort();
    release();
    await nextTurn();
    assert.deepEqual(page.saved, []);
    assert.deepEqual(page.confirmed, []);
    assert.deepEqual(page.cancellations, []);
    assert.equal(page.all.disabled, false);
    await page.rows[0].querySelector(".btn").click();
    assert.deepEqual(page.confirmed, ["a.txt"]);
});

test("additional uploads with the same key keep pending rows and ZIP entries", async () => {
    const page = await receiver(["first.txt", "second.txt", "third.txt"], () => {}, undefined, 1);
    page.update({batch:"batch", files:page.files, completed:[]});
    assert.equal(page.all.querySelector("span").textContent, "Download All (3)");
    await page.rows[1].querySelector(".btn").click();
    assert.equal(page.all.querySelector("span").textContent, "Download All (2)");
    await page.all.click();
    assert.deepEqual(page.saved[1], ["first.txt", "third.txt"]);
    assert.deepEqual(page.confirmed, ["second.txt", "first.txt", "third.txt"]);
});

test("a new upload during Download All stays available for the next save", async () => {
    let release;
    const page = await receiver(["first.txt", "next.txt"], name => {
        if (name === "first.txt") return new Promise(resolve => { release = resolve; });
    }, undefined, 1);
    const saving = page.all.click();
    page.update({batch:"batch", files:page.files, completed:[]});
    release();
    await saving;
    assert.deepEqual(page.saved, [["first.txt"]]);
    assert.deepEqual(page.confirmed, ["first.txt"]);
    assert.equal(page.all.querySelector("span").textContent, "Download All (1)");
    await page.all.click();
    assert.deepEqual(page.saved[1], ["next.txt"]);
});

test("duplicate ZIP names keep their spelling, order and extension without folder conflicts", async () => {
    const page = await receiver(["note.txt", "NOTE.txt", "Copy 2", "note.txt"], () => {});
    await page.all.click();
    assert.deepEqual(page.saved[0], ["note.txt", "Copy 3/NOTE.txt", "Copy 2", "Copy 4/note.txt"]);
});

test("ZIP64 records retain file sizes and offsets beyond 4 GiB without allocating a huge file", async () => {
    const window = {};
    class Parts { constructor(parts) { this.parts = parts; } }
    vm.runInNewContext(readFileSync(join(__dirname,"../static/js/transfer/large-zip.js"), "utf8"),
        {window, Blob:Parts, TextEncoder});
    const row = {controller:new AbortController()};
    const size = 2 ** 32 + 27;
    const result = await window.buildLargeZip([
        {row, path:"a", crc:0, blob:{size}},
        {row, path:"b", crc:0, blob:{size:2}}
    ]);
    const [first, , second, , directory, footer] = result.parts;
    const next = BigInt(first.byteLength + size);
    const end = new DataView(footer);
    assert.equal(new DataView(first.buffer).getBigUint64(35, true), BigInt(size));
    assert.equal(new DataView(directory.parts[1].buffer).getBigUint64(51, true), next);
    assert.equal(end.getUint32(0, true), 0x06064b50);
    assert.equal(end.getBigUint64(48, true), next + BigInt(second.byteLength + 2));
    assert.equal(end.getUint32(56, true), 0x07064b50);
    assert.equal(end.getUint32(76, true), 0x06054b50);
});

test("a fresh sender key keeps older batches out of the list and ZIP", async () => {
    const page = await receiver(Array.from({length:15}, (_, i) => "file-" + i), () => {}, undefined, 12);
    page.keys.set("next", {});
    const next = page.files.slice(12).map(file => ({...file, batch:"next"}));
    page.update({batch:"next", files:[...page.files.slice(0,12), ...next], completed:[]});
    assert.equal(page.rows.filter(row => !row.removed).length, 3);
    assert.equal(page.all.querySelector("span").textContent, "Download All (3)");
    await page.all.click();
    assert.deepEqual(page.saved[0].sort(), ["file-12", "file-13", "file-14"]);
    assert.deepEqual(page.confirmed.sort(), ["file-12", "file-13", "file-14"]);
    assert.deepEqual(page.groups, [3]);
});

test("a large ZIP clears every saved item with bounded confirmation requests", async () => {
    const page = await receiver(Array.from({length:105}, (_, i) => "file-" + i), () => {});
    await page.all.click();
    assert.deepEqual(page.groups, [48, 48, 9]);
    assert.equal(new Set(page.confirmed).size, 105);
    assert(page.rows.every(row => row.removed));
});

test("declining risky file prevents a single save, ZIP and deletion receipts", async () => {
    const page = await receiver(["notes.txt", "script.cmd.download"], () => {});
    await page.rows[1].querySelector(".btn").click();
    await page.all.click();
    assert.equal(page.warnings.length, 2);
    assert.deepEqual(page.saved, []);
    assert.deepEqual(page.confirmed, []);
    assert.deepEqual(page.cancellations, []);
    await page.rows[0].querySelector(".btn").click();
    assert.deepEqual(page.confirmed, ["notes.txt"]);
});

test("receiver cancels the selected file on the server, even across a stale poll", async () => {
    const page = await receiver(["skip", "save"], () => {});
    await page.cancel(0);
    assert.deepEqual(page.cancellations, [{batch:"batch", id:page.files[0].id}]);
    await page.refresh();
    assert.equal(page.rows.length, 2);
    assert(page.rows[0].removed);
    await page.all.click();
    assert.deepEqual(page.saved, [["save"]]);
    assert.deepEqual(page.confirmed, ["save"]);
});

test("failed cancellation keeps the item visible for a retry", async () => {
    const page = await receiver(["retry.txt"], () => {});
    page.network.offline = true;
    await page.cancel(0);
    const row = page.rows[0];
    assert(!row.removed && !row.querySelector(".cancel-file").disabled);
    assert.match(row.querySelector(".transfer-details").textContent, /try × again/);
    page.network.offline = false;
    await page.cancel(0);
    assert(row.removed);
    assert.equal(page.cancellations.length, 1);
    assert.deepEqual(page.confirmed, []);
});

test("another receiver cancelling a file stops its active download", async () => {
    const page = await receiver(["stop", "keep"], (_, signal) =>
        new Promise((_, reject) => signal.addEventListener("abort", reject)));
    const saving = page.rows[0].querySelector(".btn").click();
    page.update({batch:"batch", files:page.files.slice(1), completed:[], cancelled:[page.files[0]]});
    await saving;
    assert(page.rows[0].removed);
    assert(!page.rows[1].removed);
    assert.deepEqual(page.saved, []);
    assert.deepEqual(page.confirmed, []);
    assert.deepEqual(page.cancellations, []);
});

test("confirmed rows disappear immediately and a stale poll cannot bring them back", async () => {
    const page = await receiver(["first", "second"], () => {});
    await page.rows[0].querySelector(".btn").click();
    assert.equal(page.rows[0].removed, true);
    assert(!page.rows[1].removed);
    await page.refresh();
    assert.equal(page.rows.length, 2);
    await page.all.click();
    assert.deepEqual(page.confirmed, ["first", "second"]);
    assert(page.rows.every(row => row.removed));
    assert.equal(page.all.disabled, true);
});

test("dismissed, aborted and queued cancellations stay out of the ZIP and confirmations", async () => {
    const requested = [];
    const page = await receiver(["skip", "stop", "a", "b", "c", "queued"], (name, signal) => {
        requested.push(name);
        if (name === "stop") return new Promise((_, reject) => signal.addEventListener("abort", reject));
    });
    page.cancel(0);
    await page.refresh();
    assert.equal(page.rows.length, 6);
    const batch = page.all.click();
    assert.equal(page.all.disabled, true);
    page.cancel(5);
    page.cancel(1);
    await batch;
    assert.deepEqual(requested.sort(), ["a", "b", "c", "stop"]);
    assert.equal(page.saved.length, 1);
    assert.deepEqual(page.saved[0].sort(), ["a", "b", "c"]);
    assert.deepEqual(page.confirmed.sort(), ["a", "b", "c"]);
    assert.deepEqual(page.cancellations.map(f=>f.id).sort(), [0,1,5].map(i=>page.files[i].id));
});

test("cancelling during ZIP creation rebuilds it before confirming any file", async () => {
    let release;
    const page = await receiver(["a", "b"], () => {}, files => {
        if (files.length === 1) return files;
        return new Promise(resolve => { release = () => resolve(files); });
    });
    const batch = page.all.click();
    await nextTurn();
    assert.deepEqual(page.confirmed, []);
    page.cancel(1);
    release();
    await batch;
    assert.deepEqual(page.saved, [["a"]]);
    assert.deepEqual(page.confirmed, ["a"]);
    assert.deepEqual(page.cancellations, [{batch:"batch", id:page.files[1].id}]);
});

test("ZIP failure leaves files available for a retry without confirming them", async () => {
    const page = await receiver(["a", "b"], () => {}, () => { throw Error("ZIP failed"); });
    await page.all.click();
    assert.deepEqual(page.saved, []);
    assert.deepEqual(page.confirmed, []);
    assert.equal(page.all.disabled, false);
    await page.rows[0].querySelector(".btn").click();
    assert.deepEqual(page.confirmed, ["a"]);
});
