const fs=require('fs'), {chromium}=require('../../../reports/final-deps/node_modules/playwright-core')
const phase=process.argv[2],base='http://127.0.0.1:5187'
process.chdir(__dirname)
fs.mkdirSync(phase,{recursive:true})
;(async()=>{
 const transferOnly=process.argv.includes('--transfer')
 const file=phase+'/visual.jsonl'
 fs.writeFileSync(file,transferOnly?fs.readFileSync(file,'utf8').split('\n').filter(l=>l&&!/^(send|receive)-/.test(JSON.parse(l).id)).join('\n')+'\n':'')
 const b=await chromium.launch({channel:'chrome',args:['--hide-scrollbars','--proxy-server=http://127.0.0.1:1','--disable-quic']})
 const fixture=require('child_process').spawn('.venv/Scripts/python.exe',['tests/transfer_server.py'],{cwd:require('path').resolve('../../..'),windowsHide:true,stdio:['pipe','pipe','inherit']})
 try{
 const line=await require('readline').createInterface({input:fixture.stdout})[Symbol.asyncIterator]().next()
 const secure='https://127.0.0.1:'+JSON.parse(line.value)[0]
 const p=await b.newPage({serviceWorkers:'block',ignoreHTTPSErrors:true})
 let attempts=[],blocked=[]
 await p.route('**/*',async r=>{
 const url=r.request().url()
 if([base,secure].includes(new URL(url).origin))return r.continue()
 attempts.push(url.split('?')[0])
 await r.abort()
 blocked.push(url.split('?')[0])
 })
 await p.goto('https://ads.invalid/probe').catch(()=>{})
 if(blocked.length!==1)throw Error('network guard')
 await p.addInitScript(()=>{
 window.shifts=[]
 new PerformanceObserver(l=>l.getEntries().filter(e=>!e.hadRecentInput).forEach(e=>shifts.push([e.value,e.sources.map(s=>s.node?.className)]))).observe({type:'layout-shift',buffered:true})
 })
 for(const [width,height] of [[360,800],[390,844],[412,915],[320,568],[375,812],[430,932],[768,1024],[1024,768],[1366,768],[1440,900],[1920,1080]]){
 await p.setViewportSize({width,height})
 for(const route of ['','quickevent','image-compressor','image-converter','merge-pdf','passport','send','receive']){
 const transfer=['send','receive'].includes(route)
 if(transferOnly&&!transfer)continue
 const res=await p.goto((transfer?secure:base)+'/'+route)
 if(!res.ok())throw Error(route)
 await p.evaluate(()=>document.fonts.ready)
 for(const theme of ['light','dark']){
 await p.evaluate(theme=>{if(document.documentElement.dataset.theme!==theme)window.setQuickShareTheme?.(theme);scrollTo({top:0,behavior:'instant'})},theme)
 await p.evaluate(async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    await Promise.allSettled(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished))
 })
 await p.waitForTimeout(400)
 const id=[route||'home',width,theme].join('-')
 await p.screenshot({path:phase+'/'+id+'.jpg',quality:85})
 const info=await p.evaluate(()=>({theme:document.documentElement.dataset.theme,overflow:Math.max(0,document.documentElement.scrollWidth-document.documentElement.clientWidth),shifts,title:document.title}))
 if(info.theme!==theme||!info.title.includes('SHUBH SHARE'))throw Error(id+' '+info.title)
 if(!route){
 info.buttons=await p.evaluate(()=>{
 const dock=document.querySelector('.mobile-dock').getBoundingClientRect()
 return [...document.querySelectorAll('.ss-qe-banner-actions a')].map(a=>{
 const r=a.getBoundingClientRect()
 return [r.top,r.bottom,dock.top,dock.height,document.querySelectorAll('.qs-item').length]
 })
 })
 }
 fs.appendFileSync(phase+'/visual.jsonl',JSON.stringify({id,...info,attempts,blocked})+'\n')
 }
 }
 }
 }finally{fixture.stdin.end('stop\n');await b.close()}
})()

