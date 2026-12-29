process.env.TEST_QR_OWNER="1"
const fs=require("fs"), dir="docs/reports/deep-audit-final-fixes",stage=process.argv[2]||"after"
require("./transfer_browser.cjs")(async({openPage,evaluate,size,send,sleep,assert})=>{
 await openPage("/fixture-qr")
 await sleep(600)
 for(const path of ["one-time","dynamic","smart-form"]){
 await openPage("/qr/"+path)
 for(let i=0;i<60&&!await evaluate("!!panel.querySelector('input')");i++)await sleep(100)
 const actual=await evaluate(path=>{
 const preview=()=>[...panel.querySelectorAll("button")].find(b=>b.textContent.trim()==="Preview").click()
 if(path==="smart-form")return [...panel.querySelectorAll("label")].filter(l=>l.offsetWidth&&/page limit/i.test(l.innerText)).length
 if(path==="dynamic"){panel.querySelector("input[type=url]").value="invalid demo";preview();return results.innerText}
 panel.querySelector("textarea").value="example"
 const pin=panel.querySelector("input[type=password]"),cap=panel.querySelectorAll("input[type=number]")[1]
 pin.value="1234";cap.value=5;preview()
 pin.value="";cap.value=1;cap.dispatchEvent(new Event("input",{bubbles:true}))
 return results.innerText
 },path)
 console.log(path,actual)
 if(stage==="after")assert.equal(actual,path==="smart-form"?1:"")
 }
 for(const path of ["image-compressor","image-to-pdf","pdf-to-image","image-resizer","compress-pdf","jpg-to-png"]){
 await openPage("/"+path)
 const [label,background]=await evaluate(()=>[document.querySelector("#convertNow")?.innerText,!!document.querySelector("#jpegBackground")?.offsetWidth])
 console.log(path,label,background)
 const slug={"image-compressor":"compress-image-to-target-size","image-to-pdf":"multiple-jpg-to-pdf","pdf-to-image":"pdf-pages-to-images","image-resizer":"resize-images","compress-pdf":"compress-pdf"}[path]
 if(stage==="after"&&slug){
    await openPage("/guides/"+slug)
    assert(await evaluate(label=>document.querySelector(".guide-body ol")?.innerText.includes(label),label),slug)
 }
 if(path==="jpg-to-png"&&stage==="after")assert(!background)
 }
 await openPage("/")
 console.log(await evaluate(()=>[...document.querySelectorAll(".qs-item")].map(c=>c.dataset.key).join(",")))
 for(const theme of ["light","dark"])for(const w of [320,360,375,390,412,430,768,820,1024,1280,1366,1440,1920]){
 await size(w)
 await evaluate(t=>document.documentElement.dataset.theme=t,theme)
 await sleep([390,768,1366].includes(w)?1800:350)
 assert(!await evaluate("document.documentElement.scrollWidth>innerWidth"),theme+w)
 if([390,768,1366].includes(w))fs.writeFileSync(dir+"/screenshots/"+stage+theme+w+".png",Buffer.from((await send("Page.captureScreenshot")).data,"base64"))
 }
 for(const term of ["Photo size reducer","Remove bg","Photo ko chota karo","Compress photo","Scan QR","Images to PDF"])console.log(term,await evaluate(term=>{
 const s=document.getElementById("qs-query");s.value=term;s.dispatchEvent(new Event("input"));return [...document.querySelectorAll(".qs-item:not([hidden])")].map(c=>c.dataset.key)
 },term))
})
