// JSZip materializes the entire archive in memory. For large selections use
// ZIP's STORE method and let the browser reuse the already verified Blob parts.
(() => {
    "use strict";
    const MAX32 = 0xffffffff;
    const table = Uint32Array.from({length:256}, (_, n) => {
        for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
        return n;
    });

    async function checksum(blob, signal) {
        const step = 4 * 1024 ** 2;
        let crc = MAX32;
        for (let i = 0; i < blob.size; i += step) {
            if (signal.aborted) return;
            const bytes = new Uint8Array(await blob.slice(i, i + step).arrayBuffer());
            for (let j = 0; j < bytes.length; j++) crc = table[(crc ^ bytes[j]) & 255] ^ (crc >>> 8);
        }
        return (crc ^ MAX32) >>> 0;
    }

    // A ZIP64 extra field contains only the values that overflow the normal
    // size or offset fields, in the same order as in the central directory.
    function header(entry, central, now) {
        const {name, size, offset, crc} = entry;
        const extra = size >= MAX32 ? [size, size] : [];
        if (central && offset >= MAX32) extra.push(offset);
        const extraSize = extra.length ? 4 + 8 * extra.length : 0;
        const fixed = central ? 46 : 30;
        const bytes = new Uint8Array(fixed + name.length + extraSize);
        const view = new DataView(bytes.buffer);
        view.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
        if (central) {
            view.setUint16(4, 45, true);
            view.setUint32(42, Math.min(offset, MAX32), true);
        }
        const base = central ? 6 : 4;
        view.setUint16(base, extraSize ? 45 : 20, true);
        view.setUint16(base + 2, 0x800, true); // UTF-8
        view.setUint16(base + 6, now.getHours() * 2048 + now.getMinutes() * 32 + (now.getSeconds() >> 1), true);
        view.setUint16(base + 8, (now.getFullYear() - 1980) * 512 + (now.getMonth() + 1) * 32 + now.getDate(), true);
        view.setUint32(base + 10, crc, true);
        view.setUint32(base + 14, Math.min(size, MAX32), true);
        view.setUint32(base + 18, Math.min(size, MAX32), true);
        view.setUint16(base + 22, name.length, true);
        view.setUint16(base + 24, extraSize, true);
        bytes.set(name, fixed);
        if (extraSize) {
            const start = fixed + name.length;
            view.setUint16(start, 1, true);
            view.setUint16(start + 2, extraSize - 4, true);
            extra.forEach((value, i) => view.setBigUint64(start + 4 + 8 * i, BigInt(value), true));
        }
        return bytes;
    }

    function directoryEnd(count, size, offset) {
        const extended = count >= 65535 || size >= MAX32 || offset >= MAX32;
        const end = extended ? 76 : 0;
        const view = new DataView(new ArrayBuffer(end + 22));
        if (extended) {
            view.setUint32(0, 0x06064b50, true);
            view.setBigUint64(4, 44n, true);
            view.setUint16(12, 45, true);
            view.setUint16(14, 45, true);
            view.setBigUint64(24, BigInt(count), true);
            view.setBigUint64(32, BigInt(count), true);
            view.setBigUint64(40, BigInt(size), true);
            view.setBigUint64(48, BigInt(offset), true);
            view.setUint32(56, 0x07064b50, true);
            view.setBigUint64(64, BigInt(offset + size), true);
            view.setUint32(72, 1, true);
        }
        view.setUint32(end, 0x06054b50, true);
        view.setUint16(end + 8, Math.min(count, 65535), true);
        view.setUint16(end + 10, Math.min(count, 65535), true);
        view.setUint32(end + 12, Math.min(size, MAX32), true);
        view.setUint32(end + 16, Math.min(offset, MAX32), true);
        return view.buffer;
    }

    window.buildLargeZip = async function (items) {
        const parts = [], directory = [];
        const encoder = new TextEncoder();
        const now = new Date();
        let offset = 0, directorySize = 0;
        for (const item of items) {
            const signal = item.row.controller.signal;
            item.crc ??= await checksum(item.blob, signal);
            if (signal.aborted) return null; // Caller rebuilds without cancelled files.
            const entry = {name:encoder.encode(item.path), size:item.blob.size, crc:item.crc, offset};
            const local = header(entry, false, now);
            const index = header(entry, true, now);
            parts.push(local, item.blob);
            directory.push(index);
            offset += local.length + entry.size;
            directorySize += index.length;
        }
        parts.push(new Blob(directory), directoryEnd(items.length, directorySize, offset));
        return new Blob(parts, {type:"application/zip"});
    };
})();
