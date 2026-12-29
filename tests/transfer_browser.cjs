if (require.main === module || /(?:large_transfer|paired_transfer|recovery)\.cjs$/.test(process.argv[1])) process.env.TEST_LEGACY_TRANSFER = "1" // Exercise the pre-unification client against unchanged legacy routes.
const fs = require("node:fs")
const path = require("node:path")
const {spawn} = require("node:child_process")
const assert = require("node:assert/strict")
const {createHash} = require("node:crypto")
const {createInterface} = require("node:readline")
const {tmpdir} = require("node:os")
const profile = fs.mkdtempSync(path.join(tmpdir(), 'shubh-crypto-'))
const python = process.env.TEST_PYTHON || (process.platform==='win32'?'.venv\\Scripts\\python.exe':'.venv/bin/python')
const fixture = spawn(python, ['-B',path.join(__dirname,'transfer_server.py')], {env:{...process.env, TEST_STATIC_KEEPALIVE:"1"},windowsHide:true,stdio:['pipe','pipe','inherit']})
const messages=createInterface({input:fixture.stdout})[Symbol.asyncIterator]()
let home, insecure
const browser = spawn(process.env.TEST_CHROME || (process.platform === 'win32' ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" : "chromium"), [
   "--headless=new","--remote-debugging-port=0","--no-first-run","--disable-background-networking","--disable-sync","--disable-extensions","--disable-default-apps","--disable-component-update","--no-default-browser-check","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1","--ignore-certificate-errors","--user-data-dir="+profile,"about:blank"
], {windowsHide:true,stdio:["ignore","ignore","pipe"]})
const sleep = ms=>new Promise(r=>setTimeout(r,ms))
let errors = [], ws, seq=0, requests = new Map(),ready = 0
function send(method,params={}) {return new Promise((resolve,reject)=>{
    requests.set(++seq,{resolve,reject})
    ws.send(JSON.stringify({id:seq,method,params}))
})}
async function evaluate(func,...args){
    const response=await send("Runtime.evaluate",{expression:typeof func==="string"?func:"("+func.toString()+")(..."+JSON.stringify(args)+")",returnByValue:true,awaitPromise:true})
    if(response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description||response.exceptionDetails.text)
    return response.result.value
}
const loadedFrames = new Set()
const loadChecks = new Set()
function waitForLoad(loaded) {
    if (loaded()) return Promise.resolve()
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            loadChecks.delete(check)
            reject(new Error("No page load"))
        }, 24000)
        function check() {
            if (!loaded()) return
            clearTimeout(timer)
            loadChecks.delete(check)
            resolve()
        }
        loadChecks.add(check)
    })
}
async function navigate(action, matchLoader=false) {
    const old=ready
    const navigation=await action()
    // Page.loadEventFired has no frame ID. A late initial load or another
    // document must not release a navigation to a different loader.
    const loaded=()=>matchLoader && navigation?.loaderId ? loadedFrames.has(navigation.loaderId) : ready>old
    await waitForLoad(loaded)
    if (navigation?.loaderId) loadedFrames.delete(navigation.loaderId)
    await evaluate("document.fonts.ready.then(()=>true)")
}
async function openPage(route='') {
    const url=new URL(route,home)
    // A deliberate client-side HTTP-to-HTTPS redirect creates a second loader.
    await navigate(()=>send("Page.navigate",{url:url.href}),url.href===home)
}
async function size(width,height=850){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false})
}
async function shot(name){const r=await send("Page.captureScreenshot");fs.writeFileSync(path.join(process.env.TEST_SHOTS,name+".png"),Buffer.from(r.data,'base64'))}
async function key(key,code=key) {for (const type of ["rawKeyDown","keyUp"])await send('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:({Enter:13,Escape:27,ArrowDown:40,Tab:9})[key]||0})}
async function main(work){
  const t=setTimeout(()=>{console.error('timeout'); browser.kill();process.exit(2)},720000)
  try{
    const [port,httpPort] = JSON.parse((await messages.next()).value)
    assert(Number.isInteger(httpPort) && httpPort > 0)
    insecure = "http://127.0.0.1:"+httpPort+"/send"
    assert(Number.isInteger(port) && port > 0, 'No local test server')
    home = "https://127.0.0.1:"+port+"/"
    let output=''
    browser.stderr.on('data',v=>output+=v)
    for(let i=0;i<360 && !output.includes('DevTools listening') && browser.exitCode===null;i++)await sleep(100)
    const endpoint=output.match(/ws:\/\/127.0.0.1:(\d+)/)
    if(!endpoint)throw Error('No CDP endpoint, exit code '+browser.exitCode+" "+output.slice(0,400))
    const tabs=await (await fetch("http://127.0.0.1:"+endpoint[1]+"/json/list")).json()
    ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl)
    await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject})
    ws.onmessage=event=>{
        const m=JSON.parse(event.data)
        if(m.id){ const req=requests.get(m.id);if(!req)return;requests.delete(m.id); m.error?req.reject(Error(m.error.message)):req.resolve(m.result)}
        if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description?.slice(0,140))
        if(m.method==='Runtime.consoleAPICalled' && m.params.type==='error')errors.push(m.params.args[0]?.value?.slice(0,100))
        if(m.method==='Log.entryAdded' && m.params.entry.level==='error') errors.push([m.params.entry.text.slice(0,100),m.params.entry.url?.split('?')[0].split('#')[0]])
        if (m.method === "Page.loadEventFired" ||
            (m.method === "Page.lifecycleEvent" && m.params.name === "load")) {
            if (m.method === "Page.loadEventFired") ready++
            else loadedFrames.add(m.params.loaderId)
            for (const check of loadChecks) check()
        }
        if(m.method==='Page.javascriptDialogOpening' && process.env.TEST_SWITCH_CONFIRM==='1' &&
           m.params.message==='Switch tools? Unsaved results and incompatible files will be cleared.') {
            send('Page.handleJavaScriptDialog',{accept:true})
        }
        // Keep the unrelated OCR library offline. The scanner's transfer hook doesn't use it.
        if(m.method==='Fetch.requestPaused')send('Fetch.fulfillRequest',{
            requestId:m.params.requestId,responseCode:200,
            responseHeaders:[{name:'Access-Control-Allow-Origin',value:'*'},
                             {name:'Content-Type',value:'application/javascript'}],body:''
        })
    }
    for(const module of ['Page','Runtime','Log','Network'])await send(module+'.enable')
    await send("Page.setLifecycleEventsEnabled",{enabled:true})
    await send('Network.setCacheDisabled',{cacheDisabled:true})
    // The offline Chrome fixture cannot load third-party advertising scripts.
    await send("Fetch.enable",{patterns:[{urlPattern:"https://pagead2.googlesyndication.com/*"}]})
    await work({browserEndpoint:output.match(/DevTools listening on (ws:\/\/\S+)/)[1],send,sleep,evaluate,openPage,navigate,shot,size,key,assert,home,errors})
    assert.deepEqual(errors,[])
  }catch(e){console.error(e);process.exitCode=1}
  finally{
    if(ws?.readyState===1){ws.send(JSON.stringify({id:++seq,method:"Browser.close"}));ws.close()}
    for(let i=0;i<100 && browser.exitCode===null;i++)await sleep(100)
    if(browser.exitCode===null){browser.kill();await sleep(1000)}
    fixture.stdin.end('stop\n')
    if(path.dirname(profile)===tmpdir() && path.basename(profile).startsWith('shubh-crypto-')){
        await fs.promises.rm(profile,{force:true,recursive:true,maxRetries:8,retryDelay:350})
    }
    clearTimeout(t)
  }
}

