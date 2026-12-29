process.env.TEST_QR_OWNER="1"
require("./transfer_browser.cjs")(async ({openPage,evaluate,sleep,assert})=>{
    const wait=async expression=>{
        for(let i=0;i<150;i++){
            if(await evaluate(expression))return
            await sleep(100)
        }
        throw Error(expression)
    }
    await openPage("/fixture-qr")
    await wait("document.body.innerText.includes('No matching records')")
    await openPage("/qr/one-time")
    await wait("!!panel.querySelector('textarea')")
    const checks=await evaluate(async()=>{
        const message=panel.querySelector("textarea")
        const pin=panel.querySelector("input[type=password]")
        const file=panel.querySelector("input[type=file]")
        const [minutes,cap]=panel.querySelectorAll("input[type=number]")
        const preview=[...panel.querySelectorAll("button")].find(b=>b.textContent.trim()==="Preview")
        const checks={}
        const render=async()=>{
            preview.click()
            await new Promise(resolve=>setTimeout(resolve,0))
            return results.innerText
        }
        message.value="local fixture only"
        minutes.value=15
        cap.value=5
        pin.value="2345"
        const first=await render()
        checks.private=first.includes("PIN: enabled")&&first.includes("reveals: 5")&&!first.includes(pin.value)&&!first.includes(message.value)
        pin.value=""
        pin.dispatchEvent(new Event("input",{bubbles:true}))
        checks.clear=!results.innerText
        cap.value=1
        checks.single=(await render()).includes("PIN: off")
        cap.value=20
        checks.max=(await render()).includes("reveals: 20")
        for(const [el,values] of [[minutes,[0,1441]],[cap,[0,21]],[message,[""]],[pin,["12","1234567890123"]]]){
            const old=el.value
            for(const value of values){
                el.value=value
                checks[el.type+value]=!(await render())
            }
            el.value=old
        }
        for(const event of ["paste","reset","change","input"]){
            await render()
            message.dispatchEvent(new Event(event,{bubbles:true}))
            checks[event]=!results.innerText
        }
        const dt=new DataTransfer()
        dt.items.add(new File(["sample"],"sample.png",{type:"image/png"}))
        file.files=dt.files
        file.dispatchEvent(new Event("change",{bubbles:true}))
        checks.file=!!(await render())&&message.disabled
        file.value=""
        file.dispatchEvent(new Event("change",{bubbles:true}))
        checks.removal=!results.innerText&&!message.disabled
        return checks
    })
    console.log(checks)
    assert(Object.values(checks).every(Boolean))
    await openPage("/qr/dynamic")
    await wait("!!panel.querySelector('input[type=url]')")
    const failures=await evaluate(async()=>{
        const fields=[...panel.querySelectorAll("input[type=url]")]
        ;[...panel.querySelectorAll("button")].find(b=>b.textContent.trim()==="Add later change").click()
        const scheduled=panel.querySelectorAll("input[type=url]")[3]
        scheduled.closest(".row").querySelector("button").click()
        const preview=[...panel.querySelectorAll("button")].find(b=>b.textContent.trim()==="Preview")
        const valid="https://example.org/path?q=1#test"
        const failures=[]
        fields[0].value=valid
        preview.click()
        await new Promise(resolve=>setTimeout(resolve,0))
        if(!results.innerText.includes(valid))failures.push("valid")
        ;[...panel.querySelectorAll("button")].find(b=>b.textContent.trim()==="Add later change").click()
        fields.push(panel.querySelectorAll("input[type=url]")[3])
        for(const field of fields){
            for(const value of ["invalid demo","http://example.org","https://user:pass@example.org","https://-bad.example","https://example.org/%0a","https://","https://example.org:99"]){
                field.value=value
                field.dispatchEvent(new Event("input",{bubbles:true}))
                preview.click()
                await new Promise(resolve=>setTimeout(resolve,0))
                if(results.innerText||field!==document.activeElement||!field.hasAttribute("aria-invalid"))
                    failures.push([fields.indexOf(field),value,results.innerText,field===document.activeElement,field.getAttribute("aria-invalid")])
            }
            field.value=field===fields[0]?valid:""
            field.dispatchEvent(new Event("input",{bubbles:true}))
        }
        return failures
    })
    assert.deepEqual(failures,[])
    console.log("Dynamic destination preview and focus passed")
})
