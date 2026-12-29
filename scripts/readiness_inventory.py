"""Compare only archived fixture paths with a new isolated site. Do not follow redirects."""
from pathlib import Path
import csv,sys,os,re
from urllib.parse import urlsplit
from unittest.mock import patch
from html.parser import HTMLParser
from xml.etree import ElementTree as ET
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT),str(ROOT/'tests')]
os.environ['PYTHON_DOTENV_DISABLED']='1'
from test_publishing import PublicSite
from config import publishing
from config.tools import TOOLS
from config.guides import SEO_GUIDES
class Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.canonical=''
        self.noindex=False
        self.links=[]
        self.ads=False
    def handle_starttag(self,t,attrs):
        d=dict(attrs)
        if t=='link' and d.get('rel')=='canonical':self.canonical=urlsplit(d['href']).path
        if t=='meta' and d.get('name')=='robots':self.noindex='noindex' in d.get('content','')
        if t=='a' and d.get('href','').startswith('/'):self.links.append(urlsplit(d['href']).path)
        if t=='script' and re.search(r'adsbygoogle|guide-ad\.js|googlesyndication|doubleclick',d.get('src','')):self.ads=True

def read(f):
    with f.open(encoding='utf-8-sig',newline='') as stream:return list(csv.DictReader(stream))
def path(url):
    u=urlsplit(url)
    return u.path+('?'+u.query if u.query else '')
def main():
    out=ROOT/'docs/reports/production-readiness'
    archive=ROOT/'reports/seo-adsense/20261221-160948/urls.csv'
    previous={path(x['URL']):x for x in read(archive) if x['Environment']=='production'}
    recent={x['URL']:x for x in read(ROOT/'docs/reports/adsense-final-audit/page-by-page-audit.csv')}
    site=PublicSite()
    site.setUp()
    def get(url):return site.app.test_client().get(url,base_url='https://example.org')
    with patch.object(publishing,'production_origin',return_value=True),patch.object(publishing,'notice',return_value=dict(publishing.notice(),ready=True)),patch('requests.sessions.Session.request',side_effect=RuntimeError('External connection forbidden')):
        sitemap={path(n.text) for n in ET.fromstring(get('/sitemap.xml').data).iter() if n.tag.endswith('}loc')}
        assert '/send' not in sitemap and '/qr/dashboard' not in sitemap
        urls=sorted(set(previous)|set(recent)|sitemap|{x['directory_url'] for x in TOOLS.values()})
        print('Archive, recent, sitemap, union',len(previous),len(recent),len(sitemap),len(urls))
        rows=[]
        broken=[]
        for u in urls:
            old=previous.get(u,{})
            r=get(u)
            h=Head()
            if r.mimetype=='text/html':h.feed(r.text)
            assert not h.ads,u
            if u.startswith('/guides/'):
                for link in set(h.links):
                    if link not in urls and link.startswith('/guides/') and get(link).status_code!=200:broken.append(link)
            oldmap=old.get('Sitemap included')=='True'
            now=u in sitemap
            newrobots='noindex' if h.noindex or 'noindex' in r.headers.get('X-Robots-Tag','') else 'index' if r.mimetype=='text/html' and r.status_code==200 else 'N/A'
            reason='Present in both exports'
            if '?' in u:reason='Query variant of '+u.split('?')[0]+' omitted by path-only crawl'
            elif now and not oldmap:reason='Added public help page' if u=='/how-it-works' else 'Added public QR tool description'
            elif oldmap and not now:reason='Investigate sitemap removal'
            elif u not in previous:reason='Additional protected workspace probe'
            elif u not in recent:reason='Excluded from 111-path navigation crawl. Archived '+old.get('Category','')+' probe'
            if r.status_code in [301,302,303,307,308]:reason+='; redirect'
            if r.status_code==404:reason+='; missing or deliberately unavailable sample'
            loc=urlsplit(r.headers.get('Location',''))
            rows.append([u if old else '',u if u in recent else '',u,r.status_code,old.get('HTTP status',''),loc.path if not loc.hostname or loc.hostname=='example.org' else 'external',urlsplit(old.get('Canonical','')).path,h.canonical,old.get('Robots meta',''),old.get('All X-Robots-Tag headers',''),newrobots,oldmap,now,reason,h.ads])
            r.close()
        with (out/'url-inventory-comparison.csv').open('w',encoding='utf8',newline='') as f:
            w=csv.writer(f)
            w.writerow(['Archived URL (21 Dec fixture)','Previous 111 crawl URL','Current probe','HTTP','Archived HTTP','Redirect path','Prior canonical','Current canonical','Prior robots','Prior X-Robots','Current indexing','Archived sitemap','Current sitemap','Reason','Ad loader'])
            w.writerows(rows)
        print('New sitemap',sum(x[-3] and not x[-4] for x in rows),'Removed',sum(x[-4] and not x[-3] for x in rows),'bad public',[(x[2],x[3]) for x in rows if x[-3] and (x[3]!=200 or x[10]!='index' or x[7]!=x[2])],'guide errors',broken)
        print('Probe status changes',[(x[2],x[4],x[3]) for x in rows if x[4] and str(x[3])!=x[4]])
    site.doCleanups()
if __name__=='__main__':main()
