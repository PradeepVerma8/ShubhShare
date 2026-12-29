const fs=require('fs'), path=require('path'), {spawnSync}=require('child_process')
const modules=path.resolve('reports/final-deps/node_modules')
const phase=process.argv[2], url='http://127.0.0.1:5187/'
process.chdir(__dirname)
const flags='--headless=new --proxy-server=http://127.0.0.1:1 --disable-background-networking --disable-quic'
async function main(){
 const html=await (await fetch(url)).text()
 if(!html.includes('<title>SHUBH SHARE')||!html.includes('ss-qe-banner')||!html.includes('qs-item')||html.includes('adsbygoogle'))throw Error('fixture')
 for(let i=1;i<=5;i++)for(const mode of ['mobile','desktop']){
 const id=phase+'-'+mode+i
 const run=spawnSync(process.execPath,[modules+'/lighthouse/cli/index.js',url,'--quiet','--chrome-flags='+flags,'--output=json','--output=html','--output-path='+id,'--save-assets',...mode==='desktop'?['--preset=desktop']:[]],{stdio:'inherit',windowsHide:true})
 if(run.status)throw Error(id)
 const r=JSON.parse(fs.readFileSync(id+'.report.json')),a=r.audits
 if(!a['final-screenshot'].details||r.finalDisplayedUrl!==url||a['network-requests'].details.items.some(x=>/^http/.test(x.url)&&!x.url.startsWith(url)))throw Error('invalid '+id)
 const tasks=a['main-thread-tasks'].details.items
 const result=[id,...['performance','accessibility','best-practices','seo'].map(k=>Math.round(100*r.categories[k].score)),...['first-contentful-paint','largest-contentful-paint','cumulative-layout-shift','total-blocking-time','speed-index','server-response-time','total-byte-weight','mainthread-work-breakdown'].map(k=>a[k].numericValue),Math.max(...tasks.map(x=>x.duration)),a['network-requests'].details.items.length,...['script','stylesheet','image'].map(k=>a['resource-summary'].details.items.find(x=>x.resourceType===k)?.transferSize||0)]
 fs.appendFileSync('metrics.csv',result.join(',')+'\n')
 console.log(result)
 }}
main()
