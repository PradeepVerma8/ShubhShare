// Classic worker: LiteRT's compatibility build loads its WASM glue with importScripts.
"use strict";
const base = new URL("../vendor/passport-vision/", self.location.href).href;
const models = new Map();
let runtime;

async function initialize() {
    const lib = await import(base + "index.js");
    self.Module = {
        locateFile: name => base + name,
        printErr(line) {
            if (line.startsWith("INFO:")) console.info(line);
            else if (line.startsWith("WARNING:")) console.warn(line);
            else console.error(line);
        }
    };
    await lib.loadLiteRt(base + "litert_wasm_compat_internal.js");
    return lib;
}

// The short-range BlazeFace model uses two anchors per stride-8 cell
// followed by six per stride-16 cell. Coordinates include letterbox padding.
function faces(boxes, scores, { left, top, scale, height }) {
    if (boxes.length !== 896 * 16 || scores.length !== 896) throw Error("Unexpected face model output");
    const candidates = [];
    scores.forEach((logit, i) => {
        const score = 1 / (1 + Math.exp(-logit));
        if (score < 0.55) return;
        const stride = i < 512 ? 8 : 16;
        const cell = i < 512 ? Math.floor(i / 2) : Math.floor((i - 512) / 6);
        const columns = 128 / stride;
        const dx = (cell % columns + 0.5) * stride - left;
        const dy = (Math.floor(cell / columns) + 0.5) * stride - top;
        const j = i * 16;
        const w = boxes[j + 2] / scale, h = boxes[j + 3] / scale;
        if (w <= 0 || h <= 0) return;
        candidates.push({
            score,
            boundingBox: {
                originX: (boxes[j] + dx) / scale - w / 2,
                originY: (boxes[j + 1] + dy) / scale - h / 2,
                width: w, height: h
            },
            keypoints: [5, 7].map(offset => ({ y: (boxes[j + offset] + dy) / scale / height }))
        });
    });
    const detections = [];
    for (const candidate of candidates.sort((a, b) => b.score - a.score)) {
        const a = candidate.boundingBox;
        const duplicate = detections.some(({ boundingBox: b }) => {
            const w = Math.min(a.originX + a.width, b.originX + b.width) - Math.max(a.originX, b.originX);
            const h = Math.min(a.originY + a.height, b.originY + b.height) - Math.max(a.originY, b.originY);
            return w > 0 && h > 0 && w * h / (a.width * a.height + b.width * b.height - w * h) > 0.3;
        });
        if (!duplicate) detections.push(candidate);
    }
    return detections;
}

self.onmessage = async ({ data }) => {
    const { kind, size, pixels } = data;
    let input, outputs;
    try {
        runtime ||= initialize();
        const lib = await runtime;
        if (!models.has(kind)) {
            models.set(kind, lib.loadAndCompile(base + kind + ".tflite", { accelerator: "wasm" }));
        }
        const model = await models.get(kind);
        input = new lib.Tensor(pixels, [1, size, size, 3]);
        outputs = await model.run(input);
        const arrays = outputs.map(tensor => tensor.toTypedArray());
        if (arrays.some(values => !values.every(Number.isFinite))) throw Error("Invalid model output");
        if (kind === "face") {
            self.postMessage({ result: faces(arrays[0], arrays[1], data) });
        } else {
            const mask = arrays[0].slice();
            if (mask.length !== size * size) throw Error("Unexpected mask dimensions");
            self.postMessage({ result: mask }, [mask.buffer]);
        }
    } catch (error) {
        self.postMessage({ error: String(error) });
    } finally {
        outputs?.forEach(tensor => tensor.delete());
        input?.delete();
    }
};
