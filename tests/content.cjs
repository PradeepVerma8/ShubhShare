process.env.TEST_PUBLIC_PAGES="1"
process.env.TEST_SHOTS="reports/adsense-content/shots"
const before=process.argv.includes("--before")
const language=process.argv.includes("--language")
const paths=["/how-it-works","/help","/qr/dynamic","/qr/smart-form","/qr/doctor","/qr/safety-scanner","/qr/smart-event","/qr/one-time","/qr/multi-action","/qr/print-studio","/qr/it-support","/qr/digital-card","/send","/receive","/send?mode=direct","/file-transfer","/mobile-to-laptop-file-transfer","/laptop-to-mobile-file-transfer","/qr-code-file-transfer","/privacy-policy","/security-policy","/data-deletion","/terms","/guides/temporary-file-sharing","/about","/"]
require("./transfer_browser.cjs")(async ({openPage,size,shot,evaluate,errors,sleep,assert})=>{
 let failures=[]
 for(const path of before?paths.slice(0,3):language?paths.slice(0,12):paths){
  await openPage(path)
  const selector=path.startsWith("/qr/")?".studio + section":path==="/help"?"#help-tasks":path==="/how-it-works"?"#transfer-modes":".transfer-info,main"
  if(language){
   await size(320)
   const ok=await evaluate((s,help)=>{
    const el=document.querySelector(s)
    if(!el)return false
    if(help){
     const tasks=[...document.querySelectorAll("details.qs-question")]
     return ["A QR code opens the wrong page","Do I need an account?"].every(label=>{
      const item=tasks.find(d=>d.querySelector("summary").textContent.includes(label))
      if(!item)return false
      item.querySelector("summary").click()
      return item.open && item.querySelector("p").getBoundingClientRect().height>0
     })
    }
    if(s==="#transfer-modes"){
     const labels=[...el.querySelectorAll("span")]
     return labels.length>15&&labels.every(n=>/[\u0900-\u097f]/.test(n.dataset.hi))
    }
    const original=el.textContent
    const summary=el.querySelector('summary')
    if(summary)summary.click()
    window.qsTranslate(true)
    const changed=/[\u0900-\u097f]/.test(el.textContent)&&document.documentElement.scrollWidth<=innerWidth+1
    window.qsTranslate(false)
    return changed&&el.textContent===original&&(!summary||summary.parentNode.open&&!!summary.querySelector("svg"))
   },selector,path==="/help")
   if(!ok)failures.push(path)
   continue
  }
  await evaluate(s=>{
   const block=document.querySelector(s)||document.querySelector("main")
   const summary=block?.querySelector("summary")
   if(summary&&!summary.parentNode.open)summary.click()
  },selector)
  for(const theme of ["light","dark"]){
   await evaluate(t=>{document.documentElement.dataset.theme=t;document.documentElement.classList.toggle("dark",t==="dark")},theme)
   for(const w of before?[375,768,1366]:[320,360,375,390,414,768,1024,1366,1920]){
    await size(w,w===768?1024:812)
    await sleep(90)
    const extra=await evaluate("document.documentElement.scrollWidth-innerWidth")
    if(extra>1)failures.push([path,theme,w,extra])
    if([375,768,1366].includes(w)){
     await evaluate(s=>document.querySelector(s)?.scrollIntoView({behavior:"instant"}),selector)
     await sleep(140)
     await shot([before?"before":"after",path.replace(/[^a-z0-9-]/g,"_"),theme,w].join("-"))
    }
   }
  }
  console.log(path,JSON.stringify(failures.slice(-1)))
 }
 console.log(JSON.stringify({errors,failures}))
 assert.equal(errors.length+failures.length,0)
})
