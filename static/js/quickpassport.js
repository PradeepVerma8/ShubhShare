(() => {
    "use strict";

    const transferLimitMB = Number(document.currentScript.dataset.transferMb) || 10;
    const transferLimitBytes = transferLimitMB * 1024 * 1024;
    const $ = (id) => document.getElementById(id);
    const supportedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    const defaultEdits = {
        brightness: 0, contrast: 0, saturation: 0, exposure: 0, sharpness: 0,
        warmth: 0, highlights: 0, shadows: 0, zoom: 100, grayscale: false,
        rotation: 0, flipX: false
    };
    const compactLayout = matchMedia("(max-width: 960px)");
    const photoPreview = document.querySelector(".preview-grid");
    const previewHeading = document.querySelector(".preview-heading");
    const actionBar = document.querySelector(".portrait-actions");
    const primary = () => document.querySelector(".passport-tool-panel.active .primary-action");
    const download = () => document.getElementById(state.activeTab === "passport" ? "downloadPassportPdf" :
        state.activeTab === "print" ? "downloadPrintSheet" : "downloadPhoto");
    function syncActions() {
        const generate = primary();
        actionBar.hidden = !compactLayout.matches || (!state.image && !state.printPhoto);
        document.getElementById("mobilePreview").hidden = !state.image;
        const mobileGenerate = document.getElementById("mobileGenerate");
        mobileGenerate.disabled = !generate || generate.disabled;
        if (generate) mobileGenerate.setAttribute("aria-label", generate.textContent.trim());
        document.getElementById("mobileDownload").disabled = download().disabled;
        document.getElementById("mobileDownload").lastChild.textContent =
            ["passport","print"].includes(state.activeTab) ? "Download PDF" : "Download";
    }
    function placePreview() {
        if (compactLayout.matches) document.getElementById("mobilePhotoPreview").append(photoPreview);
        else previewHeading.after(photoPreview);
        const sizeOptions = document.querySelector(".portrait-options");
        if (sizeOptions) {
            sizeOptions.open = !compactLayout.matches;
        }
        syncActions();
    }

    const state = {
        activeTab: "passport",
        generation: 0,
        operationVersion: 0,
        editorPreviewVersion: 0,
        inputFile: null,
        image: null,
        sourceUrl: null,
        output: null,
        outputUrl: null,
        outputType: null,
        cropper: null,
        cropReady: false,
        cropScaleX: 1,
        maskCanvas: null,
        maskMode: "restore",
        maskPointer: false,
        visionWorker: null,
        maskEdited: false,
        printPhoto: null,
        printPreviewVersion: 0,
        printPreviewTimer: null,
        passportSheet: null,
        passportSheetRebuild: null,
        passportSheetTimer: null,
        passportPhotoTimer: null,
        passportWasGenerated: false,
        passportGenerating: false,
        passportSheetBuilding: false,
        cameraStream: null,
        facingMode: "user",
        uploadXhr: null,
        senderSessionController: null,
        uploadBusy: false,
        edits: { ...defaultEdits },
        photoMm: { width: 35, height: 45 },
        backgroundColor: "transparent",
        editHistory: [],
        editHistoryIndex: -1,
        editHistoryTimer: null
    };

    const ids = [
        "passportInput", "printPhotoInput", "passportDropzone", "browsePassport", "browsePrintPhoto",
        "openCamera", "capturePhoto", "switchCamera", "closeCamera", "cameraPanel", "cameraVideo",
        "cameraStatus", "fileDetails", "clearAll", "passportTabs", "cropImage", "passportSegment",
        "suggestCrop", "zoomCropIn", "zoomCropOut", "rotateCropLeft", "rotateCropRight", "flipCrop",
        "resetCrop", "createPassportPhoto", "passportUseMask", "lockPhotoAspect", "passportBackground",
        "passportQuantity", "passportCustomQuantity", "passportCustomQuantityField", "passportPaperPreset",
        "passportPaperOrientation", "passportCustomPaperWidth", "passportCustomPaperHeight",
        "passportSheetSpacing", "passportSheetMargin", "passportSheetBorders", "passportSheetCutLines",
        "passportSheetCenter", "passportSheetMaxFit", "passportSheetStatus",
        "passportTransparent", "photoSizePreset", "photoUnit", "photoWidth", "photoHeight", "photoDpi",
        "removeBackground", "keepSubject", "restoreBackground", "maskModeStatus", "createBackgroundPhoto",
        "backgroundColor", "backgroundHex", "edgeSmoothing", "edgeSmoothValue", "maskBrush",
        "maskBrushValue", "brightness", "contrast", "saturation", "exposure", "sharpness", "warmth",
        "highlights", "shadows", "editorZoom", "grayscale", "undoEdit", "redoEdit", "resetEdits",
        "createEditedPhoto", "editorRotateLeft", "editorRotateRight", "editorFlip", "resizeWidth",
        "resizeHeight", "resizeMode", "resizeKeepRatio", "resizeBackground", "resizeInfo",
        "createResizedPhoto", "targetBytes", "customTargetKb", "compressQuality", "compressQualityValue", "compressFormat",
        "allowCompressResize", "compressInfo", "createCompressedPhoto", "paperPreset", "paperOrientation", "paperWidth",
        "paperHeight", "printCopies", "photoSpacing", "pageMargin", "printMaxFit", "printBorders",
        "printCutLines", "printCenter", "printPhotoStatus", "createPrintSheet", "originalPreview",
        "originalPlaceholder", "originalMetrics", "afterPreview", "liveEditorPreview", "printSheetPreview", "resultPlaceholder",
        "resultStage", "outputMetrics", "compareWrap", "compareRange", "compareBefore", "compareAfter",
        "maskEditorWrap", "maskCanvas", "maskPhoto", "maskCursor", "manualMask", "maskAction", "printPreviewWrap", "printSheetCanvas", "passportSheetPlaceholder", "printLayoutInfo",
        "passportSheetPageControls", "passportSheetPrevious", "passportSheetNext", "passportSheetPageLabel",
        "passportSheetActions", "downloadPassportSingle", "downloadPassportJpg", "downloadPassportPng",
        "downloadPassportPdf", "downloadPassportZip", "printPassportSheet", "passportSendQuickShare",
        "generalExportActions", "outputPreviewTitle", "passportSheetPreviewTitle",
        "checkQuality", "qualityStatus", "qualityResults", "passportProgress", "passportError",
        "outputFilename", "outputFormat", "downloadPhoto", "downloadPrintSheet", "downloadAllZip",
        "copyPhoto", "printDirect", "sendQuickShare", "useCurrentPhoto", "useCurrentPhotoForPassport", "passportToast"
    ];
    document.getElementById("mobilePreview").addEventListener("click", () => {
        const target = document.getElementById("mobilePhotoPreview");
        target.focus({preventScroll:true});
        target.scrollIntoView({block:"center"});
    });
    document.getElementById("mobileGenerate").addEventListener("click", () => primary()?.click());
    document.getElementById("mobileDownload").addEventListener("click", () => download().click());
    compactLayout.addEventListener("change", placePreview);
    placePreview();
    const observer = new MutationObserver(syncActions);
    observer.observe(document.querySelector(".passport-layout"), {subtree:true, attributes:true, attributeFilter:["disabled","hidden","class"]});

    const dom = Object.fromEntries(ids.map((id) => [id, $(id)]));

    function showError(message) {
        if (!state.image && state.activeTab !== "print") dom.passportDropzone.after(dom.passportError);
        else dom.passportProgress.after(dom.passportError);
        dom.passportError.textContent = message;
        dom.passportError.hidden = false;
        dom.passportError.scrollIntoView({block:"nearest"});
        dom.passportProgress.textContent = "";
    }

    function clearError() {
        dom.passportError.hidden = true;
        dom.passportError.textContent = "";
    }

    function setProgress(message) {
        clearError();
        dom.passportProgress.textContent = message || "";
    }

    function toast(message) {
        dom.passportToast.textContent = message;
        dom.passportToast.classList.add("show");
        window.setTimeout(() => dom.passportToast.classList.remove("show"), 2600);
    }

    function validImageFile(file) {
        return Boolean(file && (supportedTypes.has(String(file.type || "").toLowerCase()) ||
            /\.(jpe?g|png|webp)$/i.test(file.name || "")));
    }

    function safeBaseName(value) {
        const cleaned = String(value || "QuickPassport")
            .replace(/\.[^.]+$/, "")
            .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
            .trim()
            .replace(/[. ]+$/g, "")
            .slice(0, 100);
        return cleaned || "QuickPassport";
    }

    function extensionFor(mime) {
        if (mime === "image/png") return "png";
        if (mime === "image/webp") return "webp";
        if (mime === "application/pdf") return "pdf";
        return "jpg";
    }

    function humanBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }

    function closeImage(image) {
        if (image && typeof image.close === "function") image.close();
    }

    let cameraRequest = 0;
    window.addEventListener("pagehide", stopCamera);
    window.addEventListener("pagehide", releaseVision);
    const busyButtons = new Set();
    document.addEventListener("visibilitychange", () => { if (document.hidden) stopCamera(); });
    function stopCamera() {
        cameraRequest++;
        if (state.cameraStream) {
            state.cameraStream.getTracks().forEach((track) => track.stop());
            state.cameraStream = null;
        }
        dom.cameraVideo.srcObject = null;
        dom.cameraPanel.hidden = true;
        dom.capturePhoto.disabled = true;
        dom.switchCamera.disabled = true;
        dom.cameraStatus.textContent = "";
    }

    function clearCanvas(canvas) {
        if (!canvas) return;
        const context = canvas.getContext("2d");
        if (context) context.clearRect(0, 0, canvas.width, canvas.height);
        canvas.width = 0;
        canvas.height = 0;
    }

    function selectedPassportQuantity() {
        const value = dom.passportQuantity.value === "custom"
            ? Number(dom.passportCustomQuantity.value)
            : Number(dom.passportQuantity.value);
        return Number.isInteger(value) && value >= 1 && value <= 500 ? value : 1;
    }

    function clearPassportSheet() {
        if (state.passportSheetTimer) window.clearTimeout(state.passportSheetTimer);
        state.passportSheetTimer = null;
        state.passportSheetRebuild = null;
        state.passportSheet = null;
        state.passportSheetBuilding = false;
        dom.printPreviewWrap.hidden = state.activeTab !== "passport";
        clearCanvas(dom.printSheetCanvas);
        dom.printSheetCanvas.hidden = true;
        dom.passportSheetPlaceholder.hidden = state.activeTab !== "passport";
        dom.printLayoutInfo.textContent = "";
        dom.passportSheetPageLabel.textContent = "";
        dom.passportSheetStatus.textContent = "Sheet preview and exports are cleared. Generate a passport photo to apply the current settings.";
    }

    function revokeOutput() {
        if (state.outputUrl) URL.revokeObjectURL(state.outputUrl);
        state.outputUrl = null;
    }

    function updateButtons() {
        const hasImage = Boolean(state.image && state.inputFile);
        const hasOutput = Boolean(state.output && state.output.blob && state.output.blob.size > 0);
        const hasPassportSheet = Boolean(state.passportSheet && state.passportSheet.pdf &&
            state.passportSheet.pdf.size > 0);
        const available = !state.uploadBusy;
        [
            "suggestCrop", "passportSegment", "createEditedPhoto",
            "createResizedPhoto", "createCompressedPhoto", "checkQuality"
        ].forEach((id) => { dom[id].disabled = !hasImage || !available; });
        dom.createPassportPhoto.disabled = !hasImage || !state.cropReady || !available || state.passportGenerating ||
            state.passportSheetBuilding || Boolean(state.passportSheetTimer);
        dom.createPrintSheet.disabled = !state.printPhoto || state.activeTab !== "print" || !available;
        [
            "zoomCropIn", "zoomCropOut", "rotateCropLeft", "rotateCropRight",
            "flipCrop", "resetCrop"
        ].forEach((id) => { dom[id].disabled = !state.cropReady || !available; });
        dom.removeBackground.disabled = !hasImage || !available;
        dom.manualMask.disabled = !hasImage || !available;
        ["keepSubject", "restoreBackground", "createBackgroundPhoto"].forEach((id) => {
            dom[id].disabled = !hasImage || !state.maskCanvas || !available;
        });
        dom.clearAll.disabled = !hasImage && !state.output && !state.printPhoto &&
            !state.cameraStream && !state.visionWorker;
        dom.createBackgroundPhoto.disabled ||= !state.maskEdited;
        dom.useCurrentPhoto.disabled = !hasImage || state.activeTab === "print" || !available;
        dom.useCurrentPhotoForPassport.disabled = !hasImage || state.activeTab === "passport" || !available;
        dom.downloadPhoto.disabled = !hasOutput || state.output.type === "application/pdf" || !available;
        dom.downloadPrintSheet.disabled = !hasOutput || state.output.type !== "application/pdf" || !available;
        dom.downloadAllZip.disabled = !hasOutput || !available;
        dom.copyPhoto.disabled = !hasOutput || !state.output.type.startsWith("image/") || !available;
        dom.printDirect.disabled = !hasOutput || !available;
        dom.sendQuickShare.disabled = !hasOutput || !available;
        dom.generalExportActions.hidden = state.activeTab === "passport";
        dom.passportSheetActions.hidden = state.activeTab !== "passport" || !hasPassportSheet;
        dom.downloadPassportSingle.disabled = state.activeTab !== "passport" || !hasOutput ||
            !state.output.type.startsWith("image/") || !available;
        dom.downloadPassportJpg.disabled = !hasPassportSheet || !available;
        dom.downloadPassportPng.disabled = !hasPassportSheet || !available;
        dom.downloadPassportPdf.disabled = !hasPassportSheet || !available;
        dom.downloadPassportZip.disabled = !hasPassportSheet || !available;
        dom.printPassportSheet.disabled = !hasPassportSheet || !available;
        dom.passportSendQuickShare.disabled = !hasPassportSheet || !available;
        dom.passportSheetPrevious.disabled = !hasPassportSheet || state.passportSheet.pageIndex <= 0 || !available;
        dom.passportSheetNext.disabled = !hasPassportSheet ||
            state.passportSheet.pageIndex >= state.passportSheet.layout.pages - 1 || !available;
        dom.passportSheetPageControls.hidden = state.activeTab !== "passport" ||
            !hasPassportSheet || state.passportSheet.layout.pages < 2;
        busyButtons.forEach(button => { button.disabled = true; });
        if (state.passportSheet) {
            const pageCount = state.passportSheet.layout.pages;
            const copies = Math.min(state.passportSheet.layout.perPage,
                state.passportSheet.layout.quantity - state.passportSheet.pageIndex * state.passportSheet.layout.perPage);
            dom.passportSheetPageLabel.textContent = `Sheet ${state.passportSheet.pageIndex + 1} of ${pageCount} · ${copies} photos`;
            dom.downloadPassportJpg.lastChild.textContent = pageCount > 1
                ? `Download JPG Sheets (${pageCount}-file ZIP)` : `Download ${state.passportSheet.layout.quantity} Photos as JPG`;
            dom.downloadPassportPng.lastChild.textContent = pageCount > 1
                ? `Download PNG Sheets (${pageCount}-file ZIP)` : `Download ${state.passportSheet.layout.quantity} Photos as PNG`;
        } else {
            dom.downloadPassportJpg.lastChild.textContent = `Download ${selectedPassportQuantity()} Photos as JPG`;
            dom.downloadPassportPng.lastChild.textContent = `Download ${selectedPassportQuantity()} Photos as PNG`;
        }
        dom.passportCustomQuantity.disabled = dom.passportQuantity.value !== "custom";
        dom.passportCustomQuantityField.hidden = dom.passportQuantity.value !== "custom";
        const paperIsCustom = dom.passportPaperPreset.value === "custom";
        dom.passportCustomPaperWidth.disabled = !paperIsCustom;
        dom.passportCustomPaperHeight.disabled = !paperIsCustom;
        dom.outputPreviewTitle.textContent = state.activeTab === "passport" ? "Single Passport Photo" : "Generated output";
        dom.passportSheetPreviewTitle.textContent = state.activeTab === "passport" ? "Passport Photo Sheet" : "Print sheet layout";
        const quantity = selectedPassportQuantity();
        dom.createPassportPhoto.lastChild.textContent = `Generate ${quantity} Passport Photo${quantity === 1 ? "" : "s"}`;
        dom.openCamera.disabled = Boolean(state.cameraStream) || !navigator.mediaDevices ||
            typeof navigator.mediaDevices.getUserMedia !== "function";
        dom.undoEdit.disabled = state.editHistoryIndex <= 0 || !hasImage;
        dom.redoEdit.disabled = state.editHistoryIndex < 0 || state.editHistoryIndex >= state.editHistory.length - 1 || !hasImage;
        dom.resetEdits.disabled = !hasImage || !available;
        dom.editorRotateLeft.disabled = !hasImage || !available;
        dom.editorRotateRight.disabled = !hasImage || !available;
        dom.editorFlip.disabled = !hasImage || !available;
        dom.capturePhoto.disabled = !state.cameraStream;
        dom.switchCamera.disabled = !state.cameraStream;
        dom.downloadAllZip.lastChild.textContent = hasOutput ? "Download output as ZIP" : "Download All as ZIP";
    }

    function clearOutput() {
        revokeOutput();
        state.output = null;
        state.saved = false;
        state.outputType = null;
        clearPassportSheet();
        dom.afterPreview.hidden = true;
        dom.afterPreview.removeAttribute("src");
        dom.liveEditorPreview.hidden = true;
        clearCanvas(dom.liveEditorPreview);
        dom.printSheetPreview.hidden = true;
        clearCanvas(dom.printSheetPreview);
        dom.resultPlaceholder.hidden = false;
        dom.resultPlaceholder.textContent = "Create an output to preview it";
        dom.outputMetrics.textContent = "No output yet";
        dom.compareWrap.hidden = true;
        dom.compareBefore.removeAttribute("src");
        dom.compareAfter.removeAttribute("src");
        dom.printPreviewWrap.hidden = state.activeTab !== "passport";
        clearCanvas(dom.printSheetCanvas);
        dom.printSheetCanvas.hidden = true;
        dom.passportSheetPlaceholder.hidden = state.activeTab !== "passport";
        dom.printLayoutInfo.textContent = "";
        dom.resizeInfo.textContent = "Original and output dimensions will be shown after processing.";
        dom.compressInfo.textContent = "The closest achievable size and any limitation will be reported.";
        updateButtons();
    }

    function clearWorkspace({ preservePrintPhoto = true, clearPrintPhoto = false, resetSettings = false } = {}) {
        state.generation += 1;
        state.operationVersion += 1;
        state.editorPreviewVersion += 1;
        state.printPreviewVersion += 1;
        if (state.printPreviewTimer) window.clearTimeout(state.printPreviewTimer);
        state.printPreviewTimer = null;
        if (state.passportSheetTimer) window.clearTimeout(state.passportSheetTimer);
        if (state.passportPhotoTimer) window.clearTimeout(state.passportPhotoTimer);
        state.passportSheetTimer = null;
        state.passportPhotoTimer = null;
        state.passportWasGenerated = false;
        state.passportGenerating = false;
        state.passportSheetBuilding = false;
        if (state.senderSessionController) {
            state.senderSessionController.abort();
            state.senderSessionController = null;
        }
        if (state.uploadXhr) {
            state.uploadXhr.abort();
            state.uploadXhr = null;
        }
        state.uploadBusy = false;
        stopCamera();
        if (state.cropper) {
            state.cropper.destroy();
            state.cropper = null;
            state.cropReady = false;
        }
        state.cropScaleX = 1;
        if (state.maskCanvas) clearCanvas(state.maskCanvas);
        if (pendingVision) releaseVision();
        state.maskCanvas = null;
        state.maskPointer = state.maskEdited = false;
        dom.maskPhoto.removeAttribute("src");
        state.lastMaskPoint = null;
        dom.maskEditorWrap.hidden = true;
        dom.maskModeStatus.textContent = "Run background removal to enable manual mask correction.";
        if (state.sourceUrl) URL.revokeObjectURL(state.sourceUrl);
        state.sourceUrl = null;
        closeImage(state.image);
        state.image = null;
        state.inputFile = null;
        dom.passportInput.value = "";
        dom.printPhotoInput.value = "";
        dom.cropImage.removeAttribute("src");
        dom.cropImage.hidden = true;
        dom.originalPreview.removeAttribute("src");
        dom.originalPreview.hidden = true;
        dom.originalPlaceholder.hidden = false;
        dom.originalMetrics.textContent = "No image loaded";
        dom.fileDetails.textContent = "No photo selected";
        if (dom.liveEditorPreview) {
            dom.liveEditorPreview.hidden = true;
            clearCanvas(dom.liveEditorPreview);
        }
        clearOutput();
        if (clearPrintPhoto || !preservePrintPhoto) {
            state.printPhoto = null;
            dom.printPhotoStatus.textContent = "Choose a photo here, or use “Use Current Photo” in another tab first.";
        } else if (state.printPhoto) {
            dom.printPhotoStatus.textContent = `${state.printPhoto.name} · ${humanBytes(state.printPhoto.blob.size)} ready for print sheet`;
        }
        dom.qualityStatus.textContent = "Resolution, brightness, sharpness, background uniformity, and optional face position are measured locally. No government acceptance score is produced.";
        dom.qualityResults.replaceChildren();
        if (resetSettings) resetWorkspaceSettings();
        state.editHistory = [];
        state.editHistoryIndex = -1;
        if (state.editHistoryTimer) window.clearTimeout(state.editHistoryTimer);
        state.editHistoryTimer = null;
        setProgress("");
        clearError();
        updateButtons();
        return state.generation;
    }

    function setTool(tab) {
        if (!tab || tab === state.activeTab) return;
        clearWorkspace({ preservePrintPhoto: true });
        state.activeTab = tab;
        document.querySelectorAll(".passport-tab").forEach((button) => {
            const active = button.dataset.tab === tab;
            button.classList.toggle("active", active);
            button.setAttribute("aria-selected", String(active));
        });
        document.querySelectorAll(".passport-tool-panel").forEach((panel) => {
            const active = panel.dataset.panel === tab;
            panel.hidden = !active;
            panel.classList.toggle("active", active);
        });
        if (tab === "passport") {
            dom.printPreviewWrap.hidden = false;
            dom.printSheetCanvas.hidden = true;
            dom.passportSheetPlaceholder.hidden = false;
        } else if (tab === "print" && state.printPhoto) {
            renderPrintSheetPreview();
        } else {
            dom.printPreviewWrap.hidden = true;
        }
        updateButtons();
    }

    function resetWorkspaceSettings() {
        state.edits = { ...defaultEdits };
        state.photoMm = { width: 35, height: 45 };
        state.backgroundColor = "transparent";
        state.maskMode = "restore";
        state.cropScaleX = 1;
        dom.photoSizePreset.value = "35x45";
        dom.photoUnit.value = "mm";
        dom.photoWidth.value = "35";
        dom.photoHeight.value = "45";
        dom.photoDpi.value = "300";
        dom.passportUseMask.checked = false;
        dom.lockPhotoAspect.checked = true;
        dom.passportBackground.value = "#FFFFFF";
        dom.passportTransparent.checked = false;
        dom.backgroundColor.value = "#ffffff";
        dom.backgroundHex.value = "TRANSPARENT";
        document.querySelectorAll(".color-preset").forEach((button) => {
            button.classList.toggle("active", button.dataset.bg === "transparent");
        });
        dom.edgeSmoothing.value = "2";
        dom.edgeSmoothValue.textContent = "2 px";
        dom.maskBrush.value = "24";
        dom.maskBrushValue.textContent = "24 px";
        setEditControls();
        dom.resizeWidth.value = "600";
        dom.resizeHeight.value = "800";
        dom.resizeMode.value = "fit";
        dom.resizeKeepRatio.checked = true;
        dom.resizeBackground.value = "#FFFFFF";
        dom.targetBytes.value = "102400";
        dom.customTargetKb.value = "100";
        dom.customTargetKb.disabled = true;
        dom.compressQuality.value = "85";
        dom.compressQualityValue.textContent = "85%";
        dom.compressFormat.value = "image/jpeg";
        dom.allowCompressResize.checked = false;
        dom.paperPreset.value = "4x6";
        dom.paperOrientation.value = "portrait";
        dom.paperWidth.value = "101.6";
        dom.paperHeight.value = "152.4";
        dom.paperWidth.disabled = true;
        dom.paperHeight.disabled = true;
        dom.printCopies.value = "8";
        dom.photoSpacing.value = "3";
        dom.pageMargin.value = "5";
        dom.printMaxFit.checked = false;
        dom.printBorders.checked = true;
        dom.printCutLines.checked = false;
        dom.printCenter.checked = true;
        dom.outputFilename.value = "QuickPassport";
        dom.outputFormat.value = "image/jpeg";
        dom.passportQuantity.value = "8";
        dom.passportCustomQuantity.value = "8";
        dom.passportPaperPreset.value = "4x6";
        dom.passportPaperOrientation.value = "landscape";
        dom.passportCustomPaperWidth.value = "152.4";
        dom.passportCustomPaperHeight.value = "101.6";
        dom.passportSheetSpacing.value = "2";
        dom.passportSheetMargin.value = "2";
        dom.passportSheetBorders.checked = true;
        dom.passportSheetCutLines.checked = false;
        dom.passportSheetCenter.checked = true;
        dom.passportSheetMaxFit.checked = false;
        dom.maskModeStatus.textContent = "Run background removal to enable manual mask correction.";
    }

    function updatePhotoMmFromInputs() {
        const unit = dom.photoUnit.value;
        const width = Number(dom.photoWidth.value);
        const height = Number(dom.photoHeight.value);
        const dpi = Number(dom.photoDpi.value);
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || dpi <= 0) return;
        const factor = unit === "mm" ? 1 : unit === "cm" ? 10 : unit === "in" ? 25.4 : 25.4 / dpi;
        state.photoMm = { width: width * factor, height: height * factor };
    }

    function showPhotoMmInCurrentUnit() {
        const unit = dom.photoUnit.value;
        const dpi = Number(dom.photoDpi.value) || 300;
        const factor = unit === "mm" ? 1 : unit === "cm" ? 10 : unit === "in" ? 25.4 : 25.4 / dpi;
        dom.photoWidth.value = String(Number((state.photoMm.width / factor).toFixed(2)));
        dom.photoHeight.value = String(Number((state.photoMm.height / factor).toFixed(2)));
    }

    function updateCropAspect() {
        if (state.cropper) state.cropper.setAspectRatio(currentCropAspect());
        updateButtons();
    }

    function updateEditorTransform(direction) {
        state.edits.rotation = (state.edits.rotation + direction + 360) % 360;
        commitEditHistory();
        safelyRenderEditorPreview();
    }

    function setEditSnapshot(snapshot) {
        state.edits = JSON.parse(snapshot);
        setEditControls();
        safelyRenderEditorPreview();
        updateButtons();
    }

    function undoEdit() {
        if (state.editHistoryIndex <= 0) return;
        state.editHistoryIndex -= 1;
        setEditSnapshot(state.editHistory[state.editHistoryIndex]);
    }

    function redoEdit() {
        if (state.editHistoryIndex >= state.editHistory.length - 1) return;
        state.editHistoryIndex += 1;
        setEditSnapshot(state.editHistory[state.editHistoryIndex]);
    }

    function resetEdits() {
        state.edits = { ...defaultEdits };
        setEditControls();
        commitEditHistory();
        safelyRenderEditorPreview();
    }

    function invalidateCurrentOutput() {
        state.operationVersion += 1;
        if (state.senderSessionController) state.senderSessionController.abort();
        if (state.uploadXhr) state.uploadXhr.abort();
        setProgress("");
        clearOutput();
    }

    function schedulePassportPhotoRegeneration() {
        if (!state.passportWasGenerated || !state.image || state.activeTab !== "passport") return;
        if (state.passportPhotoTimer) window.clearTimeout(state.passportPhotoTimer);
        const generation = state.generation;
        state.passportPhotoTimer = window.setTimeout(() => {
            state.passportPhotoTimer = null;
            if (generation !== state.generation || state.activeTab !== "passport" || !state.image) return;
            void withBusy(dom.createPassportPhoto, createPassportPhoto)();
        }, 350);
        setProgress("Updating passport photo and sheet...");
    }

    function schedulePassportSheetRebuild() {
        const previous = state.passportSheetRebuild || state.passportSheet ||
            (state.output && state.output.type.startsWith("image/")
                ? { photoBlob: state.output.blob, photoSize: getPassportSize() }
                : null);
        if (!previous || !state.passportWasGenerated || state.activeTab !== "passport") return;
        const rebuild = { photoBlob: previous.photoBlob, photoSize: previous.photoSize };
        if (state.passportSheetTimer) window.clearTimeout(state.passportSheetTimer);
        state.operationVersion += 1;
        if (state.senderSessionController) state.senderSessionController.abort();
        if (state.uploadXhr) state.uploadXhr.abort();
        state.passportSheet = null;
        state.passportSheetRebuild = rebuild;
        state.passportSheetBuilding = true;
        dom.printPreviewWrap.hidden = false;
        dom.printSheetCanvas.hidden = true;
        dom.passportSheetPlaceholder.hidden = false;
        dom.passportSheetPlaceholder.textContent = "Updating the sheet layout for the current settings...";
        clearCanvas(dom.printSheetCanvas);
        dom.printLayoutInfo.textContent = "";
        dom.passportSheetStatus.textContent = "Updating the sheet layout for the current settings...";
        setProgress("Updating passport photo sheet...");
        const generation = state.generation;
        const scheduledVersion = state.operationVersion;
        state.passportSheetTimer = window.setTimeout(async () => {
            state.passportSheetTimer = null;
            const pending = state.passportSheetRebuild;
            state.passportSheetRebuild = null;
            if (!pending || generation !== state.generation || scheduledVersion !== state.operationVersion ||
                state.activeTab !== "passport") {
                if (generation === state.generation && scheduledVersion === state.operationVersion) {
                    state.passportSheetBuilding = false;
                    updateButtons();
                }
                return;
            }
            const operation = startOperation("Updating passport photo sheet...");
            try {
                await buildPassportSheet(pending.photoBlob, pending.photoSize, operation);
                operation.finish();
            } catch (error) {
                if (operation.isCurrent()) {
                    const message = error.message || "Unable to update the passport photo sheet.";
                    dom.passportSheetStatus.textContent = message;
                    showError(message);
                }
            } finally {
                if (generation === state.generation && scheduledVersion === state.operationVersion) {
                    state.passportSheetBuilding = false;
                    updateButtons();
                }
            }
        }, 250);
        updateButtons();
    }

    function handlePassportPhotoSettingChange() {
        if ((state.activeTab === "passport" && dom.passportTransparent.checked) ||
            (state.activeTab === "background" && state.backgroundColor === "transparent")) {
            dom.outputFormat.value = "image/png";
        }
        const regenerate = state.passportWasGenerated;
        invalidateCurrentOutput();
        if (regenerate) schedulePassportPhotoRegeneration();
    }

    function selectCurrentPhotoForPrint() {
        if (!state.inputFile || !state.image) return;
        if (state.output && state.output.type.startsWith("image/")) {
            state.printPhoto = { blob: state.output.blob, name: state.output.name, type: state.output.type };
        } else {
            state.printPhoto = {
                blob: state.inputFile,
                name: state.inputFile.name,
                type: state.inputFile.type || "image/jpeg"
            };
        }
        setTool("print");
        navigateTool("print", true);
        dom.printPhotoStatus.textContent = `${state.printPhoto.name} · ${humanBytes(state.printPhoto.blob.size)} ready for print sheet`;
        renderPrintSheetPreview();
    }

    async function selectCurrentPhotoForPassport() {
        const output = state.output && state.output.type.startsWith("image/") ? state.output : null;
        const blob = output ? output.blob : state.inputFile;
        if (!blob || !validImageFile(blob)) {
            throw new Error("Create or select a JPG, PNG, or WebP image before using it in Passport Photo Maker.");
        }
        const mime = String(output ? output.type : blob.type || "image/jpeg").toLowerCase();
        const sourceName = output ? output.name : blob.name;
        const file = new File([blob], `${safeBaseName(sourceName)}.${extensionFor(mime)}`, { type: mime });
        setTool("passport");
        navigateTool("passport", true);
        await selectImage(file);
    }

    async function openCamera() {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
            throw new Error("Camera access is not available in this browser or page context.");
        }
        const generation = state.generation;
        const request = ++cameraRequest;
        dom.cameraPanel.hidden = false;
        dom.cameraStatus.textContent = "Requesting camera permission...";
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: false,
                video: { facingMode: state.facingMode, width: { ideal: 1920 }, height: { ideal: 1080 } }
            });
            if (request !== cameraRequest || generation !== state.generation) {
                stream.getTracks().forEach((track) => track.stop());
                return;
            }
            state.cameraStream = stream;
            dom.cameraVideo.srcObject = stream;
            const track = stream.getVideoTracks()[0];
            track?.addEventListener("ended", () => {
                if (request === cameraRequest) { stopCamera(); updateButtons(); }
            }, {once:true});
            await dom.cameraVideo.play();
            if (request !== cameraRequest) return;
            if (track?.readyState !== "live" || !dom.cameraVideo.videoWidth) throw new Error();
            dom.cameraStatus.textContent = "Camera ready. Captured photos are processed locally.";
            updateButtons();
        } catch (error) {
            if (request !== cameraRequest) return;
            stopCamera();
            throw new Error(error.name === "NotAllowedError" ?
                "Camera permission denied. Allow access or choose a photo." :
                "Camera unavailable. Choose a photo instead.");
        }
    }

    async function captureCameraPhoto() {
        if (!state.cameraStream || !dom.cameraVideo.videoWidth) throw new Error("Wait for the camera preview before capturing.");
        const generation = state.generation;
        const canvas = document.createElement("canvas");
        canvas.width = dom.cameraVideo.videoWidth;
        canvas.height = dom.cameraVideo.videoHeight;
        canvas.getContext("2d").drawImage(dom.cameraVideo, 0, 0);
        let blob;
        try {
            blob = await canvasBlob(canvas, "image/jpeg", 0.94);
        } finally {
            clearCanvas(canvas);
        }
        if (generation !== state.generation) return;
        const file = new File([blob], `QuickPassport-${Date.now()}.jpg`, { type: "image/jpeg" });
        await selectImage(file);
    }

    function downloadOutput() {
        if (!state.output || !state.output.blob || !state.output.blob.size) {
            throw new Error("Create a valid output before downloading.");
        }
        triggerDownload(state.output.blob, state.output.name);
    }

    function triggerDownload(blob, filename) {
        state.saved = true;
        if (!(blob instanceof Blob) || !blob.size) throw new Error("The generated download is empty.");
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function downloadAsZip() {
        if (!state.output || !state.output.blob || !state.output.blob.size) {
            throw new Error("Create a valid output before creating a ZIP.");
        }
        const output = state.output;
        const generation = state.generation;
        await toolLibrary("JSZip");
        if (typeof window.JSZip !== "function") throw new Error("ZIP export is unavailable. Reload the page and retry.");
        const zip = new window.JSZip();
        zip.file(output.name, output.blob);
        const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
        if (generation !== state.generation || state.output !== output) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${safeBaseName(output.name)}.zip`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function downloadPassportSingle() {
        if (!state.output || !state.output.type.startsWith("image/")) {
            throw new Error("Generate a passport photo before downloading the single image.");
        }
        triggerDownload(state.output.blob, state.output.name);
    }

    async function downloadPassportImageSheets(mime) {
        const sheet = state.passportSheet;
        if (!sheet) throw new Error("Generate the passport photo sheet before downloading it.");
        const generation = state.generation;
        const operationVersion = state.operationVersion;
        const extension = extensionFor(mime);
        const title = `${sheet.nameBase}-sheet`;
        const firstPage = mime === "image/png" ? sheet.png : sheet.jpg;
        if (sheet.layout.pages === 1) {
            triggerDownload(firstPage, `${title}.${extension}`);
            return;
        }
        await toolLibrary("JSZip");
        if (typeof window.JSZip !== "function") throw new Error("ZIP export is unavailable. Reload the page and retry.");
        const image = await decodeFile(sheet.photoBlob);
        const canvas = document.createElement("canvas");
        const zip = new window.JSZip();
        let totalBytes = 0;
        try {
            canvas.width = sheet.layout.sheetWidthPx;
            canvas.height = sheet.layout.sheetHeightPx;
            for (let page = 0; page < sheet.layout.pages; page += 1) {
                if (generation !== state.generation || operationVersion !== state.operationVersion ||
                    sheet !== state.passportSheet) return;
                drawPassportSheetPage(canvas.getContext("2d"), canvas.width, canvas.height,
                    sheet.layout, image, page);
                const raw = await canvasBlob(canvas, mime, mime === "image/jpeg" ? 0.96 : undefined);
                const blob = await addDpiMetadata(raw, sheet.layout.dpi);
                totalBytes += blob.size;
                if (totalBytes > 250 * 1024 * 1024) {
                    throw new Error("These raster sheets exceed the 250 MB browser export limit. Download the multi-page PDF instead.");
                }
                zip.file(`${title}-${String(page + 1).padStart(2, "0")}.${extension}`, blob);
            }
        } finally {
            closeImage(image);
            clearCanvas(canvas);
        }
        if (generation !== state.generation || operationVersion !== state.operationVersion ||
            sheet !== state.passportSheet) return;
        const archive = await zip.generateAsync({ type: "blob", compression: "STORE" });
        if (generation !== state.generation || operationVersion !== state.operationVersion ||
            sheet !== state.passportSheet) return;
        triggerDownload(archive, `${title}-sheets-${extension}.zip`);
    }

    async function downloadPassportIndividuals() {
        const sheet = state.passportSheet;
        if (!sheet) throw new Error("Generate the passport photo sheet before creating an individual-photo ZIP.");
        await toolLibrary("JSZip");
        if (typeof window.JSZip !== "function") throw new Error("ZIP export is unavailable. Reload the page and retry.");
        const totalBytes = sheet.photoBlob.size * sheet.layout.quantity;
        if (totalBytes > 250 * 1024 * 1024) {
            throw new Error("The individual-photo ZIP would exceed the 250 MB browser export limit.");
        }
        const generation = state.generation;
        const zip = new window.JSZip();
        const extension = extensionFor(sheet.photoBlob.type || "image/jpeg");
        for (let index = 0; index < sheet.layout.quantity; index += 1) {
            if (generation !== state.generation || sheet !== state.passportSheet) return;
            zip.file(`${sheet.nameBase}-${String(index + 1).padStart(2, "0")}.${extension}`, sheet.photoBlob);
        }
        const archive = await zip.generateAsync({ type: "blob", compression: "STORE" });
        if (generation !== state.generation || sheet !== state.passportSheet) return;
        triggerDownload(archive, `${sheet.nameBase}-individual-photos.zip`);
    }

    function printPassportSheet() {
        const sheet = state.passportSheet;
        if (!sheet || !sheet.pdf) throw new Error("Generate a print sheet before printing.");
        const url = URL.createObjectURL(sheet.pdf);
        const printWindow = window.open(url, "_blank");
        if (!printWindow) {
            URL.revokeObjectURL(url);
            throw new Error("The browser blocked the print window. Allow pop-ups and retry.");
        }
        printWindow.opener = null;
        printWindow.addEventListener("load", () => printWindow.print(), { once: true });
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    async function copyOutput() {
        if (!state.output || !state.output.type.startsWith("image/")) {
            throw new Error("Create an image output before copying it.");
        }
        if (!navigator.clipboard || typeof ClipboardItem === "undefined" || typeof navigator.clipboard.write !== "function") {
            throw new Error("Image clipboard access is not supported here. Use Download photo instead.");
        }
        await navigator.clipboard.write([new ClipboardItem({ [state.output.type]: state.output.blob })]);
        toast("Image copied to clipboard.");
    }

    function printOutput() {
        if (!state.output || !state.outputUrl) throw new Error("Create an output before printing.");
        const printWindow = window.open(state.outputUrl, "_blank");
        if (!printWindow) throw new Error("The browser blocked the print window. Allow pop-ups and retry.");
        printWindow.opener = null;
        printWindow.addEventListener("load", () => printWindow.print(), { once: true });
    }

    async function sendViaQuickShare() {
        if (state.uploadBusy) return;
        const output = state.activeTab === "passport" && state.passportSheet
            ? {
                blob: state.passportSheet.pdf,
                type: "application/pdf",
                name: `${state.passportSheet.nameBase}-sheet.pdf`
            }
            : state.output;
        if (!output || !(output.blob instanceof Blob) || output.blob.size <= 0) {
            throw new Error("No valid generated output is available to send.");
        }
        const mime = String(output.type || output.blob.type || "").toLowerCase();
        const supported = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf", "application/zip"]);
        if (!supported.has(mime)) throw new Error("This file format cannot be sent.");
        if (typeof File !== "function") throw new Error("This browser cannot create a named file for transfer.");
        const name = `${safeBaseName(output.name)}.${extensionFor(mime)}`;
        const file = new File([output.blob], name, { type: mime });
        if (file.size > transferLimitBytes) {
            throw new Error("The generated file exceeds the " + transferLimitMB + " MB transfer limit.");
        }
        window.forwardFiles([file]);
    }

    function updateOutputName() {
            if (!state.output && !state.passportSheet) return;
            if (state.passportSheet) state.passportSheet.nameBase = safeBaseName(dom.outputFilename.value || "QuickPassport");
            if (!state.output) return;
            state.output.name = outputName(state.output.type, state.inputFile && state.inputFile.name);
            dom.outputMetrics.textContent = dom.outputMetrics.textContent.replace(/ · [^·]+$/, ` · ${state.output.name}`);
        }

        function refreshPrintPreview() {
            if (state.output && state.output.kind === "print") invalidateCurrentOutput();
            state.printPreviewVersion += 1;
            if (state.printPreviewTimer) window.clearTimeout(state.printPreviewTimer);
            if (state.activeTab !== "print" || !state.printPhoto) return;
            state.printPreviewTimer = window.setTimeout(() => {
                state.printPreviewTimer = null;
                renderPrintSheetPreview();
            }, 120);
        }

        function clearAll() {
            clearWorkspace({ preservePrintPhoto: false, clearPrintPhoto: true, resetSettings: true });
            releaseVision();
            updateButtons();
            toast("Photo workspace cleared.");
        }

        function togglePassportTheme() {
            const current = document.documentElement.getAttribute("data-theme") || "dark";
            if (typeof window.setQuickShareTheme === "function") {
                window.setQuickShareTheme(current === "dark" ? "light" : "dark");
            }
        }
        window.togglePassportTheme = togglePassportTheme;

        let navigateTool;
        function initialize() {
            const allowedTabs = new Set(["passport", "background", "editor", "resizer", "compressor", "print"]);
            const initialTab = document.body.dataset.initialTab;
            if (allowedTabs.has(initialTab)) setTool(initialTab);
            if (document.body.dataset.passportQuantity === "8") dom.passportQuantity.value = "8";

            navigateTool = window.bindToolRoutes(state.activeTab, tab => {
                if (state.output && !state.saved && !confirm("Switch tools and clear the unsaved output?")) return false;
                const file = state.inputFile;
                setTool(tab);
                if (file && (tab !== "print" || !state.printPhoto)) selectImage(file);
            });
            document.querySelectorAll(".passport-tab").forEach((button) => {
                button.setAttribute("role", "tab");
                button.setAttribute("aria-selected", String(button.dataset.tab === state.activeTab));
                button.addEventListener("click", () => navigateTool(button.dataset.tab));
            });

            dom.browsePassport.addEventListener("click", () => dom.passportInput.click());
            dom.browsePrintPhoto.addEventListener("click", () => dom.printPhotoInput.click());
            dom.passportInput.addEventListener("change", (event) => {
                const file = event.target.files && event.target.files[0];
                if (file) selectImage(file);
            });
            dom.printPhotoInput.addEventListener("change", (event) => {
                const file = event.target.files && event.target.files[0];
                if (file) selectImage(file);
            });
            dom.passportDropzone.addEventListener("dragover", (event) => {
                event.preventDefault();
                dom.passportDropzone.classList.add("drag-active");
            });
            dom.passportDropzone.addEventListener("dragleave", () => dom.passportDropzone.classList.remove("drag-active"));
            dom.passportDropzone.addEventListener("drop", dropImage);
            dom.openCamera.addEventListener("click", withBusy(dom.openCamera, openCamera));
            dom.closeCamera.addEventListener("click", () => {
                stopCamera();
                updateButtons();
            });
            dom.switchCamera.addEventListener("click", withBusy(dom.switchCamera, async () => {
                state.facingMode = state.facingMode === "user" ? "environment" : "user";
                stopCamera();
                await openCamera();
            }));
            dom.capturePhoto.addEventListener("click", withBusy(dom.capturePhoto, captureCameraPhoto));
            dom.clearAll.addEventListener("click", clearAll);

            dom.passportSegment.addEventListener("click", withBusy(dom.passportSegment, segmentCurrentPhoto));
            dom.removeBackground.addEventListener("click", withBusy(dom.removeBackground, segmentCurrentPhoto));
            dom.createPassportPhoto.addEventListener("click", withBusy(dom.createPassportPhoto, createPassportPhoto));
            dom.createBackgroundPhoto.addEventListener("click", withBusy(dom.createBackgroundPhoto, async () => {
                await renderBackgroundOutput();
                toast("Background result is ready.");
            }));
            dom.suggestCrop.addEventListener("click", withBusy(dom.suggestCrop, suggestFaceCrop));
            dom.zoomCropIn.addEventListener("click", () => {
                if (!state.cropper) return;
                state.cropper.zoom(0.1);
                schedulePassportPhotoRegeneration();
            });
            dom.zoomCropOut.addEventListener("click", () => {
                if (!state.cropper) return;
                state.cropper.zoom(-0.1);
                schedulePassportPhotoRegeneration();
            });
            dom.rotateCropLeft.addEventListener("click", () => {
                if (!state.cropper) return;
                state.cropper.rotate(-90);
                schedulePassportPhotoRegeneration();
            });
            dom.rotateCropRight.addEventListener("click", () => {
                if (!state.cropper) return;
                state.cropper.rotate(90);
                schedulePassportPhotoRegeneration();
            });
            dom.flipCrop.addEventListener("click", () => {
                if (!state.cropper) return;
                state.cropScaleX *= -1;
                state.cropper.scaleX(state.cropScaleX);
                schedulePassportPhotoRegeneration();
            });
            dom.resetCrop.addEventListener("click", () => {
                if (!state.cropper) return;
                state.cropScaleX = 1;
                state.cropper.reset();
                state.cropper.setAspectRatio(currentCropAspect());
                schedulePassportPhotoRegeneration();
            });
            dom.lockPhotoAspect.addEventListener("change", updateCropAspect);
            dom.photoSizePreset.addEventListener("change", () => {
                const presets = {
                    "35x45": [35, 45], "35x35": [35, 35], "40x50": [40, 50],
                    "50x50": [50, 50], "51x51": [51, 51], "50.8x50.8": [50.8, 50.8]
                };
                const preset = presets[dom.photoSizePreset.value];
                if (preset) state.photoMm = { width: preset[0], height: preset[1] };
                else updatePhotoMmFromInputs();
                showPhotoMmInCurrentUnit();
                updateCropAspect();
                handlePassportPhotoSettingChange();
                refreshPrintPreview();
            });
            dom.photoUnit.addEventListener("change", () => {
                showPhotoMmInCurrentUnit();
                dom.photoSizePreset.value = "custom";
                updateCropAspect();
                handlePassportPhotoSettingChange();
                refreshPrintPreview();
            });
            ["photoWidth", "photoHeight"].forEach((id) => {
                dom[id].addEventListener("input", () => {
                    updatePhotoMmFromInputs();
                    dom.photoSizePreset.value = "custom";
                    updateCropAspect();
                    handlePassportPhotoSettingChange();
                    refreshPrintPreview();
                });
            });
            dom.photoDpi.addEventListener("change", () => {
                if (dom.photoUnit.value === "px") {
                    updatePhotoMmFromInputs();
                    showPhotoMmInCurrentUnit();
                }
                handlePassportPhotoSettingChange();
                refreshPrintPreview();
            });
            [dom.passportUseMask, dom.passportTransparent].forEach((control) => {
                control.addEventListener("change", handlePassportPhotoSettingChange);
            });
            dom.passportBackground.addEventListener("input", handlePassportPhotoSettingChange);
            dom.edgeSmoothing.addEventListener("input", () => {
                dom.edgeSmoothValue.textContent = `${dom.edgeSmoothing.value} px`;
                handlePassportPhotoSettingChange();
                if (state.activeTab === "background" && state.maskCanvas) {
                    safelyRenderBackgroundOutput();
                }
            });
            dom.maskBrush.addEventListener("input", () => {
                dom.maskBrushValue.textContent = `${dom.maskBrush.value} px`;
            });
            dom.manualMask.addEventListener("click", withBusy(dom.manualMask, () => {
                if (!state.maskCanvas) {
                    clearOutput();
                    showMask(null);
                }
                dom.maskCanvas.focus();
            }));
            dom.maskAction.addEventListener("change", () => setMaskBrushMode(dom.maskAction.value));
            dom.maskCanvas.addEventListener("keydown", editMaskWithKeyboard);
            dom.keepSubject.addEventListener("click", () => setMaskBrushMode("restore"));
            dom.restoreBackground.addEventListener("click", () => setMaskBrushMode("remove"));
            dom.maskCanvas.addEventListener("pointerdown", (event) => {
                if (!state.maskCanvas) return;
                state.maskPointer = true;
                state.lastMaskPoint = null;
                dom.maskCanvas.setPointerCapture(event.pointerId);
                invalidateCurrentOutput();
                paintMask(event);
            });
            dom.maskCanvas.addEventListener("pointermove", paintMask);
            ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => {
                dom.maskCanvas.addEventListener(type, () => {
                    if (!state.maskPointer) return;
                    state.maskPointer = false;
                    state.lastMaskPoint = null;
                    if (state.activeTab === "background" && state.maskCanvas) {
                        safelyRenderBackgroundOutput();
                    }
                    if (state.activeTab === "passport") schedulePassportPhotoRegeneration();
                });
            });

            document.querySelectorAll(".color-preset").forEach((button) => {
                button.addEventListener("click", () => setBackgroundColor(button.dataset.bg));
            });
            dom.backgroundColor.addEventListener("input", () => setBackgroundColor(dom.backgroundColor.value));
            dom.backgroundHex.addEventListener("change", () => {
                const value = dom.backgroundHex.value.trim();
                if (!/^#[\da-f]{6}$/i.test(value)) {
                    showError("Enter a background color in #RRGGBB format.");
                    return;
                }
                setBackgroundColor(value.toLowerCase());
            });

            const editorControls = [
                "brightness", "contrast", "saturation", "exposure", "sharpness",
                "warmth", "highlights", "shadows", "editorZoom", "grayscale"
            ];
            editorControls.forEach((id) => {
                dom[id].addEventListener("input", () => {
                    readEditControls();
                    invalidateCurrentOutput();
                    safelyRenderEditorPreview();
                });
                dom[id].addEventListener("change", () => {
                    readEditControls();
                    scheduleEditHistory();
                });
            });
            dom.editorRotateLeft.addEventListener("click", () => updateEditorTransform(-90));
            dom.editorRotateRight.addEventListener("click", () => updateEditorTransform(90));
            dom.editorFlip.addEventListener("click", () => {
                state.edits.flipX = !state.edits.flipX;
                commitEditHistory();
                safelyRenderEditorPreview();
            });
            dom.undoEdit.addEventListener("click", undoEdit);
            dom.redoEdit.addEventListener("click", redoEdit);
            dom.resetEdits.addEventListener("click", resetEdits);
            dom.createEditedPhoto.addEventListener("click", withBusy(dom.createEditedPhoto, createEditedPhoto));

            ["resizeWidth", "resizeHeight", "resizeMode", "resizeKeepRatio", "resizeBackground"].forEach((id) => {
                dom[id].addEventListener("input", invalidateCurrentOutput);
                dom[id].addEventListener("change", invalidateCurrentOutput);
            });
            dom.createResizedPhoto.addEventListener("click", withBusy(dom.createResizedPhoto, createResizedPhoto));
            dom.targetBytes.addEventListener("change", () => {
                dom.customTargetKb.disabled = dom.targetBytes.value !== "custom";
                invalidateCurrentOutput();
            });
            ["customTargetKb", "compressQuality", "compressFormat", "allowCompressResize"].forEach((id) => {
                dom[id].addEventListener("input", invalidateCurrentOutput);
                dom[id].addEventListener("change", invalidateCurrentOutput);
            });
            dom.compressQuality.addEventListener("input", () => {
                dom.compressQualityValue.textContent = `${dom.compressQuality.value}%`;
            });
            dom.createCompressedPhoto.addEventListener("click", withBusy(dom.createCompressedPhoto, createCompressedPhoto));

            dom.paperPreset.addEventListener("change", () => {
                const custom = dom.paperPreset.value === "custom";
                dom.paperWidth.disabled = !custom;
                dom.paperHeight.disabled = !custom;
                refreshPrintPreview();
            });
            [
                "paperOrientation", "paperWidth", "paperHeight", "printCopies",
                "photoSpacing", "pageMargin", "printMaxFit", "printBorders",
                "printCutLines", "printCenter"
            ].forEach((id) => {
                dom[id].addEventListener("input", refreshPrintPreview);
                dom[id].addEventListener("change", refreshPrintPreview);
            });
            dom.createPrintSheet.addEventListener("click", withBusy(dom.createPrintSheet, createPrintSheet));
            dom.useCurrentPhoto.addEventListener("click", selectCurrentPhotoForPrint);

            dom.passportQuantity.addEventListener("change", () => {
                updateButtons();
                schedulePassportSheetRebuild();
            });
            dom.passportCustomQuantity.addEventListener("input", () => {
                updateButtons();
                schedulePassportSheetRebuild();
            });
            [
                dom.passportPaperPreset, dom.passportPaperOrientation,
                dom.passportCustomPaperWidth, dom.passportCustomPaperHeight,
                dom.passportSheetSpacing, dom.passportSheetMargin,
                dom.passportSheetBorders, dom.passportSheetCutLines,
                dom.passportSheetCenter, dom.passportSheetMaxFit
            ].forEach((control) => {
                control.addEventListener("input", () => {
                    updateButtons();
                    schedulePassportSheetRebuild();
                });
                control.addEventListener("change", () => {
                    updateButtons();
                    schedulePassportSheetRebuild();
                });
            });
            dom.passportSheetPrevious.addEventListener("click", withBusy(dom.passportSheetPrevious, async () => {
                await renderPassportSheetPage(state.passportSheet.pageIndex - 1);
            }));
            dom.passportSheetNext.addEventListener("click", withBusy(dom.passportSheetNext, async () => {
                await renderPassportSheetPage(state.passportSheet.pageIndex + 1);
            }));

            dom.checkQuality.addEventListener("click", withBusy(dom.checkQuality, checkPhotoQuality));
            dom.compareRange.addEventListener("input", updateComparison);
            dom.useCurrentPhotoForPassport.addEventListener("click",
                withBusy(dom.useCurrentPhotoForPassport, selectCurrentPhotoForPassport));
            dom.outputFilename.addEventListener("input", updateOutputName);
            dom.outputFormat.addEventListener("change", handlePassportPhotoSettingChange);
            dom.downloadPhoto.addEventListener("click", withBusy(dom.downloadPhoto, downloadOutput));
            dom.downloadPrintSheet.addEventListener("click", withBusy(dom.downloadPrintSheet, downloadOutput));
            dom.downloadAllZip.addEventListener("click", withBusy(dom.downloadAllZip, downloadAsZip));
            dom.copyPhoto.addEventListener("click", withBusy(dom.copyPhoto, copyOutput));
            dom.printDirect.addEventListener("click", withBusy(dom.printDirect, printOutput));
            dom.sendQuickShare.addEventListener("click", withBusy(dom.sendQuickShare, sendViaQuickShare));
            dom.downloadPassportSingle.addEventListener("click", withBusy(dom.downloadPassportSingle, downloadPassportSingle));
            dom.downloadPassportJpg.addEventListener("click", withBusy(dom.downloadPassportJpg,
                () => downloadPassportImageSheets("image/jpeg")));
            dom.downloadPassportPng.addEventListener("click", withBusy(dom.downloadPassportPng,
                () => downloadPassportImageSheets("image/png")));
            dom.downloadPassportPdf.addEventListener("click", withBusy(dom.downloadPassportPdf, () => {
                if (!state.passportSheet) throw new Error("Generate the passport photo sheet before downloading it.");
                triggerDownload(state.passportSheet.pdf, `${state.passportSheet.nameBase}-sheet.pdf`);
            }));
            dom.downloadPassportZip.addEventListener("click", withBusy(dom.downloadPassportZip, downloadPassportIndividuals));
            dom.printPassportSheet.addEventListener("click", withBusy(dom.printPassportSheet, printPassportSheet));
            dom.passportSendQuickShare.addEventListener("click", withBusy(dom.passportSendQuickShare, sendViaQuickShare));

            setBackgroundColor("transparent");
            setEditControls();
            dom.printPreviewWrap.hidden = state.activeTab !== "passport";
            dom.printSheetCanvas.hidden = true;
            dom.passportSheetPlaceholder.hidden = state.activeTab !== "passport";
            updateButtons();
        }

    function decodeFile(file) {
        if (typeof createImageBitmap === "function") return createImageBitmap(file);
        return new Promise((resolve, reject) => {
            const image = new Image();
            const url = URL.createObjectURL(file);
            image.onload = () => {
                URL.revokeObjectURL(url);
                resolve(image);
            };
            image.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error("The selected file could not be decoded as an image."));
            };
            image.src = url;
        });
    }

    function getImageSize(image) {
        return {
            width: image.naturalWidth || image.width,
            height: image.naturalHeight || image.height
        };
    }

    async function selectImage(file) {
        if (file && file.size > transferLimitBytes) {
            dom.passportInput.value = "";
            dom.printPhotoInput.value = "";
            const message = "Choose a photo of " + transferLimitMB + " MB or less.";
            showError(message);
            toast(message);
            return;
        }
        if (!validImageFile(file)) {
            clearWorkspace({
                preservePrintPhoto: state.activeTab !== "print",
                clearPrintPhoto: state.activeTab === "print"
            });
            showError("Choose a supported JPG, PNG, or WebP image.");
            return;
        }
        const generation = clearWorkspace({ preservePrintPhoto: true });
        setProgress("Loading photo...");
        const sourceUrl = URL.createObjectURL(file);
        try {
            const image = await decodeFile(file);
            if (generation !== state.generation) {
                closeImage(image);
                URL.revokeObjectURL(sourceUrl);
                return;
            }
            const { width, height } = getImageSize(image);
            if (!width || !height) throw new Error("The image has invalid dimensions.");
            state.inputFile = file;
            state.image = image;
            state.sourceUrl = sourceUrl;
            dom.originalPreview.src = sourceUrl;
            dom.originalPreview.hidden = false;
            if (compactLayout.matches) requestAnimationFrame(() =>
                photoPreview.scrollIntoView({block:"center"}));
            dom.originalPlaceholder.hidden = true;
            dom.cropImage.src = sourceUrl;
            dom.cropImage.hidden = false;
            if (typeof dom.cropImage.decode === "function") await dom.cropImage.decode();
            if (generation !== state.generation) {
                closeImage(image);
                URL.revokeObjectURL(sourceUrl);
                return;
            }
            dom.fileDetails.textContent = `${file.name} · ${width} × ${height} px · ${humanBytes(file.size)}`;
            dom.originalMetrics.textContent = `${width} × ${height} px · ${humanBytes(file.size)}`;
            setProgress("");
            if (state.activeTab === "passport") createCropper();
            if (state.activeTab === "editor") resetEditHistory();
            if (state.activeTab === "print") {
                state.printPhoto = { blob: file, name: file.name, type: file.type || "image/jpeg" };
                dom.printPhotoStatus.textContent = `${file.name} · ${humanBytes(file.size)} ready for print sheet`;
                renderPrintSheetPreview();
            }
            if (state.activeTab === "editor") renderEditorPreview();
            updateButtons();
        } catch (error) {
            URL.revokeObjectURL(sourceUrl);
            if (generation === state.generation) {
                clearWorkspace({ preservePrintPhoto: true });
                showError(error.message || "Unable to load the selected image.");
            }
        }
    }

    function dropImage(event) {
        event.preventDefault();
        dom.passportDropzone.classList.remove("drag-active");
        const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
        if (file) selectImage(file);
    }

    function getPassportSize() {
        const unit = dom.photoUnit.value;
        const width = Number(dom.photoWidth.value);
        const height = Number(dom.photoHeight.value);
        const dpi = Number(dom.photoDpi.value);
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 ||
            width > 20000 || height > 20000 || !Number.isFinite(dpi) || dpi < 1) {
            throw new Error("Enter valid photo dimensions and resolution.");
        }
        let widthPx;
        let heightPx;
        if (unit === "px") {
            widthPx = Math.round(width);
            heightPx = Math.round(height);
        } else {
            const inchesFactor = unit === "mm" ? 1 / 25.4 : unit === "cm" ? 1 / 2.54 : 1;
            widthPx = Math.round(width * inchesFactor * dpi);
            heightPx = Math.round(height * inchesFactor * dpi);
        }
        if (widthPx < 1 || heightPx < 1 || (unit === "px" && (!Number.isInteger(width) || !Number.isInteger(height)))) {
            throw new Error("Choose at least one whole pixel for each dimension.");
        }
        if (widthPx > 12000 || heightPx > 12000 || widthPx * heightPx > 40000000) {
            throw new Error("The requested output is too large. Reduce the size or resolution (maximum 40 megapixels).");
        }
        const toMm = unit === "mm" ? 1 : unit === "cm" ? 10 : unit === "in" ? 25.4 : 25.4 / dpi;
        return {
            widthPx, heightPx, dpi,
            widthMm: width * toMm, heightMm: height * toMm
        };
    }

    function currentCropAspect() {
        try {
            const size = getPassportSize();
            return dom.lockPhotoAspect.checked ? size.widthPx / size.heightPx : NaN;
        } catch (_error) {
            return NaN;
        }
    }

    function createCropper() {
        if (!window.Cropper || !state.image || state.activeTab !== "passport") return;
        if (state.cropper) state.cropper.destroy();
        state.cropReady = false;
        const generation = state.generation;
        state.cropScaleX = 1;
        state.cropper = new Cropper(dom.cropImage, {
            ready() {
                if (generation !== state.generation) return;
                state.cropReady = true;
                updateButtons();
            },
            aspectRatio: currentCropAspect(),
            viewMode: 1,
            dragMode: "crop",
            autoCropArea: 0.88,
            responsive: true,
            restore: false,
            guides: true,
            center: true,
            highlight: true,
            background: false,
            movable: true,
            zoomable: true,
            zoomOnWheel: true,
            rotatable: true,
            scalable: true,
            cropBoxMovable: true,
            cropBoxResizable: true,
            toggleDragModeOnDblclick: false,
            crop: () => {
                if (state.output) invalidateCurrentOutput();
            },
            cropend: () => {
                if (state.activeTab === "passport") schedulePassportPhotoRegeneration();
            }
        });
        updateButtons();
    }

    function canvasBlob(canvas, mime, quality) {
        return new Promise((resolve, reject) => {
            canvas.toBlob((blob) => {
                if (!blob) {
                    reject(new Error("The browser could not encode this image. Try a different format or smaller dimensions."));
                    return;
                }
                if (blob.type && blob.type !== mime) {
                    reject(new Error(`This browser cannot encode ${mime}. Choose another output format.`));
                    return;
                }
                resolve(blob);
            }, mime, quality);
        });
    }

    function crc32(bytes) {
        let crc = 0xffffffff;
        for (let index = 0; index < bytes.length; index += 1) {
            crc ^= bytes[index];
            for (let bit = 0; bit < 8; bit += 1) {
                crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
            }
        }
        return (crc ^ 0xffffffff) >>> 0;
    }

    function pngPhysicalResolutionChunk(dpi) {
        const chunk = new Uint8Array(21);
        const view = new DataView(chunk.buffer);
        view.setUint32(0, 9);
        chunk.set([112, 72, 89, 115], 4);
        const pixelsPerMeter = Math.round(dpi / 0.0254);
        view.setUint32(8, pixelsPerMeter);
        view.setUint32(12, pixelsPerMeter);
        chunk[16] = 1;
        view.setUint32(17, crc32(chunk.subarray(4, 17)));
        return chunk;
    }

    async function addDpiMetadata(blob, dpi) {
        if (!(blob instanceof Blob) || !Number.isFinite(dpi) || dpi <= 0) return blob;
        const mime = String(blob.type || "").toLowerCase();
        if (mime !== "image/jpeg" && mime !== "image/png") return blob;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (mime === "image/jpeg") {
            if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
                throw new Error("The generated JPEG has an invalid header; DPI metadata could not be written.");
            }
            const density = Math.max(1, Math.min(65535, Math.round(dpi)));
            let offset = 2;
            let jfifOffset = -1;
            while (offset + 4 < bytes.length && bytes[offset] === 0xff) {
                const marker = bytes[offset + 1];
                if (marker === 0xda || marker === 0xd9) break;
                const segmentLength = (bytes[offset + 2] << 8) | bytes[offset + 3];
                if (segmentLength < 2 || offset + 2 + segmentLength > bytes.length) break;
                if (marker === 0xe0 && segmentLength >= 16 &&
                    bytes[offset + 4] === 0x4a && bytes[offset + 5] === 0x46 &&
                    bytes[offset + 6] === 0x49 && bytes[offset + 7] === 0x46 &&
                    bytes[offset + 8] === 0x00) {
                    jfifOffset = offset;
                    break;
                }
                offset += segmentLength + 2;
            }
            if (jfifOffset >= 0) {
                bytes[jfifOffset + 11] = 1;
                bytes[jfifOffset + 12] = density >> 8;
                bytes[jfifOffset + 13] = density & 0xff;
                bytes[jfifOffset + 14] = density >> 8;
                bytes[jfifOffset + 15] = density & 0xff;
                return new Blob([bytes], { type: mime });
            }
            const jfif = new Uint8Array([
                0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00,
                0x01, 0x01, 0x01, 0x01, density >> 8, density & 0xff,
                density >> 8, density & 0xff, 0x00, 0x00
            ]);
            const combined = new Uint8Array(bytes.length + jfif.length);
            combined.set(bytes.subarray(0, 2));
            combined.set(jfif, 2);
            combined.set(bytes.subarray(2), 2 + jfif.length);
            return new Blob([combined], { type: mime });
        }

        if (bytes.length < 33 || bytes[0] !== 0x89 || bytes[1] !== 0x50 ||
            bytes[2] !== 0x4e || bytes[3] !== 0x47) {
            throw new Error("The generated PNG has an invalid header; DPI metadata could not be written.");
        }
        const resolution = pngPhysicalResolutionChunk(dpi);
        let offset = 8;
        let insertAt = -1;
        while (offset + 12 <= bytes.length) {
            const view = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.length - offset);
            const length = view.getUint32(0);
            const end = offset + length + 12;
            if (end > bytes.length) break;
            const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
            if (type === "pHYs" && length === 9) {
                const combined = new Uint8Array(bytes.length);
                combined.set(bytes.subarray(0, offset));
                combined.set(resolution, offset);
                combined.set(bytes.subarray(end), offset + resolution.length);
                return new Blob([combined], { type: mime });
            }
            if (type === "IHDR") insertAt = end;
            offset = end;
            if (type === "IEND") break;
        }
        if (insertAt < 0) throw new Error("The generated PNG is missing its image header.");
        const combined = new Uint8Array(bytes.length + resolution.length);
        combined.set(bytes.subarray(0, insertAt));
        combined.set(resolution, insertAt);
        combined.set(bytes.subarray(insertAt), insertAt + resolution.length);
        return new Blob([combined], { type: mime });
    }

    function getPassportPaperSize() {
        const presets = {
            "4x6": [101.6, 152.4],
            "5x7": [127, 177.8],
            a4: [210, 297],
            a5: [148, 210],
            letter: [215.9, 279.4]
        };
        let [width, height] = presets[dom.passportPaperPreset.value] || [
            Number(dom.passportCustomPaperWidth.value),
            Number(dom.passportCustomPaperHeight.value)
        ];
        if (!Number.isFinite(width) || !Number.isFinite(height) ||
            width < 30 || height < 30 || width > 1000 || height > 1000) {
            throw new Error("Enter valid paper dimensions between 30 and 1000 mm.");
        }
        if (dom.passportPaperOrientation.value === "landscape" && height > width) [width, height] = [height, width];
        if (dom.passportPaperOrientation.value === "portrait" && width > height) [width, height] = [height, width];
        return { width, height };
    }

    function getPassportSheetLayout(photoSize) {
        const { width: paperWidth, height: paperHeight } = getPassportPaperSize();
        const spacing = Number(dom.passportSheetSpacing.value);
        const margin = Number(dom.passportSheetMargin.value);
        const selected = dom.passportQuantity.value === "custom"
            ? Number(dom.passportCustomQuantity.value)
            : Number(dom.passportQuantity.value);
        if (!Number.isFinite(spacing) || spacing < 0 || spacing > 50 ||
            !Number.isFinite(margin) || margin < 0 || margin > 80 ||
            !Number.isInteger(selected) || selected < 1 || selected > 500) {
            throw new Error("Choose a photo quantity from 1 to 500 and valid spacing and margin values.");
        }
        const usableWidth = paperWidth - margin * 2;
        const usableHeight = paperHeight - margin * 2;
        const maxColumns = Math.floor((usableWidth + spacing) / (photoSize.widthMm + spacing));
        const maxRows = Math.floor((usableHeight + spacing) / (photoSize.heightMm + spacing));
        const maxPerPage = maxColumns * maxRows;
        if (maxColumns < 1 || maxRows < 1 || maxPerPage < 1) {
            throw new Error("This physical photo size does not fit on the selected paper. Choose larger paper or adjust the layout; photo dimensions will not be reduced.");
        }
        const quantity = dom.passportSheetMaxFit.checked ? maxPerPage : selected;
        const target = Math.min(quantity, maxPerPage);
        let best = null;
        for (let columns = 1; columns <= maxColumns; columns += 1) {
            for (let rows = 1; rows <= maxRows; rows += 1) {
                const capacity = columns * rows;
                if (capacity < target) continue;
                const gridWidth = columns * photoSize.widthMm + (columns - 1) * spacing;
                const gridHeight = rows * photoSize.heightMm + (rows - 1) * spacing;
                const aspectError = Math.abs(Math.log((gridWidth / gridHeight) / (paperWidth / paperHeight)));
                const candidate = { columns, rows, capacity, gridWidth, gridHeight, aspectError };
                if (!best || capacity - target < best.capacity - target ||
                    (capacity - target === best.capacity - target && aspectError < best.aspectError)) {
                    best = candidate;
                }
            }
        }
        const dpi = photoSize.dpi;
        const sheetWidthPx = Math.round(paperWidth / 25.4 * dpi);
        const sheetHeightPx = Math.round(paperHeight / 25.4 * dpi);
        if (sheetWidthPx * sheetHeightPx > 40000000) {
            throw new Error("The print sheet exceeds the 40 megapixel processing limit. Choose a smaller paper size or lower DPI.");
        }
        const pages = Math.ceil(quantity / best.capacity);
        return {
            paperWidth, paperHeight, photoWidth: photoSize.widthMm, photoHeight: photoSize.heightMm,
            spacing, margin, columns: best.columns, rows: best.rows, perPage: best.capacity,
            quantity, pages, gridWidth: best.gridWidth, gridHeight: best.gridHeight,
            sheetWidthPx, sheetHeightPx, dpi,
            center: dom.passportSheetCenter.checked,
            borders: dom.passportSheetBorders.checked,
            cutLines: dom.passportSheetCutLines.checked
        };
    }

    function getPassportSheetPositions(layout, pageIndex) {
        const count = Math.max(0, Math.min(layout.perPage, layout.quantity - pageIndex * layout.perPage));
        const rows = Math.ceil(count / layout.columns);
        const columns = Math.min(count, layout.columns);
        const occupiedWidth = columns * layout.photoWidth + Math.max(0, columns - 1) * layout.spacing;
        const occupiedHeight = rows * layout.photoHeight + Math.max(0, rows - 1) * layout.spacing;
        const startX = layout.center ? (layout.paperWidth - occupiedWidth) / 2 : layout.margin;
        const startY = layout.center ? (layout.paperHeight - occupiedHeight) / 2 : layout.margin;
        return Array.from({ length: count }, (_unused, index) => {
            const column = index % layout.columns;
            const row = Math.floor(index / layout.columns);
            return {
                x: startX + column * (layout.photoWidth + layout.spacing),
                y: startY + row * (layout.photoHeight + layout.spacing),
                width: layout.photoWidth,
                height: layout.photoHeight
            };
        });
    }

    function drawPassportSheetPage(context, canvasWidth, canvasHeight, layout, image, pageIndex) {
        const scaleX = canvasWidth / layout.paperWidth;
        const scaleY = canvasHeight / layout.paperHeight;
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvasWidth, canvasHeight);
        getPassportSheetPositions(layout, pageIndex).forEach((photo) => {
            const x = photo.x * scaleX;
            const y = photo.y * scaleY;
            const width = photo.width * scaleX;
            const height = photo.height * scaleY;
            context.drawImage(image, x, y, width, height);
            if (layout.borders) {
                context.strokeStyle = "#64748b";
                context.lineWidth = Math.max(0.5, scaleX * 0.15);
                context.strokeRect(x, y, width, height);
            }
            if (layout.cutLines) {
                const mark = Math.max(2, scaleX * 1.5);
                context.strokeStyle = "#202938";
                context.lineWidth = Math.max(0.35, scaleX * 0.12);
                context.beginPath();
                context.moveTo(x - mark, y); context.lineTo(x - 1, y);
                context.moveTo(x, y - mark); context.lineTo(x, y - 1);
                context.moveTo(x + width + 1, y); context.lineTo(x + width + mark, y);
                context.moveTo(x + width, y - mark); context.lineTo(x + width, y - 1);
                context.moveTo(x - mark, y + height); context.lineTo(x - 1, y + height);
                context.moveTo(x, y + height + 1); context.lineTo(x, y + height + mark);
                context.moveTo(x + width + 1, y + height); context.lineTo(x + width + mark, y + height);
                context.moveTo(x + width, y + height + 1); context.lineTo(x + width, y + height + mark);
                context.stroke();
            }
        });
    }

    function addPassportPhotoDecorationsToPdf(doc, layout, photo) {
        if (layout.borders) {
            doc.setDrawColor(100, 116, 139);
            doc.setLineWidth(0.15);
            doc.rect(photo.x, photo.y, photo.width, photo.height);
        }
        if (layout.cutLines) {
            doc.setDrawColor(32, 41, 56);
            doc.setLineWidth(0.12);
            const mark = 1.5;
            doc.line(photo.x - mark, photo.y, photo.x - 0.2, photo.y);
            doc.line(photo.x, photo.y - mark, photo.x, photo.y - 0.2);
            doc.line(photo.x + photo.width + 0.2, photo.y, photo.x + photo.width + mark, photo.y);
            doc.line(photo.x + photo.width, photo.y - mark, photo.x + photo.width, photo.y - 0.2);
            doc.line(photo.x - mark, photo.y + photo.height, photo.x - 0.2, photo.y + photo.height);
            doc.line(photo.x, photo.y + photo.height + 0.2, photo.x, photo.y + photo.height + mark);
            doc.line(photo.x + photo.width + 0.2, photo.y + photo.height,
                photo.x + photo.width + mark, photo.y + photo.height);
            doc.line(photo.x + photo.width, photo.y + photo.height + 0.2,
                photo.x + photo.width, photo.y + photo.height + mark);
        }
    }

    async function passportPhotoAsJpegDataUrl(blob) {
        const image = await decodeFile(blob);
        try {
            const { width, height } = getImageSize(image);
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext("2d");
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, width, height);
            context.drawImage(image, 0, 0, width, height);
            try {
                return canvas.toDataURL("image/jpeg", 0.96);
            } finally {
                clearCanvas(canvas);
            }
        } finally {
            closeImage(image);
        }
    }

    async function createPassportSheetPdf(photoDataUrl, layout, operation) {
        await toolLibrary("jspdf");
        if (!operation.isCurrent()) return;
        if (!window.jspdf || typeof window.jspdf.jsPDF !== "function") {
            throw new Error("The PDF export library is unavailable. Reload the page and retry.");
        }
        const orientation = layout.paperWidth > layout.paperHeight ? "landscape" : "portrait";
        const doc = new window.jspdf.jsPDF({
            orientation,
            unit: "mm",
            format: [layout.paperWidth, layout.paperHeight],
            compress: true
        });
        for (let page = 0; page < layout.pages; page += 1) {
            if (!operation.isCurrent()) return null;
            if (page > 0) doc.addPage([layout.paperWidth, layout.paperHeight], orientation);
            getPassportSheetPositions(layout, page).forEach((photo) => {
                doc.addImage(photoDataUrl, "JPEG", photo.x, photo.y, photo.width, photo.height, undefined, "FAST");
                addPassportPhotoDecorationsToPdf(doc, layout, photo);
            });
        }
        return doc.output("blob");
    }

    async function buildPassportSheet(photoBlob, photoSize, operation) {
        const layout = getPassportSheetLayout(photoSize);
        const image = await decodeFile(photoBlob);
        let jpg;
        let png;
        let pdf;
        try {
            if (!operation.isCurrent()) return;
            dom.printSheetCanvas.width = layout.sheetWidthPx;
            dom.printSheetCanvas.height = layout.sheetHeightPx;
            drawPassportSheetPage(dom.printSheetCanvas.getContext("2d"), layout.sheetWidthPx,
                layout.sheetHeightPx, layout, image, 0);
            const rawJpg = await canvasBlob(dom.printSheetCanvas, "image/jpeg", 0.96);
            if (!operation.isCurrent()) return;
            jpg = await addDpiMetadata(rawJpg, layout.dpi);
            const rawPng = await canvasBlob(dom.printSheetCanvas, "image/png");
            if (!operation.isCurrent()) return;
            png = await addDpiMetadata(rawPng, layout.dpi);
            const photoDataUrl = await passportPhotoAsJpegDataUrl(photoBlob);
            if (!operation.isCurrent()) return;
            pdf = await createPassportSheetPdf(photoDataUrl, layout, operation);
        } finally {
            closeImage(image);
        }
        if (!operation.isCurrent() || !pdf || !jpg || !png) return;
        state.passportSheet = {
            photoBlob,
            photoSize,
            layout,
            jpg,
            png,
            pdf,
            pageIndex: 0,
            nameBase: safeBaseName(dom.outputFilename.value || "QuickPassport")
        };
        dom.printPreviewWrap.hidden = false;
        dom.printSheetCanvas.hidden = false;
        dom.passportSheetPlaceholder.hidden = true;
        dom.printLayoutInfo.textContent = `${layout.quantity} identical photos · ${layout.photoWidth.toFixed(1)} × ${layout.photoHeight.toFixed(1)} mm each · ${layout.paperWidth.toFixed(1)} × ${layout.paperHeight.toFixed(1)} mm · ${layout.sheetWidthPx} × ${layout.sheetHeightPx} px at ${layout.dpi} DPI · ${layout.pages} sheet${layout.pages === 1 ? "" : "s"} · JPG ${humanBytes(jpg.size)} · PNG ${humanBytes(png.size)} · PDF ${humanBytes(pdf.size)}`;
        dom.passportSheetStatus.textContent = layout.pages > 1
            ? `${layout.perPage} photos fit per sheet; ${layout.pages} sheets will preserve the selected ${layout.photoWidth.toFixed(1)} × ${layout.photoHeight.toFixed(1)} mm photo size. Choose a larger paper size to fit more per sheet. Print at Actual Size or 100% Scale.`
            : `${layout.quantity} photos arranged ${layout.columns} across × ${layout.rows} down on one ${layout.paperWidth.toFixed(1)} × ${layout.paperHeight.toFixed(1)} mm sheet. Print at Actual Size or 100% Scale.`;
        updateButtons();
    }

    async function renderPassportSheetPage(pageIndex) {
        const sheet = state.passportSheet;
        if (!sheet || pageIndex < 0 || pageIndex >= sheet.layout.pages) return;
        const version = ++state.printPreviewVersion;
        const generation = state.generation;
        const image = await decodeFile(sheet.photoBlob);
        try {
            if (version !== state.printPreviewVersion || generation !== state.generation ||
                sheet !== state.passportSheet) return;
            sheet.pageIndex = pageIndex;
            dom.printSheetCanvas.width = sheet.layout.sheetWidthPx;
            dom.printSheetCanvas.height = sheet.layout.sheetHeightPx;
            drawPassportSheetPage(dom.printSheetCanvas.getContext("2d"),
                sheet.layout.sheetWidthPx, sheet.layout.sheetHeightPx, sheet.layout, image, pageIndex);
            dom.printPreviewWrap.hidden = false;
            dom.printSheetCanvas.hidden = false;
            dom.passportSheetPlaceholder.hidden = true;
            updateButtons();
        } finally {
            closeImage(image);
        }
    }

    function outputName(mime, fallback) {
        const chosen = dom.outputFilename.value.trim();
        return `${safeBaseName(chosen || fallback || "QuickPassport")}.${extensionFor(mime)}`;
    }

    function replaceOutput(blob, mime, metrics, options = {}) {
        if (!blob || !blob.size) throw new Error("The generated output is empty.");
        revokeOutput();
        state.saved = false;
        state.output = {
            blob,
            type: mime || blob.type || "application/octet-stream",
            name: options.name || outputName(mime || blob.type, state.inputFile && state.inputFile.name),
            kind: options.kind || "image"
        };
        state.outputType = state.output.type;
        state.outputUrl = URL.createObjectURL(blob);
        dom.liveEditorPreview.hidden = true;
        clearCanvas(dom.liveEditorPreview);
        dom.outputMetrics.textContent = metrics || `${humanBytes(blob.size)} · ${state.output.name}`;
        dom.afterPreview.hidden = true;
        dom.printSheetPreview.hidden = true;
        if (state.output.type.startsWith("image/")) {
            dom.afterPreview.src = state.outputUrl;
            dom.afterPreview.hidden = false;
            dom.resultPlaceholder.hidden = true;
            dom.compareBefore.src = state.sourceUrl || "";
            dom.compareAfter.src = state.outputUrl;
            dom.compareWrap.hidden = !state.sourceUrl;
            updateComparison();
        } else {
            dom.resultPlaceholder.hidden = false;
            dom.resultPlaceholder.textContent = `${state.output.name} is ready`;
            dom.compareWrap.hidden = true;
        }
        updateButtons();
    }

    function updateComparison() {
        const value = Number(dom.compareRange.value);
        dom.compareAfter.style.clipPath = `inset(0 ${100 - value}% 0 0)`;
    }

    function startOperation(message) {
        const generation = state.generation;
        const operationVersion = state.operationVersion;
        setProgress(message);
        return {
            isCurrent: () => generation === state.generation && operationVersion === state.operationVersion,
            finish: () => {
                if (generation === state.generation && operationVersion === state.operationVersion) setProgress("");
            }
        };
    }

    function withBusy(button, operation) {
        return async (...args) => {
            if (button.disabled || busyButtons.has(button)) return;
            busyButtons.add(button);
            const generation = state.generation;
            const operationVersion = state.operationVersion;
            button.disabled = true;
            try {
                await operation(...args);
            } catch (error) {
                if (generation === state.generation && operationVersion === state.operationVersion) {
                    showError(error.message || "The operation could not be completed.");
                }
            } finally {
                busyButtons.delete(button);
                updateButtons();
            }
        };
    }

    function safelyRenderEditorPreview() {
        const promise = renderEditorPreview();
        const generation = state.generation;
        const version = state.editorPreviewVersion;
        promise.catch((error) => {
            if (generation === state.generation && version === state.editorPreviewVersion) showError(error.message);
        });
    }

    function safelyRenderBackgroundOutput() {
        const promise = renderBackgroundOutput();
        const generation = state.generation;
        const version = backgroundRenderVersion;
        const operationVersion = state.operationVersion;
        promise.catch((error) => {
            if (generation === state.generation && version === backgroundRenderVersion &&
                operationVersion === state.operationVersion) showError(error.message);
        });
    }

    function fillBackground(context, width, height, color) {
        if (!color || color === "transparent") return;
        context.save();
        context.globalCompositeOperation = "destination-over";
        context.fillStyle = color;
        context.fillRect(0, 0, width, height);
        context.restore();
    }

    function applyMask(context, width, height, maskCanvas, smoothing) {
        if (!maskCanvas) return;
        context.save();
        context.globalCompositeOperation = "destination-in";
        if (smoothing > 0) context.filter = `blur(${smoothing}px)`;
        context.drawImage(maskCanvas, 0, 0, width, height);
        context.filter = "none";
        context.restore();
    }

    async function makePassportCanvas(operation) {
        if (!state.cropper) throw new Error("Select a photo and adjust its crop first.");
        const size = getPassportSize();
        if (dom.passportUseMask.checked && !state.maskEdited) {
            throw new Error("Run local background detection first, or disable “Use background mask”.");
        }
        const cropped = state.cropper.getCroppedCanvas({
            imageSmoothingEnabled: true,
            imageSmoothingQuality: "high",
            fillColor: dom.passportTransparent.checked ? "transparent" : dom.passportBackground.value
        });
        if (!cropped) throw new Error("The selected crop could not be rendered.");
        const source = document.createElement("canvas");
        source.width = size.widthPx;
        source.height = size.heightPx;
        const context = photoContext(source);
        fillBackground(context, source.width, source.height,
            dom.passportTransparent.checked ? "transparent" : dom.passportBackground.value);
        const scale = Math.min(source.width / cropped.width, source.height / cropped.height);
        const drawWidth = cropped.width * scale;
        const drawHeight = cropped.height * scale;
        context.drawImage(cropped, (source.width - drawWidth) / 2, (source.height - drawHeight) / 2,
            drawWidth, drawHeight);
        clearCanvas(cropped);
        if (dom.passportUseMask.checked) {
            // Transform the edited full-image mask with the same crop, rotation and flip.
            const data = state.cropper.getData();
            const { width, height } = getImageSize(state.image);
            const rotated = Math.abs(data.rotate % 180) === 90;
            const mask = document.createElement("canvas");
            mask.width = source.width;
            mask.height = source.height;
            const ctx = photoContext(mask);
            ctx.translate(source.width / 2, source.height / 2);
            ctx.scale(drawWidth / data.width, drawHeight / data.height);
            ctx.translate((rotated ? height : width) / 2 - data.x - data.width / 2,
                (rotated ? width : height) / 2 - data.y - data.height / 2);
            ctx.rotate((data.rotate || 0) * Math.PI / 180);
            ctx.scale(data.scaleX || 1, data.scaleY || 1);
            ctx.drawImage(state.maskCanvas, -width / 2, -height / 2, width, height);
            applyMask(context, source.width, source.height, mask, Number(dom.edgeSmoothing.value));
            clearCanvas(mask);
            if (!dom.passportTransparent.checked) fillBackground(context, source.width, source.height, dom.passportBackground.value);
        }
        return { canvas: source, size };
    }

    async function createPassportPhoto() {
        if (!state.image) throw new Error("Select a JPG, PNG, or WebP photo first.");
        if (state.passportPhotoTimer) window.clearTimeout(state.passportPhotoTimer);
        state.passportPhotoTimer = null;
        state.passportGenerating = true;
        state.passportWasGenerated = true;
        try {
            clearOutput();
            const operation = startOperation("Creating passport photo...");
            const { canvas, size } = await makePassportCanvas(operation);
            if (!canvas || !operation.isCurrent()) return;
            const transparent = dom.passportTransparent.checked;
            const selected = dom.outputFormat.value;
            const mime = transparent ? "image/png" : selected;
            const dimensions = { width: canvas.width, height: canvas.height };
            let blob;
            try {
                blob = await canvasBlob(canvas, mime, 0.94);
            } finally {
                clearCanvas(canvas);
            }
            if (!operation.isCurrent()) return;
            blob = await addDpiMetadata(blob, size.dpi);
            if (!operation.isCurrent()) return;
            replaceOutput(blob, mime,
                `${dimensions.width} × ${dimensions.height} px · ${size.widthMm.toFixed(1)} × ${size.heightMm.toFixed(1)} mm at ${size.dpi} DPI · ${humanBytes(blob.size)}`);
            await buildPassportSheet(blob, size, operation);
            operation.finish();
        } finally {
            state.passportGenerating = false;
            updateButtons();
        }
    }

    const modelUnavailable = "Local detection is unavailable. Check this site's model files and browser support for WebAssembly and workers.";
    let pendingVision = null;

    function releaseVision() {
        state.visionWorker?.terminate();
        state.visionWorker = null;
        pendingVision?.reject(new Error(modelUnavailable));
    }

    function infer(kind) {
        if (pendingVision) throw new Error("Please wait for the current detection to finish.");
        if (!window.Worker || !window.WebAssembly) throw new Error(modelUnavailable);
        const { width, height } = getImageSize(state.image);
        const size = kind === "face" ? 128 : 256;
        const scale = size / Math.max(width, height);
        const left = kind === "face" ? (size - width * scale) / 2 : 0;
        const top = kind === "face" ? (size - height * scale) / 2 : 0;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const context = photoContext(canvas);
        context.drawImage(state.image, left, top, size - 2 * left, size - 2 * top);
        const rgba = context.getImageData(0, 0, size, size).data;
        const pixels = new Float32Array(size * size * 3);
        for (let i = 0, j = 0; i < rgba.length; i++) {
            if (i % 4 !== 3) pixels[j++] = kind === "face" ? rgba[i] / 127.5 - 1 : rgba[i] / 255;
        }
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(releaseVision, 60000);
            const finish = () => {
                clearTimeout(timeout);
                pendingVision = null;
            };
            pendingVision = { reject(error) { finish(); reject(error); } };
            try {
                const worker = state.visionWorker ||= new Worker("/static/js/passport-vision.js?v=1");
                worker.onerror = worker.onmessageerror = releaseVision;
                worker.onmessage = ({ data }) => {
                    if (worker !== state.visionWorker) return;
                    if (data.error) {
                        console.error("Local photo detection failed", data.error);
                        releaseVision();
                        return;
                    }
                    finish();
                    resolve(data.result);
                };
                worker.postMessage({ kind, size, pixels, left, top, scale, height }, [pixels.buffer]);
            } catch (error) {
                console.error("Could not start local photo detection", error);
                releaseVision();
            }
        });
    }

    function photoContext(canvas) {
        const context = canvas.getContext("2d");
        if (!context) throw new Error("This browser cannot create a photo canvas. Try a smaller image or another browser.");
        return context;
    }

    function showMask(values) {
        const { width, height } = getImageSize(state.image);
        const scale = Math.min(1, 2048 / Math.max(width, height));
        const mask = dom.maskCanvas;
        mask.width = Math.max(1, Math.round(width * scale));
        mask.height = Math.max(1, Math.round(height * scale));
        const context = photoContext(mask);
        if (values) {
            const small = document.createElement("canvas");
            small.width = small.height = 256;
            const ctx = photoContext(small);
            const pixels = ctx.createImageData(256, 256);
            for (let i = 0; i < values.length; i++) {
                pixels.data.fill(255, i * 4, i * 4 + 3);
                pixels.data[i * 4 + 3] = values[i] * 255;
            }
            ctx.putImageData(pixels, 0, 0);
            context.drawImage(small, 0, 0, mask.width, mask.height);
        } else {
            context.fillStyle = "white";
            context.fillRect(0, 0, mask.width, mask.height);
        }
        state.maskCanvas = mask;
        state.maskEdited = Boolean(values);
        dom.maskEditorWrap.hidden = false;
        dom.maskPhoto.src = state.sourceUrl;
        dom.passportUseMask.checked = state.activeTab === "passport" && state.maskEdited;
        setMaskBrushMode(values ? "restore" : "remove");
        updateButtons();
    }

    async function segmentCurrentPhoto() {
        if (!state.image) return;
        clearOutput();
        const operation = startOperation("Detecting the subject locally. The first use loads the model...");
        try {
            const values = await infer("selfie");
            if (!operation.isCurrent()) return;
            if (!values.some(value => value >= 0.5)) throw new Error("No clear subject was detected.");
            showMask(values);
            if (state.activeTab === "background") await renderBackgroundOutput();
        } catch (error) {
            if (!operation.isCurrent()) return;
            if (!state.maskCanvas) showMask(null);
            throw new Error(error.message + " Use the manual mask brush below to remove or restore areas.");
        } finally {
            operation.finish();
        }
    }

    function chooseBackgroundOutput(mime, color) {
        const transparent = color === "transparent";
        const requested = mime || dom.outputFormat.value;
        return transparent && requested !== "image/png" ? "image/png" : requested;
    }

    function composeMaskedCanvas(image, maskCanvas, color, smoothing, mime) {
        const { width, height } = getImageSize(image);
        if (width * height > 40000000) throw new Error("This photo is larger than the 40 megapixel processing limit.");
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = photoContext(canvas);
        context.drawImage(image, 0, 0, width, height);
        applyMask(context, width, height, maskCanvas, smoothing);
        if (color !== "transparent" || mime === "image/jpeg") fillBackground(context, width, height, color === "transparent" ? "#ffffff" : color);
        return canvas;
    }

    let backgroundRenderVersion = 0;
    async function renderBackgroundOutput() {
        if (!state.image || !state.maskCanvas || !state.maskEdited) return;
        clearOutput();
        const generation = state.generation;
        const operationVersion = state.operationVersion;
        const version = ++backgroundRenderVersion;
        const color = state.activeTab === "passport"
            ? (dom.passportTransparent.checked ? "transparent" : dom.passportBackground.value)
            : state.backgroundColor || dom.backgroundColor.value;
        const mime = chooseBackgroundOutput(dom.outputFormat.value, color);
        const smoothing = Number(dom.edgeSmoothing.value);
        const canvas = composeMaskedCanvas(state.image, state.maskCanvas, color, smoothing, mime);
        let blob;
        try {
            blob = await canvasBlob(canvas, mime, 0.94);
        } finally {
            clearCanvas(canvas);
        }
        if (generation !== state.generation || operationVersion !== state.operationVersion ||
            version !== backgroundRenderVersion) return;
        const size = getImageSize(state.image);
        replaceOutput(blob, mime,
            `${size.width} × ${size.height} px · ${color === "transparent" ? "transparent PNG" : `background ${color}`} · ${humanBytes(blob.size)}`);
        if (state.activeTab === "passport") dom.passportUseMask.checked = true;
    }

    function setBackgroundColor(color) {
        state.backgroundColor = color;
        if (color === "transparent") dom.outputFormat.value = "image/png";
        dom.backgroundColor.value = /^#[\da-f]{6}$/i.test(color) ? color : "#ffffff";
        dom.backgroundHex.value = color === "transparent" ? "transparent" : color.toUpperCase();
        document.querySelectorAll(".color-preset").forEach((button) => {
            button.classList.toggle("active", button.dataset.bg.toLowerCase() === color.toLowerCase());
        });
        if (state.maskCanvas && state.image && state.activeTab === "background") {
            safelyRenderBackgroundOutput();
        }
    }

    function setMaskBrushMode(mode) {
        state.maskMode = mode;
        dom.maskAction.value = mode;
        dom.maskModeStatus.textContent = mode === "restore"
            ? "Brush strokes restore subject pixels to the mask."
            : "Brush strokes remove background pixels from the mask.";
    }

    function getMaskPoint(event) {
        const rect = dom.maskCanvas.getBoundingClientRect();
        return {
            x: (event.clientX - rect.left) * dom.maskCanvas.width / rect.width,
            y: (event.clientY - rect.top) * dom.maskCanvas.height / rect.height
        };
    }

    function editMaskWithKeyboard(event) {
        if (!state.maskCanvas || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(event.key)) return;
        event.preventDefault();
        const rect = dom.maskCanvas.getBoundingClientRect();
        const step = event.shiftKey ? 1 : Math.max(2, Number(dom.maskBrush.value) / 2);
        const cursor = dom.maskCursor.style;
        let x = parseFloat(cursor.left || "50") * rect.width / 100;
        let y = parseFloat(cursor.top || "50") * rect.height / 100;
        if (event.key === "ArrowLeft") x -= step;
        if (event.key === "ArrowRight") x += step;
        if (event.key === "ArrowUp") y -= step;
        if (event.key === "ArrowDown") y += step;
        cursor.left = Math.max(0, Math.min(100, 100 * x / rect.width)) + "%";
        cursor.top = Math.max(0, Math.min(100, 100 * y / rect.height)) + "%";
        if (event.key === " ") {
            invalidateCurrentOutput();
            state.maskPointer = true;
            paintMask({ clientX: rect.left + x, clientY: rect.top + y });
            state.maskPointer = false;
            state.lastMaskPoint = null;
            if (state.activeTab === "background") safelyRenderBackgroundOutput();
        }
    }

    function paintMask(event) {
        if (!state.maskPointer || !state.maskCanvas) return;
        const context = photoContext(dom.maskCanvas);
        state.maskEdited = true;
        if (state.activeTab === "passport") dom.passportUseMask.checked = true;
        const point = getMaskPoint(event);
        const brush = Number(dom.maskBrush.value) * dom.maskCanvas.width / dom.maskCanvas.getBoundingClientRect().width;
        context.save();
        context.globalCompositeOperation = state.maskMode === "restore" ? "source-over" : "destination-out";
        context.strokeStyle = "rgba(255,255,255,1)";
        context.fillStyle = "rgba(255,255,255,1)";
        context.lineWidth = Math.max(1, brush);
        context.lineCap = "round";
        context.lineJoin = "round";
        if (state.lastMaskPoint) {
            context.beginPath();
            context.moveTo(state.lastMaskPoint.x, state.lastMaskPoint.y);
            context.lineTo(point.x, point.y);
            context.stroke();
        } else {
            context.beginPath();
            context.arc(point.x, point.y, Math.max(1, brush / 2), 0, Math.PI * 2);
            context.fill();
        }
        context.restore();
        state.lastMaskPoint = point;
    }

    async function getEditedCanvas(preview = false) {
        const original = getImageSize(state.image);
        if (!preview && original.width * original.height > 40000000) {
            throw new Error("This photo is larger than the 40 megapixel processing limit.");
        }
        if (!preview && (state.edits.highlights !== 0 || state.edits.shadows !== 0) &&
            original.width * original.height > 20000000) {
            throw new Error("Highlight and shadow adjustments are limited to 20 megapixels for browser memory safety.");
        }
        const ratio = preview ? Math.min(1, 900 / Math.max(original.width, original.height)) : 1;
        const rotation = ((state.edits.rotation % 360) + 360) % 360;
        const swaps = rotation === 90 || rotation === 270;
        const width = Math.max(1, Math.round((swaps ? original.height : original.width) * ratio));
        const height = Math.max(1, Math.round((swaps ? original.width : original.height) * ratio));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.save();
        context.translate(width / 2, height / 2);
        context.rotate(rotation * Math.PI / 180);
        context.scale(state.edits.flipX ? -1 : 1, 1);
        const scale = state.edits.zoom / 100;
        context.filter = editorFilter();
        context.drawImage(
            state.image,
            -original.width * ratio * scale / 2,
            -original.height * ratio * scale / 2,
            original.width * ratio * scale,
            original.height * ratio * scale
        );
        context.filter = "none";
        if (state.edits.warmth !== 0) {
            context.globalCompositeOperation = "soft-light";
            context.fillStyle = state.edits.warmth > 0
                ? `rgba(255, 145, 50, ${Math.abs(state.edits.warmth) / 170})`
                : `rgba(40, 100, 255, ${Math.abs(state.edits.warmth) / 210})`;
            context.fillRect(-width, -height, width * 2, height * 2);
        }
        context.restore();
        if (!preview && (state.edits.highlights !== 0 || state.edits.shadows !== 0)) {
            applyHighlightShadow(context, width, height);
        }
        if (!preview && state.edits.sharpness > 0) applySharpen(context, width, height, state.edits.sharpness);
        return canvas;
    }

    function editorFilter() {
        const exposure = Math.pow(2, state.edits.exposure);
        const brightness = Math.max(0, 100 * exposure + state.edits.brightness * 1.4);
        return `brightness(${brightness}%) contrast(${100 + state.edits.contrast * 1.5}%) saturate(${100 + state.edits.saturation}%)${state.edits.grayscale ? " grayscale(1)" : ""}`;
    }

    function applyHighlightShadow(context, width, height) {
        const imageData = context.getImageData(0, 0, width, height);
        const data = imageData.data;
        const highlights = state.edits.highlights / 100;
        const shadows = state.edits.shadows / 100;
        for (let index = 0; index < data.length; index += 4) {
            const luminance = (data[index] * 0.2126 + data[index + 1] * 0.7152 + data[index + 2] * 0.0722) / 255;
            const delta = (highlights * luminance * luminance + shadows * (1 - luminance) * (1 - luminance)) * 100;
            data[index] = Math.max(0, Math.min(255, data[index] + delta));
            data[index + 1] = Math.max(0, Math.min(255, data[index + 1] + delta));
            data[index + 2] = Math.max(0, Math.min(255, data[index + 2] + delta));
        }
        context.putImageData(imageData, 0, 0);
    }

    function applySharpen(context, width, height, value) {
        if (width * height > 20000000) throw new Error("Sharpness adjustment is limited to 20 megapixels for browser memory safety.");
        const imageData = context.getImageData(0, 0, width, height);
        const source = new Uint8ClampedArray(imageData.data);
        const strength = Math.min(0.7, value / 140);
        const data = imageData.data;
        for (let y = 1; y < height - 1; y += 1) {
            for (let x = 1; x < width - 1; x += 1) {
                const index = (y * width + x) * 4;
                for (let channel = 0; channel < 3; channel += 1) {
                    const neighbors = source[index - 4 + channel] + source[index + 4 + channel] +
                        source[index - width * 4 + channel] + source[index + width * 4 + channel];
                    data[index + channel] = Math.max(0, Math.min(255,
                        source[index + channel] * (1 + 4 * strength) - neighbors * strength));
                }
            }
        }
        context.putImageData(imageData, 0, 0);
    }

    function readEditControls() {
        ["brightness", "contrast", "saturation", "exposure", "sharpness", "warmth", "highlights", "shadows", "editorZoom"]
            .forEach((id) => {
                const key = id === "editorZoom" ? "zoom" : id;
                state.edits[key] = Number(dom[id].value);
                const outputId = id === "editorZoom" ? "editorZoomValue" : `${id}Value`;
                $(outputId).textContent = id === "editorZoom" ? `${dom[id].value}%` : dom[id].value;
            });
        state.edits.grayscale = dom.grayscale.checked;
    }

    function setEditControls() {
        Object.entries(state.edits).forEach(([key, value]) => {
            const id = key === "zoom" ? "editorZoom" : key;
            if (dom[id] && id !== "grayscale") dom[id].value = String(value);
        });
        dom.grayscale.checked = state.edits.grayscale;
        readEditControls();
    }

    function resetEditHistory() {
        state.editHistory = [JSON.stringify(state.edits)];
        state.editHistoryIndex = 0;
        updateButtons();
    }

    function commitEditHistory() {
        const snapshot = JSON.stringify(state.edits);
        if (state.editHistory[state.editHistoryIndex] === snapshot) return;
        state.editHistory = state.editHistory.slice(0, state.editHistoryIndex + 1);
        state.editHistory.push(snapshot);
        if (state.editHistory.length > 40) state.editHistory.shift();
        state.editHistoryIndex = state.editHistory.length - 1;
        updateButtons();
    }

    function scheduleEditHistory() {
        if (state.editHistoryTimer) window.clearTimeout(state.editHistoryTimer);
        state.editHistoryTimer = window.setTimeout(() => {
            state.editHistoryTimer = null;
            commitEditHistory();
        }, 350);
    }

    async function renderEditorPreview() {
        if (!state.image || state.activeTab !== "editor") return;
        const generation = state.generation;
        const version = ++state.editorPreviewVersion;
        clearOutput();
        const canvas = await getEditedCanvas(true);
        if (generation !== state.generation || version !== state.editorPreviewVersion) {
            clearCanvas(canvas);
            return;
        }
        dom.liveEditorPreview.width = canvas.width;
        dom.liveEditorPreview.height = canvas.height;
        dom.liveEditorPreview.getContext("2d").drawImage(canvas, 0, 0);
        dom.liveEditorPreview.hidden = false;
        dom.resultPlaceholder.hidden = true;
        dom.liveEditorPreview.style.filter = "none";
        clearCanvas(canvas);
    }

    async function createEditedPhoto() {
        if (!state.image) throw new Error("Select a photo before editing.");
        const operation = startOperation("Rendering edited photo...");
        const canvas = await getEditedCanvas(false);
        const dimensions = { width: canvas.width, height: canvas.height };
        const mime = dom.outputFormat.value;
        let blob;
        try {
            blob = await canvasBlob(canvas, mime, 0.92);
        } finally {
            clearCanvas(canvas);
        }
        if (!operation.isCurrent()) return;
        replaceOutput(blob, mime, `${dimensions.width} × ${dimensions.height} px · ${humanBytes(blob.size)}`);
        operation.finish();
    }

    function setDimensionInfo(message) {
        dom.resizeInfo.textContent = message;
    }

    function getResizeDimensions() {
        const width = Number(dom.resizeWidth.value);
        const height = Number(dom.resizeHeight.value);
        if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 8192 || height > 8192) {
            throw new Error("Enter output dimensions between 1 and 8192 pixels.");
        }
        if (width * height > 40000000) throw new Error("Requested resize exceeds 40 megapixels.");
        return { width, height };
    }

    function makeResizedCanvas() {
        const target = getResizeDimensions();
        const source = getImageSize(state.image);
        const canvas = document.createElement("canvas");
        canvas.width = target.width;
        canvas.height = target.height;
        const context = canvas.getContext("2d");
        const mode = dom.resizeMode.value;
        const maintain = dom.resizeKeepRatio.checked;
        if (mode === "pad") fillBackground(context, target.width, target.height, dom.resizeBackground.value);
        if (mode === "exact" && !maintain) {
            context.drawImage(state.image, 0, 0, target.width, target.height);
        } else {
            const scale = mode === "crop" ? Math.max(target.width / source.width, target.height / source.height) :
                Math.min(target.width / source.width, target.height / source.height);
            const drawWidth = source.width * scale;
            const drawHeight = source.height * scale;
            const x = mode === "crop" ? (target.width - drawWidth) / 2 : (target.width - drawWidth) / 2;
            const y = mode === "crop" ? (target.height - drawHeight) / 2 : (target.height - drawHeight) / 2;
            context.drawImage(state.image, x, y, drawWidth, drawHeight);
        }
        return { canvas, source, target };
    }

    async function createResizedPhoto() {
        if (!state.image) throw new Error("Select a photo before resizing.");
        const operation = startOperation("Resizing photo...");
        const { canvas, source, target } = makeResizedCanvas();
        const mime = dom.outputFormat.value;
        let blob;
        try {
            blob = await canvasBlob(canvas, mime, 0.92);
        } finally {
            clearCanvas(canvas);
        }
        if (!operation.isCurrent()) return;
        const message = `${source.width} × ${source.height} px → ${target.width} × ${target.height} px · ${humanBytes(blob.size)}`;
        setDimensionInfo(message);
        replaceOutput(blob, mime, message);
        operation.finish();
    }

    function getCompressionTarget() {
        if (dom.targetBytes.value !== "custom") return Number(dom.targetBytes.value);
        const customKb = Number(dom.customTargetKb.value);
        if (!Number.isFinite(customKb) || customKb < 1 || customKb > 50000) {
            throw new Error("Enter a custom target size between 1 and 50,000 KB.");
        }
        return Math.round(customKb * 1024);
    }

    async function encodeCanvas(canvas, mime, quality) {
        return canvasBlob(canvas, mime, quality);
    }

    async function compressCanvas(sourceCanvas, targetBytes, mime, maxQuality, allowResize, isCurrent) {
        let canvas = document.createElement("canvas");
        let scale = 1;
        let bestBlob = null;
        let bestDimensions = { width: sourceCanvas.width, height: sourceCanvas.height };
        try {
            while (true) {
                if (!isCurrent()) return null;
                canvas.width = Math.max(1, Math.round(sourceCanvas.width * scale));
                canvas.height = Math.max(1, Math.round(sourceCanvas.height * scale));
                const context = canvas.getContext("2d");
                context.clearRect(0, 0, canvas.width, canvas.height);
                context.drawImage(sourceCanvas, 0, 0, canvas.width, canvas.height);
                let smallest = null;
                for (let quality = maxQuality; quality >= 0.1; quality -= (mime === "image/png" ? 2 : 0.1)) {
                    const blob = await encodeCanvas(canvas, mime, Math.max(0.1, quality));
                    if (!smallest || blob.size < smallest.size) smallest = blob;
                    if (blob.size <= targetBytes) {
                        bestBlob = blob;
                        bestDimensions = { width: canvas.width, height: canvas.height };
                        break;
                    }
                    if (!isCurrent()) return null;
                }
                if (bestBlob || !allowResize || canvas.width <= 128 || canvas.height <= 128) {
                    if (!bestBlob) {
                        bestBlob = smallest;
                        bestDimensions = { width: canvas.width, height: canvas.height };
                    }
                    break;
                }
                scale *= 0.88;
            }
            return { blob: bestBlob, dimensions: bestDimensions };
        } finally {
            clearCanvas(canvas);
        }
    }

    async function createCompressedPhoto() {
        if (!state.image) throw new Error("Select a photo before compression.");
        const targetBytes = getCompressionTarget();
        const maxQuality = Number(dom.compressQuality.value) / 100;
        const mime = dom.compressFormat.value;
        const source = getImageSize(state.image);
        if (source.width * source.height > 40000000) throw new Error("This photo is larger than the 40 megapixel processing limit.");
        const operation = startOperation("Compressing photo...");
        const canvas = document.createElement("canvas");
        canvas.width = source.width;
        canvas.height = source.height;
        canvas.getContext("2d").drawImage(state.image, 0, 0);
        let result;
        try {
            result = await compressCanvas(canvas, targetBytes, mime, maxQuality,
                dom.allowCompressResize.checked, operation.isCurrent);
        } finally {
            clearCanvas(canvas);
        }
        if (!operation.isCurrent() || !result) return;
        const percent = ((state.inputFile.size - result.blob.size) / state.inputFile.size * 100).toFixed(1);
        const reached = result.blob.size <= targetBytes;
        const dimensionsReduced = result.dimensions.width !== source.width || result.dimensions.height !== source.height;
        const message = `${humanBytes(state.inputFile.size)} → ${humanBytes(result.blob.size)} (${percent}% size change) · ${result.dimensions.width} × ${result.dimensions.height} px · ${reached ? "target reached" : "best achievable at selected quality"}`;
        dom.compressInfo.textContent = `${message}${dimensionsReduced ? " · dimensions reduced because you allowed resizing" : ""}`;
        replaceOutput(result.blob, mime, message);
        operation.finish();
    }

    function getPaperSize() {
        const presets = {
            "4x6": [101.6, 152.4],
            "5x7": [127, 177.8],
            a4: [210, 297],
            a5: [148, 210],
            a3: [297, 420],
            letter: [215.9, 279.4]
        };
        let [width, height] = presets[dom.paperPreset.value] || [
            Number(dom.paperWidth.value), Number(dom.paperHeight.value)
        ];
        if (!Number.isFinite(width) || !Number.isFinite(height) || width < 30 || height < 30 || width > 1000 || height > 1000) {
            throw new Error("Enter valid paper dimensions between 30 and 1000 mm.");
        }
        if (dom.paperOrientation.value === "landscape" && height > width) [width, height] = [height, width];
        if (dom.paperOrientation.value === "portrait" && width > height) [width, height] = [height, width];
        return { width, height };
    }

    function getPrintLayout() {
        if (!state.printPhoto) throw new Error("Choose a print photo or use the current photo first.");
        const { width: paperWidth, height: paperHeight } = getPaperSize();
        const passportSize = getPassportSize();
        const photoWidth = passportSize.widthMm;
        const photoHeight = passportSize.heightMm;
        const spacing = Number(dom.photoSpacing.value);
        const margin = Number(dom.pageMargin.value);
        const requestedCopies = Number(dom.printCopies.value);
        if (!Number.isFinite(spacing) || spacing < 0 || spacing > 50 ||
            !Number.isFinite(margin) || margin < 0 || margin > 80 ||
            !Number.isInteger(requestedCopies) || requestedCopies < 1 || requestedCopies > 500) {
            throw new Error("Check spacing, margin, and copy count values.");
        }
        const usableWidth = paperWidth - margin * 2;
        const usableHeight = paperHeight - margin * 2;
        const columns = Math.floor((usableWidth + spacing) / (photoWidth + spacing));
        const rows = Math.floor((usableHeight + spacing) / (photoHeight + spacing));
        const perPage = columns * rows;
        if (columns < 1 || rows < 1 || perPage < 1) {
            throw new Error("The selected photo does not fit on this paper with the current margins.");
        }
        const copies = dom.printMaxFit.checked ? perPage : requestedCopies;
        const pages = Math.ceil(copies / perPage);
        return {
            paperWidth, paperHeight, photoWidth, photoHeight, spacing, margin,
            columns, rows, perPage, copies, pages, gridWidth: columns * photoWidth + (columns - 1) * spacing,
            gridHeight: rows * photoHeight + (rows - 1) * spacing
        };
    }

    function drawPrintLayout(context, canvasWidth, canvasHeight, layout, imageDataUrl, pageIndex) {
        const scaleX = canvasWidth / layout.paperWidth;
        const scaleY = canvasHeight / layout.paperHeight;
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvasWidth, canvasHeight);
        const startX = dom.printCenter.checked
            ? (layout.paperWidth - layout.gridWidth) / 2
            : layout.margin;
        const startY = dom.printCenter.checked
            ? (layout.paperHeight - layout.gridHeight) / 2
            : layout.margin;
        const firstCopy = pageIndex * layout.perPage;
        const remaining = Math.max(0, Math.min(layout.perPage, layout.copies - firstCopy));
        for (let index = 0; index < remaining; index += 1) {
            const column = index % layout.columns;
            const row = Math.floor(index / layout.columns);
            const x = (startX + column * (layout.photoWidth + layout.spacing)) * scaleX;
            const y = (startY + row * (layout.photoHeight + layout.spacing)) * scaleY;
            const width = layout.photoWidth * scaleX;
            const height = layout.photoHeight * scaleY;
            if (imageDataUrl) context.drawImage(imageDataUrl, x, y, width, height);
            if (dom.printBorders.checked) {
                context.strokeStyle = "#64748b";
                context.lineWidth = Math.max(0.5, scaleX * 0.15);
                context.strokeRect(x, y, width, height);
            }
            if (dom.printCutLines.checked) {
                const mark = Math.max(2, scaleX * 1.5);
                context.strokeStyle = "#202938";
                context.lineWidth = Math.max(0.35, scaleX * 0.12);
                context.beginPath();
                context.moveTo(x - mark, y); context.lineTo(x - 1, y);
                context.moveTo(x, y - mark); context.lineTo(x, y - 1);
                context.moveTo(x + width + 1, y); context.lineTo(x + width + mark, y);
                context.moveTo(x + width, y - mark); context.lineTo(x + width, y - 1);
                context.moveTo(x - mark, y + height); context.lineTo(x - 1, y + height);
                context.moveTo(x, y + height + 1); context.lineTo(x, y + height + mark);
                context.moveTo(x + width + 1, y + height); context.lineTo(x + width + mark, y + height);
                context.moveTo(x + width, y + height + 1); context.lineTo(x + width, y + height + mark);
                context.stroke();
            }
        }
    }

    async function getPrintPhotoDataUrl() {
        const image = await decodeFile(state.printPhoto.blob);
        try {
            const dimensions = getImageSize(image);
            if (dimensions.width * dimensions.height > 40000000) {
                throw new Error("The print photo is larger than the 40 megapixel processing limit.");
            }
            const canvas = document.createElement("canvas");
            canvas.width = dimensions.width;
            canvas.height = dimensions.height;
            const context = canvas.getContext("2d");
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, 0, 0);
            try {
                return canvas.toDataURL("image/jpeg", 0.96);
            } finally {
                clearCanvas(canvas);
            }
        } finally {
            closeImage(image);
        }
    }

    async function renderPrintSheetPreview() {
        if (!state.printPhoto || state.activeTab !== "print") return;
        const version = ++state.printPreviewVersion;
        const generation = state.generation;
        try {
            const layout = getPrintLayout();
            const dataUrl = await getPrintPhotoDataUrl();
            const image = new Image();
            image.src = dataUrl;
            if (typeof image.decode === "function") await image.decode();
            if (version !== state.printPreviewVersion || generation !== state.generation) return;
            const scale = Math.min(3, 520 / layout.paperWidth, 480 / layout.paperHeight);
            dom.printSheetCanvas.width = Math.max(1, Math.round(layout.paperWidth * scale));
            dom.printSheetCanvas.height = Math.max(1, Math.round(layout.paperHeight * scale));
            drawPrintLayout(dom.printSheetCanvas.getContext("2d"), dom.printSheetCanvas.width,
                dom.printSheetCanvas.height, layout, image, 0);
            dom.printSheetPreview.width = dom.printSheetCanvas.width;
            dom.printSheetPreview.height = dom.printSheetCanvas.height;
            dom.printSheetPreview.getContext("2d").drawImage(dom.printSheetCanvas, 0, 0);
            dom.printPreviewWrap.hidden = false;
            dom.printSheetCanvas.hidden = false;
            dom.passportSheetPlaceholder.hidden = true;
            dom.printPhotoStatus.textContent = `${state.printPhoto.name} · ${layout.copies} copies · ${layout.pages} page${layout.pages === 1 ? "" : "s"}`;
            dom.printLayoutInfo.textContent = `${layout.columns} across × ${layout.rows} down per page · ${layout.photoWidth.toFixed(1)} × ${layout.photoHeight.toFixed(1)} mm per photo · ${layout.paperWidth.toFixed(1)} × ${layout.paperHeight.toFixed(1)} mm`;
        } catch (error) {
            if (version === state.printPreviewVersion && generation === state.generation) {
                dom.printPhotoStatus.textContent = error.message || "Unable to preview print layout.";
                dom.printPreviewWrap.hidden = true;
            }
        }
    }

    async function createPrintSheet() {
        const layout = getPrintLayout();
        const operation = startOperation("Building print sheet...");
        const dataUrl = await getPrintPhotoDataUrl();
        if (!operation.isCurrent()) return;
        await toolLibrary("jspdf");
        if (!operation.isCurrent()) return;
        if (!window.jspdf || typeof window.jspdf.jsPDF !== "function") {
            throw new Error("The PDF export library is unavailable. Reload the page and retry.");
        }
        const doc = new window.jspdf.jsPDF({
            orientation: layout.paperWidth > layout.paperHeight ? "landscape" : "portrait",
            unit: "mm",
            format: [layout.paperWidth, layout.paperHeight],
            compress: true
        });
        const image = new Image();
        image.src = dataUrl;
        if (typeof image.decode === "function") await image.decode();
        for (let page = 0; page < layout.pages; page += 1) {
            if (!operation.isCurrent()) return;
            if (page > 0) doc.addPage([layout.paperWidth, layout.paperHeight],
                layout.paperWidth > layout.paperHeight ? "landscape" : "portrait");
            const startX = dom.printCenter.checked
                ? (layout.paperWidth - layout.gridWidth) / 2
                : layout.margin;
            const startY = dom.printCenter.checked
                ? (layout.paperHeight - layout.gridHeight) / 2
                : layout.margin;
            const firstCopy = page * layout.perPage;
            const remaining = Math.max(0, Math.min(layout.perPage, layout.copies - firstCopy));
            for (let index = 0; index < remaining; index += 1) {
                const column = index % layout.columns;
                const row = Math.floor(index / layout.columns);
                const x = startX + column * (layout.photoWidth + layout.spacing);
                const y = startY + row * (layout.photoHeight + layout.spacing);
                doc.addImage(dataUrl, "JPEG", x, y, layout.photoWidth, layout.photoHeight, undefined, "FAST");
                if (dom.printBorders.checked) {
                    doc.setDrawColor(100, 116, 139);
                    doc.setLineWidth(0.15);
                    doc.rect(x, y, layout.photoWidth, layout.photoHeight);
                }
                if (dom.printCutLines.checked) {
                    doc.setDrawColor(32, 41, 56);
                    doc.setLineWidth(0.12);
                    const mark = 1.5;
                    doc.line(x - mark, y, x - 0.2, y); doc.line(x, y - mark, x, y - 0.2);
                    doc.line(x + layout.photoWidth + 0.2, y, x + layout.photoWidth + mark, y);
                    doc.line(x + layout.photoWidth, y - mark, x + layout.photoWidth, y - 0.2);
                    doc.line(x - mark, y + layout.photoHeight, x - 0.2, y + layout.photoHeight);
                    doc.line(x, y + layout.photoHeight + 0.2, x, y + layout.photoHeight + mark);
                    doc.line(x + layout.photoWidth + 0.2, y + layout.photoHeight, x + layout.photoWidth + mark, y + layout.photoHeight);
                    doc.line(x + layout.photoWidth, y + layout.photoHeight + 0.2, x + layout.photoWidth, y + layout.photoHeight + mark);
                }
            }
        }
        const blob = doc.output("blob");
        if (!operation.isCurrent()) return;
        const name = outputName("application/pdf", state.printPhoto.name);
        replaceOutput(blob, "application/pdf",
            `${layout.paperWidth.toFixed(1)} × ${layout.paperHeight.toFixed(1)} mm · ${layout.copies} copies · ${layout.pages} page${layout.pages === 1 ? "" : "s"} · ${humanBytes(blob.size)}`,
            { name, kind: "print" });
        dom.printSheetPreview.hidden = false;
        dom.printSheetPreview.getContext("2d").drawImage(dom.printSheetCanvas, 0, 0);
        operation.finish();
    }

    function measureImage(image) {
        const source = getImageSize(image);
        const scale = Math.min(1, 512 / Math.max(source.width, source.height));
        const width = Math.max(1, Math.round(source.width * scale));
        const height = Math.max(1, Math.round(source.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(image, 0, 0, width, height);
        const pixels = context.getImageData(0, 0, width, height).data;
        let brightness = 0;
        const gray = new Float32Array(width * height);
        for (let i = 0, p = 0; i < pixels.length; i += 4, p += 1) {
            const value = pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722;
            gray[p] = value;
            brightness += value;
        }
        brightness /= Math.max(1, gray.length);
        let laplacianMean = 0;
        let laplacianSquareMean = 0;
        let count = 0;
        for (let y = 1; y < height - 1; y += 1) {
            for (let x = 1; x < width - 1; x += 1) {
                const index = y * width + x;
                const value = gray[index - width] + gray[index - 1] - 4 * gray[index] +
                    gray[index + 1] + gray[index + width];
                laplacianMean += value;
                laplacianSquareMean += value * value;
                count += 1;
            }
        }
        const laplacianVariance = count
            ? laplacianSquareMean / count - Math.pow(laplacianMean / count, 2)
            : 0;
        let borderSum = 0;
        let borderSquare = 0;
        let borderCount = 0;
        const stride = Math.max(1, Math.floor(Math.max(width, height) / 160));
        for (let x = 0; x < width; x += stride) {
            for (const y of [0, height - 1]) {
                const i = (y * width + x) * 4;
                const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
                borderSum += value;
                borderSquare += value * value;
                borderCount += 1;
            }
        }
        for (let y = stride; y < height - 1; y += stride) {
            for (const x of [0, width - 1]) {
                const i = (y * width + x) * 4;
                const value = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
                borderSum += value;
                borderSquare += value * value;
                borderCount += 1;
            }
        }
        const borderVariance = borderCount
            ? Math.max(0, borderSquare / borderCount - Math.pow(borderSum / borderCount, 2))
            : 0;
        clearCanvas(canvas);
        return {
            width: source.width,
            height: source.height,
            brightness,
            sharpness: Math.max(0, laplacianVariance),
            borderDeviation: Math.sqrt(borderVariance)
        };
    }

    function addQualityResult(message, warning = false) {
        const item = document.createElement("li");
        item.textContent = message;
        if (warning) item.className = "quality-warning";
        dom.qualityResults.appendChild(item);
    }

    async function checkPhotoQuality() {
        if (!state.image) throw new Error("Select a photo to check first.");
        const operation = startOperation("Measuring photo quality locally...");
        const measurements = measureImage(state.image);
        if (!operation.isCurrent()) return;
        const warnings = [];
        dom.qualityResults.replaceChildren();
        addQualityResult(`Image resolution: ${measurements.width} × ${measurements.height} pixels.`);
        try {
            const target = getPassportSize();
            const meetsTarget = measurements.width >= target.widthPx && measurements.height >= target.heightPx;
            addQualityResult(`At ${target.dpi} DPI, the selected ${target.widthMm.toFixed(1)} × ${target.heightMm.toFixed(1)} mm output needs ${target.widthPx} × ${target.heightPx} pixels; ${meetsTarget ? "the source has enough pixels" : "the source is below that pixel target"}.`, !meetsTarget);
            if (!meetsTarget) warnings.push("resolution");
        } catch (_error) {
            addQualityResult("Pixel target not measured: check the custom size and resolution settings.");
        }
        addQualityResult(`Average luminance: ${measurements.brightness.toFixed(0)}/255 (${measurements.brightness < 55 ? "dark" : measurements.brightness > 210 ? "bright" : "within the broad middle range"}).`,
            measurements.brightness < 55 || measurements.brightness > 210);
        if (measurements.brightness < 55 || measurements.brightness > 210) warnings.push("brightness");
        addQualityResult(`Edge-detail (Laplacian variance): ${measurements.sharpness.toFixed(1)}; higher values usually indicate more fine detail.`);
        if (measurements.sharpness < 80) {
            addQualityResult("Low edge detail can be consistent with blur; inspect the photo at full size.", true);
            warnings.push("sharpness");
        }
        addQualityResult(`Border brightness variation: ${measurements.borderDeviation.toFixed(1)}/255; this samples image edges as a rough background-uniformity estimate.`);
        if (measurements.borderDeviation > 45) {
            addQualityResult("The edges vary substantially; a plain-background requirement may need a closer manual check.", true);
            warnings.push("background");
        }
        let faceResult = "Face position was not checked.";
        try {
            const detections = await infer("face");
            if (!operation.isCurrent()) return;
            if (detections.length !== 1) {
                faceResult = detections.length === 0
                    ? "No face detected; ensure the face is visible and inspect the crop manually."
                    : `${detections.length} faces detected; a single-person photo may be required.`;
                addQualityResult(faceResult, true);
                warnings.push("face count");
            } else {
                const face = detections[0];
                const box = face.boundingBox;
                if (box) {
                    const centerX = (box.originX + box.width / 2) / measurements.width;
                    const centerY = (box.originY + box.height / 2) / measurements.height;
                    const headFraction = box.height / measurements.height;
                    const centered = Math.abs(centerX - 0.5) <= 0.18;
                    const headSize = headFraction >= 0.2 && headFraction <= 0.72;
                    const eyes = face.keypoints || [];
                    let eyeText = "";
                    if (eyes.length >= 2 && eyes[0].y !== undefined && eyes[1].y !== undefined) {
                        const eyeTilt = Math.abs(eyes[0].y - eyes[1].y) * measurements.height;
                        eyeText = ` Estimated eye-line tilt: ${eyeTilt.toFixed(0)} px.`;
                    }
                    faceResult = `One face detected; center at ${(centerX * 100).toFixed(0)}% × ${(centerY * 100).toFixed(0)}% of frame; face height ${(headFraction * 100).toFixed(0)}%.${eyeText}`;
                    if (!centered || !headSize) {
                        addQualityResult(faceResult, true);
                        addQualityResult(!centered ? "Face appears off-center; adjust the crop manually." : "Face scale is outside a broad suggested range; verify the issuer's photo rules.", true);
                        warnings.push("face position");
                    } else {
                        addQualityResult(faceResult);
                    }
                } else {
                    faceResult = "One face detected; face position could not be measured.";
                    addQualityResult(faceResult);
                }
            }
        } catch (error) {
            if (!operation.isCurrent()) return;
            faceResult = `Face detection unavailable: ${error.message || error}`;
            addQualityResult(faceResult, true);
            warnings.push("face check unavailable");
        }
        if (!operation.isCurrent()) return;
        dom.qualityStatus.textContent = warnings.length
            ? `Review suggested (${warnings.join(", ")}). These are technical measurements only, not a document acceptance decision.`
            : "No broad technical flags were measured. This does not guarantee acceptance; check the issuing authority's current rules.";
        operation.finish();
    }

    async function suggestFaceCrop() {
        if (!state.image || !state.cropper) throw new Error("Select a photo in Passport Photo Maker first.");
        const operation = startOperation("Detecting face position locally...");
        let detections;
        try {
            detections = await infer("face");
        } catch (error) {
            throw new Error(error.message + " You can still crop manually.");
        } finally {
            operation.finish();
        }
        if (!operation.isCurrent()) return;
        if (!detections.length) throw new Error("No face was detected. You can still adjust the crop manually.");
        if (detections.length > 1) throw new Error("More than one face was detected. Choose a single-person photo or crop manually.");
        const face = detections[0].boundingBox;
        if (!face) throw new Error("A face was detected, but its position could not be measured.");
        const ratio = currentCropAspect();
        const source = getImageSize(state.image);
        if (!Number.isFinite(ratio) || ratio <= 0) throw new Error("Set a valid photo size before suggesting a crop.");
        let height = face.height / 0.62;
        let width = height * ratio;
        if (width > source.width) {
            width = source.width;
            height = width / ratio;
        }
        if (height > source.height) {
            height = source.height;
            width = height * ratio;
        }
        let x = face.originX + face.width / 2 - width / 2;
        let y = face.originY - height * 0.11;
        x = Math.max(0, Math.min(source.width - width, x));
        y = Math.max(0, Math.min(source.height - height, y));
        state.cropper.setData({ x, y, width, height });
        toast("Suggested crop applied. Review and adjust it before creating the photo.");
    }

    initialize();
})();
