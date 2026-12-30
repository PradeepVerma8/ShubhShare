process.env.TEST_PUBLIC_PAGES='1'
process.env.TEST_SHOTS=process.env.TEST_SHOTS||'reports/dec29'
require('./transfer_browser.cjs')(async ({openPage,size,send,shot,evaluate,errors,sleep,assert})=>{
 for(const path of ['/qr-code-generator','/qr/dynamic','/passport-photo-resizer']){
  await openPage(path)
  if(path==='/qr-code-generator' && process.argv[2]!=='before'){
   assert(await evaluate(()=>{
    const faq=[...document.querySelectorAll('details.qs-question')].filter(d=>d.querySelector('summary').textContent.includes('support dynamic QR codes?'))
    if(faq.length!==1)return false
    const node=faq[0]
    for(let d=node.parentElement.closest('details');d;d=d.parentElement.closest('details'))d.open=true
    node.querySelector('summary').click()
    const link=node.querySelector('a[href="/qr/dynamic"]')
    const original=node.textContent
    window.qsTranslate(true)
    const translated=node.querySelector('summary').textContent.includes('डायनेमिक') && node.querySelector('p').textContent.includes('स्टैटिक') && link.textContent.includes('खोलें')
    window.qsTranslate(false)
    return node.open && translated && original===node.textContent && !!node.querySelector('summary svg')
   }),'Dynamic FAQ')
  }
  for(const theme of ['light','dark']){
   await evaluate(t=>{document.documentElement.dataset.theme=t;document.documentElement.classList.toggle('dark',t==='dark')},theme)
   for(const [w,h] of [[320,568],[360,800],[375,812],[390,844],[412,915],[768,1024],[1024,768],[1366,768],[1920,1080]]){
    await size(w,h)
    await sleep(140)
    const extra=await evaluate('document.documentElement.scrollWidth-innerWidth')
    assert(extra<=1, [path,theme,w,extra].join(' '))
    if([375,768,1366].includes(w)){
     console.log(path,theme,w,await evaluate(()=>{let n=document.querySelector('details.qs-question[open]')||document.querySelector('.qs-help-example')||document.querySelector('.quickqr-card:last-of-type')||document.querySelector('#route-help')||document.querySelector('main');if(n){let d=n.closest('details');if(d)d.open=true;n.scrollIntoView({block:'center',behavior:'instant'})}return getComputedStyle(document.body).backgroundColor}))
     await sleep(250)
     await shot([process.argv[2],path.split('/').pop(),theme,w].join('-'))
    }
   }
  }
 }
 console.log(errors)
 assert.equal(errors.length,0)
})
