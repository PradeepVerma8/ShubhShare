// Work on individual streams so that the PDF's pages, text and links stay in place.
// Only the explicit flattening modes render entire pages as pictures.
const profiles = {
    auto: {maxSide: 2560, quality: 0.78},
    strong: {maxSide: 1600, quality: 0.55}
};

// Read at most one image's declared pixel data, even for a highly compressed stream.
async function inflatePixels(bytes, length) {
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
    const pixels = new Uint8Array(length);
    let offset = 0;
    try {
        while (true) {
            const {value, done} = await reader.read();
            if (done) return offset === length ? pixels : null;
            if (offset + value.length > length) return null;
            pixels.set(value, offset);
            offset += value.length;
        }
    } finally {
        await reader.cancel().catch(() => {});
    }
}

async function decodeImage(bytes, filter, width, height, channels) {
    if (filter === "DCTDecode") {
        return createImageBitmap(new Blob([bytes], {type:"image/jpeg"}), {
            imageOrientation:"none", colorSpaceConversion:"none"
        });
    }
    const length = width * height * channels;
    const samples = filter === "FlateDecode" ? await inflatePixels(bytes, length) : bytes;
    if (samples?.length !== length) return null;
    const image = new ImageData(width, height);
    const rgba = image.data;
    for (let i=0, j=0; i<length; i+=channels, j+=4) {
        rgba[j] = samples[i];
        rgba[j+1] = samples[channels === 1 ? i : i+1];
        rgba[j+2] = samples[channels === 1 ? i : i+2];
        rgba[j+3] = 255;
    }
    return createImageBitmap(image);
}

async function compressImage(stream, profile, lib, current) {
    const {PDFName, PDFNumber} = lib;
    const name = PDFName.of;
    const dict = stream.dict;
    const get = key => dict.lookup(name(key));
    // Masks, predictors, palettes and custom colour conversions need their original samples.
    if (["Mask","SMask","ImageMask","Decode","DecodeParms","Alternates"].some(key=>dict.has(name(key)))) return;
    const filter = get("Filter");
    if (filter && filter !== name("DCTDecode") && filter !== name("FlateDecode")) return;
    const color = get("ColorSpace");
    if (color !== name("DeviceRGB") && color !== name("DeviceGray")) return;
    if (get("BitsPerComponent")?.asNumber() !== 8) return;
    const width = get("Width")?.asNumber(), height = get("Height")?.asNumber();
    if (![width,height].every(n=>Number.isInteger(n) && n>0 && n<=8192) || width*height>16777216) return;
    const image = await decodeImage(stream.getContents(), filter?.decodeText(), width, height,
        color === name("DeviceGray") ? 1 : 3);
    if (!image) return;
    const canvas = document.createElement("canvas");
    try {
        if (!current() || image.width !== width || image.height !== height) return;
        const scale = Math.min(1, profile.maxSide / Math.max(width, height));
        canvas.width = Math.max(1, Math.round(width*scale));
        canvas.height = Math.max(1, Math.round(height*scale));
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", profile.quality));
        if (!blob || blob.type !== "image/jpeg" || !current()) return;
        const next = dict.clone();
        next.set(name("Filter"),name("DCTDecode"));
        next.set(name("ColorSpace"),name("DeviceRGB"));
        next.set(name("Width"),PDFNumber.of(canvas.width));
        next.set(name("Height"),PDFNumber.of(canvas.height));
        return lib.PDFRawStream.of(next, new Uint8Array(await blob.arrayBuffer()));
    } finally {
        image.close();
        canvas.width = canvas.height = 0;
    }
}

export async function optimizePdf(doc, lib, mode, current, progress) {
    const {PDFName, PDFRawStream} = lib;
    const name = PDFName.of;
    const profile = profiles[mode];
    const objects = doc.context.enumerateIndirectObjects();
    const masks = new Set();
    if (profile) {
        for (const [, stream] of objects) {
            if (!(stream instanceof PDFRawStream)) continue;
            for (const key of ["Mask", "SMask"]) {
                const mask = stream.dict.get(name(key));
                if (mask) masks.add(mask);
            }
        }
    }
    let count = 0;
    for (const [ref, stream] of objects) {
        if (!current()) return;
        if (!(stream instanceof PDFRawStream) || stream.getContentsSize() < 128) continue;
        const dict = stream.dict;
        if (dict.has(name("F")) || dict.get(name("Type")) === name("Metadata")) continue;
        let best = stream;
        // Saving with object streams alone does not compress plain page content.
        if (!dict.has(name("Filter")) && !dict.has(name("DecodeParms"))) {
            const packed = doc.context.flateStream(stream.getContents()).getContents();
            if (packed.length + 24 < stream.getContentsSize()) {
                const next = dict.clone();
                next.set(name("Filter"),name("FlateDecode"));
                best = PDFRawStream.of(next, packed);
            }
        }
        if (profile && !masks.has(ref) && dict.get(name("Subtype")) === name("Image") && best.getContentsSize() >= 4096) {
            progress("Optimizing image " + (++count) + "…");
            try {
                const photo = await compressImage(stream, profile, lib, current);
                // Avoid a lossy rewrite for a negligible saving.
                if (photo && photo.getContentsSize() < best.getContentsSize() * 0.9) best = photo;
            } catch {
                // An unsupported image can stay intact while other streams are optimized.
            }
        }
        if (best !== stream) doc.context.assign(ref,best);
    }
    if (!current()) return;
    progress("Saving PDF…");
    const bytes = await doc.save({useObjectStreams:true, updateFieldAppearances:false});
    return new Blob([bytes], {type:"application/pdf"});
}
