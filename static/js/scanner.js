(function () {
    "strict";

    const transferLimitMB = Number(document.currentScript.dataset.transferMb) || 10;
    const transferLimitBytes = transferLimitMB * 1024 * 1024;
    const state = {
        stream: null,
        facingMode: "environment",
        sourceImage: null,
        sourceUrl: null,
        cropPoints: null,
        pages: [],
        selectedPage: null,
        filter: "original",
        pdfBlob: null,
        pdfUrl: null,
        editingPage: null,
        cvReady: false,
        cvLoading: null,
        ocrWorking: false,
        processing: false
    };

    const $ = (id) => document.getElementById(id);
    const els = {};

    function init() {
        [
            "cameraVideo","cameraPlaceholder","scanGuide","cameraStatus","cameraBadge",
            "openCameraBtn","captureBtn","switchCameraBtn","closeCameraBtn","galleryBtn","galleryInput",
            "captureCanvas","editorWrap","editorStage","cropCanvas","editorHint",
            "rotateLeftBtn","rotateRightBtn","resetCropBtn","cancelEditBtn","applyPageBtn",
            "filterButtons","brightnessRange","contrastRange","sharpnessRange","brightnessValue","contrastValue","sharpnessValue",
            "ocrSelectedBtn","ocrArea","ocrText","ocrLanguage","copyOcrBtn","downloadOcrBtn","ocrAllBtn","ocrProgress","ocrProgressBar","ocrStatus","ocrPercent",
            "pageList","emptyPages","pageCount","settingsPageCount","clearPagesBtn",
            "pdfName","pageSize","orientation","margins","quality","pdfSize","pdfProgress","pdfProgressBar","pdfStatus","pdfPercent",
            "generatePdfBtn","sendPdfBtn","previewModal","pdfPreview","closePreviewBtn","openPdfBtn","downloadPdfBtn","previewSendBtn","toastRegion"
        ].forEach((id) => { els[id] = $(id); });

        const now = new Date();
        const stamp = now.getFullYear()
            + String(now.getMonth()+1).padStart(2,"0")
            + String(now.getDate()).padStart(2,"0")+"_"
            + String(now.getHours()).padStart(2,"0")
            + String(now.getMinutes()).padStart(2,"0")
            + String(now.getSeconds()).padStart(2,"0");
        els.pdfName.value = "QuickScan_" + stamp + ".pdf";

        els.openCameraBtn.addEventListener("click", openCamera);
        els.captureBtn.addEventListener("click", captureFrame);
        els.closeCameraBtn.addEventListener("click", closeCamera);
        els.switchCameraBtn.addEventListener("click", switchCamera);
        els.galleryBtn.addEventListener("click", () => els.galleryInput.click());
        els.galleryInput.addEventListener("change", importGallery);
        els.cancelEditBtn.addEventListener("click", cancelEditor);
        els.applyPageBtn.addEventListener("click", () => applyCurrentPage());
        els.rotateLeftBtn.addEventListener("click", () => rotateSource(-90));
        els.rotateRightBtn.addEventListener("click", () => rotateSource(90));
        els.resetCropBtn.addEventListener("click", resetCrop);
        els.filterButtons.addEventListener("click", filterClick);
        [els.brightnessRange,els.contrastRange,els.sharpnessRange].forEach((range) => {
            range.addEventListener("input", redrawEditor);
        });
        els.clearPagesBtn.addEventListener("click", clearPages);
        els.generatePdfBtn.addEventListener("click", generatePdf);
        els.sendPdfBtn.addEventListener("click", sendPdf);
        els.previewSendBtn.addEventListener("click", sendPdf);
        els.closePreviewBtn.addEventListener("click", closePreview);
        els.previewModal.addEventListener("click", (event) => {
            if (event.target === els.previewModal) closePreview();
        });
        els.ocrSelectedBtn.addEventListener("click", extractSelectedOcr);
        els.ocrAllBtn.addEventListener("click", extractAllOcr);
        els.copyOcrBtn.addEventListener("click", copyOcr);
        els.downloadOcrBtn.addEventListener("click", downloadOcr);
        [els.pdfName, els.pageSize, els.orientation, els.margins, els.quality].forEach((control) => {
            control.addEventListener("change", invalidatePdf);
        });

        window.addEventListener("pagehide", event => event.persisted ? closeCamera(false) : cleanup());
        window.addEventListener("resize", () => {
            if (state.sourceImage && els.editorWrap.classList.contains("active")) drawEditor();
        });
        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && els.previewModal.classList.contains("active")) closePreview();
        });
        document.addEventListener("visibilitychange", () => {
            if (document.hidden) closeCamera();
        });

        setupCameraFallback();
        updatePageUi();
    }

    function setupCameraFallback() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            els.cameraBadge.textContent = "Camera unavailable";
            els.cameraStatus.textContent = window.isSecureContext ?
                "Camera is unavailable in this browser. Import an image instead." :
                "Camera requires HTTPS or localhost. Gallery import remains available.";
            els.openCameraBtn.disabled = true;
        } else if (window.isSecureContext !== true) {
            els.cameraStatus.textContent = "Camera requires HTTPS or localhost. Gallery import remains available.";
        }
    }

    function toast(message, type) {
        const item = document.createElement("div");
        item.className = "toast " + (type || "");
        item.textContent = message;
        els.toastRegion.appendChild(item);
        setTimeout(() => item.remove(), 4200);
    }

    function setCameraStatus(message) {
        els.cameraStatus.textContent = message;
    }

    let cameraRequest = 0;
    async function openCamera() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            setCameraStatus("Camera unavailable. Import a photo from your gallery.");
            return;
        }
        if (window.isSecureContext !== true) {
            toast("Camera requires HTTPS or localhost. Import an image as fallback.", "error");
            return;
        }
        closeCamera(false);
        const request = cameraRequest;
        els.closeCameraBtn.disabled = false;
        setCameraStatus("Waiting for camera permission…");
        try {
            const constraints = {
                audio: false,
                video: {
                    facingMode: { ideal: state.facingMode },
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                }
            };
            const stream = await navigator.mediaDevices.getUserMedia(constraints);
            if (request !== cameraRequest) return stream.getTracks().forEach(track => track.stop());
            state.stream = stream;
            const track = stream.getVideoTracks()[0];
            track?.addEventListener("ended", () => {
                if (request !== cameraRequest) return;
                closeCamera(false);
                els.cameraBadge.textContent = "Camera unavailable";
                setCameraStatus("Camera disconnected. Reopen it or use the gallery.");
            }, {once:true});
            els.cameraVideo.srcObject = state.stream;
            await els.cameraVideo.play();
            if (request !== cameraRequest) return;
            if (track?.readyState !== "live" || !els.cameraVideo.videoWidth) throw new Error();
            els.cameraVideo.style.display = "block";
            els.cameraVideo.closest(".camera-wrap").classList.add("camera-active");
            els.cameraPlaceholder.style.display = "none";
            els.scanGuide.hidden = false;
            els.captureBtn.disabled = false;
            els.closeCameraBtn.disabled = false;
            els.switchCameraBtn.disabled = false;
            els.cameraBadge.textContent = "Camera active";
            setCameraStatus("Place the document inside the frame.");
        } catch (error) {
            if (request !== cameraRequest) return;
            closeCamera(false);
            els.cameraBadge.textContent = "Camera unavailable";
            const name = error && error.name ? error.name : "";
            if (name === "NotAllowedError") setCameraStatus("Camera permission denied. Use the gallery or allow camera access.");
            else if (name === "NotReadableError" || name === "NotFoundError") setCameraStatus("Camera unavailable or in use. Try the gallery.");
            else if (name === "OverconstrainedError") setCameraStatus("Preferred camera unavailable. Try switching cameras.");
            else setCameraStatus("Camera initialization failed.");
            toast("Unable to open the camera.", "error");
        }
    }

    async function switchCamera() {
        state.facingMode = state.facingMode === "environment" ? "user" : "environment";
        await openCamera();
    }

    function closeCamera(clearStatus = true) {
        cameraRequest++;
        if (state.stream) {
            state.stream.getTracks().forEach((track) => track.stop());
            state.stream = null;
        }
        els.cameraVideo.srcObject = null;
        els.cameraVideo.style.display = "none";
        els.cameraVideo.closest(".camera-wrap").classList.remove("camera-active");
        els.cameraPlaceholder.style.display = "grid";
        els.scanGuide.hidden = true;
        els.captureBtn.disabled = true;
        els.closeCameraBtn.disabled = true;
        els.switchCameraBtn.disabled = true;
        els.cameraBadge.textContent = "Camera off";
        if (clearStatus) setCameraStatus("Camera closed.");
    }

    function cleanup() {
        state.pages.forEach(page => URL.revokeObjectURL(page.url));
        closeCamera(false);
        if (state.sourceUrl) URL.revokeObjectURL(state.sourceUrl);
        if (state.pdfUrl) URL.revokeObjectURL(state.pdfUrl);
    }

    // Limit canvas memory on phones while keeping a single scale for both axes.
    function rasterSize(width, height) {
        const scale = Math.min(1, 16384 / Math.max(width,height), Math.sqrt(16777216 / (width*height)));
        return {width:Math.max(1, Math.round(width*scale)), height:Math.max(1, Math.round(height*scale))};
    }

    async function captureFrame() {
        const video = els.cameraVideo;
        if (!state.stream || !video.videoWidth || !video.videoHeight) {
            toast("Camera is not ready.", "error");
            return;
        }
        const stream = state.stream;
        els.captureBtn.disabled = true;
        try {
            let blob;
            // A still photo can have more detail than the live preview.
            if (window.ImageCapture?.prototype.takePhoto) {
                try {
                    blob = await new ImageCapture(stream.getVideoTracks()[0]).takePhoto();
                } catch { /* Some browsers expose ImageCapture only for certain cameras. */ }
            }
            if (stream !== state.stream) return;
            if (!blob) {
                const canvas = els.captureCanvas;
                const size = rasterSize(video.videoWidth,video.videoHeight);
                canvas.width = size.width;
                canvas.height = size.height;
                try {
                    canvas.getContext("2d").drawImage(video,0,0,size.width,size.height);
                    blob = await canvasToBlob(canvas,"image/png");
                } finally {
                    canvas.width = canvas.height = 0;
                }
            }
            if (stream === state.stream) await loadImageBlob(blob);
        } catch {
            toast("Could not capture an image.", "error");
        } finally {
            if (stream === state.stream) els.captureBtn.disabled = false;
        }
    }

    async function importGallery(event) {
        const files = Array.from(event.target.files || []);
        event.target.value = "";
        if (!files.length) return;
        closeCamera();
        const previousPages = state.pages.length;
        if (files.reduce((total, file) => total + file.size, 0) > transferLimitBytes) {
            toast("Import images totaling " + transferLimitMB + " MB or less at a time.", "error");
            return;
        }
        if (state.pages.length + files.length > 25) {
            toast("Maximum 25 scanned pages is supported.", "error");
            return;
        }
        for (const file of files) {
            if (!file.type.startsWith("image/")) {
                toast("Skipped a non-image file.", "error");
                continue;
            }
            try {
                await loadImageBlob(file, false);
                if (files.length === 1) await applyCurrentPage();
                else await applyCurrentPage(true);
            } catch (error) {
                toast("Could not import " + file.name + ".", "error");
            }
        }
        if (state.pages.length > previousPages && !els.cameraVideo.srcObject) setCameraStatus("Images imported · Camera off");
        els.editorWrap.classList.remove("active");
    }

    function loadImageBlob(blob, detectEdges, editingPage = null) {
        return new Promise((resolve, reject) => {
            if (state.sourceUrl) URL.revokeObjectURL(state.sourceUrl);
            const url = URL.createObjectURL(blob);
            const image = new Image();
            image.onload = () => {
                state.sourceUrl = url;
                state.sourceImage = image;
                state.editingPage = editingPage;
                els.applyPageBtn.lastChild.textContent = editingPage ? "Update Page" : "Apply Page";
                state.filter = "original";
                els.filterButtons.querySelectorAll(".filter-button").forEach((button) => {
                    button.classList.toggle("active", button.dataset.filter === "original");
                });
                els.brightnessRange.value = 0;
                els.contrastRange.value = 0;
                els.sharpnessRange.value = 0;
                els.brightnessValue.value = "0";
                els.contrastValue.value = "0";
                els.sharpnessValue.value = "0";
                initializeCrop(detectEdges !== false).then(resolve).catch(reject);
            };
            image.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error("Invalid image"));
            };
            image.src = url;
        });
    }

    async function initializeCrop(detectEdges) {
        els.editorWrap.classList.add("active");
        els.editorHint.textContent = "Detecting document edges...";
        resetCrop();
        if (detectEdges !== false) {
            try {
                await detectDocumentEdges();
            } catch (error) {
                resetCrop();
                toast("Automatic edge detection unavailable. Adjust the crop manually.", "error");
            }
        } else {
            els.editorHint.textContent = "Full image selected - drag corners if needed";
        }
        drawEditor();
        els.editorWrap.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function resetCrop() {
        if (!state.sourceImage) return;
        const w = state.sourceImage.naturalWidth;
        const h = state.sourceImage.naturalHeight;
        const insetX = 0;
        const insetY = 0;
        state.cropPoints = [
            {x: insetX, y: insetY},
            {x: w-insetX, y: insetY},
            {x: w-insetX, y: h-insetY},
            {x: insetX, y: h-insetY}
        ];
        els.editorHint.textContent = "Drag the four corners";
        drawEditor();
    }

    function fitSourceToCanvas() {
        const image = state.sourceImage;
        if (!image) return null;
        const stageRect = els.editorStage.getBoundingClientRect();
        const maxWidth = Math.min((stageRect.width || 800) - 28, 900);
        const maxHeight = 492;
        const scale = Math.min(maxWidth/image.naturalWidth, maxHeight/image.naturalHeight);
        const displayWidth = Math.max(1, Math.round(image.naturalWidth*scale));
        const displayHeight = Math.max(1, Math.round(image.naturalHeight*scale));
        els.cropCanvas.width = displayWidth;
        els.cropCanvas.height = displayHeight;
        els.editorStage.style.height = (displayHeight+28) + "px";
        return {displayWidth, displayHeight};
    }

    function redrawEditor() {
        els.brightnessValue.value = els.brightnessRange.value;
        els.contrastValue.value = els.contrastRange.value;
        els.sharpnessValue.value = els.sharpnessRange.value;
        drawEditor();
    }

    function drawEditor() {
        if (!state.sourceImage || !state.cropPoints) return;
        const fit = fitSourceToCanvas();
        const ctx = els.cropCanvas.getContext("2d");
        ctx.clearRect(0,0,fit.displayWidth,fit.displayHeight);
        ctx.drawImage(state.sourceImage,0,0,fit.displayWidth,fit.displayHeight);
        ctx.save();
        ctx.strokeStyle="#22c55e";
        ctx.lineWidth=3;
        ctx.beginPath();
        state.cropPoints.forEach((point,index) => {
            const x=point.x*fit.displayWidth/state.sourceImage.naturalWidth;
            const y=point.y*fit.displayHeight/state.sourceImage.naturalHeight;
            if(index===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
        });
        ctx.closePath();
        ctx.stroke();
        ctx.restore();

        const canvasRect=els.cropCanvas.getBoundingClientRect();
        const stageRect=els.editorStage.getBoundingClientRect();
        const handles=els.editorStage.querySelectorAll(".crop-handle");
        state.cropPoints.forEach((point,index) => {
            // Keep the captured pointer on the same handle throughout the drag.
            let handle=handles[index];
            if(!handle){
                handle=document.createElement("button");
                handle.type="button";
                handle.className="crop-handle";
                handle.setAttribute("aria-label","Document corner "+(index+1));
                els.editorStage.appendChild(handle);
                attachHandle(handle,index);
            }
            handle.style.left=(canvasRect.left-stageRect.left+point.x*canvasRect.width/state.sourceImage.naturalWidth)+"px";
            handle.style.top=(canvasRect.top-stageRect.top+point.y*canvasRect.height/state.sourceImage.naturalHeight)+"px";
        });
    }

    function attachHandle(handle,index) {
        let dragging=false;
        const move=(event)=>{
            if(!dragging || !state.sourceImage)return;
            event.preventDefault();
            const point=event.touches?event.touches[0]:event;
            const canvasRect=els.cropCanvas.getBoundingClientRect();
            const x=Math.max(0,Math.min(1,(point.clientX-canvasRect.left)/canvasRect.width))*state.sourceImage.naturalWidth;
            const y=Math.max(0,Math.min(1,(point.clientY-canvasRect.top)/canvasRect.height))*state.sourceImage.naturalHeight;
            const previous=state.cropPoints[index];
            state.cropPoints[index]={x,y};
            if(isCropValid()) drawEditor();
            else state.cropPoints[index]=previous;
        };
        const start=(event)=>{
            dragging=true;
            handle.setPointerCapture && handle.setPointerCapture(event.pointerId);
        };
        const stop=()=>{dragging=false;};
        handle.addEventListener("pointerdown",start);
        handle.addEventListener("pointermove",move);
        handle.addEventListener("pointerup",stop);
        handle.addEventListener("pointercancel",stop);
        handle.addEventListener("lostpointercapture",stop);
    }

    function isCropValid() {
        const p=state.cropPoints;
        if(p.some((q)=>q.x<0||q.y<0||q.x>state.sourceImage.naturalWidth||q.y>state.sourceImage.naturalHeight)) return false;
        const cross=(a,b,c)=> (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
        const signs=[];
        for(let i=0;i<4;i++) signs.push(cross(p[i],p[(i+1)%4],p[(i+2)%4]));
        return signs.every((v)=>v>0)||signs.every((v)=>v<0);
    }

    function rotateSource(degrees) {
        if (!state.sourceImage) return;
        const source=state.sourceImage;
        const canvas=document.createElement("canvas");
        if(degrees===90||degrees===-90){
            canvas.width=source.naturalHeight;
            canvas.height=source.naturalWidth;
        }else{
            canvas.width=source.naturalWidth;
            canvas.height=source.naturalHeight;
        }
        const ctx=canvas.getContext("2d");
        ctx.translate(canvas.width/2,canvas.height/2);
        ctx.rotate(degrees*Math.PI/180);
        ctx.drawImage(source,-source.naturalWidth/2,-source.naturalHeight/2);
        canvas.toBlob((blob)=>{
            if(blob && source===state.sourceImage) loadImageBlob(blob, false, state.editingPage);
        },"image/jpeg",0.92);
    }

    function filterClick(event) {
        const button=event.target.closest("[data-filter]");
        if(!button)return;
        state.filter=button.dataset.filter;
        els.filterButtons.querySelectorAll(".filter-button").forEach((item)=>item.classList.toggle("active",item===button));
        redrawEditor();
    }

    function getOrderedPoints(points) {
        const sum=points.map((p)=>({p,sum:p.x+p.y}));
        const diff=points.map((p)=>({p,diff:p.y-p.x}));
        const tl=sum.sort((a,b)=>a.sum-b.sum)[0].p;
        const br=sum.sort((a,b)=>b.sum-a.sum)[0].p;
        const tr=diff.sort((a,b)=>a.diff-b.diff)[0].p;
        const bl=diff.sort((a,b)=>b.diff-a.diff)[0].p;
        return [tl,tr,br,bl];
    }

    async function detectDocumentEdges() {
        if (!("cv" in window)) await loadOpenCv();
        if (!state.cvReady) throw new Error("OpenCV unavailable");
        const cv=window.cv;
        const canvas=document.createElement("canvas");
        const maxSide=900;
        const scale=Math.min(1,maxSide/Math.max(state.sourceImage.naturalWidth,state.sourceImage.naturalHeight));
        canvas.width=Math.round(state.sourceImage.naturalWidth*scale);
        canvas.height=Math.round(state.sourceImage.naturalHeight*scale);
        canvas.getContext("2d").drawImage(state.sourceImage,0,0,canvas.width,canvas.height);
        let src,dst,gray,blur,canny,contours,hierarchy;
        try {
            src=cv.imread(canvas);
            dst=new cv.Mat();
            gray=new cv.Mat();
            blur=new cv.Mat();
            canny=new cv.Mat();
            contours=new cv.MatVector();
            hierarchy=new cv.Mat();
            cv.cvtColor(src,gray,cv.COLOR_RGBA2GRAY);
            cv.GaussianBlur(gray,blur,new cv.Size(5,5),0,0,cv.BORDER_DEFAULT);
            cv.Canny(blur,canny,50,150);
            cv.findContours(canny,contours,hierarchy,cv.RETR_LIST,cv.CHAIN_APPROX_SIMPLE);
            let candidate=null;
            let candidateArea=canvas.width*canvas.height*0.18;
            for(let i=0;i<contours.size();i++){
                const contour=contours.get(i);
                const area=Math.abs(cv.contourArea(contour));
                const peri=cv.arcLength(contour,true);
                const approx=new cv.Mat();
                cv.approxPolyDP(contour,approx,0.02*peri,true);
                if(area>candidateArea && approx.rows===4){
                    const points=[];
                    for(let j=0;j<4;j++) points.push({x:approx.intPtr(j,0)[0]/scale,y:approx.intPtr(j,0)[1]/scale});
                    const ordered=getOrderedPoints(points);
                    if(isConvex(ordered)){candidate=ordered;candidateArea=area;}
                }
                approx.delete();
                contour.delete();
            }
            if(candidate){state.cropPoints=candidate;els.editorHint.textContent="Document boundary detected";}
        } finally {
            [src,dst,gray,blur,canny,contours,hierarchy].forEach((mat)=>{if(mat&&mat.delete)mat.delete();});
        }
    }

    function isConvex(points) {
        const cross=(a,b,c)=> (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
        const signs=[];
        for(let i=0;i<4;i++) signs.push(cross(points[i],points[(i+1)%4],points[(i+2)%4]));
        return signs.every((v)=>v>0)||signs.every((v)=>v<0);
    }

    function loadOpenCv() {
        if(state.cvLoading)return state.cvLoading;
        state.cvLoading=new Promise((resolve,reject)=>{
            if(window.cv&&window.cv.Mat){state.cvReady=true;resolve();return;}
            const script=document.createElement("script");
            script.src="https://docs.opencv.org/4.10.0/opencv.js";
            script.onload=()=>{
                const check=()=>{if(window.cv&&(window.cv.Mat||window.cv instanceof Promise)){if(window.cv instanceof Promise)window.cv.then((cv)=>{window.cv=cv;state.cvReady=true;resolve();}).catch(reject);else{state.cvReady=true;resolve();}}else setTimeout(check,100);};
                check();
            };
            script.onerror=()=>reject(new Error("OpenCV failed to load"));
            document.head.appendChild(script);
        });
        return state.cvLoading;
    }

    function solveHomography(source,destination) {
        const a=[],b=[];
        for(let i=0;i<4;i++){
            const s=source[i],d=destination[i];
            a.push([s.x,s.y,1,0,0,0,-d.x*s.x,-d.x*s.y]);b.push(d.x);
            a.push([0,0,0,s.x,s.y,1,-d.y*s.x,-d.y*s.y]);b.push(d.y);
        }
        for(let i=0;i<8;i++){
            let pivot=i;
            for(let j=i+1;j<8;j++) if(Math.abs(a[j][i])>Math.abs(a[pivot][i]))pivot=j;
            [a[i],a[pivot]]=[a[pivot],a[i]];
            [b[i],b[pivot]]=[b[pivot],b[i]];
            const div=a[i][i]||1;
            for(let k=i;k<8;k++)a[i][k]/=div;
            b[i]/=div;
            for(let j=0;j<8;j++){
                if(j===i)continue;
                const factor=a[j][i];
                for(let k=i;k<8;k++)a[j][k]-=factor*a[i][k];
                b[j]-=factor*b[i];
            }
        }
        const h=b.concat([1]);
        return h;
    }

    function perspectiveWarp(image,points) {
        const [tl,tr,br,bl]=points;
        const width=Math.max(distance(tl,tr),distance(bl,br));
        const height=Math.max(distance(tl,bl),distance(tr,br));
        const {width:outW,height:outH}=rasterSize(width,height);
        const output=document.createElement("canvas");
        output.width=outW;
        output.height=outH;
        const outCtx=output.getContext("2d");
        // Full photos and rectangular selections need no perspective resampling.
        if(tl.x===bl.x && tr.x===br.x && tl.y===tr.y && bl.y===br.y){
            outCtx.fillStyle="white";
            outCtx.fillRect(0,0,outW,outH);
            outCtx.imageSmoothingQuality="high";
            outCtx.drawImage(image,tl.x,tl.y,width,height,0,0,outW,outH);
            return output;
        }

        const sourceCanvas=document.createElement("canvas");
        const {width:sw,height:sh}=rasterSize(image.naturalWidth,image.naturalHeight);
        sourceCanvas.width=sw;
        sourceCanvas.height=sh;
        const srcCtx=sourceCanvas.getContext("2d");
        srcCtx.fillStyle="white";
        srcCtx.fillRect(0,0,sw,sh);
        srcCtx.drawImage(image,0,0,sw,sh);
        const pixels=srcCtx.getImageData(0,0,sw,sh).data;
        sourceCanvas.width=sourceCanvas.height=0;
        // Map each output pixel centre back to the selected source quadrilateral.
        // Crop coordinates describe edges, while pixel indices start at the first centre.
        const destination=[{x:0,y:0},{x:outW,y:0},{x:outW,y:outH},{x:0,y:outH}];
        const h=solveHomography(destination,points.map(p=>({
            x:p.x*sw/image.naturalWidth,y:p.y*sh/image.naturalHeight
        })));
        const outData=outCtx.createImageData(outW,outH);
        for(let y=0;y<outH;y++){
            for(let x=0;x<outW;x++){
                const u=x+.5,v=y+.5;
                const den=h[6]*u+h[7]*v+h[8];
                const sx=Math.max(0,Math.min(sw-1,(h[0]*u+h[1]*v+h[2])/den-.5));
                const sy=Math.max(0,Math.min(sh-1,(h[3]*u+h[4]*v+h[5])/den-.5));
                const ix=Math.floor(sx),iy=Math.floor(sy);
                const dx=sx-ix,dy=sy-iy;
                const a=(iy*sw+ix)*4,b=ix+1<sw?a+4:a;
                const next=iy+1<sh?sw*4:0;
                const oi=(y*outW+x)*4;
                for(let c=0;c<3;c++){
                    const top=pixels[a+c]*(1-dx)+pixels[b+c]*dx;
                    const bottom=pixels[a+next+c]*(1-dx)+pixels[b+next+c]*dx;
                    outData.data[oi+c]=top*(1-dy)+bottom*dy;
                }
                outData.data[oi+3]=255;
            }
        }
        outCtx.putImageData(outData,0,0);
        return output;
    }

    function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}

    function applyFilter(canvas) {
        if(state.filter==="original" && !Number(els.brightnessRange.value) && !Number(els.contrastRange.value) &&
            !Number(els.sharpnessRange.value)) return;
        const ctx=canvas.getContext("2d");
        const imageData=ctx.getImageData(0,0,canvas.width,canvas.height);
        const data=imageData.data;
        const brightness=Number(els.brightnessRange.value);
        const contrast=Number(els.contrastRange.value);
        const contrastFactor=(259*(contrast+255))/(255*(259-contrast));
        for(let i=0;i<data.length;i+=4){
            let r=data[i],g=data[i+1],b=data[i+2];
            if(state.filter==="gray"||state.filter==="bw"){
                const gray=(r*.299+g*.587+b*.114);
                r=g=b=state.filter==="bw"?(gray>150?255:0):gray;
            }else if(state.filter==="auto"){
                r=contrastFactor*(r-128)+128+brightness;
                g=contrastFactor*(g-128)+128+brightness;
                b=contrastFactor*(b-128)+128+brightness;
            }else if(state.filter==="color"){
                r=r*1.08+brightness;g=g*1.04+brightness;b=b*.98+brightness;
            }else if(state.filter==="contrast"){
                r=contrastFactor*(r-128)+128+brightness;
                g=contrastFactor*(g-128)+128+brightness;
                b=contrastFactor*(b-128)+128+brightness;
            }else{
                r=r+brightness;g=g+brightness;b=b+brightness;
            }
            data[i]=Math.max(0,Math.min(255,r));
            data[i+1]=Math.max(0,Math.min(255,g));
            data[i+2]=Math.max(0,Math.min(255,b));
        }
        ctx.putImageData(imageData,0,0);
        const sharpness=Number(els.sharpnessRange.value);
        if(sharpness>0){
            const original=ctx.getImageData(0,0,canvas.width,canvas.height);
            const result=new ImageData(new Uint8ClampedArray(original.data),original.width,original.height);
            const amount=sharpness/100;
            for(let y=1;y<canvas.height-1;y++){
                for(let x=1;x<canvas.width-1;x++){
                    const i=(y*canvas.width+x)*4;
                    for(let c=0;c<3;c++){
                        const center=original.data[i+c];
                        const neighbor=(
                            original.data[((y-1)*canvas.width+x)*4+c]+
                            original.data[((y+1)*canvas.width+x)*4+c]+
                            original.data[(y*canvas.width+x-1)*4+c]+
                            original.data[(y*canvas.width+x+1)*4+c]
                        )/4;
                        result.data[i+c]=Math.max(0,Math.min(255,center+(center-neighbor)*amount));
                    }
                }
            }
            ctx.putImageData(result,0,0);
        }
    }

    async function applyCurrentPage(silent) {
        if(!state.sourceImage||!state.cropPoints)return;
        if(!isCropValid())return toast("Adjust the four corners before applying the page.","error");
        const original=state.editingPage, source=state.sourceImage;
        if(state.pages.length>=25&&!original){
            toast("Maximum 25 scanned pages is supported.","error");
            return;
        }
        try {
            const warped=perspectiveWarp(state.sourceImage,state.cropPoints);
            applyFilter(warped);
            const quality=0.94;
            const blob=await canvasToBlob(warped,"image/jpeg",quality);
            const {width,height}=warped;
            warped.width=warped.height=0;
            if (source!==state.sourceImage) return;
            const index=original ? state.pages.indexOf(original) : state.pages.length;
            if(index < 0) {cancelEditor();return;}
            const url=URL.createObjectURL(blob);
            const page={blob,url,width,height,filter:state.filter,name:"Page "+(index+1)};
            if(original) URL.revokeObjectURL(original.url);
            state.pages[index]=page;
            state.selectedPage=index;
            cancelEditor();
            invalidatePdf();
            updatePageUi();
            if(!silent)toast(original ? "Page updated." : "Page added successfully.","success");
        }catch(error){
            toast("Could not process this page.","error");
        }
    }

    function canvasToBlob(canvas,type,quality){
        return new Promise((resolve,reject)=>canvas.toBlob((blob)=>blob?resolve(blob):reject(new Error("Canvas export failed")),type,quality));
    }

    function updatePageUi(){
        els.pageList.querySelectorAll(".page-card").forEach((card)=>card.remove());
        const hasPages=state.pages.length>0;
        els.emptyPages.hidden=hasPages;
        els.pageCount.textContent=state.pages.length+" "+(state.pages.length===1?"page":"pages");
        els.settingsPageCount.textContent=String(state.pages.length);
        els.clearPagesBtn.disabled=!hasPages;
        els.generatePdfBtn.disabled=!hasPages||state.processing;
        els.ocrSelectedBtn.disabled=!hasPages||state.ocrWorking;
        els.ocrAllBtn.disabled = els.ocrSelectedBtn.disabled;
        if (!hasPages) {
            els.ocrText.value = "";
            els.ocrArea.classList.remove("active");
            els.ocrProgress.classList.remove("active");
        }
        els.sendPdfBtn.disabled=!state.pdfBlob;

        state.pages.forEach((page,index)=>{
            const card=document.createElement("article");
            card.className="page-card"+(index===state.selectedPage?" active":"");
            const img=document.createElement("img");
            img.className="page-thumb";
            img.draggable=false;
            img.loading="lazy";
            card.draggable=true;
            card.addEventListener("dragstart", event => {
                event.dataTransfer.effectAllowed="move";
                event.dataTransfer.setData("application/x-quickscan-page",String(index));
            });
            card.addEventListener("dragover", event => {
                if (event.dataTransfer.types.includes("application/x-quickscan-page")) event.preventDefault();
            });
            card.addEventListener("drop", event => {
                event.preventDefault();
                const from=event.dataTransfer.getData("application/x-quickscan-page");
                if (/^\d+$/.test(from)) movePage(Number(from),index);
            });
            img.src=page.url;
            img.alt="Scanned page "+(index+1);
            const meta=document.createElement("div");
            meta.className="page-meta";
            const label=document.createElement("span");
            label.textContent="Page "+(index+1);
            meta.appendChild(label);
            const actions=document.createElement("div");
            actions.className="page-actions";
            actions.append(document.getElementById("pageActions").content.cloneNode(true));
            for (const button of actions.querySelectorAll("button")) {
                button.addEventListener("click", () => pageAction(index, button.dataset.pageAction));
            }
            card.append(img,meta,actions);
            els.pageList.appendChild(card);
        });
    }

    function movePage(index,target){
        if (state.processing || !state.pages[index] || !state.pages[target] || index===target) return;
        const [page]=state.pages.splice(index,1);
        state.pages.splice(target,0,page);
        state.selectedPage=target;
        invalidatePdf();
        updatePageUi();
        toast("Moved to page "+(target+1)+".","success");
    }

    async function pageAction(index,action){
        if (state.processing) return;
        if(action==="edit"){
            const page=state.pages[index];
            try { await loadImageBlob(page.blob,false,page); }
            catch { toast("Cannot open this page.","error"); }
            return;
        }
        if(action==="preview"){state.selectedPage=index;updatePageUi();openSinglePreview(index);return;}
        if(action==="up"||action==="down"){
            const target=action==="up"?index-1:index+1;
            return movePage(index,target);
        }
        if(action==="delete"){
            if(!window.confirm("Delete this scanned page?"))return;
            if (state.editingPage===state.pages[index]) cancelEditor();
            URL.revokeObjectURL(state.pages[index].url);
            state.pages.splice(index,1);
            state.selectedPage=Math.min(index,state.pages.length-1);
            invalidatePdf();
        }else if(action==="left"||action==="right"){
            await rotatePage(index,action==="right"?90:-90);
        }
        updatePageUi();
    }

    function openSinglePreview(index){
        const page=state.pages[index];
        window.open(page.url,"_blank","noopener");
    }

    async function rotatePage(index,degrees){
        const page=state.pages[index];
        const image=await blobToImage(page.blob);
        const canvas=document.createElement("canvas");
        canvas.width=degrees===90||degrees===-90?image.naturalHeight:image.naturalWidth;
        canvas.height=degrees===90||degrees===-90?image.naturalWidth:image.naturalHeight;
        const ctx=canvas.getContext("2d");
        ctx.translate(canvas.width/2,canvas.height/2);
        ctx.rotate(degrees*Math.PI/180);
        ctx.drawImage(image,-image.naturalWidth/2,-image.naturalHeight/2);
        const blob=await canvasToBlob(canvas,"image/jpeg",0.94);
        URL.revokeObjectURL(page.url);
        state.pages[index]={...page,blob,url:URL.createObjectURL(blob),width:canvas.width,height:canvas.height};
        invalidatePdf();
    }

    function blobToImage(blob){
        return new Promise((resolve,reject)=>{
            const url=URL.createObjectURL(blob);
            const image=new Image();
            image.onload=()=>{URL.revokeObjectURL(url);resolve(image);};
            image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("Cannot read this image."));};
            image.src=url;
        });
    }

    function clearPages(){
        if(!state.pages.length)return;
        if(!window.confirm("Clear all scanned pages? This cannot be undone."))return;
        state.pages.forEach((page)=>URL.revokeObjectURL(page.url));
        state.pages=[];
        state.selectedPage=null;
        invalidatePdf();
        updatePageUi();
        toast("All scanned pages cleared.");
    }

    function cancelEditor(){
        els.editorWrap.classList.remove("active");
        state.sourceImage=null;
        state.editingPage=null;
        if(state.sourceUrl){URL.revokeObjectURL(state.sourceUrl);state.sourceUrl=null;}
    }

    function sanitizeFilename(name){
        let clean=(name||"QuickScan.pdf").trim().replace(/[^a-zA-Z0-9_.-]+/g,"_").replace(/^\.+/,"");
        clean=clean.replace(/\.pdf$/i,"");
        return (clean||"QuickScan")+".pdf";
    }

    let pdfVersion=0;
    function invalidatePdf(){
        ++pdfVersion;
        els.pdfPreview.removeAttribute("src");
        els.downloadPdfBtn.removeAttribute("href");
        els.openPdfBtn.removeAttribute("href");
        if(state.pdfUrl){URL.revokeObjectURL(state.pdfUrl);state.pdfUrl=null;}
        state.pdfBlob=null;
        els.pdfSize.textContent="Not generated";
        els.sendPdfBtn.disabled=true;
        els.previewSendBtn.disabled=true;
    }

    async function generatePdf(){
        if (state.processing) return;
        const version=++pdfVersion;
        if(!state.pages.length){toast("Add at least one scanned page.","error");return;}
        state.processing=true;
        els.generatePdfBtn.disabled=true;
        els.pdfProgress.classList.add("active");
        els.pdfProgressBar.value=0;
        els.pdfStatus.textContent="Preparing PDF...";
        try {
            const {jsPDF}=await toolLibrary("jspdf");
            const margin=Number(els.margins.value)*72/25.4;
            const quality=Number(els.quality.value);
            const getPageSettings=(page)=>{
                const selected=els.orientation.value;
                const orientation=selected==="auto" ? (page.height>=page.width?"portrait":"landscape") : selected;
                // Original size uses 96 pixels per inch, plus any requested margins.
                const format=els.pageSize.value==="original"
                    ? [page.width*72/96+2*margin,page.height*72/96+2*margin]
                    : els.pageSize.value;
                return {orientation,format};
            };
            const pdf=new jsPDF({...getPageSettings(state.pages[0]),unit:"pt",compress:true});
            for(let i=0;i<state.pages.length;i++){
                els.pdfStatus.textContent="Processing page "+(i+1)+" of "+state.pages.length;
                els.pdfPercent.textContent=Math.round(((i+1)/state.pages.length)*100)+"%";
                els.pdfProgressBar.value=(i+1)/state.pages.length*100;
                const page=state.pages[i];
                const pageSettings=getPageSettings(page);
                if(i>0) pdf.addPage(pageSettings.format,pageSettings.orientation);
                const pageWidth=pdf.internal.pageSize.getWidth();
                const pageHeight=pdf.internal.pageSize.getHeight();
                const maxWidth=pageWidth-margin*2;
                const maxHeight=pageHeight-margin*2;
                const scale=Math.min(maxWidth/page.width,maxHeight/page.height);
                const width=page.width*scale;
                const height=page.height*scale;
                const x=(pageWidth-width)/2;
                const y=(pageHeight-height)/2;
                // The applied page is already a high-quality, metadata-free JPEG.
                let encoded=page.blob;
                if(quality<0.92){
                    const image=await blobToImage(page.blob);
                    const pageCanvas=document.createElement("canvas");
                    pageCanvas.width=page.width;
                    pageCanvas.height=page.height;
                    pageCanvas.getContext("2d").drawImage(image,0,0);
                    encoded=await canvasToBlob(pageCanvas,"image/jpeg",quality);
                    pageCanvas.width=pageCanvas.height=0;
                }
                if (version!==pdfVersion) return;
                pdf.addImage(new Uint8Array(await encoded.arrayBuffer()),"JPEG",x,y,width,height,undefined,"FAST");
                await new Promise((resolve)=>setTimeout(resolve,5));
            }
            if (version!==pdfVersion) {
                els.pdfStatus.textContent="Pages or settings changed. Generate the PDF again.";
                return;
            }
            const blob=pdf.output("blob");
            if(state.pdfUrl)URL.revokeObjectURL(state.pdfUrl);
            state.pdfBlob=blob;
            state.pdfUrl=URL.createObjectURL(blob);
            els.pdfSize.textContent=formatSize(blob.size);
            els.pdfStatus.textContent="PDF ready";
            els.pdfPercent.textContent="100%";
            els.pdfProgressBar.value=100;
            els.sendPdfBtn.disabled=false;
            els.previewSendBtn.disabled=false;
            showPreview();
            toast("PDF generated successfully.","success");
        }catch(error){
            els.pdfStatus.textContent="PDF generation failed";
            toast("Could not generate the PDF: "+(error&&error.message?error.message:"Unexpected error"),"error");
        }finally{
            state.processing=false;
            els.generatePdfBtn.disabled=state.pages.length===0;
        }
    }

    function showPreview(){
        if(!state.pdfUrl)return;
        const filename=sanitizeFilename(els.pdfName.value);
        els.pdfPreview.src=state.pdfUrl;
        els.openPdfBtn.href=state.pdfUrl;
        els.downloadPdfBtn.href=state.pdfUrl;
        els.downloadPdfBtn.download=filename;
        els.previewModal.classList.add("active");
    }

    function closePreview(){els.previewModal.classList.remove("active");}

    function formatSize(bytes){
        if(bytes<1024)return bytes+" B";
        if(bytes<1024*1024)return (bytes/1024).toFixed(1)+" KB";
        return (bytes/(1024*1024)).toFixed(2)+" MB";
    }

    async function sendPdf(){
        if(!state.pdfBlob){toast("Generate the PDF first.","error");return;}
        if(state.pdfBlob.size > transferLimitBytes){toast("PDF exceeds the " + transferLimitMB + " MB transfer limit.","error");return;}
        const filename=sanitizeFilename(els.pdfName.value);
        const file=new File([state.pdfBlob],filename,{type:"application/pdf",lastModified:Date.now()});
        try { window.forwardFiles([file]); }
        catch (error) { toast(error.message,"error"); }
    }

    function extractSelectedOcr(){
        const page = state.pages[state.selectedPage ?? 0];
        return runOcr(page ? [page] : []);
    }

    function extractAllOcr(){
        return runOcr(state.pages.slice());
    }

    let ocrLibrary;
    function loadOcrLibrary() {
        if (window.Tesseract) return Promise.resolve();
        if (!ocrLibrary) {
            ocrLibrary = new Promise((resolve, reject) => {
                const script = document.createElement("script");
                script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
                script.crossOrigin = "anonymous";
                script.referrerPolicy = "no-referrer";
                script.onload = () => window.Tesseract ? resolve() : reject(new Error("OCR unavailable"));
                script.onerror = reject;
                document.head.append(script);
            }).catch(error => { ocrLibrary = null; throw error; });
        }
        return ocrLibrary;
    }

    async function runOcr(pages){
        if (state.ocrWorking || !pages.length) return;
        const unchanged = () => pages.length === 1 ? state.pages.includes(pages[0]) :
            pages.length === state.pages.length && pages.every((page, i) => state.pages[i] === page);
        let worker;
        state.ocrWorking = true;
        els.ocrSelectedBtn.disabled = els.ocrAllBtn.disabled = els.ocrLanguage.disabled = true;
        els.ocrArea.classList.add("active");
        els.ocrProgress.classList.add("active");
        els.ocrProgressBar.value = 0;
        els.ocrPercent.textContent = "0%";
        els.ocrStatus.textContent = "Loading OCR…";
        try {
            await loadOcrLibrary();
            const output = [];
            worker = await window.Tesseract.createWorker(els.ocrLanguage.value, 1, {
                logger: message => {
                    if (message.status !== "recognizing text") return;
                    const percent = Math.round(100 * (output.length + (message.progress || 0)) / pages.length);
                    els.ocrProgressBar.value = percent;
                    els.ocrPercent.textContent = percent + "%";
                }
            });
            for (const page of pages) {
                if (!unchanged()) throw new Error();
                els.ocrStatus.textContent = "Extracting page " + (output.length + 1) + " of " + pages.length;
                // Automatic layout separates headings and body text. Retain
                // single-block recognition as a fallback for sparse scans.
                await worker.setParameters({tessedit_pageseg_mode:"3", tessedit_do_invert:"1"});
                let {data} = await worker.recognize(page.blob, {rotateAuto:true});
                if (!data.text.trim()) {
                    await worker.setParameters({tessedit_pageseg_mode:"6"});
                    data = (await worker.recognize(page.blob)).data;
                }
                if (!unchanged()) throw new Error();
                const prefix = pages.length === 1 ? "" : "Page " + (output.length + 1) + "\n";
                output.push(prefix + (data.text.trim() || "[No readable text]"));
            }
            els.ocrText.value = output.join("\n\n");
            els.ocrStatus.textContent = "OCR complete. Check the text against the original.";
            els.ocrProgressBar.value = 100;
            els.ocrPercent.textContent = "100%";
        } catch {
            const message = unchanged() ?
                "OCR failed. Check your connection and try one clear page. Earlier text is unchanged." :
                "Pages changed. Run text extraction again.";
            els.ocrStatus.textContent = message;
            toast(message, "error");
        } finally {
            if (worker) await worker.terminate().catch(()=>{});
            state.ocrWorking = false;
            els.ocrAllBtn.disabled = els.ocrSelectedBtn.disabled = !state.pages.length;
            els.ocrLanguage.disabled = false;
        }
    }

    async function copyOcr(){
        if(!els.ocrText.value){toast("No extracted text to copy.","error");return;}
        try{await navigator.clipboard.writeText(els.ocrText.value);toast("Text copied.","success");}
        catch(error){toast("Clipboard access was denied.","error");}
    }

    function downloadOcr(){
        if(!els.ocrText.value){toast("No extracted text to download.","error");return;}
        const blob=new Blob([els.ocrText.value],{type:"text/plain;charset=utf-8"});
        const url=URL.createObjectURL(blob);
        const link=document.createElement("a");
        link.href=url;
        link.download="QuickScan_extracted_text.txt";
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
    }

    document.addEventListener("DOMContentLoaded",init);
})();
