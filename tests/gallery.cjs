process.env.TEST_EVENT_GALLERY="1"
require("./transfer_browser.cjs")(async ({openPage, evaluate, navigate, size, assert, sleep, errors, key})=>{
    async function wait(test, name) {
        for(let i=0;i<120;i++) {
            if (await evaluate(test)) return
            await sleep(100)
        }
        throw Error(name+" "+JSON.stringify(errors))
    }
    const layout = async label=>{
        for (const width of [320,360,375,390,412,430,768,1024,1366,1440,1920]) {
            await size(width)
            assert(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),label+" "+width)
        }
    }
    await openPage("/fixture-gallery")
    await layout("PIN")
    await navigate(()=>evaluate(()=>{
        document.querySelector("[name=pin]").value="4719"
        document.querySelector("form").requestSubmit()
    }))
    await wait("document.querySelectorAll('#qeGallery .qe-media').length===2","guest gallery")
    assert(await evaluate("!document.getElementById('mediaDownload')"))
    await layout("Gallery")
    await evaluate("togglePhotoSearch.click()")
    await layout("Selfie choice")
    assert(await evaluate(async()=>{
        const input = document.getElementById("qeSelfieFile")
        const form = document.getElementById("qePhotoSearchForm")
        const check = document.getElementById("qeSelfiePermission")
        const dt = new DataTransfer()
        const blob = await new Promise(resolve=>document.createElement("canvas").toBlob(resolve))
        dt.items.add(new File([blob],"synthetic.png",{type:"image/png"}))
        input.files = dt.files
        input.dispatchEvent(new Event("change"))
        if(form.checkValidity() || check.checked) return false
        check.click()
        if(!form.checkValidity()) return false
        document.getElementById("qeClearPhotoSearch").click()
        return !check.checked && !input.files.length && !form.checkValidity()
    }))
    await evaluate("togglePhotoSearch.click()")
    await size(360)
    await evaluate("document.querySelector('#qeGallery [data-media-dialog]').click()")
    await wait("document.querySelector('#mediaContent img')?.naturalWidth>0","private photo")
    await layout("viewer")
    await size(320)
    await evaluate("document.getElementById('playGallery').click()")
    await wait("document.getElementById('mediaPosition').textContent.startsWith('2 /')","Slideshow")
    await key("Escape")
    await wait("!document.getElementById('mediaDialog').open && !document.querySelector('#mediaContent img')","cleanup")
    console.log("Guest PIN, album, restricted gallery, viewer, slideshow and eleven viewport widths passed")
})
