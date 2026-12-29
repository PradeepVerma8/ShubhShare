from pathlib import Path
from statistics import median
import csv
import json
from PIL import Image, ImageChops, ImageStat

root=Path(__file__).parent
rows=list(csv.reader((root/'metrics.csv').read_text().splitlines()))
names='Performance Accessibility BestPractices SEO FCP_ms LCP_ms CLS TBT_ms SpeedIndex_ms ServerResponse_ms Transfer_B MainThread_ms LongestTask_ms Requests JS_B CSS_B Image_B'.split()
with (root/'PERFORMANCE.md').open('w') as out:
    print('# Local Chrome Lighthouse\n\nWaitress, temporary storage, HTTP loopback, external proxy blocked, default mobile and desktop preset. Lower SEO reflects local noindex. Server response is the Lighthouse document audit. No field INP. See metrics.csv in this column order and trace-summary.txt for renderer wall time, CPU milliseconds and nested events. Nested durations overlap.\n',file=out)
    print('|Run|'+'|'.join(names)+'|\n|'+'---|'*(len(names)+1),file=out)
    for mode in ['mobile','desktop']:
        for phase in ['before','after','final']:
            group=[r for r in rows if r[0].startswith(phase+'-'+mode)]
            if not group: continue
            values=[median(map(float,col)) for col in list(zip(*group))[1:]]
            print(mode,phase,len(group),[round(v,4) for v in values])
            for name,*nums in group+[['Median '+phase+' '+mode,*values]]:
                print('|'+name+'|'+'|'.join(str(round(float(x),5)) for x in nums)+'|',file=out)
stage='final' if (root/'final/visual.jsonl').exists() else 'after'
if not (root/stage/'visual.jsonl').exists(): exit()
sheet=Image.new('RGB',(1200,960),'#888888')
with (root/'visual.csv').open('w',newline='') as f:
    out=csv.writer(f)
    out.writerow(['id','theme','overflow','shift sum','mean absolute RGB difference'])
    for line in (root/stage/'visual.jsonl').read_text(encoding='utf8').splitlines():
        data=json.loads(line)
        id=data['id']
        page,width,theme=id.split('-')[-3:]
        pics=[Image.open(root/p/(id+'.jpg')).convert('RGB') for p in ['before',stage]]
        diff=sum(ImageStat.Stat(ImageChops.difference(*pics)).mean)/3
        shifts=sum(e[0] for e in data['shifts'])
        out.writerow([id,data['theme'],data['overflow'],shifts,round(diff,3)])
        if data['theme']!=theme or data['overflow'] or shifts>.05 or (diff>5 and page!='home'): print(id,data['theme'],data['overflow'],shifts,diff)
        if page=='home' and width in ('360','768','1440'):
            for i,pic in enumerate(pics):
                pic.thumbnail((300,320))
                sheet.paste(pic,((2*(theme=='dark')+i)*300,['360','768','1440'].index(width)*320))
sheet.save(root/'comparison.jpg',quality=92)
