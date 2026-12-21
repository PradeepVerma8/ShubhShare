// Use identical browser, cache, wait and viewport for each comparison.
require("./transfer_browser.cjs")(async ({openPage,evaluate,size,shot,sleep,send})=>{
    await size(390)
    await send("Page.addScriptToEvaluateOnNewDocument",{source:
        "window.lcp=0; window.shift=0;new PerformanceObserver(l=>l.getEntries().forEach(e=>window.lcp=e.startTime)).observe({type:'largest-contentful-paint',buffered:true});new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(!e.hadRecentInput)window.shift+=e.value})).observe({type:'layout-shift',buffered:true})"})
    for(let i=0;i<3;i++)for(const path of ['/','/all-tools','/send','/qr-generator','/converter','/scanner','/passport']){
        await openPage(path)
        await sleep(450)
        if(process.env.TEST_SHOTS && !i && path==='/') await shot('updated-mobile')
        console.log(path,await evaluate(()=>{
            const n=performance.getEntriesByType('navigation')[0],r=performance.getEntriesByType('resource')
            return [Math.round(n.loadEventEnd),[n,...r].reduce((s,t)=>s+t.encodedBodySize,0),r.length,document.documentElement.scrollWidth,Math.round(window.lcp),Number(window.shift.toFixed(4))]
        }))
    }
})
