process.env.TEST_PUBLIC_PAGES='1'
require('./transfer_browser.cjs')(async({send,openPage,evaluate,shot,sleep,assert})=>{
    await send('Network.enable')
    await send('Network.setCacheDisabled',{cacheDisabled:true})
    await send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:750000,uploadThroughput:250000})
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`
        window.overflowFrames = 0
        function measure(){
            const root=document.documentElement
            if(root && root.clientWidth && root.scrollWidth>root.clientWidth+1) window.overflowFrames++
            requestAnimationFrame(measure)
        }
        requestAnimationFrame(measure)`})
    for(const width of [390,320,412,768,1440]){
        await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<1000})
        for(const path of ['/','/all-tools']){
            await openPage(path)
            await sleep(300)
            const read=()=>evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth,
                visualViewport.scale,scrollX,window.overflowFrames,!!document.head.querySelector('link[href*="mobile-nav.css"]')])
            const metrics=await read()
            console.log(width,path,metrics)
            assert.equal(metrics[0],metrics[1])
            assert.deepEqual(metrics.slice(2),[1,0,0,true])
            if(width<760 && path==='/'){
                await evaluate("document.querySelector('.mobile-dock a').click()")
                await sleep(350)
                assert.deepEqual(await read(),metrics)
            }
            if(process.env.TEST_SHOTS && [390,768,1440].includes(width)){
                for(const theme of ['light','dark']){
                    await evaluate(t=>document.documentElement.dataset.theme=t,theme)
                    await sleep(300)
                    await shot((path==='/'?'home':'tools')+width+theme)
                }
            }
        }
    }
})
