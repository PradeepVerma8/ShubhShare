// These scenarios intentionally replace incompatible inputs after checking the saved outputs.
process.env.TEST_SWITCH_CONFIRM='1'
// Decode browser outputs independently of the converter's labels.
require("./transfer_browser.cjs")(async ({openPage,evaluate,assert,sleep,size,errors})=>{
    await size(1366)
    const wait=async (condition,label)=>{
        for(let i=0;i<160;i++){if(await evaluate(condition))return;await sleep(100)}
        throw Error(label+" "+JSON.stringify([errors,await evaluate("document.getElementById('conversionProgress')?.textContent")]))
    }
    async function setup(){
        await evaluate(()=>{
            const blobs=new Map(),create=URL.createObjectURL.bind(URL)
            URL.createObjectURL=b=>{const url=create(b);blobs.set(url,b);return url}
            HTMLAnchorElement.prototype.click=function(){if(this.download){window.saved=blobs.get(this.href);window.filename=this.download}}
            window.pick=async (id,types)=>{
                const dt=new DataTransfer()
                const canvas=document.createElement("canvas")
                canvas.width=320;canvas.height=200
                canvas.getContext("2d").fillRect(80,50,120,80)
                for(const [i,type] of types.entries()){
                    const b=type==="pdf"?window.pdfBlob:type==="bad"?new Blob(["bad"],{type:"image/png"}):await new Promise(r=>canvas.toBlob(r,"image/"+type))
                    dt.items.add(new File([b],"sample-"+i+"."+(type==="bad"?"png":type),{type:b.type}))
                }
                const el=document.getElementById(id)
                el.files=dt.files;el.dispatchEvent(new Event("change",{bubbles:true}))
            }
            window.dims=async b=>{
                const img=await createImageBitmap(b)
                const c=document.createElement("canvas"),ctx=c.getContext("2d")
                ctx.drawImage(img,0,0)
                const result=[img.width,img.height,ctx.getImageData(0,0,1,1).data[3]]
                img.close()
                return result
            }
        })
    }
    await openPage("/converter")
    await setup()
    async function tool(mode,types){
        await evaluate(async(mode,types)=>{
            document.querySelector('[data-tool="'+mode+'"]').click()
            clearFiles.click()
            window.saved=null
            await pick("fileInput",types)
        },mode,types)
        await wait("!convertNow.disabled",mode+" ready")
    }
    async function convert(label){
        await evaluate("window.saved=null;convertNow.click()")
        await wait("!downloadOutput.disabled",label+" ready")
        await evaluate("downloadOutput.click()")
        await wait("!!window.saved",label+" saved")
    }
    for (const source of ["png","jpeg","webp"]){
        for(const target of ["png","jpeg","webp"].filter(t=>t!==source)){
            await tool("image",[source])
            await evaluate(t=>{imageFormat.value="image/"+t},target)
            await convert(source+" to "+target)
            assert.deepEqual(await evaluate("[saved.type,filename.split('.').pop()]"),["image/"+target,target==="jpeg"?"jpg":target])
            assert.deepEqual(await evaluate("dims(saved)"),[320,200,source==="jpeg"||target==="jpeg"?255:0])
        }
    }
    console.log("Six conversions, image decode, extensions and alpha passed")
    await tool("resize",["png"])
    const resizeFields=async (mode,fields)=>{
        const visible=await evaluate(mode=>{
            resizeMode.value=mode
            resizeMode.dispatchEvent(new Event("input",{bubbles:true}))
            resizeMode.dispatchEvent(new Event("change",{bubbles:true}))
            return [...resizeSettings.querySelectorAll("input,select")].filter(control=>{
                if(control.disabled===!!control.offsetWidth)throw Error("Unexpected field state: "+control.id)
                return control.offsetWidth
            }).map(control=>control.id).sort()
        },mode)
        assert.deepEqual(visible,["resizeMode",...fields].sort())
    }
    const pixelFields=["resizeWidth","resizeHeight","maintainRatio"]
    await resizeFields("pixels",pixelFields)
    await evaluate("resizeWidth.value=160;resizeWidth.dispatchEvent(new Event('input',{bubbles:true}));convertNow.focus()")
    await convert("resize")
    assert.deepEqual(await evaluate("dims(saved)"),[160,100,0])
    await resizeFields("percent",["resizePercent"])
    assert(await evaluate("resizePercent.value==='100' && downloadOutput.disabled"))
    await evaluate("resizePercent.value=25;resizePercent.dispatchEvent(new Event('input',{bubbles:true}))")
    await convert("percentage")
    assert.deepEqual(await evaluate("dims(saved)"),[80,50,0])
    await resizeFields("preset",["resizePreset","resizeFit"])
    await evaluate("resizePreset.value='youtube-thumb';resizePreset.dispatchEvent(new Event('input',{bubbles:true}))")
    await convert("preset")
    assert.deepEqual(await evaluate("dims(saved)"),[1280,720,0])
    await resizeFields("pixels",pixelFields)
    assert(await evaluate("resizeWidth.value==='160' && resizeHeight.value==='100'"))
    await evaluate("maintainRatio.click()")
    await resizeFields("pixels",[...pixelFields,"resizeFit"])
    await resizeFields("percent",["resizePercent"])
    assert(await evaluate("resizePercent.value==='25'"))
    await evaluate("resizePercent.value='12.5';resizePercent.dispatchEvent(new Event('input',{bubbles:true}))")
    await convert("decimal percentage")
    assert.deepEqual(await evaluate("dims(saved)"),[40,25,0])
    await evaluate("resetConversion.click()")
    assert(await evaluate("resizeMode.value==='pixels' && resizeWidth.offsetWidth && !resizePercent.offsetWidth && resizePercent.value==='100'"))
    console.log("Resize fields, pixel and percentage values, preset dimensions and reset passed")
    await tool("rotate",["png"])
    await evaluate("rotateRight.click()")
    await convert("rotation")
    assert.deepEqual(await evaluate("dims(saved)"),[200,320,0])
    await tool("crop",["png"])
    await wait("!!document.querySelector('#cropEditor .cropper-crop-box')","crop mounted")
    await convert("crop")
    const [w,h]=await evaluate("dims(saved)")
    assert(w>0&&h>0&&w<=320&&h<=200)
    await tool("image",["png","webp"])
    await wait("document.querySelectorAll('.selected-file').length===2","multiple inputs")
    await evaluate("convertNow.click()")
    await wait("document.querySelectorAll('#individualOutputs a').length===2","one output per selected image")
    await tool("bulk",["png","webp"])
    await wait("document.querySelectorAll('.selected-file').length===2","batch ready")
    await evaluate("convertNow.click()")
    await wait("!downloadZip.disabled","batch complete")
    await evaluate("downloadZip.click()")
    await wait("!!window.saved","batch saved")
    assert.equal(await evaluate(async()=>{const zip=await JSZip.loadAsync(saved);for(const f of Object.values(zip.files))await dims(await f.async('blob'));return Object.keys(zip.files).length}),2)
    console.log("Locked resize, percentage, rotation, crop and batch ZIP passed")
    await tool("image-pdf",["png","jpeg"])
    await wait("document.querySelectorAll('.selected-file').length===2","page queue")
    await evaluate("document.querySelector('.file-order button:last-child').click()")
    assert(await evaluate("document.querySelector('.selected-file-name').textContent.includes('sample-1')"))
    await convert("image pdf")
    assert(await evaluate(async()=>{window.pdfBlob=saved;const lib=await toolLibrary("PDFLib");const pdf=await lib.PDFDocument.load(await saved.arrayBuffer());return pdf.getPageCount()===2&&pdf.getPage(0).getWidth()>pdf.getPage(0).getHeight()}))
    await tool("pdf-image",["pdf"])
    await convert("pdf image")
    assert((await evaluate("dims(saved)"))[0]>0)
    await evaluate("clearFiles.click();pick('fileInput',['bad'])")
    await sleep(500)
    assert(await evaluate("downloadOutput.disabled && convertNow.disabled"))
    console.log("Page order, landscape PDF, PDF raster output and invalid input passed")
    await openPage("/passport")
    await setup()
    await evaluate("pick('passportInput',['png'])")
    await wait("!createPassportPhoto.disabled","passport loaded")
    await evaluate("createPassportPhoto.click()")
    await wait("!downloadPassportSingle.disabled && !downloadPassportPdf.disabled","passport output")
    await evaluate("downloadPassportSingle.click()")
    await wait("!!window.saved","portrait")
    assert.deepEqual((await evaluate("dims(saved)")).slice(0,2),[413,531])
    await evaluate("downloadPassportPdf.click()")
    assert(await evaluate(async()=>{
        const lib=await toolLibrary("PDFLib")
        const page=(await lib.PDFDocument.load(await saved.arrayBuffer())).getPage(0)
        const mm=[page.getWidth(),page.getHeight()].sort((a,b)=>a-b).map(x=>Math.round(x*25.4/72))
        return (mm[0]===102 && mm[1]===152)||(mm[0]===210 && mm[1]===297)
    }))
    for (const [button,type] of [["downloadPassportJpg","image/jpeg"],["downloadPassportPng","image/png"]]){
        await evaluate(id=>{window.saved=null;document.getElementById(id).click()},button)
        await wait("!!window.saved",button)
        assert.equal(await evaluate("saved.type"),type)
        assert(await evaluate("dims(saved).then(([w,h])=>w>531 && h>531)"))
    }
    await evaluate("window.saved=null;downloadPassportZip.click()")
    await wait("!!window.saved","individual photos")
    assert(await evaluate(async()=>{
        const archive=await JSZip.loadAsync(saved)
        const photos=Object.values(archive.files)
        for(const photo of photos){
            const [w,h]=await dims(await photo.async("blob"))
            if(w!==413||h!==531)return false
        }
        return photos.length===8
    }))
    console.log("Reopened passport JPG and PNG sheets and eight ZIP portraits")
    console.log("35 × 45 mm at 300 DPI reopened at 413 × 531 pixels, print PDF page dimensions passed")
})
