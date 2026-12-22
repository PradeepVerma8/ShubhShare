// TEST_QR_DIR must be an empty directory. Decode the actual downloads with decode_qr.py.
const fs = require("node:fs")
const path = require("node:path")
const output = path.resolve(process.env.TEST_QR_DIR)
if (fs.readdirSync(output).length) throw Error("Provide an empty TEST_QR_DIR")
require("./transfer_browser.cjs")(async ({openPage, evaluate, send, assert, sleep}) => {
    const values = [
        "Hello SHUBH SHARE", "नमस्ते भारत", "नमस्ते SHUBH SHARE 123", "નમસ્તે ગુજરાત",
        "Hello 😊🚀", "Test 🙂 QR", "भारत 🇮🇳", "Mixed English हिन्दी ગુજરાતી 123",
        "Special characters @ # & % + =", "  Text हिन्दी\nગુજરાતી 🚀\nSecond line!  ",
        "मराठी বাংলা தமிழ் తెలుగు العربية 中文 👩🏽‍💻", "  punctuation & % + = !  "
    ]
    const expected = {}
    await send("Browser.setDownloadBehavior", {behavior:"allow",downloadPath:output})
    await openPage("/qr-generator")
    const wait = async test => {
        for(let i=0;i<200;i++) {
            if (await test()) return
            await sleep(100)
        }
        throw Error(JSON.stringify(await evaluate("[qrValidation.innerText,testResult.innerText,bulkProgress.innerText,toastRegion.innerText]")))
    }
    const downloaded = name => wait(()=>fs.existsSync(path.join(output,name)) && fs.statSync(path.join(output,name)).size)
    async function generate(mode,fields,name,payload,formats=["png"]) {
        await evaluate((mode,fields,name)=>{
            document.querySelector('[data-type="'+mode+'"]').click()
            for (const [id,value] of Object.entries(fields)) {
                const input=document.getElementById(id)
                input.value=value
                input.dispatchEvent(new Event("input",{bubbles:true}))
            }
            qrFilename.value=name
            generateBtn.click()
        },mode,fields,name)
        await wait(()=>evaluate("!testQrBtn.disabled"))
        for(const format of formats){
            const filename=name+"."+(format==="jpeg"?"jpg":format)
            await evaluate(ext=>document.querySelector('[data-export="'+ext+'"]').click(),format)
            await downloaded(filename)
            expected[filename]=payload
        }
    }
    for(const [i,text] of values.entries()){
        await generate("text",{plainText:text},"text"+i,text,i===9?["png","svg","jpeg","pdf"]:["png"])
    }
    await generate("phone",{phoneNumber:"9876543210"},"phone","tel:9876543210")
    for (const [button,suffix] of [["posterSave","poster"],["alphaSave","transparent"]]){
        await evaluate(id=>{posterTitle.value="Test";posterCaption.value="Scan to call";document.getElementById(id).click()},button)
        const filename="phone_"+suffix+".png"
        await downloaded(filename)
        expected[filename]="tel:9876543210"
    }
    await generate("phone",{phoneNumber:"0987654321"},"leadingzero","tel:0987654321")
    await generate("phone",{phoneNumber:"+91 98765-43210"},"india","tel:+919876543210")
    await generate("sms",{smsCountry:"+1",smsNumber:"2025550147",smsMessage:"Sample"},"sample","SMSTO:+12025550147:Sample")
    await generate("sms",{smsCountry:"+91",smsNumber:"1234567890",smsMessage:values[9]},"sms","SMSTO:+911234567890:"+values[9])
    await generate("email",{emailAddress:"audit@example.com",emailSubject:"Check"},"email","mailto:audit@example.com?subject=Check")
    await generate("location",{locationLat:"23.01",locationLng:"72.57",locationName:"Test Venue"},"venue","https://www.google.com/maps/search/?api=1&query=23.01%2C72.57")
    await generate("contact",{contactFirst:"नमस्ते",contactLast:"શેર",contactCompany:"Hello, A;B\\C",contactAddress:"भारत\nગુજરાત 😊"},
        "contact",["BEGIN:VCARD","VERSION:3.0","N:શેર;नमस्ते;;;","FN:नमस्ते શેર","ORG:Hello\\, A\\;B\\\\C","ADR;TYPE=HOME:;;भारत\\nગુજરાત 😊;;;;","END:VCARD"].join("\r\n"))
    const bulk = values.filter(v=>!v.includes("\n"))
    await evaluate(list=>{
        document.querySelector('[data-tab="bulk"]').click()
        qrFilename.value="many"
        bulkInput.value=list.join("\n")
        bulkInput.dispatchEvent(new Event("input"))
        generateBulk.click()
    },bulk)
    await wait(()=>evaluate("!downloadBulkZip.disabled"))
    await evaluate("downloadBulkZip.click()")
    await downloaded("many_Bulk.zip")
    expected["many_Bulk.zip"]=bulk
    fs.writeFileSync(path.join(output,"expected.json"),JSON.stringify(expected))
    await openPage("/qr-generator")
    await evaluate("document.querySelector('[data-type=text]').click()")
    for (const [value,pattern] of [["",/enter/i],["🙂".repeat(1000),/capacity/i],["\ud800",/UTF-8/]]) {
        const message=await evaluate(value=>{
            plainText.value=value
            plainText.dispatchEvent(new Event("input",{bubbles:true}))
            generateBtn.click()
            return testQrBtn.disabled && qrValidation.textContent
        },value)
        assert.match(message,pattern)
    }
    await evaluate("plainText.value='Test';generateBtn.click();testQrBtn.click()")
    await wait(()=>evaluate("!!window.jsQR && testResult.classList.contains('success')"))
    await evaluate("window.jsQR=()=>({data:'different'});qrFilename.value='blocked';document.querySelector('[data-export=png]').click()")
    await wait(()=>evaluate("testResult.innerText.includes('does not match')"))
    assert(!fs.existsSync(path.join(output,"blocked.png")))
    console.log("Unicode exports downloaded. Validation, capacity, encoding and mismatch checks passed.")
})
