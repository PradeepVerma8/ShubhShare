// Point TEST_PORTRAIT at a synthetic, square, single-person JPEG.
const photo=require("node:fs").readFileSync(process.env.TEST_PORTRAIT,"base64")
require("./transfer_browser.cjs")(async ({openPage,evaluate,assert,send,sleep,errors})=>{
    const wait=async test=>{
        for(let i=0;i<220;i++){
            if(await evaluate(test)) return
            await sleep(120)
        }
        throw Error(test+" "+JSON.stringify([errors,await evaluate("[passportError.textContent,passportProgress.textContent,qualityResults.innerText,outputMetrics.textContent]")]))
    }
    const upload=async (ext="jpg",width=768,height=768,faces=1,transparent=false)=>{
        await evaluate(async (photo,ext,w,h,faces,transparent)=>{
            const source=new Image()
            source.src="data:image/jpeg;base64,"+photo
            await source.decode()
            const c=document.createElement("canvas")
            c.width=w;c.height=h
            const ctx=c.getContext("2d")
            if(!transparent){ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h)}
            const side=Math.min(h,w/Math.max(faces,1))
            for(let i=0;i<faces;i++)ctx.drawImage(source,(w-side*faces)/2+i*side,(h-side)/2,side,side)
            const blob=await new Promise(done=>c.toBlob(done,"image/"+(ext==="jpg"?"jpeg":ext),.9))
            const input=new DataTransfer()
            input.items.add(new File([blob],"synthetic."+ext,{type:blob.type}))
            passportInput.files=input.files
            passportInput.dispatchEvent(new Event("change",{bubbles:true}))
        },photo,ext,width,height,faces,transparent)
        await wait("!removeBackground.disabled && !checkQuality.disabled")
        assert(await evaluate("downloadPhoto.disabled"))
    }
    const result=async (w,h,color)=>{
        await wait("!downloadPhoto.disabled && !afterPreview.hidden && afterPreview.complete && afterPreview.naturalWidth")
        const [width,height,type,corner,center]=await evaluate(async ()=>{
            const blob=await (await fetch(afterPreview.src)).blob()
            const img=await createImageBitmap(blob)
            const canvas=document.createElement("canvas")
            const ctx=canvas.getContext("2d")
            const pixel=(x,y)=>{
                ctx.clearRect(0,0,1,1)
                ctx.drawImage(img,x,y,1,1,0,0,1,1)
                return Array.from(ctx.getImageData(0,0,1,1).data)
            }
            const out=[img.width,img.height,blob.type,pixel(2,2),pixel(img.width/2,img.height/2)]
            img.close()
            return out
        })
        assert.deepEqual([width,height],[w,h])
        if(!color){
            assert.equal(type,"image/png")
            assert(corner[3]<45 && center[3]>200,JSON.stringify({corner,center}))
        }else {
            assert.equal(corner[3],255)
            const rgb=color.slice(1).match(/../g).map(x=>parseInt(x,16))
            assert(rgb.every((x,i)=>Math.abs(x-corner[i])<15),JSON.stringify({rgb,corner}))
        }
    }
    await openPage("/remove-image-background")
    console.log("Default Chrome WebGL 2 available",await evaluate("!!document.createElement('canvas').getContext('webgl2')"))
    await upload()
    await evaluate("removeBackground.click()")
    await result(768,768)
    for(const color of await evaluate("[...document.querySelectorAll('.color-preset')].slice(1).map(b=>b.dataset.bg)")){
        await evaluate(color=>document.querySelector('[data-bg="'+color+'"]').click(),color)
        await result(768,768,color)
    }
    await evaluate("backgroundHex.value='#1256ac';backgroundHex.dispatchEvent(new Event('change'))")
    await result(768,768,"#1256ac")
    await evaluate("document.querySelector('[data-bg=transparent]').click()")
    await result(768,768)
    for(const args of [["jpeg",800,900],["png",960,720,1,true],["webp",700,820],["jpg",3000,2000]]){
        await upload(...args)
        await evaluate("removeBackground.click()")
        await result(args[1],args[2])
    }
    console.log("Repeated JPEG, JPG, transparent PNG, WebP, large photo, alpha, dimensions, all colors passed")
    await send("Page.addScriptToEvaluateOnNewDocument",{source:'const originalContext=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return /webgl/.test(type)?null:originalContext.call(this,type,...args)}'})
    await send("Emulation.setDeviceMetricsOverride",{width:390,height:820,deviceScaleFactor:1,mobile:true})
    await openPage("/passport-photo-background-changer")
    assert(await evaluate("!document.createElement('canvas').getContext('webgl')"))
    await upload()
    await evaluate("removeBackground.click()")
    await result(768,768)
    await openPage("/passport")
    await upload()
    await wait("!createPassportPhoto.disabled")
    await evaluate("checkQuality.click()")
    await wait("qualityResults.textContent.includes('One face detected')")
    await evaluate("suggestCrop.click()")
    await wait("passportToast.textContent.includes('Suggested crop')")
    await evaluate("passportSegment.click()")
    await wait("passportUseMask.checked && !maskEditorWrap.hidden")
    await evaluate("createPassportPhoto.click()")
    await wait("!downloadPassportSingle.disabled && !downloadPassportPdf.disabled")
    console.log("Mobile emulation without WebGL, segmentation, quality, face crop and masked passport sheet passed")
    for(const [count,message] of [[0,"No face"],[2,"2 faces"]]){
        await upload("jpg",count===2?1280:640,640,count)
        await wait("!createPassportPhoto.disabled")
        await evaluate("checkQuality.click()")
        await wait("qualityResults.textContent.includes("+JSON.stringify(message)+")")
        await evaluate("suggestCrop.click()")
        await wait("!passportError.hidden && /No face|More than one face/.test(passportError.textContent)")
    }
    await send("Page.addScriptToEvaluateOnNewDocument",{source:"window.Worker=undefined"})
    await openPage("/remove-image-background")
    await upload()
    await evaluate("removeBackground.click()")
    await wait("!maskEditorWrap.hidden && passportError.innerText.includes('manual') && downloadPhoto.disabled")
    await evaluate("maskCanvas.dispatchEvent(new KeyboardEvent('keydown',{key:' '}))")
    await wait("!downloadPhoto.disabled")
    assert(await evaluate("maskCanvas.getContext('2d').getImageData(384,384,1,1).data[3]===0"))
    await openPage("/passport")
    await upload()
    await wait("!createPassportPhoto.disabled")
    await evaluate("checkQuality.click()")
    await wait("qualityResults.textContent.includes('unavailable') && qualityResults.querySelectorAll('li').length>=5")
    await evaluate("suggestCrop.click()")
    await wait("passportError.textContent.includes('crop manually')")
    await evaluate("zoomCropIn.click();rotateCropRight.click();flipCrop.click();createPassportPhoto.click()")
    await wait("!downloadPassportSingle.disabled")
    console.log("Zero and multiple faces, fallback mask, independent metrics, manual crop/rotate/zoom/flip passed")
})
