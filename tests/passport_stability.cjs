require("./transfer_browser.cjs")(async ({openPage, evaluate, assert, size}) => {
    await size(390,844)
    for(const path of ["/passport","/passport-photo-compressor"]){
        await openPage(path)
        const shift=await evaluate(async()=>{
            const entries=[]
            const observer=new PerformanceObserver(list=>entries.push(...list.getEntries()))
            observer.observe({type:"layout-shift",buffered:true})
            await document.fonts.ready
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
            entries.push(...observer.takeRecords())
            observer.disconnect()
            return entries.reduce((sum,e)=>sum+(e.hadRecentInput?0:e.value),0)
        })
        console.log(path,"initial shift sum",shift)
        assert(shift<0.1,path+" shifted "+shift)
    }
})
