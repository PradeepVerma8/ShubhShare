"""Summarize Lighthouse metrics and trace wall/CPU durations without recording user data."""
import gzip,json,csv,sys
from pathlib import Path
from collections import Counter
from urllib.parse import urlsplit
root=Path(__file__).resolve().parents[1]/'docs/reports/production-readiness'
def ms(e):return round(e['dur']/1000,2)
with (root/'metrics.csv').open('w',encoding='utf8',newline='') as file:
 w=csv.writer(file)
 w.writerow('name,performance,accessibility,best-practices,seo,FCP ms,LCP ms,TBT ms,CLS,SI ms'.split(','))
 for f in sorted((root/'lighthouse-reports').glob('*.report.json')):
  name=f.name.split('.')[0]
  r=json.loads(f.read_text(encoding='utf8'))
  a=r['audits']
  row=[name]+[round(r['categories'][k]['score']*100) for k in ['performance','accessibility','best-practices','seo']]+[round(a[k]['numericValue'],3) for k in ['first-contentful-paint','largest-contentful-paint','total-blocking-time','cumulative-layout-shift','speed-index']]
  w.writerow(row)
  print(row)
  if 'home-' not in name:continue
  path=root/'performance-traces'/(name+'.summary.json')
  if not path.exists():
   data=json.load(gzip.open(root/'performance-traces'/(name+'-0.trace.json.gz')))
   events=data['traceEvents']
   main={(e['pid'],e['tid']) for e in events if e['name']=='thread_name' and e['args'].get('name')=='CrRendererMain'}
   span=[e for e in events if (e['pid'],e['tid']) in main and e.get('dur',0)>0]
   def describe(e):
    info=e.get('args',{}).get('data',{})
    return [e['name'],ms(e),round(e.get('tdur',0)/1000,2) if 'tdur' in e else None,urlsplit(info.get('url') or info.get('scriptName') or '').path[:110],info.get('functionName',''),info.get('lineNumber')]
   tasks=[]
   for t in sorted((e for e in span if e['name']=='RunTask'),key=ms,reverse=True)[:8]:
    inside=[e for e in span if e['pid']==t['pid'] and t['ts']<=e['ts']<t['ts']+t['dur'] and e!=t]
    tasks.append([describe(t),[describe(e) for e in sorted(inside,key=ms,reverse=True)[:7]]])
   scripts=[describe(e) for e in sorted(span,key=ms,reverse=True) if e['name'] in ['FunctionCall','EvaluateScript','v8.compile','UpdateLayoutTree','Layout','Paint','ParseHTML']][:25]
   brief={k:a[k].get('details',{}).get('items',[])[:15] for k in ['mainthread-work-breakdown','bootup-time','long-tasks','unused-javascript','unused-css-rules','render-blocking-insight','dom-size-insight','forced-reflow-insight','network-requests'] if k in a}
   path.write_text(json.dumps(dict(tasks=tasks,scripts=scripts,audits=brief),indent=1),encoding='utf8')
  if name in sys.argv:
   details=json.loads(path.read_text())
   print(details['tasks'][:3],details['scripts'][:7])
   for k,items in details['audits'].items():
    print(k,[(i.get('url','').split('/')[-1],round(i.get('duration',i.get('total',i.get('wastedBytes',0)))),i.get('group','')) for i in items][:14])
