"""Run from project root with the disposable publication fixture."""
import csv, json, os, re, sys
from collections import Counter
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser
from xml.etree import ElementTree
from unittest.mock import patch

sys.path[:0] = ['tests', 'scripts', '.']
from readiness_inventory import Head
from test_publishing import PublicSite
from config import publishing, seo_manager
from config.tools import TOOLS

out = Path('reports/dec29')
out.mkdir(parents=True, exist_ok=True)
site = PublicSite()
site.setUp()
base = 'https://shubhshare.online'
def get(path):
    return site.app.test_client().get(path, base_url=base)

with patch.dict(os.environ, PUBLIC_BASE_URL=base, SITE_BASE_URL=base, ADSENSE_PUBLISHER_ID='pub-1435470932355467', ADSENSE_VERIFICATION_ENABLED='1'), patch.object(publishing, 'production_origin', return_value=True), patch.dict(os.environ, SEO_PUBLIC_NOTICES='1'), patch('requests.sessions.Session.request', side_effect=RuntimeError('offline')):
    sitemap = {n.text for n in ElementTree.fromstring(get('/sitemap.xml').data).iter() if n.tag.endswith('}loc')}
    paths = {urlsplit(u).path for u in sitemap}
    robots = RobotFileParser()
    robots.parse(get('/robots.txt').text.splitlines())
    rules = list(site.app.url_map.iter_rules())
    todo = paths | set(seo_manager.registry()) | {t['directory_url'] for t in TOOLS.values()}
    todo.update(t['route'] for t in TOOLS.values())
    todo.update(r.rule for r in rules if 'GET' in r.methods and '<' not in r.rule and not re.search('logout|callback|/api/|auth|admin|login|static|download',r.rule))
    results = {}
    links = set()
    titles, desc = Counter(), Counter()
    structured = faq_count = 0
    for check in ['/missing-audit-page','/guides/missing-audit-guide','/qr/missing-audit-mode']:
        print(check,get(check).status_code)
    while todo:
        u = todo.pop()
        if u in results or not u.startswith('/') or u.startswith('//'):
            continue
        r = get(u)
        h = Head()
        html = r.text if r.mimetype=='text/html' and r.status_code==200 else ''
        h.feed(html)
        header = r.headers.get('X-Robots-Tag','')
        no = h.noindex or 'noindex' in header
        kind = 'B' if re.search('^/(about|contact|privacy|cookie|terms|copyright|disclaimer|report-abuse|data-deletion|advertising)',u) else 'A' if u in paths else 'C'
        results[u] = [kind,r.status_code,h.noindex,header,h.canonical,u in paths,robots.can_fetch('*',base+u),urlsplit(r.location or '').path, bool(html),no]
        if not html:
            continue
        links.update(h.links)
        for link in h.links:
            if link.startswith('/guides/'):
                todo.add(link)
        assert not h.ads and 'No. The generator creates static QR' not in html,u
        for data in re.findall(r'<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>',html,re.S):
            payload = json.loads(data)
            for node in payload.get('@graph', [payload]) if isinstance(payload,dict) else payload:
                if node.get('@type')=='FAQPage':
                    faq_count += 1
                    if 'support dynamic QR codes?' in data:
                        from html import unescape
                        for item in node['mainEntity']:
                            if 'support dynamic QR codes?' in item['name']:
                                assert item['acceptedAnswer']['text'] in unescape(re.sub(r'<script.*?</script>', '', html, flags=re.S)), u
            structured += 1
        if 'support dynamic QR codes?' in html:
            assert 'href="/qr/dynamic"' in html, u
        if u=='/qr-code-generator':
            assert 'support dynamic QR codes?' in html
        if u=='/':
            assert html.split('</head>')[0].count('name="google-adsense-account" content="ca-pub-1435470932355467"')==1
        if u in paths:
            titles[re.search('<title>(.*?)</title>',html,re.S)[1]]+=1
            desc[re.search('name="description" content="([^"]*)"',html)[1]]+=1
            if no or base+u not in sitemap or h.canonical!=u or not robots.can_fetch('*',base+u):
                print('SEO issue',u,results[u])
    with (out/'routes.csv').open('w',newline='',encoding='utf8') as f:
        w=csv.writer(f)
        w.writerow('path group status metaNoindex header canonicalPath sitemap crawl redirectPath html noindex methods endpoint'.split())
        for rule in sorted(rules,key=str):
            w.writerow([rule.rule,*results.get(rule.rule,['C','unprobed']+['']*8),' '.join(sorted(rule.methods)),rule.endpoint])
        for u in sorted(set(results)-{r.rule for r in rules}):
            w.writerow([u,*results[u],'GET','variant'])
    print('structured', structured, 'FAQ', faq_count)
    print('rules sitemap guides html noindex duplicates',len(rules),len(paths),sum(p.startswith('/guides/') for p in paths),sum(v[-2] for v in results.values()),sum(v[-1] and v[-2] for v in results.values()),len(paths)-len(titles),len(paths)-len(desc))
    print('crawl restricted HTML', [u for u,v in results.items() if not v[6] and v[-2]])
    print('aliases', [u for u,v in results.items() if v[-2] and not v[-1] and u not in paths])
    print('redirects/errors',[(u,v[1],v[7]) for u,v in results.items() if v[1]!=200])
    for check in ['/','/guides','/qr/dynamic','/qr-code-generator']:
        print('slash',check,get(check+'/').status_code if check!='/' else '-', 'http',site.app.test_client().get(check,base_url='http://shubhshare.online').status_code)
    print('links',len(links),'unprobed',sorted(links-results.keys()),'broken',[u for u in links & results.keys() if results[u][1]>=400])
site.doCleanups()
