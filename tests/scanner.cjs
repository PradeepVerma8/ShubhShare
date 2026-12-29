// Verify the pixels of exported PDFs independently of QuickScan's preview.
require("./transfer_browser.cjs")(async ({openPage, evaluate, size, shot, sleep, send, assert}) => {
    const wait = async expression => {
        for (let i = 0; i < 200; i++) {
            if (await evaluate(expression)) return
            await sleep(80)
        }
        throw Error("Timed out waiting for " + expression)
    }
    await send("Emulation.setEmulatedMedia", {features:[{name:"prefers-reduced-motion",value:"reduce"}]})
    await size(1366)
    await openPage("/scanner")
    for (const name of ["NotAllowedError","NotFoundError"]) {
        await evaluate(name => {
            navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("",name) }
            openCameraBtn.click()
        }, name)
        await wait("cameraBadge.textContent==='Camera unavailable' && captureBtn.disabled && !cameraVideo.srcObject && !galleryBtn.disabled")
        assert(await evaluate(name => cameraStatus.textContent.includes(name==="NotAllowedError"?"denied":"unavailable"), name))
    }
    const photos = [[3000,1800],[1200,2100],[64,80]]
    await evaluate(async sizes => {
        window.chart = (w,h) => {
            const c = document.createElement("canvas")
            c.width=w
            c.height=h
            const ctx=c.getContext("2d")
            for (const [x,y,color] of [[0,0,"#f00"],[1,0,"#0f0"],[1,1,"#00f"],[0,1,"#ff0"]]) {
                ctx.fillStyle=color
                ctx.fillRect(x*w/2,y*h/2,w/2,h/2)
            }
            ctx.clearRect(.45*w,.45*h,.1*w,.1*h)
            return c
        }
        const files = new DataTransfer()
        for (const [w,h] of sizes) {
            const blob=await new Promise(resolve=>chart(w,h).toBlob(resolve))
            files.items.add(new File([blob],w+".png",{type:blob.type}))
        }
        galleryInput.files=files.files
        galleryInput.dispatchEvent(new Event("change"))
    },photos)
    await wait("pageList.querySelectorAll('.page-card').length===3")
    const dimensions=()=>evaluate(() => Promise.all([...pageList.querySelectorAll('img')].map(async img=>{
        const bitmap=await createImageBitmap(await (await fetch(img.src)).blob())
        const result=[bitmap.width,bitmap.height]
        bitmap.close()
        return result
    })))
    const gallery=await dimensions()
    console.log("Imported image dimensions",gallery)
    await evaluate(() => {
        // Use a real video element with a synthetic stream. No camera permission or network.
        window.cv={}
        window.ImageCapture=undefined
        const camera=window.cameraChart=chart(2560,1440)
        Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:async()=>{
            const stream=camera.captureStream(10)
            setTimeout(()=>stream.getVideoTracks()[0].requestFrame(),100)
            return stream
        }})
        openCameraBtn.click()
    })
    await wait("!captureBtn.disabled && cameraVideo.videoWidth===2560")
    if (process.env.TEST_SHOTS) {
        for (const width of [1366,768,390]) {
            await size(width,850)
            for (const theme of ["dark","light"]) {
                await evaluate(theme=>{
                    window.setQuickShareTheme(theme)
                    document.querySelector(".camera-wrap").scrollIntoView({block:"center",behavior:"instant"})
                },theme)
                await sleep(160)
                assert(await evaluate("document.documentElement.scrollWidth <= innerWidth+1"))
                await shot("scanner-"+width+"-"+theme)
            }
        }
    }
    await evaluate("captureBtn.click()")
    await wait("editorWrap.classList.contains('active') && !!document.querySelector('.crop-handle')")
    await evaluate("closeCameraBtn.click();applyPageBtn.click()")
    await wait("pageList.querySelectorAll('.page-card').length===4")
    const pages=[...photos,[2560,1440]]
    console.log("Camera and gallery",await dimensions())

    async function exportPages(){
        await evaluate("generatePdfBtn.click()")
        await wait("downloadPdfBtn.href.startsWith('blob:') && !generatePdfBtn.disabled")
        return evaluate(async () => {
            const lib=await import("/static/vendor/pdfjs/pdf.min.mjs")
            lib.GlobalWorkerOptions.workerSrc="/static/vendor/pdfjs/pdf.worker.min.mjs"
            const data=await (await fetch(downloadPdfBtn.href)).arrayBuffer()
            const pdf=await lib.getDocument({data}).promise
            const results=[]
            try {
                for(let n=1;n<=pdf.numPages;n++) {
                    const page=await pdf.getPage(n)
                    const [,,w,h]=page.view
                    const view=page.getViewport({scale:400/Math.max(w,h)})
                    const canvas=document.createElement("canvas")
                    canvas.width=Math.ceil(view.width)
                    canvas.height=Math.ceil(view.height)
                    const ctx=canvas.getContext("2d")
                    await page.render({canvasContext:ctx,viewport:view}).promise
                    const pixel=(x,y)=>Array.from(ctx.getImageData(view.width*x,view.height*y,1,1).data.slice(0,3),c=>Number(c>127)).join("")
                    results.push({w,h,colors:[pixel(.05,.05),pixel(.95,.05),pixel(.95,.95),pixel(.05,.95),pixel(.5,.5)]})
                }
            } finally {await pdf.destroy()}
            closePreviewBtn.click()
            return results
        })
    }
    const result=await exportPages()
    console.log("Rendered PDF",result)
    assert.deepEqual(await dimensions(),pages)
    assert.equal(result.length,pages.length)
    const corners=["100","010","001","110"]
    for (const [i,[w,h]] of pages.entries()) {
        assert.deepEqual([result[i].w,result[i].h],[w*.75,h*.75])
        assert.deepEqual(result[i].colors.slice(0,4),corners)
        if (i<photos.length) assert.equal(result[i].colors[4],"111")
    }
    console.log("All four corners, per-photo aspect ratios and transparent backgrounds passed")

    // Exercise real pointer capture across multiple moves on a narrow screen.
    await size(390,850)
    await evaluate("pageList.querySelector('[data-page-action=edit]').click()")
    await wait("editorWrap.classList.contains('active') && applyPageBtn.innerText.includes('Update')")
    await evaluate("editorStage.scrollIntoView({block:'center',behavior:'instant'})")
    await wait(`[...editorStage.querySelectorAll('.crop-handle')].length===4 &&
        [...editorStage.querySelectorAll('.crop-handle')].every(handle=>{
            const r=handle.getBoundingClientRect()
            return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===handle
        })`)
    const targets=[[.15,.1],[.85,.1],[.9,.9],[.1,.9]]
    for(const [i,target] of targets.entries()){
        const [x,y,endX,endY]=await evaluate((i,[u,v])=>{
            const r=cropCanvas.getBoundingClientRect()
            const handle=editorStage.querySelectorAll(".crop-handle")[i].getBoundingClientRect()
            return [handle.x+handle.width/2,handle.y+handle.height/2,r.x+u*r.width,r.y+v*r.height]
        },i,target)
        const mouse=(type,x,y)=>send("Input.dispatchMouseEvent",{type,x,y,button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1})
        await mouse("mousePressed",x,y)
        await mouse("mouseMoved",(x+endX)/2,(y+endY)/2)
        await mouse("mouseMoved",endX,endY)
        await mouse("mouseReleased",endX,endY)
    }
    await evaluate("window.originalScan=pageList.querySelector('img').src;applyPageBtn.click()")
    await wait("!editorWrap.classList.contains('active') && !downloadPdfBtn.hasAttribute('href') && pageList.querySelector('img')?.src!==window.originalScan && pageList.querySelector('img')?.naturalWidth>0")
    const [w,h]=(await dimensions())[0]
    assert(Math.abs(w-2400)<30 && Math.abs(h-1448)<30,"Corner selection produced "+w+" x "+h)
    await evaluate("window.previousPage=pageList.querySelectorAll('img')[2].src;pageList.querySelectorAll('[data-page-action=right]')[2].click()")
    await wait("pageList.querySelectorAll('img')[2].src!==previousPage")
    const cropped=await exportPages()
    assert.deepEqual(cropped[0].colors.slice(0,4),corners)
    assert.deepEqual(cropped[2].colors.slice(0,4),["110","100","010","001"])
    console.log("Perspective crop, continuous drag and rotation passed")
    await evaluate(() => {
        pageSize.value="a4"
        margins.value="8"
        quality.value="0.72"
        pageSize.dispatchEvent(new Event("change"))
    })
    const paper=await exportPages()
    for (const [i,page] of paper.entries()) {
        const landscape=i!==1
        assert.deepEqual([page.w,page.h],landscape?[841.89,595.28]:[595.28,841.89])
    }
    console.log("A4, mixed orientations, margins and Balanced quality passed")
})
