const fs=require("node:fs")
process.env.TEST_PUBLIC_PAGES="1"
process.env.TEST_SHOTS="reports/two-fixes"
fs.mkdirSync(process.env.TEST_SHOTS,{recursive:true})
const before=process.argv.includes("--before")
const paths=["receive","connect","guides/transfer-phone-to-laptop","passport-size-photo-maker","8-passport-size-photos","remove-image-background","passport-photo-background-changer","passport-photo-resizer","passport-photo-editor","passport-photo-compressor","passport-photo-print-sheet","transfer/live","privacy-policy","guides/remove-photo-background"]
require("./transfer_browser.cjs")(async({openPage,size,evaluate,assert,errors,shot,sleep})=>{
 const issues=[]
 for(const path of paths){
  if(before&&!["receive","remove-image-background"].includes(path))continue
  await openPage("/"+path)
  if(["receive","connect"].includes(path)){
   assert(await evaluate(()=>{
    const choice=document.getElementById("autoDownload")
    if(choice.checked)return false
    choice.click()
    return !choice.checked
   }),path+" must ignore scripted opt-in")
  }
  for(const theme of ["light","dark"]){
   await evaluate(t=>document.documentElement.dataset.theme=t,theme)
   for(const w of before?[375,768,1366]:[320,360,375,390,414,768,1024,1366,1920]){
    await size(w,w===768?1024:850)
    await sleep(110)
    const problem=await evaluate(()=>{
     const el=document.querySelector("#autoDownload")
     if(document.documentElement.scrollWidth>innerWidth+1)return "page overflow"
     if(el){
      const label=el.labels[0]
      if(!label||!el.offsetWidth||!label.offsetHeight||label.scrollWidth>label.clientWidth+2)return "checkbox layout"
      if(el.getBoundingClientRect().right>label.querySelector("span").getBoundingClientRect().left+1)return "overlap"
     }
     if(!document.querySelector("h1"))return "missing heading"
    })
    if(problem)issues.push({path,theme,w,problem})
    if([375,768,1366].includes(w)&&["receive","remove-image-background"].includes(path)){
     await sleep(150)
     await shot([before?"before":"after",path,theme,w].join("-"))
    }
   }
  }
  console.log(path,issues.length)
 }
 console.log(JSON.stringify({issues,errors}))
 assert.deepEqual(issues,[])
 assert.deepEqual(errors,[])
})