// The public pages suite reuses the isolated HTTPS server and Chrome profile.
module.exports = main
if (require.main === module) main(async()=>{
    const click=id=>evaluate(id=>{document.getElementById(id).click()},id)
    const wait=async (expression,label)=>{
        for(let i=0;i<100;i++){
            if(await evaluate(expression))return
            await sleep(100)
        }
        throw Error("Timed out: "+label)
    }
    const layout=async name=>{
        for(const w of [320,360,375,390,412,430,768,1024,1366,1440,1920]){
            await size(w,840)
            assert(await evaluate("document.documentElement.scrollWidth<=innerWidth"),name+" overflow at "+w)
            if(process.env.TEST_SHOTS && (w===390||w===1366))await shot(name+w)
        }
    }
    const raw='synthetic-only-FILE-MARKER-f7aba83d'
    const name='unique-private-file-978567.txt'
    const mime='application/x-private-978567'
    const noLeak=async secrets=>{
        const hashes=secrets.map(v=>createHash('sha256').update(v).digest('hex'))
        fixture.stdin.write(JSON.stringify({hashes,markers:[raw,name,mime]})+'\n')
        assert.equal((await messages.next()).value,'OK','Test marker or key leaked into requests, logs or disk')
        const stored=await evaluate(async()=>JSON.stringify([localStorage,sessionStorage,await indexedDB.databases()]))
        const cookies=JSON.stringify((await send('Network.getCookies')).cookies)
        assert(secrets.every(key=>!stored.includes(key)&&!cookies.includes(key)))
        assert(await evaluate("(async()=> (await indexedDB.databases()).length===0 && !(await navigator.serviceWorker.getRegistrations()).length)()"))
    }
    const intercept=async()=>evaluate(()=>{
        window.saves=[]
        window.ackCount=0
        const request=window.fetch.bind(window)
        window.fetch=async(url,options)=>{
            if(url==='/confirm-download'){
                if(!saves.length) window.prematureAck=true
                window.ackCount++
            }
            if(url.startsWith('/download/')&&window.interrupt)throw Error("Offline")
            const response=await request(url,options)
            if(url.startsWith('/download/')&&window.corrupt){
                const buffer=new Uint8Array(await response.arrayBuffer())
                buffer[buffer.length-1]^=1
                return new Response(buffer,{headers:response.headers})
            }
            return response
        }
        const objects=new Map()
        const create=URL.createObjectURL.bind(URL)
        URL.createObjectURL=blob=>{const url=create(blob);objects.set(url,blob);return url}
        HTMLAnchorElement.prototype.click=function(){
            if(!this.download)throw Error("Expected a save")
            const blob=objects.get(this.href)
            saves.push({name:this.download,blob})
        }
    })
    const enter=async(id,value)=>evaluate((id,value)=>{document.getElementById(id).value=value},id,value)
    const prepare=async()=>{
        await openPage('/send')
        await wait("!!document.querySelector('#secureQR canvas') && !document.querySelector('#workspace').hidden",'sender')
        await evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}});true")
        await click("copyLink")
        const link=await evaluate("window.copied")
        assert(await evaluate("!document.querySelector('#copyKey,#accessDialog')"))
        const key=link.split('.').at(-1)
        const code=await evaluate("document.querySelector('#pairCode').textContent")
        assert(/^[0-9]{6}$/.test(code)&&key.length===43&&link.startsWith('https://example.org/receive#v1.')&&link.endsWith('.'+key))
        return {link,key,code}
    }
    async function upload(count=1){
        await evaluate((raw,name,mime,count)=>{
            const files = new DataTransfer()
            for(let i=0;i<count;i++)files.items.add(new File([raw+i],name,{type:mime}))
            const el=document.querySelector('#files')
            el.files=files.files
            el.dispatchEvent(new Event('change'))
        },raw,name,mime,count)
        await wait("!uploadBtn.disabled","file selection")
        await click('uploadBtn')
        await wait("document.querySelector('#status').textContent.includes('Uploaded successfully') && transferDone.hidden",'encrypted upload')
    }
    await send("Fetch.enable",{patterns:[{urlPattern:"https://cdn.jsdelivr.net/npm/tesseract.js*"},{urlPattern:"https://pagead2.googlesyndication.com/*"}]})
    for(const path of ['/scanner','/passport','/converter','/qr-generator']){
        await openPage(path)
        const local=await evaluate(async(raw,name,mime)=>{
            HTMLAnchorElement.prototype.click=function(){
                if(!/^#tool\.[0-9a-f]{64}$/.test(this.hash)||this.pathname!=='/send')throw Error("Bad handoff")
                const port=new BroadcastChannel(this.hash.slice(1))
                port.onmessage=async e=>{
                    const [file]=e.data
                    port.close()
                    window.result(file.name===name&&file.type===mime&&await file.text()===raw)
                }
                port.postMessage("ready")
            }
            const done=new Promise(resolve=>{window.result=resolve})
            window.forwardFiles([new File([raw],name,{type:mime})])
            return done
        },raw,name,mime)
        assert(local,'No local file handoff on '+path)
    }
    await send("Fetch.enable",{patterns:[{urlPattern:"https://pagead2.googlesyndication.com/*"}]})
    await evaluate(`window.savedCsrf = document.querySelector('meta[name="transfer-csrf"]').content;
        document.querySelector('meta[name="transfer-csrf"]').content = "";
        document.querySelector('[data-type=quickshare]').click()`)
    assert(await evaluate("document.querySelector('#transferInvitation').textContent.includes('transfer session') && !window.QUICKQR_CONNECTION"))
    await evaluate(`document.querySelector('meta[name="transfer-csrf"]').content = window.savedCsrf`)
    await evaluate("document.querySelector('[data-type=quickshare]').click()")
    await wait("!!window.QUICKQR_CONNECTION?.url","pairing-only QR")
    assert(await evaluate("new URL(window.QUICKQR_CONNECTION.url).hash.match(/^#p1\\.[A-Za-z0-9_-]{32}$/)!==null"))
    const bridge=await send('Page.addScriptToEvaluateOnNewDocument',{source:`
        if(location.hash.startsWith('#tool.')){
            const port=new BroadcastChannel(location.hash.slice(1))
            port.onmessage=()=>{
                port.postMessage([new File(['forwarded'],'example-transfer.pdf')])
                port.close()
            }
        }`})
    await openPage('/send#tool.'+'c'.repeat(64))
    await wait("document.querySelector('#selected').textContent.includes('example-transfer.pdf')","Send page handoff")
    assert(await evaluate('!location.hash'))
    await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:bridge.identifier})
    console.log("All four local tool handoffs, pairing-only invitation and sender selection passed")
    const sender=await prepare()
    await layout('sender')
    await evaluate(fs.readFileSync(path.join(__dirname,'../static/vendor/jsqr/jsQR.js'),'utf8')+'\n;true')
    const decoded=await evaluate(()=>{
        const c=document.querySelector('#secureQR canvas')
        const data=c.getContext('2d').getImageData(0,0,c.width,c.height)
        return jsQR(data.data,c.width,c.height)?.data
    })
    assert(decoded===sender.link,'Local QR does not decode to copied link')
    await upload(2)
    await noLeak([sender.key])
    console.log("Two browser-encrypted files uploaded, QR decoded, request audit passed")
    // Leave the sender so its polling loop stops before simulating another device.
    await openPage("/about")
    await send('Network.clearBrowserCookies')
    await openPage(new URL(decoded).pathname + new URL(decoded).hash)
    await intercept()
    await wait("document.querySelectorAll('#liveFiles .file').length===2",'QR receiver')
    await wait("liveFiles.querySelectorAll('.file-name').length===2 && [...liveFiles.querySelectorAll('.file-name')].every(el=>el.textContent==="+JSON.stringify(name)+")",'QR names before download')
    assert(await evaluate("location.hash==='' && document.querySelector('#unlock').hidden"))
    await layout('receiver')
    await evaluate("window.interrupt=true;document.querySelector('#liveFiles .btn').click()")
    await wait("document.querySelector('.transfer-details').textContent.includes('interrupted')",'interrupted download')
    await evaluate("window.interrupt=false;window.corrupt=true;document.querySelector('#liveFiles .btn').click()")
    await wait("document.querySelector('.transfer-details').textContent.includes('Unable to decrypt')",'damaged tag')
    assert(await evaluate("!saves.length && !ackCount"))
    await evaluate('window.corrupt=false')
    await evaluate("document.querySelector('#liveFiles .btn').click()")
    await wait('saves.length===1','authenticated download')
    assert(await evaluate(async(name,raw)=>saves[0].name===name && await saves[0].blob.text()===raw+'0',name,raw))
    await wait("document.querySelectorAll('#liveFiles .file-actions').length===1","confirmation")
    await wait('ackCount===1 && !window.prematureAck','confirmation after save')
    await noLeak([sender.key])
    await navigate(()=>send("Page.reload"))
    await intercept()
    await wait("!workspace.hidden && !pairPanel.hidden && connected.hidden && !liveFiles.children.length",'refresh returns to scanner')
    assert(await evaluate("!document.querySelector('#secret,#useKey') && downloadAll.disabled"))
    // The sender has left this single-tab fixture. Exercise a damaged private link.
    const damaged = new URL(decoded)
    await openPage(damaged.pathname + damaged.hash.slice(0,-43) + 'A'.repeat(43))
    await intercept()
    await wait("keyStatus.innerText.includes('Unable to open file names') && !downloadAll.disabled","wrong key before download")
    await evaluate("document.querySelector('#liveFiles .btn').click()")
    await wait("document.querySelector('.transfer-details').textContent.includes('Unable to decrypt') && !downloadAll.disabled","wrong key")
    assert(await evaluate("!saves.length && !ackCount"))
    await openPage(new URL(decoded).pathname + new URL(decoded).hash)
    await intercept()
    await wait("unlock.hidden && liveFiles.querySelector('.file-name')?.textContent==="+JSON.stringify(name),"corrected key reveals original name")
    await click('downloadAll')
    await wait('saves.length===1','authenticated ZIP')
    assert(await evaluate(async(name,raw)=>{
        const zip=await JSZip.loadAsync(saves[0].blob)
        return (await zip.file(name).async("string"))===raw+'1'
    },name,raw))
    await noLeak([sender.key])
    await click('disconnectDevice')
    await wait("document.querySelector('#connection').textContent==='Disconnected'","receiver disconnect")
    console.log('QR, fragment removal, authentication, lost/wrong key, ZIP and disconnect passed')
    const manual=await prepare()
    assert(sender.key!==manual.key)
    await upload()
    await wait("liveFiles.children.length===1","pending upload visible")
    assert(await evaluate("!browseBtn.disabled && uploadBtn.disabled && uploadLabel.textContent==='Upload Files'"))
    await upload()
    await wait("liveFiles.children.length===2","both uploads visible on sender")
    await click('copyLink')
    const next=await evaluate('window.copied.split(".").at(-1)')
    assert.equal(next,manual.key)
    await noLeak([manual.key,next])
    await openPage("/about")
    await send('Network.clearBrowserCookies')
    await openPage('/connect')
    await layout('connect')
    await intercept()
    await enter("connection-code",manual.code)
    await click('connectDevice')
    await wait("document.querySelectorAll('#liveFiles .file').length===2","both pending uploads on manual pairing")
    assert(await evaluate("downloadAll.disabled && !document.querySelector('#secret,#useKey')"))
    await openPage(new URL(manual.link).pathname + new URL(manual.link).hash)
    await intercept()
    await wait("unlock.hidden && liveFiles.querySelector('.file-name')?.textContent==="+JSON.stringify(name),"manual name before download")
    await evaluate("document.querySelector('#liveFiles .btn').click()")
    await wait("saves.length===1","manual download")
    assert(await evaluate(async raw=>await saves[0].blob.text()===raw+'0',raw))
    await wait("liveFiles.children.length===1 && transferDone.hidden","only the downloaded file removed")
    await navigate(()=>send("Page.reload"))
    await wait("!workspace.hidden && !pairPanel.hidden && transferDone.hidden && !liveFiles.children.length && downloadAll.disabled","receiver refresh clears pending list")
    // The original secure link also unlocks the second upload.
    await openPage(new URL(manual.link).pathname + new URL(manual.link).hash)
    await wait("liveFiles.children.length===1 && liveFiles.querySelector('.file-name')?.textContent==="+JSON.stringify(name),"original link unlocks remaining file")
    await intercept()
    await click("downloadAll")
    await wait("saves.length===1 && !liveFiles.children.length && !transferDone.hidden","remaining file saved and acknowledged")
    await navigate(()=>send("Page.reload"))
    await wait("!workspace.hidden && !pairPanel.hidden && transferDone.hidden && !liveFiles.children.length","receiver refresh stays clear")
    await openPage('/about')
    await openPage('/receive')
    await wait("!workspace.hidden && !pairPanel.hidden && connected.hidden && !liveFiles.children.length","new visit starts unpaired")
    await noLeak([manual.key,next])
    console.log('Manual code, same key for repeated uploads, byte comparison and layout checks passed')
    await prepare()
    await upload(3)
    await wait("liveFiles.children.length===3","three pending uploads")
    await navigate(()=>send('Page.reload'))
    await wait("!workspace.hidden && reportCode.textContent.length>0","same sender refresh")
    assert(await evaluate("!liveFiles.children.length && !emptyFiles.hidden"))
    assert(await evaluate("!document.querySelector('#endSession,#disconnectDevice') && !browseBtn.disabled"))
    assert(await evaluate("!document.querySelector('#connected a[href=\"/\"]') && !connected.textContent.includes('Back to Home')"))
    console.log("List cleanup and refresh passed. Checking plain HTTP and missing Web Crypto.")
    await send("Network.clearBrowserCookies")
    const landing = await send("Page.addScriptToEvaluateOnNewDocument",{source:"window.initialUrl=location.href"})
    for (const path of ['send','receive','connect','pair']) {
        const destination = home + (path==='pair' ? 'receive' : path)
        await openPage(new URL('/'+path+'?private=discard#private-marker',insecure).href)
        await wait("location.href==="+JSON.stringify(destination)+" && !!document.querySelector('#workspace:not([hidden])')", "HTTPS upgrade "+path)
        assert(await evaluate("initialUrl===location.href && secureError.hidden && !document.referrer && !!document.body.dataset.transferCsrf"))
        if (path==='send') assert(await evaluate("!browseBtn.disabled && pairCode.textContent.length===6"))
        else assert(await evaluate("!pairPanel.hidden"))
    }
    await send("Page.removeScriptToEvaluateOnNewDocument",{identifier:landing.identifier})
    await send("Network.setExtraHTTPHeaders",{headers:{"X-Fixture-No-HTTPS":"1"}})
    await openPage(insecure)
    await wait("document.querySelector('#secureError').textContent.includes('requires HTTPS')","HTTP without secure destination blocked")
    assert(await evaluate("document.querySelector('#workspace').hidden"))
    await send("Network.setExtraHTTPHeaders",{headers:{}})
    console.log("Automatic HTTPS transfer navigation, private URL cleanup and HTTP guard passed")
    const stale = await send("Page.addScriptToEvaluateOnNewDocument",{source:
        "document.addEventListener('DOMContentLoaded',()=>{document.body.dataset.transferCsrf=''})"})
    for (const path of ['/send','/connect']) {
        await openPage(path)
        assert(await evaluate("document.querySelector('#secureError').textContent.includes('transfer session') && document.querySelector('#workspace').hidden"))
    }
    await send("Page.removeScriptToEvaluateOnNewDocument",{identifier:stale.identifier})
    console.log("Missing transfer sessions on HTTPS are blocked with a session-specific message")
    await send("Page.addScriptToEvaluateOnNewDocument",{source:"Object.defineProperty(window,'crypto',{value:undefined})"})
    await openPage('/send')
    await wait("document.querySelector('#secureError').textContent.includes('does not support')","unsupported browser")
    console.log("Unsupported browser fail-closed checks passed")
})
