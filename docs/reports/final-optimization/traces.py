from pathlib import Path
import json
from collections import Counter
from PIL import Image
from io import BytesIO
import base64

root=Path(__file__).parent
for path in sorted(root.glob('*.trace.json')):
    events=json.loads(path.read_bytes())['traceEvents']
    threads={(e['pid'],e['tid']) for e in events if e['name']=='thread_name' and e['args'].get('name')=='CrRendererMain'}
    tasks=[e for e in events if e['name']=='RunTask' and (e['pid'],e['tid']) in threads and e.get('dur')]
    t=max(tasks,key=lambda e:e['dur'])
    inside=[e for e in events if e['pid']==t['pid'] and e['tid']==t['tid'] and t['ts']<=e['ts']<t['ts']+t['dur'] and e.get('dur') and e!=t]
    details=sorted(((round(e['dur']/1000,1),e['name']) for e in inside),reverse=True)[:6]
    name=path.name.split('-0.')[0]
    report=json.loads((root/(name+'.report.json')).read_bytes())
    a=report['audits']
    image=Image.open(BytesIO(base64.b64decode(a['final-screenshot']['details']['data'].split(',')[1])))
    image.thumbnail((320,360))
    image.convert('RGB').save(root/(name+'.jpg'))
    print(name,round(t['dur']/1000),round(t.get('tdur',0)/1000) if 'tdur' in t else 'unknown',details,[(i['group'],round(i['duration'])) for i in a['mainthread-work-breakdown']['details']['items']])
