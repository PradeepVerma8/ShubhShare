(function () {
    "use strict";

    const transferLimitMB = Number(document.currentScript.dataset.transferMb) || 10;
    const state = {
        tool: "image",
        files: [],
        pdfDoc: null,
        pdfPages: [],
        outputs: [],
        primaryOutput: null,
        quickShareZip: null,
        cropper: null,
        converting: false,
        rotating: { angle: 0, flipH: false, flipV: false },
        cancelBulk: false,
        pdfjs: null,
        runId: 0,
        pdfRenderTasks: [],
        uploadXhr: null,
        senderSessionController: null,
        uploading: false
    };

    const compressionHints = {
        auto: "Auto compresses photos while keeping text and links. Photos may lose some detail.",
        strong: "Strong reduces image resolution and quality further. Text and links stay intact.",
        lossless: "Optimize the PDF without changing image quality. Already compressed files may stay the same size.",
        screen: "Turn each page into a 96 DPI image for reading on screen.",
        print: "Turn each page into a 150 DPI image for more detail."
    };
    const pdfTools = {
        "pdf-merge": "Choose two or more PDFs in the order you want them combined.",
        "pdf-split": "Choose one PDF. Leave the range blank to export every page.",
        "pdf-compress": compressionHints.auto
    };
    const MAX_PIXELS = 40_000_000;
    const MAX_DIMENSION = 8192;
    const MAX_PDF_PAGES = 250;
    const transferLimitBytes = transferLimitMB * 1024 * 1024;

    function toggleConverterTheme() {
        const current = document.documentElement.getAttribute("data-theme") || "dark";
        window.setQuickShareTheme(current === "dark" ? "light" : "dark");
    }
    window.toggleConverterTheme = toggleConverterTheme;

    function toast(message, kind) {
        const progress = document.getElementById("conversionProgress");
        if (kind === "error") {
            progress.setAttribute("role","alert");
            progress.textContent = message;
            progress.scrollIntoView({block:"nearest"});
            return;
        }
        const item = document.createElement("div");
        item.className = "toast " + (kind || "");
        item.setAttribute("role", kind === "error" ? "alert" : "status");
        item.textContent = message;
        document.getElementById("toastRegion").replaceChildren(item);
        setTimeout(() => item.remove(), 4200);
    }

    function compareSize(input, output) {
        const delta = input - output;
        if (!delta) return "No change in file size";
        if (!input) return "";
        const amount = Math.abs(delta);
        const percent = amount * 100 / input;
        const change = (percent < 0.01 ? "<0.01" : Number(percent.toFixed(2))) +
            "% · " + amount.toLocaleString("en-US") + (amount === 1 ? " byte" : " bytes");
        return delta > 0 ? change + " saved" :
            "Size increased by " + change + ". Re-encoding, format overhead or higher quality can add data.";
    }

    function formatSize(bytes) {
        if (!Number.isFinite(bytes)) return "0 B";
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
        return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    }

    function isCurrentRun(runId) {
        return state.runId === runId;
    }

    function setRunProgress(runId, message) {
        if (isCurrentRun(runId)) {
            document.getElementById("conversionProgress").textContent = message;
        }
    }

    function restoreConvertLabel() {
        const labels = {
            "pdf-merge":"Merge PDF", "pdf-split":"Split PDF", "pdf-compress":"Compress PDF",
            "image-pdf":"Create PDF", "pdf-image":"Convert to Images", bulk:"Convert All",
            resize:"Resize Image", crop:"Crop Image", rotate:"Rotate Image", compress:"Compress Image"
        };
        document.getElementById("convertNow").lastChild.textContent = labels[state.tool] || "Convert Now";
    }

    async function renderPdfPage(page, canvas, viewport) {
        const renderTask = page.render({ canvasContext: canvas.getContext("2d"), viewport });
        state.pdfRenderTasks.push(renderTask);
        try {
            await renderTask.promise;
        } finally {
            state.pdfRenderTasks = state.pdfRenderTasks.filter(task => task !== renderTask);
        }
    }

    function cancelPendingWork() {
        if (state.uploadXhr) {
            state.uploadXhr.abort();
            state.uploadXhr = null;
        }
        if (state.senderSessionController) {
            state.senderSessionController.abort();
            state.senderSessionController = null;
        }
        state.uploading = false;
        state.pdfRenderTasks.forEach(task => {
            try { task.cancel(); } catch (_) {}
        });
        state.pdfRenderTasks = [];
    }

    function beginInputChange() {
        document.getElementById("conversionProgress").removeAttribute("role");
        restoreConvertLabel();
        state.runId++;
        state.converting = false;
        document.getElementById("cancelConversion").hidden = true;
        state.cancelBulk = true;
        cancelPendingWork();
        document.getElementById("conversionProgress").textContent = "";
        document.getElementById("transferProgress").textContent = "";
        resetResultPreview();
        return state.runId;
    }

    function sanitizeName(name) {
        const clean = String(name || "QuickConvert").replace(/[<>:"/\\|?*\x00-\x1F]/g, "_").replace(/\s+/g, "_");
        return clean.replace(/\.(jpg|jpeg|png|webp|bmp|pdf)$/i, "") || "QuickConvert";
    }

    function extensionForMime(mime) {
        return mime === "image/jpeg" ? "jpg" :
            mime === "image/png" ? "png" :
            mime === "image/webp" ? "webp" :
            mime === "image/bmp" ? "bmp" :
            mime === "application/pdf" ? "pdf" :
            mime === "application/zip" || mime === "application/x-zip-compressed" ? "zip" :
            "bin";
    }

    function revokeFileUrl(item) {
        if (item && item.url) URL.revokeObjectURL(item.url);
        item.url = null;
    }

    async function loadImageSource(source) {
        if (source instanceof HTMLCanvasElement) return source;
        return new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error("The image could not be decoded."));
            image.src = source;
        });
    }

    async function decodeImageFile(file) {
        if (!file.type.startsWith("image/") && !file.name.toLowerCase().endsWith(".bmp")) {
            throw new Error(file.name + " is not an image.");
        }
        const bytes = new Uint8Array(await file.slice(0, 32).arrayBuffer());
        const signature = Array.from(bytes).map(byte => byte.toString(16).padStart(2, "0")).join("");
        const known =
            signature.startsWith("ffd8ff") ||
            signature.startsWith("89504e47") ||
            signature.startsWith("52494646") ||
            signature.startsWith("424d") ||
            signature.startsWith("49492a00") ||
            signature.startsWith("4d4d002a");
        if (!known) throw new Error(file.name + " is not a supported, valid image.");

        const url = URL.createObjectURL(file);
        try {
            const image = await loadImageSource(url);
            let width = image.naturalWidth;
            let height = image.naturalHeight;
            if (!width || !height) throw new Error(file.name + " has invalid dimensions.");
            if (width * height > MAX_PIXELS) throw new Error(file.name + " exceeds the 40 megapixel processing limit.");
            if (Math.max(width, height) > MAX_DIMENSION) throw new Error(file.name + " exceeds the 8192 px dimension limit.");
            return { file, url, image, width, height, format: file.type || "image/" + file.name.split(".").pop().toLowerCase() };
        } catch (error) {
            URL.revokeObjectURL(url);
            throw error;
        }
    }

    function displayImages() {
        // A mixed batch may include both a usable image and a rejected file.
        const progress = document.getElementById("conversionProgress");
        if (!progress.hasAttribute("role")) progress.textContent = "";
        document.getElementById("transferProgress").textContent = "";
        resetResultPreview();
        renderSelectedFiles();
        updateOriginalPreview();
        updateConvertButton();
        if (state.tool === "resize") syncDimensions();
        if (state.tool === "crop") initCropper();
        if (state.tool === "rotate") renderRotationPreview();
    }

    async function addImageFiles(fileList, runId) {
        const requestRunId = runId === undefined ? state.runId : runId;
        const incoming = Array.from(fileList || []);
        const batch = ["image","bulk","image-pdf"].includes(state.tool);
        if (!batch && incoming.length > 1) {
            toast("Choose one image or use Bulk Convert for several images.", "error");
            return false;
        }
        // A second choice in a single-image tool must replace its preview.
        const replacingCompression = state.tool === "compress" && state.files.length > 0;
        if (!batch && !replacingCompression && incoming.length === 1 && state.files.length) {
            state.cropper?.destroy();
            state.cropper = null;
            state.files.forEach(revokeFileUrl);
            state.files = [];
            renderSelectedFiles();
            updateOriginalPreview();
            updateConvertButton();
        }
        const selectedBytes = replacingCompression ? 0 : state.files.reduce((sum, item) => sum + item.file.size, 0);
        if (incoming.reduce((sum, file) => sum + file.size, selectedBytes) > transferLimitBytes) {
            toast("Choose images totaling " + transferLimitMB + " MB or less.", "error");
            return false;
        }
        let accepted = 0;
        for (const file of incoming) {
            if (requestRunId !== state.runId) return;
            if (state.files.length >= 50) {
                if (requestRunId === state.runId) toast("The batch limit is 50 files.", "error");
                break;
            }
            try {
                const item = await decodeImageFile(file);
                if (requestRunId !== state.runId) {
                    revokeFileUrl(item);
                    return;
                }
                if (replacingCompression) {
                    state.files.forEach(revokeFileUrl);
                    state.files = [];
                }
                state.files.push(item);
                accepted++;
            } catch (error) {
                if (requestRunId === state.runId) toast(error.message || "Unsupported or invalid image.", "error");
            }
        }
        if (accepted) {
            displayImages();
            revealAction();
        }
        return accepted > 0;
    }

    function renderSelectedFiles() {
        const container = document.getElementById("selectedFiles");
        container.replaceChildren();
        state.files.forEach((item, index) => {
            const card = document.createElement("article");
            card.className = "selected-file";
            const thumb = item.url ? document.createElement("img") : document.createElement("div");
            if (item.url) {
                thumb.className = "selected-thumb";
                thumb.src = item.url;
                thumb.alt = "";
            } else {
                thumb.className = "file-fallback";
                thumb.textContent = "FILE";
            }
            const info = document.createElement("div");
            info.className = "selected-file-info";
            const name = document.createElement("span");
            name.className = "selected-file-name";
            name.textContent = item.file.name;
            const meta = document.createElement("span");
            meta.className = "selected-file-meta";
            const dimensions = item.width && item.height ? " · " + item.width + " × " + item.height : "";
            meta.textContent = formatSize(item.file.size) + dimensions + " · " + (item.file.type || "unknown");
            info.append(name, meta);
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "btn secondary btn-sm";
            remove.textContent = "Remove";
            remove.addEventListener("click", () => removeFile(index));
            if (["pdf-merge","image-pdf"].includes(state.tool) && state.files.length > 1) {
                const order = document.createElement("div");
                order.className = "file-order";
                for (const step of [-1, 1]) {
                    const target = index + step;
                    const move = document.createElement("button");
                    move.type = "button";
                    move.className = "btn secondary btn-sm";
                    move.disabled = !state.files[target];
                    move.textContent = step < 0 ? "Move up" : "Move down";
                    move.onclick = () => {
                        beginInputChange();
                        [state.files[index], state.files[target]] = [state.files[target], state.files[index]];
                        renderSelectedFiles();
                        updateOriginalPreview();
                        updateConvertButton();
                        container.children[target].querySelector("button:not(:disabled)")?.focus();
                    };
                    order.append(move);
                }
                info.append(order);
            }
            card.append(thumb, info, remove);
            container.appendChild(card);
        });
        const total = state.files.reduce((sum, item) => sum + item.file.size, 0);
        document.getElementById("fileCount").textContent = state.files.length + (state.files.length === 1 ? " file selected" : " files selected");
        document.getElementById("fileSize").textContent = formatSize(total) + " total";
        document.getElementById("clearFiles").disabled = state.files.length === 0;
        document.getElementById("addFiles").hidden = state.files.length === 0;
    }

    function removeFile(index) {
        beginInputChange();
        const item = state.files[index];
        revokeFileUrl(item);
        state.files.splice(index, 1);
        if (item.format === "application/pdf" && state.pdfDoc) {
            state.pdfDoc.destroy().catch(() => {});
            state.pdfDoc = null;
            document.getElementById("pdfInfo").replaceChildren();
            document.getElementById("pdfThumbnails").replaceChildren();
        }
        document.getElementById("conversionProgress").textContent = "";
        document.getElementById("transferProgress").textContent = "";
        resetResultPreview();
        renderSelectedFiles();
        updateOriginalPreview();
        updateConvertButton();
    }

    function clearFiles() {
        resetConverterState(false);
        updateConvertButton();
    }

    function resetResultPreview() {
        const header = document.getElementById("resultHeader");
        delete header.dataset.outcome;
        header.querySelector("strong").textContent = "Conversion Successful";
        header.querySelector("span").textContent = "✓";
        delete document.getElementById("conversionProgress").dataset.tone;
        document.getElementById("individualOutputs").replaceChildren();
        document.getElementById("resultHeader").hidden = true;
        document.getElementById("convertedPanel").hidden = true;
        document.getElementById("convertedPreview").className = "preview-media empty-preview";
        document.getElementById("convertedPreview").textContent = "No result";
        document.getElementById("convertedInfo").textContent = "";
        document.getElementById("sizeSavings").hidden = true;
        ["previewOutput", "downloadOutput", "downloadAll", "downloadZip", "copyOutput", "convertAgain", "sendQuickShare"].forEach(id => document.getElementById(id).disabled = true);
        revokeOutputUrls();
        state.outputs = [];
        state.primaryOutput = null;
        state.quickShareZip = null;
    }

    function resetToolSettings() {
        document.getElementById("customTarget").value = document.getElementById("splitPages").value = "";
        document.getElementById("imageFormat").value = "image/jpeg";
        document.getElementById("imageQuality").value = "85";
        document.getElementById("imageQualityValue").textContent = "85%";
        document.getElementById("jpegBackground").value = "#ffffff";
        document.getElementById("outputFilename").value = "QuickConvert";
        document.getElementById("pdfPageSize").value = "a4";
        document.getElementById("pdfCompression").value = "auto";
        if (state.tool === "pdf-compress") document.getElementById("pdfHint").textContent = compressionHints.auto;
        document.getElementById("pdfOrientation").value = "auto";
        document.getElementById("pdfMargins").value = "0";
        document.getElementById("pdfQuality").value = "0.72";
        document.getElementById("pdfFilename").value = "QuickConvert.pdf";
        document.getElementById("pdfOutputFormat").value = "image/png";
        document.getElementById("pdfDpi").value = "150";
        document.getElementById("pdfPageMode").value = "all";
        document.getElementById("pdfPageRange").value = "";
        document.getElementById("pageRangeLabel").hidden = true;
        document.getElementById("compressPreset").value = "85";
        document.getElementById("compressQuality").value = "85";
        document.getElementById("compressQualityValue").textContent = "85%";
        document.getElementById("compressDimensions").value = "original";
        document.getElementById("targetSize").value = "0";
        resizeAxis = "width";
        document.getElementById("resizeMode").value = "pixels";
        document.getElementById("resizePreset").value = "512x512";
        document.getElementById("resizePercent").value = "100";
        document.getElementById("resizeWidth").value = "512";
        document.getElementById("resizeHeight").value = "512";
        document.getElementById("maintainRatio").checked = true;
        document.getElementById("resizeFit").value = "contain";
        updateResizeControls();
        document.getElementById("cropAspect").value = "NaN";
        document.getElementById("cropFormat").value = "image/png";
        document.getElementById("rotateAngle").value = "0";
        document.getElementById("rotateFormat").value = "image/png";
        document.getElementById("bulkFormat").value = "image/png";
        document.getElementById("bulkQuality").value = "85";
        document.getElementById("bulkBackground").value = "#ffffff";
        syncImageSettings();
        document.getElementById("bulkQualityValue").textContent = "85%";
        document.getElementById("bulkWidth").value = "";
        document.getElementById("bulkHeight").value = "";
        document.getElementById("advancedBackground").value = "#ffffff";
        document.getElementById("outputResolution").value = "original";
        document.getElementById("preserveTransparency").checked = true;
        document.getElementById("removeMetadata").checked = true;
        document.querySelector(".advanced-settings").open = false;
    }

    function clearSelectionPreview() {
        document.getElementById("selectedFiles").replaceChildren();
        document.getElementById("fileCount").textContent = "0 files selected";
        document.getElementById("fileSize").textContent = "0 B total";
        document.getElementById("clearFiles").disabled = true;
        document.getElementById("addFiles").hidden = true;
        document.getElementById("originalPreview").className = "preview-media empty-preview";
        document.getElementById("originalPreview").textContent = "No file";
        document.getElementById("originalInfo").replaceChildren();
        document.getElementById("pdfInfo").replaceChildren();
        document.getElementById("pdfThumbnails").replaceChildren();
    }

    function resetConverterState(resetSettings) {
        state.runId++;
        state.cancelBulk = true;
        state.converting = false;
        document.getElementById("cancelConversion").hidden = true;
        cancelPendingWork();
        if (state.cropper) {
            state.cropper.destroy();
            state.cropper = null;
        }
        if (state.pdfDoc && typeof state.pdfDoc.destroy === "function") {
            state.pdfDoc.destroy().catch(() => {});
        }
        state.files.forEach(revokeFileUrl);
        revokeOutputUrls();
        state.files = [];
        state.pdfDoc = null;
        state.pdfPages = [];
        state.outputs = [];
        state.primaryOutput = null;
        state.rotating = { angle: 0, flipH: false, flipV: false };

        ["fileInput", "pdfInput"].forEach(id => {
            const input = document.getElementById(id);
            input.value = "";
            const pdf = id === "pdfInput" || state.tool === "pdf-image" || pdfTools[state.tool];
            input.accept = pdf ? "application/pdf,.pdf" : "image/*";
            input.multiple = id === "fileInput" && ["image","image-pdf","bulk","pdf-merge"].includes(state.tool);
        });
        clearSelectionPreview();
        document.getElementById("cropEditor").replaceChildren();
        const rotateCanvas = document.getElementById("rotateCanvas");
        rotateCanvas.width = 0;
        rotateCanvas.height = 0;
        rotateCanvas.hidden = true;
        document.getElementById("conversionProgress").textContent = "";
        document.getElementById("transferProgress").textContent = "";
        document.getElementById("convertNow").disabled = true;
        document.getElementById("toastRegion").replaceChildren();
        restoreConvertLabel();
        resetResultPreview();
        if (resetSettings) resetToolSettings();
    }

    function revokeOutputUrls() {
        state.outputs.forEach(output => {
            if (output.url) URL.revokeObjectURL(output.url);
            output.url = null;
        });
    }

    function updateOriginalPreview() {
        const preview = document.getElementById("originalPreview");
        preview.replaceChildren();
        preview.className = "preview-media";
        if (!state.files.length) {
            preview.className = "preview-media empty-preview";
            preview.textContent = "No file";
            document.getElementById("originalInfo").textContent = "";
            return;
        }
        const item = state.files[0];
        if (item.format === "application/pdf") {
            preview.textContent = state.files.map(entry => entry.file.name).join(" · ");
            document.getElementById("originalInfo").textContent = formatSize(totalInput());
            return;
        }
        const image = document.createElement("img");
        image.src = item.url;
        image.alt = "";
        preview.appendChild(image);
        const info = document.getElementById("originalInfo");
        info.replaceChildren();
        ["Name: " + item.file.name, "Size: " + formatSize(item.file.size), "Format: " + (item.file.type || "unknown"), "Dimensions: " + item.width + " × " + item.height].forEach(text => {
            const span = document.createElement("span");
            span.textContent = text;
            info.appendChild(span);
        });
    }

    function revealAction() {
        const action = document.getElementById("convertNow");
        if (action.disabled || document.getElementById("conversionProgress").getAttribute("role") === "alert") return;
        if (action.getBoundingClientRect().bottom > window.innerHeight) {
            action.scrollIntoView({block:"nearest"});
        }
    }

    function updateConvertButton() {
        const valid = state.tool === "pdf-image"
            ? Boolean(state.pdfDoc)
            : state.files.length > 0;
        const action = document.getElementById("convertNow");
        action.disabled = !valid;
    }

    function setTool(tool) {
        if (tool === state.tool) return;
        resetConverterState(true);
        state.tool = tool;
        restoreConvertLabel();
        document.querySelectorAll(".tool-card").forEach(card => {
            const active = card.dataset.tool === tool;
            card.classList.toggle("active", active);
            card.setAttribute("aria-pressed", String(active));
        });
        ["image", "image-pdf", "pdf-image", "compress", "resize", "crop", "rotate", "bulk"].forEach(name => {
            document.getElementById(name === "image" ? "imageSettings" : name === "image-pdf" ? "imagePdfSettings" : name === "pdf-image" ? "pdfImageSettings" : name === "compress" ? "compressSettings" : name === "resize" ? "resizeSettings" : name === "crop" ? "cropSettings" : name === "rotate" ? "rotateSettings" : "bulkSettings").hidden = name !== tool;
        });
        const fileInput = document.getElementById("fileInput");
        document.getElementById("pdfTools").hidden = !pdfTools[tool];
        document.getElementById("splitOptions").hidden = tool !== "pdf-split";
        document.getElementById("compressionOptions").hidden = tool !== "pdf-compress";
        document.getElementById("pdfEditNotice").hidden = tool === "pdf-compress";
        document.getElementById("pdfCompressNotice").hidden = tool !== "pdf-compress";
        document.querySelector(".advanced-settings").hidden = !!pdfTools[tool];
        document.getElementById("pdfHint").textContent = pdfTools[tool] || "";
        if (tool === "pdf-image" || pdfTools[tool]) {
            fileInput.accept = "application/pdf,.pdf";
            fileInput.multiple = tool === "pdf-merge";
            document.getElementById("supportedFormats").textContent = "PDF";
        } else {
            fileInput.accept = "image/*";
            fileInput.multiple = tool === "image" || tool === "image-pdf" || tool === "bulk";
            document.getElementById("supportedFormats").textContent = "JPG, JPEG, PNG, WebP, BMP";
        }
        updateConvertButton();
    }

    async function canvasToBlob(canvas, mime, quality) {
        return new Promise((resolve, reject) => {
            canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("The browser could not encode this output format.")), mime, quality);
        });
    }

    function drawImageContain(canvas, image, width, height, fit, background) {
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        context.clearRect(0, 0, width, height);
        if (background) {
            context.fillStyle = background;
            context.fillRect(0, 0, width, height);
        }

        let sx = 0, sy = 0, sw = image.naturalWidth || image.width, sh = image.naturalHeight || image.height;
        let dx = 0, dy = 0, dw = width, dh = height;
        if (fit === "contain" || fit === "cover") {
            const sourceRatio = sw / sh;
            const targetRatio = width / height;
            if ((fit === "contain" && sourceRatio > targetRatio) || (fit === "cover" && sourceRatio < targetRatio)) {
                if (fit === "contain") {
                    dh = width / sourceRatio;
                    dy = (height - dh) / 2;
                } else {
                    const cropHeight = sw / targetRatio;
                    sy = (sh - cropHeight) / 2;
                    sh = cropHeight;
                }
            } else {
                if (fit === "contain") {
                    dw = height * sourceRatio;
                    dx = (width - dw) / 2;
                } else {
                    const cropWidth = sh * targetRatio;
                    sx = (sw - cropWidth) / 2;
                    sw = cropWidth;
                }
            }
        }
        context.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
    }

    async function convertOneImage(item) {
        const mime = document.getElementById("imageFormat").value;
        const quality = Number(document.getElementById("imageQuality").value) / 100;
        const background = document.getElementById("jpegBackground").value || "#FFFFFF";
        const resolution = document.getElementById("outputResolution").value;
        let width = item.width;
        let height = item.height;
        if (resolution !== "original") {
            const max = Number(resolution);
            const scale = Math.min(1, max / Math.max(width, height));
            width = Math.round(width * scale);
            height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (mime === "image/jpeg") {
            context.fillStyle = background;
            context.fillRect(0, 0, width, height);
        }
        context.drawImage(item.image, 0, 0, width, height);
        return canvasToBlob(canvas, mime, mime === "image/png" ? undefined : quality);
    }

    function compressionTarget() {
        const custom = document.getElementById("customTarget");
        const unit = Number(document.getElementById("targetUnit").value);
        const bytes = custom.value === "" ? Number(document.getElementById("targetSize").value)
            : Math.floor(custom.valueAsNumber * unit);
        if (!custom.validity.valid || !Number.isSafeInteger(bytes) || bytes < 0 ||
            (custom.value !== "" && !bytes)) {
            throw new Error("Enter a positive target of at least 0.01 KB or MB, or clear the optional field.");
        }
        return bytes;
    }

    function showCompressionResult(source, result) {
        const {blob, width, height, target} = result;
        const original = source.file.size;
        const delta = original - blob.size;
        const missed = target > 0 && blob.size > target;
        const outcome = blob === source.file ? "within" : delta < 0 ? "larger" :
            delta === 0 ? "unchanged" : missed ? "partial" : "reduced";
        const title = {
            within:"Your image is already within the requested size limit.",
            larger:"The processed image is larger than the original.",
            unchanged:"No size reduction with these settings.",
            partial:"Image compressed, but the target was not reached.",
            reduced:"Compression successful!"
        }[outcome];
        const advice = blob.type === "image/png" ? "Try smaller dimensions or convert to WebP." :
            "Try lower quality or smaller dimensions.";
        const warning = outcome !== "reduced" && outcome !== "within";
        const keep = delta <= 0;
        const output = keep ? source.file : blob;
        setPrimaryOutput({
            blob:output, mime:output.type, width:keep ? source.width : width, height:keep ? source.height : height,
            filename:keep ? source.file.name : sanitizeName(source.file.name) + "." + extensionForMime(blob.type)
        });
        const header = document.getElementById("resultHeader");
        header.dataset.outcome = outcome;
        header.querySelector("strong").textContent = title;
        header.querySelector("span").textContent = warning ? "!" : outcome === "within" ? "i" : "✓";
        const savings = document.getElementById("sizeSavings");
        savings.hidden = keep;
        savings.classList.toggle("warning", warning);
        const progress = document.getElementById("conversionProgress");
        progress.dataset.tone = warning ? "warning" : "success";
        progress.textContent = [
            missed ? "Target size not reached." : target ? "Within target." : "",
            keep ? (outcome === "within" ? "Original ready to download." : "Keep the original. Download returns the original.") : "",
            warning ? advice : "",
            source.width + " × " + source.height + " px · " + original + " bytes → " +
                width + " × " + height + " px · " + blob.size + " bytes (" + blob.type + ").",
            target ? "Target: " + target + " bytes." : "",
            delta < 0 ? "Processed file is " + (-delta) + " bytes larger." :
                delta === 0 ? "Size unchanged." : compareSize(original, blob.size)
        ].filter(Boolean).join(" ");
    }

    async function compressOne(item, runId) {
        const quality = Number(document.getElementById("compressQuality").value) / 100;
        const target = compressionTarget();
        let mime = item.format === "image/jpg" ? "image/jpeg" : item.format;
        if (target && item.file.size <= target) {
            return {blob:item.file, width:item.width, height:item.height, target};
        }
        if (["image/bmp","image/x-ms-bmp","image/tiff"].includes(mime)) {
            if (!confirm("This format cannot be compressed in place. Create a WebP copy instead?")) {
                throw new Error("Compression cancelled. The original is unchanged.");
            }
            mime = "image/webp";
        }
        if (!["image/jpeg","image/png","image/webp"].includes(mime)) {
            throw new Error("Choose a supported image for compression.");
        }
        const shrink = document.getElementById("compressDimensions").value === "smaller";
        const canvas = document.createElement("canvas");
        let best;
        try {
            // At 8192 px, 32 reductions are sufficient to reach one pixel.
            for (let step = 0; step <= 32; step++) {
                const scale = 0.75 ** step;
                const width = canvas.width = Math.max(1, Math.round(item.width * scale));
                const height = canvas.height = Math.max(1, Math.round(item.height * scale));
                canvas.getContext("2d").drawImage(item.image, 0, 0, width, height);
                const encode = async q => {
                    const blob = await canvasToBlob(canvas, mime, q);
                    if (!isCurrentRun(runId)) throw new Error("Compression cancelled.");
                    if (!blob.size || blob.type !== mime) throw new Error("This browser cannot encode that format. Try Image Converter.");
                    const result = {blob, width, height, target};
                    if (!best || blob.size < best.blob.size) best = result;
                    return result;
                };
                const full = await encode(quality);
                if (!target || full.blob.size <= target) return full;
                if (mime !== "image/png") {
                    let low = 0, high = quality;
                    let fit = await encode(low);
                    if (fit.blob.size <= target) {
                        for (let i = 0; i < 7; i++) {
                            const mid = (low + high) / 2;
                            const candidate = await encode(mid);
                            if (candidate.blob.size <= target) {
                                fit = candidate;
                                low = mid;
                            } else high = mid;
                        }
                        return fit;
                    }
                }
                if (!shrink || (width === 1 && height === 1)) return best;
            }
            return best;
        } finally {
            canvas.width = canvas.height = 0;
        }
    }

    let resizeAxis = "width";
    function updateResizeControls() {
        const mode = document.getElementById("resizeMode").value;
        const locked = document.getElementById("maintainRatio").checked;
        const showFit = mode === "preset" || (mode === "pixels" && !locked);
        for (const label of document.querySelectorAll("#resizeSettings [data-resize-mode], #resizeSettings .resize-fit")) {
            const visible = label.dataset.resizeMode ? label.dataset.resizeMode === mode : showFit;
            label.hidden = !visible;
            label.querySelector("input,select").disabled = !visible;
        }
        syncDimensions();
    }

    function syncDimensions() {
        const item = state.files[0];
        const mode = document.getElementById("resizeMode").value;
        const width = document.getElementById("resizeWidth"), height = document.getElementById("resizeHeight");
        if (!item || mode !== "pixels" || !document.getElementById("maintainRatio").checked) return;
        if (resizeAxis === "height") width.value = Math.max(1,Math.round(Number(height.value) * item.width / item.height));
        else height.value = Math.max(1,Math.round(Number(width.value) * item.height / item.width));
    }

    async function resizeOne(item) {
        const mode = document.getElementById("resizeMode").value;
        let width, height;
        if (mode === "percent") {
            const percent = document.getElementById("resizePercent");
            if (!percent.validity.valid) throw new Error("Enter a percentage of at least 0.01%.");
            const scale = percent.valueAsNumber / 100;
            width = Math.max(1, Math.round(item.width * scale));
            height = Math.max(1, Math.round(item.height * scale));
        } else if (mode === "preset") {
            const preset = document.getElementById("resizePreset").selectedOptions[0];
            [width, height] = (preset.dataset.size || preset.value).split("x").map(Number);
        } else {
            syncDimensions();
            width = Number(document.getElementById("resizeWidth").value);
            height = Number(document.getElementById("resizeHeight").value);
        }
        if (![width,height].every(n => Number.isInteger(n) && n > 0 && n <= MAX_DIMENSION) ||
            width * height > MAX_PIXELS) throw new Error("Enter positive whole dimensions within the safe limits.");
        const canvas = document.createElement("canvas");
        const jpeg = item.file.type === "image/jpeg";
        const fit = document.getElementById("resizeFit");
        drawImageContain(canvas, item.image, width, height, fit.disabled ? "stretch" : fit.value,
            jpeg ? document.getElementById("advancedBackground").value : null);
        return {blob:await canvasToBlob(canvas, jpeg ? "image/jpeg" : "image/png", 0.92),width,height};
    }

    function initCropper() {
        if (!state.files.length) return;
        const host = document.getElementById("cropEditor");
        host.replaceChildren();
        const image = document.createElement("img");
        image.src = state.files[0].url;
        host.appendChild(image);
        if (state.cropper) state.cropper.destroy();
        state.cropper = new Cropper(image, {
            viewMode: 1,
            dragMode: "crop",
            responsive: true,
            restore: false,
            checkCrossOrigin: false,
            aspectRatio: Number(document.getElementById("cropAspect").value) || NaN
        });
    }

    async function cropOne() {
        if (!state.cropper) throw new Error("Apply the crop to an image first.");
        const mime = document.getElementById("cropFormat").value;
        const canvas = state.cropper.getCroppedCanvas({ maxWidth: MAX_DIMENSION, maxHeight: MAX_DIMENSION, imageSmoothingEnabled: true, imageSmoothingQuality: "high" });
        if (!canvas) throw new Error("Crop could not be applied.");
        if (mime === "image/jpeg") {
            const output = document.createElement("canvas");
            output.width = canvas.width;
            output.height = canvas.height;
            const context = output.getContext("2d");
            context.fillStyle = "#FFFFFF";
            context.fillRect(0, 0, output.width, output.height);
            context.drawImage(canvas, 0, 0);
            return canvasToBlob(output, mime, 0.92);
        }
        return canvasToBlob(canvas, mime, 0.92);
    }

    function renderRotationPreview() {
        const item = state.files[0];
        if (!item) return;
        const canvas = document.getElementById("rotateCanvas");
        canvas.hidden = false;
        const custom = Number(document.getElementById("rotateAngle").value) || 0;
        const angle = ((state.rotating.angle + custom) * Math.PI) / 180;
        const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
        const width = Math.ceil(item.width * cos + item.height * sin - 1e-9);
        const height = Math.ceil(item.width * sin + item.height * cos - 1e-9);
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        context.clearRect(0, 0, width, height);
        context.save();
        context.translate(width / 2, height / 2);
        context.rotate(angle);
        context.scale(state.rotating.flipH ? -1 : 1, state.rotating.flipV ? -1 : 1);
        context.drawImage(item.image, -item.width / 2, -item.height / 2);
        context.restore();
    }

    async function rotateOne() {
        const item = state.files[0];
        const custom = Number(document.getElementById("rotateAngle").value) || 0;
        const combinedAngle = custom + state.rotating.angle;
        const angle = (combinedAngle * Math.PI) / 180;
        const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
        const width = Math.ceil(item.width * cos + item.height * sin - 1e-9);
        const height = Math.ceil(item.width * sin + item.height * cos - 1e-9);
        if (width * height > MAX_PIXELS) throw new Error("The rotated image exceeds safe processing limits.");
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        context.save();
        context.translate(width / 2, height / 2);
        context.rotate(angle);
        context.scale(state.rotating.flipH ? -1 : 1, state.rotating.flipV ? -1 : 1);
        context.drawImage(item.image, -item.width / 2, -item.height / 2);
        context.restore();
        const mime = document.getElementById("rotateFormat").value;
        if (mime === "image/jpeg") {
            const jpegCanvas = document.createElement("canvas");
            jpegCanvas.width = width;
            jpegCanvas.height = height;
            const jpegContext = jpegCanvas.getContext("2d");
            jpegContext.fillStyle = "#FFFFFF";
            jpegContext.fillRect(0, 0, width, height);
            jpegContext.drawImage(canvas, 0, 0);
            return canvasToBlob(jpegCanvas, mime, 0.92);
        }
        return canvasToBlob(canvas, mime, 0.92);
    }

    async function createImagePdf(runId) {
        if (!state.files.length) throw new Error("Select at least one image.");
        await toolLibrary("jspdf");
        let jsPdf;
        const paper = document.getElementById("pdfPageSize").value;
        const direction = document.getElementById("pdfOrientation").value;
        const margin = Number(document.getElementById("pdfMargins").value);
        const quality = Number(document.getElementById("pdfQuality").value);

        for (let index = 0; index < state.files.length; index++) {
            if (!isCurrentRun(runId)) throw new Error("Conversion cancelled.");
            const item = state.files[index];
            setRunProgress(runId, "Adding page " + (index + 1) + " of " + state.files.length);
            const format = paper === "original" ? [item.width, item.height] : paper;
            const orientation = direction === "auto" ? (item.width > item.height ? "landscape" : "portrait") : direction;
            if (index === 0) jsPdf = new window.jspdf.jsPDF({orientation, unit:"pt", format, compress:true});
            else jsPdf.addPage(format, orientation);
            const pageWidth = jsPdf.internal.pageSize.getWidth(), pageHeight = jsPdf.internal.pageSize.getHeight();
            const drawWidth = pageWidth - margin * 2, drawHeight = pageHeight - margin * 2;
            if (Math.min(drawWidth, drawHeight) <= 0) throw new Error("Choose smaller margins or a larger page.");

            const canvas = document.createElement("canvas");
            const scale = Math.min(1, 2400 / Math.max(item.width, item.height));
            canvas.width = Math.round(item.width * scale);
            canvas.height = Math.round(item.height * scale);
            const context = canvas.getContext("2d");
            context.fillStyle = "#FFFFFF";
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(item.image, 0, 0, canvas.width, canvas.height);
            const ratio = canvas.width / canvas.height;
            let width = drawWidth, height = width / ratio;
            if (height > drawHeight) {
                height = drawHeight;
                width = height * ratio;
            }
            const x = (pageWidth - width) / 2;
            const y = (pageHeight - height) / 2;
            const data = canvas.toDataURL("image/jpeg", quality);
            jsPdf.addImage(data, "JPEG", x, y, width, height);
        }
        if (document.getElementById("pdfPageSize").value === "original" && jsPdf.getNumberOfPages() > state.files.length) {
            // The original-size branch creates exactly one page per image below.
        }
        const blob = jsPdf.output("blob");
        return blob;
    }

    async function loadPdfJs() {
        if (state.pdfjs) return state.pdfjs;
        const pdfjs = await import("/static/vendor/pdfjs/pdf.min.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = "/static/vendor/pdfjs/pdf.worker.min.mjs";
        state.pdfjs = pdfjs;
        return pdfjs;
    }

    const totalInput = () => state.files.reduce((sum, item) => sum + item.file.size, 0);

    async function validatePdf(file) {
        if (!file.size || !/\.pdf$/i.test(file.name) ||
            (file.type && !["application/pdf", "application/octet-stream"].includes(file.type)) ||
            await file.slice(0, 5).text() !== "%PDF-") {
            throw new Error("Only PDF files are supported. Please select a valid PDF document.");
        }
        if (!(await file.slice(-1024).text()).includes("%%EOF")) {
            throw new Error("This PDF appears incomplete. Choose a readable PDF.");
        }
    }

    function pdfError(error, files) {
        toast(error.message, "error");
        if (files.some(file => file.type.startsWith("image/"))) {
            const link = document.createElement("a");
            link.href = "/image-to-pdf";
            link.textContent = "Image to PDF";
            document.getElementById("conversionProgress").append(" ", link);
        }
    }

    async function addPdfs(files, runId) {
        if (!files.length) return;
        const next = state.tool === "pdf-merge" ? state.files.slice() : [];
        if (state.tool !== "pdf-merge" && files.length !== 1) return toast("Choose one PDF.", "error");
        if (next.length + files.length > 50 ||
            next.reduce((n,item) => n + item.file.size, 0) + files.reduce((n,file) => n + file.size, 0) > transferLimitBytes) {
            return toast("Choose up to 50 PDFs totalling " + transferLimitMB + " MB or less.", "error");
        }
        try {
            let pages = next.reduce((total, item) => total + item.pages, 0);
            for (const file of files) {
                await validatePdf(file);
                if (!isCurrentRun(runId)) return;
                const {PDFDocument} = await toolLibrary("PDFLib");
                let count;
                try {
                    const doc = await PDFDocument.load(await file.arrayBuffer(), {updateMetadata:false});
                    count = doc.getPageCount();
                    if (!count) throw new Error();
                    if (pages + count <= MAX_PDF_PAGES) {
                        for (const page of doc.getPages()) page.getSize();
                    }
                } catch {
                    throw new Error("Choose an unlocked, readable PDF.");
                }
                pages += count;
                if (pages > MAX_PDF_PAGES) throw new Error("Choose 1 to 250 pages in total.");
                next.push({file, pages:count, format:"application/pdf"});
            }
            if (!isCurrentRun(runId)) return;
            state.files = next;
            renderSelectedFiles();
            updateOriginalPreview();
            updateConvertButton();
            revealAction();
        } catch (error) {
            if (isCurrentRun(runId)) pdfError(error, files);
        }
    }

    function splitRange(count) {
        const value = document.getElementById("splitPages").value.trim();
        if (!value) return Array.from({length:count}, (_, i) => i+1);
        for (const part of value.split(",")) {
            const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
            const first = Number(match?.[1]), last = Number(match?.[2] || first);
            if (!first || first > last || last > count) throw new Error("Select pages between 1 and " + count + ".");
        }
        return parsePageRange(value, count);
    }

    async function flattenPdf(file, mode, runId) {
        const pdfjs = await loadPdfJs();
        const {jsPDF} = await toolLibrary("jspdf");
        const doc = await pdfjs.getDocument({data:await file.arrayBuffer(), useWorkerFetch:false, isEvalSupported:false}).promise;
        let pdf;
        try {
            if (doc.numPages > MAX_PDF_PAGES) throw new Error();
            for (let n=1; n<=doc.numPages; n++) {
                if (!isCurrentRun(runId)) return;
                setRunProgress(runId, "Rendering page " + n + " of " + doc.numPages);
                const page = await doc.getPage(n);
                const view = page.getViewport({scale:1});
                const scale = Math.min((mode === "screen" ? 96 : 150) / 72,
                    Math.sqrt(9000000 / (view.width * view.height)), MAX_DIMENSION / Math.max(view.width, view.height));
                const viewport = page.getViewport({scale});
                const canvas = document.createElement("canvas");
                canvas.width = Math.round(viewport.width);
                canvas.height = Math.round(viewport.height);
                const task = page.render({canvasContext:canvas.getContext("2d"), viewport});
                state.pdfRenderTasks.push(task);
                try {
                    await task.promise;
                    const drawing = await canvasToBlob(canvas, "image/jpeg", mode === "screen" ? .64 : .8);
                    const format = [view.width,view.height];
                    const orientation = view.width > view.height ? "landscape" : "portrait";
                    if (!pdf) pdf = new jsPDF({format, orientation, unit:"pt", compress:true});
                    else pdf.addPage(format, orientation);
                    pdf.addImage(new Uint8Array(await drawing.arrayBuffer()), "JPEG", 0, 0, ...format);
                } finally {
                    state.pdfRenderTasks = state.pdfRenderTasks.filter(t => t !== task);
                    canvas.width = canvas.height = 0;
                    page.cleanup();
                }
            }
            return {blob:pdf.output("blob"), pages:doc.numPages};
        } finally { await doc.destroy(); }
    }

    async function editPdfs(runId) {
        const files = state.files.map(item => item.file);
        const mode = state.tool;
        if (mode === "pdf-merge" && files.length < 2) throw new Error("Choose at least two PDFs.");
        const compression = document.getElementById("pdfCompression").value;
        const mime = "application/pdf";
        let pages = 0;
        const result = (blob,filename) => ({blob,filename,mime,pages:mode === "pdf-split" ? 1 : pages});
        const compressed = blob => {
            if (!isCurrentRun(runId)) return [];
            if (!blob?.size) throw new Error("Could not create a PDF.");
            if (blob.size >= files[0].size) {
                const tip = compression === "auto" || compression === "lossless"
                    ? " Try Strong if your PDF contains photos." : "";
                setRunProgress(runId, "This setting couldn't reduce the file size. Keep your original (" + formatSize(files[0].size) + ")." + tip);
                return [];
            }
            return [result(blob, "compressed.pdf")];
        };
        if (mode === "pdf-compress" && ["screen", "print"].includes(compression)) {
            const rendered = await flattenPdf(files[0],compression,runId);
            if (!rendered) return [];
            pages = rendered.pages;
            return compressed(rendered.blob);
        }
        const lib = await toolLibrary("PDFLib");
        const {PDFDocument} = lib;
        const combined = mode === "pdf-merge" ? await PDFDocument.create() : null;
        for (const [i,file] of files.entries()) {
            if (!isCurrentRun(runId)) return [];
            setRunProgress(runId, "Reading PDF " + (i+1) + " of " + files.length);
            let doc;
            try { doc = await PDFDocument.load(await file.arrayBuffer(), {updateMetadata:false}); }
            catch { throw new Error("Choose an unlocked, readable PDF."); }
            pages += doc.getPageCount();
            if (!doc.getPageCount() || pages > MAX_PDF_PAGES) throw new Error("Choose 1 to 250 pages in total.");
            if (mode === "pdf-compress") {
                const {optimizePdf} = await import("/static/js/pdf-compression.mjs?v=1");
                return compressed(await optimizePdf(doc, lib, compression, () => isCurrentRun(runId),
                    message => setRunProgress(runId, message)));
            }
            if (mode === "pdf-split") {
                const range = splitRange(pages);
                const outputs = [];
                let bytes = 0;
                for (const page of range) {
                    if (!isCurrentRun(runId)) return [];
                    setRunProgress(runId, "Extracting page " + (outputs.length+1) + " of " + range.length);
                    const part = await PDFDocument.create();
                    const [copy] = await part.copyPages(doc, [page-1]);
                    part.addPage(copy);
                    const blob = new Blob([await part.save()],{type:mime});
                    bytes += blob.size;
                    if (bytes > 64 * 1024 ** 2) throw new Error("Split a smaller page range to save memory.");
                    outputs.push(result(blob, "page-" + page + ".pdf"));
                    await new Promise(resolve => setTimeout(resolve,0));
                }
                return outputs;
            }
            for (const page of await combined.copyPages(doc,doc.getPageIndices())) combined.addPage(page);
        }
        return [result(new Blob([await combined.save()],{type:mime}),"merged.pdf")];
    }

    async function loadPdf(file, runId) {
        if (!file) return;
        if (file.size > transferLimitBytes) throw new Error("Choose a PDF of " + transferLimitMB + " MB or less.");
        await validatePdf(file);
        const pdfjs = await loadPdfJs();
        const task = pdfjs.getDocument({data:await file.arrayBuffer(), useWorkerFetch:false, isEvalSupported:false});
        let doc;
        try {
            doc = await task.promise;
            if (!doc.numPages || doc.numPages > MAX_PDF_PAGES) throw new Error();
        } catch (error) {
            await task.destroy().catch(() => {});
            throw new Error(doc ? "PDF exceeds the 250-page rendering limit." : "Choose an unlocked, readable PDF.");
        }
        if (!isCurrentRun(runId)) {
            await doc.destroy();
            return;
        }
        try {
            state.files.forEach(revokeFileUrl);
            state.files = [];
            state.pdfDoc?.destroy().catch(() => {});
            clearSelectionPreview();
            state.pdfDoc = doc;
            state.pdfPages = [];
            const info = document.getElementById("pdfInfo");
            info.replaceChildren();
            [
                "Filename: " + file.name,
                "Size: " + formatSize(file.size),
                "Pages: " + doc.numPages
            ].forEach(text => {
                const span = document.createElement("span");
                span.textContent = text;
                info.appendChild(span);
            });
            document.getElementById("pdfThumbnails").replaceChildren();
            const thumbnailLimit = Math.min(doc.numPages, 20);
            for (let pageNumber = 1; pageNumber <= thumbnailLimit; pageNumber++) {
                if (!isCurrentRun(runId)) return;
                const page = await doc.getPage(pageNumber);
                const viewport = page.getViewport({ scale: 0.18 });
                const canvas = document.createElement("canvas");
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                await renderPdfPage(page, canvas, viewport);
                if (!isCurrentRun(runId)) {
                    canvas.width = 0;
                    canvas.height = 0;
                    return;
                }
                const card = document.createElement("div");
                card.className = "pdf-thumb";
                const label = document.createElement("span");
                label.textContent = "Page " + pageNumber;
                card.append(canvas, label);
                document.getElementById("pdfThumbnails").appendChild(card);
                page.cleanup();
            }
            state.files = [{
                file,
                url: null,
                image: null,
                width: 0,
                height: 0,
                format: "application/pdf"
            }];
            renderSelectedFiles();
            document.getElementById("originalPreview").className = "preview-media empty-preview";
            document.getElementById("originalPreview").textContent = "PDF document";
            document.getElementById("originalInfo").textContent = file.name + "\n" + formatSize(file.size) + "\n" + doc.numPages + (doc.numPages === 1 ? " page" : " pages");
            updateConvertButton();
            revealAction();
            toast("PDF loaded successfully.");
        } catch (error) {
            if (!isCurrentRun(runId)) return;
            if (state.pdfDoc) {
                state.pdfDoc.destroy().catch(() => {});
                state.pdfDoc = null;
            }
            updateConvertButton();
            throw new Error(error.name === "PasswordException" ? "Password-protected PDF cannot be opened without a password." : (error.message || "The PDF could not be read."));
        }
    }

    function parsePageRange(range, count) {
        const values = new Set();
        range.split(",").forEach(part => {
            const segment = part.trim();
            if (!segment) return;
            if (segment.includes("-")) {
                const pair = segment.split("-").map(value => Number(value.trim()));
                if (pair.length === 2 && pair.every(Number.isSafeInteger)) {
                    for (let page = Math.max(1, pair[0]); page <= Math.min(count, pair[1]); page++) values.add(page);
                }
            } else if (Number.isSafeInteger(Number(segment))) {
                const page = Number(segment);
                if (page >= 1 && page <= count) values.add(page);
            }
        });
        return Array.from(values).sort((a, b) => a - b);
    }

    async function convertPdfToImages(runId) {
        if (!state.pdfDoc) throw new Error("Load a PDF first.");
        const pdfDoc = state.pdfDoc;
        const mode = document.getElementById("pdfPageMode").value;
        const total = pdfDoc.numPages;
        let pages;
        if (mode === "all") pages = Array.from({ length: total }, (_, index) => index + 1);
        else pages = parsePageRange(document.getElementById("pdfPageRange").value, total);
        if (!pages.length) throw new Error("Enter a valid page range.");
        const dpi = Number(document.getElementById("pdfDpi").value);
        const scale = dpi / 72;
        const mime = document.getElementById("pdfOutputFormat").value;
        const outputs = [];
        for (let index = 0; index < pages.length; index++) {
            if (!isCurrentRun(runId)) throw new Error("Conversion cancelled.");
            const pageNumber = pages[index];
            setRunProgress(runId, "Rendering page " + (index + 1) + " of " + pages.length);
            const page = await pdfDoc.getPage(pageNumber);
            let viewport = page.getViewport({ scale });
            if (viewport.width * viewport.height > MAX_PIXELS) {
                const safeScale = Math.sqrt(MAX_PIXELS / (viewport.width * viewport.height));
                viewport = page.getViewport({ scale: scale * safeScale });
            }
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            await renderPdfPage(page, canvas, viewport);
            if (!isCurrentRun(runId)) {
                canvas.width = 0;
                canvas.height = 0;
                throw new Error("Conversion cancelled.");
            }
            let blob;
            if (mime === "image/jpeg") {
                const jpegCanvas = document.createElement("canvas");
                jpegCanvas.width = canvas.width;
                jpegCanvas.height = canvas.height;
                const context = jpegCanvas.getContext("2d");
                context.fillStyle = "#FFFFFF";
                context.fillRect(0, 0, canvas.width, canvas.height);
                context.drawImage(canvas, 0, 0);
                blob = await canvasToBlob(jpegCanvas, mime, 0.92);
            } else {
                blob = await canvasToBlob(canvas, mime, 0.92);
            }
            outputs.push({
                blob,
                filename: sanitizeName(state.files[0].file.name) + "_page_" + pageNumber + "." + extensionForMime(mime),
                mime,
                width: canvas.width,
                height: canvas.height,
                url: null
            });
            page.cleanup();
        }
        return outputs;
    }

    async function convertBulk(runId) {
        const mime = document.getElementById("bulkFormat").value;
        const quality = Number(document.getElementById("bulkQuality").value) / 100;
        const matte = document.getElementById("bulkBackground").value;
        const widthLimit = Number(document.getElementById("bulkWidth").value);
        const heightLimit = Number(document.getElementById("bulkHeight").value);
        const outputs = [];
        state.cancelBulk = false;
        for (let index = 0; index < state.files.length; index++) {
            if (state.cancelBulk || !isCurrentRun(runId)) throw new Error("Bulk conversion cancelled.");
            const item = state.files[index];
            setRunProgress(runId, "Converting file " + (index + 1) + " of " + state.files.length);
            let width = item.width;
            let height = item.height;
            const scale = widthLimit || heightLimit ? Math.min(widthLimit ? widthLimit / width : Infinity,
                heightLimit ? heightLimit / height : Infinity) : 1;
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
            if (scale <= 0 || Math.max(width,height) > MAX_DIMENSION || width * height > MAX_PIXELS)
                throw new Error("Choose smaller positive batch dimensions.");
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext("2d");
            if (mime === "image/jpeg") {
                context.fillStyle = matte;
                context.fillRect(0, 0, width, height);
            }
            context.drawImage(item.image, 0, 0, width, height);
            const blob = await canvasToBlob(canvas, mime, quality);
            if (!isCurrentRun(runId)) throw new Error("Bulk conversion cancelled.");
            outputs.push({
                blob,
                filename: sanitizeName(item.file.name) + "." + extensionForMime(mime),
                mime,
                width,
                height,
                url: null
            });
            await new Promise(resolve => setTimeout(resolve, 20));
        }
        return outputs;
    }

    function setPrimaryOutput(output) {
        state.saved = false;
        revokeOutputUrls();
        state.quickShareZip = null;
        state.outputs = [output];
        state.primaryOutput = output;
        output.url = URL.createObjectURL(output.blob);
        document.getElementById("convertedPanel").hidden = false;
        const preview = document.getElementById("convertedPreview");
        preview.className = "preview-media";
        preview.replaceChildren();
        if (output.mime.startsWith("image/")) {
            const image = document.createElement("img");
            image.onload = () => {
                if (state.primaryOutput !== output) return;
                output.width = image.naturalWidth;
                output.height = image.naturalHeight;
                document.getElementById("convertedInfo").lastElementChild.textContent =
                    "Dimensions: " + output.width + " × " + output.height;
            };
            image.src = output.url;
            image.alt = "Converted image preview";
            preview.appendChild(image);
        } else {
            preview.textContent = "PDF document";
        }
        const info = document.getElementById("convertedInfo");
        info.replaceChildren();
        ["Size: " + formatSize(output.blob.size), "Format: " + output.mime, output.mime === "application/pdf" ? (output.pages ? output.pages + (output.pages === 1 ? " page" : " pages") : output.filename) : "Dimensions: " + output.width + " × " + output.height].forEach(text => {
            const span = document.createElement("span");
            span.textContent = text;
            info.appendChild(span);
        });
        document.getElementById("resultHeader").hidden = false;
        const originalSize = state.tool === "image-pdf" || pdfTools[state.tool] ? totalInput() : state.files[0]?.file.size || 0;
        const savings = document.getElementById("sizeSavings");
        savings.hidden = false;
        savings.className = "size-savings";
        savings.hidden = !originalSize;
        savings.textContent = compareSize(originalSize, output.blob.size);
        savings.classList.toggle("warning", output.blob.size > originalSize);
        ["previewOutput", "downloadOutput", "convertAgain", "sendQuickShare"].forEach(id => document.getElementById(id).disabled = false);
        ["downloadAll", "downloadZip", "copyOutput"].forEach(id => document.getElementById(id).disabled = true);
        if (output.mime.startsWith("image/")) document.getElementById("copyOutput").disabled = false;
    }

    function setMultipleOutputs(outputs) {
        state.saved = false;
        revokeOutputUrls();
        state.quickShareZip = null;
        const names = new Set();
        state.outputs = outputs.map(output => {
            const base = output.filename.replace(/\.[^.]+$/, "");
            const ext = output.filename.slice(base.length);
            let n = 1;
            while (names.has(output.filename.toLowerCase())) output.filename = base + "_" + n++ + ext;
            names.add(output.filename.toLowerCase());
            output.url = URL.createObjectURL(output.blob);
            return output;
        });
        state.primaryOutput = state.outputs[0] || null;
        document.getElementById("resultHeader").hidden = false;
        if (state.primaryOutput) {
            document.getElementById("convertedPanel").hidden = false;
            const preview = document.getElementById("convertedPreview");
            preview.className = "preview-media";
            preview.replaceChildren();
            if (state.primaryOutput.mime === "application/pdf") {
                preview.textContent = "PDF · " + state.primaryOutput.filename;
            } else {
                const image = document.createElement("img");
                image.src = state.primaryOutput.url;
                image.alt = "First converted image";
                preview.appendChild(image);
            }
            document.getElementById("previewOutput").disabled = false;
            const info = document.getElementById("convertedInfo");
            info.textContent = state.outputs.length + (state.outputs.length === 1 ? " output · " : " outputs · ") + formatSize(state.outputs.reduce((sum, item) => sum + item.blob.size, 0));
        }
        const links = document.getElementById("individualOutputs");
        const total = outputs.reduce((sum,item) => sum + item.blob.size, 0);
        const savings = document.getElementById("sizeSavings");
        savings.hidden = !totalInput();
        savings.textContent = formatSize(totalInput()) + " → " + formatSize(total) + " · " + compareSize(totalInput(), total);
        savings.classList.toggle("warning", total > totalInput());
        for (const output of state.outputs) {
            const link = document.createElement("a");
            link.className = "btn secondary";
            link.href = output.url;
            link.download = output.filename;
            link.textContent = output.filename + " · " + formatSize(output.blob.size);
            links.append(link);
        }
        document.getElementById("downloadAll").disabled = state.outputs.length === 0;
        document.getElementById("downloadZip").disabled = state.outputs.length === 0;
        ["downloadOutput", "convertAgain", "sendQuickShare"].forEach(id => document.getElementById(id).disabled = state.outputs.length === 0);
    }

    function downloadBlob(blob, filename) {
        state.saved = true;
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
            URL.revokeObjectURL(url);
            link.remove();
        }, 1000);
    }

    async function convertNow() {
        if (document.getElementById("convertNow").disabled) return;
        const runId = state.runId;
        if (state.converting) return;
        state.converting = true;
        document.getElementById("cancelConversion").hidden = false;
        const button = document.getElementById("convertNow");
        document.getElementById("conversionProgress").removeAttribute("role");
        button.disabled = true;
        button.lastChild.textContent = "Processing...";
        resetResultPreview();
        try {
            let outputs;
            if (pdfTools[state.tool]) {
                outputs = await editPdfs(runId);
                if (!isCurrentRun(runId) || !outputs.length) return;
                if (outputs.length === 1) setPrimaryOutput(outputs[0]);
                else setMultipleOutputs(outputs);
                setRunProgress(runId, outputs.length === 1 ? "PDF ready." : outputs.length + " PDFs ready.");
                toast("Conversion successful.", "success");
            } else if (state.tool === "image") {
                const mime = document.getElementById("imageFormat").value;
                const inputs = [...state.files];
                const results = [];
                for (const [index,item] of inputs.entries()) {
                    setRunProgress(runId, "Converting image " + (index + 1) + " of " + inputs.length);
                    const blob = await convertOneImage(item);
                    if (!isCurrentRun(runId)) return;
                    if (blob.type !== mime) throw new Error("Choose a format supported by this browser.");
                    const name = inputs.length > 1 ? item.file.name : document.getElementById("outputFilename").value || item.file.name;
                    results.push({blob, filename:sanitizeName(name) + "." + extensionForMime(mime),
                        mime, width:item.width, height:item.height, url:null});
                    if (inputs.length > 1) await new Promise(resolve => setTimeout(resolve, 0));
                }
                if (!isCurrentRun(runId)) return;
                if (results.length > 1) setMultipleOutputs(results);
                else setPrimaryOutput(results[0]);
                setRunProgress(runId, "Conversion complete.");
                toast("Conversion Successful", "success");
            } else if (state.tool === "image-pdf") {
                setRunProgress(runId, "Creating PDF...");
                const blob = await createImagePdf(runId);
                if (!isCurrentRun(runId)) return;
                const filename = sanitizeName(document.getElementById("pdfFilename").value || "QuickConvert") + ".pdf";
                const output = { blob, filename, mime: "application/pdf", pages:state.files.length, width: 0, height: 0, url: null };
                setPrimaryOutput(output);
                setRunProgress(runId, "PDF complete · " + state.files.length + (state.files.length === 1 ? " page · " : " pages · ") + formatSize(blob.size));
                toast("Conversion Successful", "success");
            } else if (state.tool === "pdf-image") {
                outputs = await convertPdfToImages(runId);
                if (!isCurrentRun(runId)) return;
                setMultipleOutputs(outputs);
                setRunProgress(runId, "Rendered " + outputs.length + (outputs.length === 1 ? " page." : " pages."));
                toast("Conversion Successful", "success");
            } else if (state.tool === "compress") {
                setRunProgress(runId, "Compressing image...");
                const result = await compressOne(state.files[0], runId);
                if (!isCurrentRun(runId)) return;
                showCompressionResult(state.files[0], result);
            } else if (state.tool === "resize") {
                setRunProgress(runId, "Resizing image...");
                const {blob,width,height} = await resizeOne(state.files[0]);
                if (!isCurrentRun(runId)) return;
                const mime = blob.type || "image/png";
                const filename = sanitizeName(state.files[0].file.name) + "." + extensionForMime(mime);
                setPrimaryOutput({ blob, filename, mime, width, height, url: null });
                setRunProgress(runId, "Resize complete.");
                toast("Conversion Successful", "success");
            } else if (state.tool === "crop") {
                setRunProgress(runId, "Applying crop...");
                const blob = await cropOne();
                if (!isCurrentRun(runId)) return;
                const mime = document.getElementById("cropFormat").value;
                const filename = sanitizeName(state.files[0].file.name) + "." + extensionForMime(mime);
                setPrimaryOutput({ blob, filename, mime, width: 0, height: 0, url: null });
                setRunProgress(runId, "Crop complete.");
                toast("Conversion Successful", "success");
            } else if (state.tool === "rotate") {
                setRunProgress(runId, "Rotating image...");
                const blob = await rotateOne();
                if (!isCurrentRun(runId)) return;
                const mime = document.getElementById("rotateFormat").value;
                const filename = sanitizeName(state.files[0].file.name) + "." + extensionForMime(mime);
                setPrimaryOutput({ blob, filename, mime, width: 0, height: 0, url: null });
                setRunProgress(runId, "Rotation complete.");
                toast("Conversion Successful", "success");
            } else if (state.tool === "bulk") {
                outputs = await convertBulk(runId);
                if (!isCurrentRun(runId)) return;
                setMultipleOutputs(outputs);
                setRunProgress(runId, "Converted " + outputs.length + (outputs.length === 1 ? " file." : " files."));
                toast("Conversion Successful", "success");
            }
        } catch (error) {
            if (isCurrentRun(runId)) {
                toast(error.message || "Conversion failed.", "error");
            }
        } finally {
            if (isCurrentRun(runId)) {
                state.converting = false;
                document.getElementById("cancelConversion").hidden = true;
                button.disabled = !state.files.length && !state.pdfDoc;
                restoreConvertLabel();
            }
        }
    }

    function createQuickShareFiles(outputs) {
        return outputs.map(output => {
            if (!output || !(output.blob instanceof Blob) || output.blob.size <= 0) {
                throw new Error("A converted output is missing or invalid.");
            }

            let mime = String(output.mime || output.blob.type || "").toLowerCase();
            if (mime === "application/x-zip-compressed") mime = "application/zip";
            const extension = extensionForMime(mime);
            if (extension === "bin") {
                throw new Error("This converted file format cannot be sent.");
            }

            const originalName = String(output.filename || "QuickConvert").split(/[\\/]/).pop();
            const safeName = originalName
                .replace(/[<>:"|?*\x00-\x1F]/g, "_")
                .replace(/\s+/g, "_");
            const baseName = safeName.replace(/\.[^.]+$/, "") || "QuickConvert";
            return new File([output.blob], baseName + "." + extension, { type: mime });
        });
    }

    async function sendViaQuickShare() {
        if (state.uploading || !state.primaryOutput) return;
        const outputs = state.quickShareZip ? [state.quickShareZip] :
            state.outputs.length ? state.outputs.slice() : [state.primaryOutput];
        let files;
        try {
            files = createQuickShareFiles(outputs);
        } catch (error) {
            toast(error.message || "The converted output is not valid.", "error");
            return;
        }

        const totalSize = files.reduce((total, file) => total + file.size, 0);
        if (totalSize > transferLimitBytes) {
            toast("Select converted files totaling " + transferLimitMB + " MB or less.", "error");
            return;
        }
        const fileSummary = files.map(file => file.name).join(", ");
        if (!confirm("Send " + fileSummary + " (" + formatSize(totalSize) + ") for transfer?")) return;

        try {
            window.forwardFiles(files);
        } catch (error) {
            toast(error.message, "error");
        }
    }

    async function downloadZip() {
        if (!state.outputs.length) return;
        const runId = state.runId;
        const outputs = state.outputs.slice();
        try {
            await toolLibrary("JSZip");
            const zip = new JSZip();
            outputs.forEach(output => zip.file(output.filename, output.blob));
            const blob = await zip.generateAsync({ type: "blob" });
            if (!isCurrentRun(runId)) return;
            state.quickShareZip = {
                blob,
                filename: "QuickConvert.zip",
                mime: "application/zip"
            };
            downloadBlob(blob, "QuickConvert.zip");
            toast("ZIP downloaded.", "success");
        } catch (_) {
            toast("ZIP generation failed.", "error");
        }
    }

    async function copyOutputImage() {
        if (!state.primaryOutput || !navigator.clipboard || !window.ClipboardItem) return toast("Image clipboard is not supported.", "error");
        const runId = state.runId;
        const output = state.primaryOutput;
        try {
            await navigator.clipboard.write([new ClipboardItem({ [output.mime]: output.blob })]);
            if (!isCurrentRun(runId)) return;
            toast("Copied Successfully", "success");
        } catch (_) {
            toast("Could not copy the image.", "error");
        }
    }

    function bindEvents() {
        document.querySelectorAll(".tool-card").forEach(card => {
            card.setAttribute("aria-pressed", String(card.dataset.tool === state.tool));
            card.addEventListener("click", () => navigateTool(card.dataset.tool));
        });
        const dropzone = document.getElementById("dropzone");
        const fileInput = document.getElementById("fileInput");
        document.getElementById("browseFiles").addEventListener("click", () => fileInput.click());
        document.getElementById("addFiles").addEventListener("click", () => fileInput.click());
        async function selectFiles(list) {
            const files = Array.from(list || []);
            if (!files.length) return;
            const runId = beginInputChange();
            if (pdfTools[state.tool]) return addPdfs(files, runId);
            if (state.tool !== "pdf-image") return addImageFiles(files, runId);
            if (files.length !== 1) return toast("Choose one PDF.", "error");
            try {
                await loadPdf(files[0], runId);
            } catch (error) {
                if (isCurrentRun(runId)) pdfError(error, files);
            }
        }
        fileInput.addEventListener("change", event => {
            const files = Array.from(event.target.files || []);
            event.target.value = "";
            return selectFiles(files);
        });
        ["dragenter", "dragover"].forEach(name => dropzone.addEventListener(name, event => {
            event.preventDefault();
            dropzone.classList.add("active");
        }));
        ["dragleave", "drop"].forEach(name => dropzone.addEventListener(name, event => {
            event.preventDefault();
            dropzone.classList.remove("active");
        }));
        dropzone.addEventListener("drop", event => selectFiles(event.dataTransfer.files));
        document.addEventListener("paste", async event => {
            if (pdfTools[state.tool] || state.tool === "pdf-image") {
                const files = event.clipboardData?.files;
                if (!files?.length) return;
                event.preventDefault();
                return selectFiles(files);
            }
            const imageItems = Array.from(event.clipboardData?.items || []).filter(item => item.type.startsWith("image/"));
            if (!imageItems.length) return;
            const runId = beginInputChange();
            const files = imageItems.map((item, index) => item.getAsFile()).filter(Boolean).map((file, index) => new File([file], "Pasted_Image_" + (index + 1) + "." + extensionForMime(file.type), { type: file.type }));
            const added = await addImageFiles(files, runId);
            if (added && isCurrentRun(runId)) toast("Clipboard image added.");
        });
        document.getElementById("clearFiles").addEventListener("click", clearFiles);
        document.getElementById("convertNow").addEventListener("click", convertNow);
        document.getElementById("convertAgain").addEventListener("click", convertNow);
        document.getElementById("cancelConversion").onclick = () => {
            beginInputChange();
            updateConvertButton();
            document.getElementById("conversionProgress").textContent = "Conversion cancelled. You can try again.";
        };
        document.getElementById("resetConversion").onclick = () => {
            if (state.outputs.length && !state.saved && !confirm("Reset this tool and clear unsaved results?")) return;
            resetConverterState(true);
            updateConvertButton();
        };

        document.getElementById("imageQuality").addEventListener("input", event => document.getElementById("imageQualityValue").textContent = event.target.value + "%");
        document.getElementById("compressQuality").addEventListener("input", event => document.getElementById("compressQualityValue").textContent = event.target.value + "%");
        document.getElementById("compressPreset").addEventListener("change", event => {
            document.getElementById("compressQuality").value = event.target.value;
            document.getElementById("compressQualityValue").textContent = event.target.value + "%";
        });
        document.getElementById("bulkQuality").addEventListener("input", event => document.getElementById("bulkQualityValue").textContent = event.target.value + "%");
        document.getElementById("pdfPageMode").addEventListener("change", event => {
            document.getElementById("pageRangeLabel").hidden = event.target.value === "all";
        });
        document.getElementById("cropAspect").addEventListener("change", () => {
            if (state.cropper) state.cropper.setAspectRatio(Number(document.getElementById("cropAspect").value) || NaN);
        });
        document.getElementById("cropZoomIn").addEventListener("click", () => state.cropper && state.cropper.zoom(0.1));
        document.getElementById("cropZoomOut").addEventListener("click", () => state.cropper && state.cropper.zoom(-0.1));
        document.getElementById("cropReset").addEventListener("click", () => state.cropper && state.cropper.reset());
        document.getElementById("cropApply").addEventListener("click", () => toast("Crop applied. Choose Crop Image to create the result."));
        document.getElementById("rotateLeft").addEventListener("click", () => { state.rotating.angle -= 90; renderRotationPreview(); });
        document.getElementById("rotateRight").addEventListener("click", () => { state.rotating.angle += 90; renderRotationPreview(); });
        document.getElementById("rotate180").addEventListener("click", () => { state.rotating.angle += 180; renderRotationPreview(); });
        document.getElementById("flipH").addEventListener("click", () => { state.rotating.flipH = !state.rotating.flipH; renderRotationPreview(); });
        document.getElementById("flipV").addEventListener("click", () => { state.rotating.flipV = !state.rotating.flipV; renderRotationPreview(); });
        document.getElementById("rotateReset").addEventListener("click", () => { state.rotating = { angle: 0, flipH: false, flipV: false }; document.getElementById("rotateAngle").value = "0"; renderRotationPreview(); });
        document.getElementById("rotateAngle").addEventListener("input", event => { renderRotationPreview(); });

        for (const axis of ["Width", "Height"]) {
            document.getElementById("resize" + axis).addEventListener("input", () => {
                resizeAxis = axis.toLowerCase();
                syncDimensions();
            });
        }
        document.getElementById("maintainRatio").addEventListener("change", updateResizeControls);
        document.getElementById("resizeMode").addEventListener("change", updateResizeControls);
        document.getElementById("pdfCompression").addEventListener("change", event => {
            document.getElementById("pdfHint").textContent = compressionHints[event.target.value];
            if (state.primaryOutput || state.converting) {
                beginInputChange();
                updateConvertButton();
            }
            document.getElementById("conversionProgress").textContent = "";
        });
        function invalidateSettings() {
            if (state.primaryOutput || state.converting || state.outputs.length) {
                beginInputChange();
                updateConvertButton();
            }
        }
        document.getElementById("toolSettings").addEventListener("input", invalidateSettings);
        for (const id of ["imageFormat","bulkFormat"]) {
            document.getElementById(id).addEventListener("change", () => {
                syncImageSettings();
                invalidateSettings();
            });
        }
        document.getElementById("compressSettings").addEventListener("change", invalidateSettings);
        document.getElementById("downloadOutput").addEventListener("click", () => {
            if (state.primaryOutput) downloadBlob(state.primaryOutput.blob, state.primaryOutput.filename);
        });
        document.getElementById("previewOutput").addEventListener("click", () => {
            if (!state.primaryOutput) return;
            const url = URL.createObjectURL(state.primaryOutput.blob);
            window.open(url, "_blank", "noopener,noreferrer");
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        });
        document.getElementById("downloadAll").addEventListener("click", () => {
            state.outputs.forEach((output, index) => setTimeout(() => downloadBlob(output.blob, output.filename), index * 150));
        });
        document.getElementById("downloadZip").addEventListener("click", downloadZip);
        document.getElementById("copyOutput").addEventListener("click", copyOutputImage);
        document.getElementById("sendQuickShare").addEventListener("click", sendViaQuickShare);
    }

    window.addEventListener("beforeunload", () => {
        state.files.forEach(revokeFileUrl);
        revokeOutputUrls();
    });

    bindEvents();
    const allowedTools = new Set([...Object.keys(pdfTools), "image", "image-pdf", "pdf-image", "compress", "resize", "crop", "rotate", "bulk"]);
    const params = new URLSearchParams(window.location.search);
    const requestedTool = document.body.dataset.initialTool || params.get("tool") || "image";
    state.tool = "image";
    setTool(allowedTools.has(requestedTool) ? requestedTool : "image");

    const requestedFormat = document.body.dataset.initialFormat || params.get("format") || "";
    const formatControlId = state.tool === "pdf-image" ? "pdfOutputFormat" :
        state.tool === "bulk" ? "bulkFormat" : "imageFormat";
    const formatControl = document.getElementById(formatControlId);
    if (formatControl && Array.from(formatControl.options).some(option => option.value === requestedFormat)) {
        formatControl.value = requestedFormat;
    }

    const requestedTarget = document.body.dataset.initialTargetSize || params.get("target") || "";
    const targetControl = document.getElementById("targetSize");
    if (targetControl && Array.from(targetControl.options).some(option => option.value === requestedTarget)) {
        targetControl.value = requestedTarget;
    }
    function syncImageSettings() {
        for (const prefix of ["image","bulk"]) {
            const mime = document.getElementById(prefix+"Format").value;
            for (const [id,hide] of [[prefix+"Quality",mime==="image/png"],
                    [prefix==="image"?"jpegBackground":"bulkBackground",mime!=="image/jpeg"]]) {
                const input = document.getElementById(id);
                input.disabled = input.closest("label").hidden = hide;
            }
        }
    }
    syncImageSettings();
    const initialFormat = formatControl.value;
    const initialTarget = targetControl.value;
    const navigateTool = window.bindToolRoutes(state.tool, (mode, original) => {
        const files = state.files.map(item => item.file);
        const pdf = tool => !!pdfTools[tool] || tool === "pdf-image";
        const compatible = pdf(mode) === pdf(state.tool) &&
            (files.length <= 1 || ["pdf-merge","image","bulk","image-pdf"].includes(mode));
        if ((state.converting || (state.outputs.length && !state.saved) || (files.length && !compatible)) &&
            !confirm("Switch tools? Unsaved results and incompatible files will be cleared.")) return false;
        // Transfer ownership of decoded images before reset revokes their object URLs.
        const retained = compatible && !pdf(mode) ? state.files : null;
        if (retained) state.files = [];
        setTool(mode);
        if (original) {
            formatControl.value = initialFormat;
            syncImageSettings();
            targetControl.value = initialTarget;
        }
        if (retained && retained.length) {
            state.files = retained;
            displayImages();
        } else if (files.length && compatible) {
            const dt = new DataTransfer();
            for (const file of files) dt.items.add(file);
            const input = document.getElementById("fileInput");
            input.files = dt.files;
            input.dispatchEvent(new Event("change"));
        }
    });
})();
