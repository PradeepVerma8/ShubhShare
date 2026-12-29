process.env.TEST_QR_OWNER="1"
require("./transfer_browser.cjs")(async ({openPage,evaluate,assert,sleep})=>{
    await openPage("/")
    const states=await evaluate(()=>{
        const empty=document.getElementById("qs-no-results")
        const favorites=document.querySelector('[data-category="favorites"]')
        const first=document.querySelector(".qs-favorite")
        const current=()=>empty.hidden?"hidden":empty.innerText
        favorites.click()
        const values=[current()]
        empty.querySelector("button").click()
        first.click()
        favorites.click()
        values.push(current())
        first.click()
        favorites.click()
        values.push(current())
        const search=document.querySelector("#qs-query")
        search.value="zzzzfixture"
        search.dispatchEvent(new Event("input"))
        return [...values,current()]
    })
    console.log(states)
    assert.match(states[0],/No favorite tools yet/)
    assert.match(states[0],/Browse all tools/)
    assert.equal(states[1],"hidden")
    assert.match(states[2],/No favorite tools yet/)
    assert.match(states[3],/No matching tools found/)
    for(const path of ["image-converter","jpg-to-png","png-to-jpg","jpg-to-webp","png-to-webp","webp-to-jpg","webp-to-png","bulk-image-converter"]){
        await openPage("/"+path)
        const result=await evaluate(bulk=>{
            const prefix=bulk?"bulk":"image"
            const format=document.getElementById(prefix+"Format")
            const quality=document.getElementById(prefix+"Quality")
            const bg=document.getElementById(bulk?"bulkBackground":"jpegBackground")
            return ["image/png","image/jpeg","image/webp"].map(mime=>{
                format.value=mime
                format.dispatchEvent(new Event("change",{bubbles:true}))
                return [!!quality.offsetWidth,!!bg.offsetWidth]
            })
        },path.startsWith("bulk"))
        assert.deepEqual(result,[[false,false],[true,true],[true,false]],path+JSON.stringify(result))
    }
    console.log("All single and batch format controls passed")
    await openPage("/fixture-qr")
    await sleep(700)
    await openPage("/qr/smart-form")
    for(let i=0;i<100&&!await evaluate("!!panel.querySelector('article select')");i++)await sleep(100)
    const fields=await evaluate(async()=>{
        const click=async name=>{
            ;[...panel.querySelectorAll("button")].find(b=>b.innerText.trim()===name).click()
            await new Promise(resolve=>setTimeout(resolve,0))
        }
        const rows=()=>[...panel.querySelectorAll("article")]
        const state=()=>rows().map(row=>[...row.querySelectorAll("label")].filter(l=>l.offsetWidth&&/PDF page limit/.test(l.innerText)).length)
        const checks=[state()]
        await click("Add document")
        const type=rows().at(-1).querySelector("select")
        type.value="PDF"
        type.dispatchEvent(new Event("change"))
        checks.push(state())
        await click("Save template")
        await click("Remove")
        checks.push(state())
        await click("Reuse template")
        checks.push(state())
        return checks
    })
    console.log(fields)
    assert.deepEqual(fields,[[0,0,1],[0,0,1,1],[0,1,1],[0,0,1,1]])
})
