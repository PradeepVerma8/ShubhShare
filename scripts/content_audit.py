"""Run from the repository root with the isolated public-site fixture."""
import csv
import json
import os
import re
import sys
from collections import Counter
from html import unescape
from itertools import combinations
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser
from xml.etree import ElementTree

sys.path[:0] = ['tests', 'scripts', '.']
from readiness_inventory import Head
from test_publishing import PublicSite
from config import publishing, seo_manager
from config.tools import TOOLS


def clean(s):
    return ' '.join(unescape(re.sub('<[^>]*>', ' ', s)).split())


def audit(site):
    base = 'https://shubhshare.online'
    def get(path):
        return site.app.test_client().get(path, base_url=base)

    robots = RobotFileParser()
    robots.parse(get('/robots.txt').text.splitlines())
    entries = [n.text for n in ElementTree.fromstring(get('/sitemap.xml').data).iter() if n.tag.endswith('}loc')]
    paths = {urlsplit(u).path for u in entries}
    assert len(paths) == len(entries)
    todo = paths | set(seo_manager.registry()) | {'/send?mode=direct'}
    for tool in TOOLS.values():
        todo.update([tool['route'], tool['directory_url']])
    todo.update(r.rule for r in site.app.url_map.iter_rules() if 'GET' in r.methods and '<' not in r.rule)
    pages, status, links = {}, {}, {}
    faq_items = 0
    while todo:
        u = todo.pop()
        if u in status or not u.startswith('/') or u.startswith('//') or re.search('logout|callback|/api/|auth|admin|login|static/|download/', u):
            continue
        response = get(u)
        status[u] = response.status_code
        if response.mimetype != 'text/html' or response.status_code != 200:
            continue
        html = response.text
        h = Head()
        h.feed(html)
        links[u] = set(h.links)
        todo.update(links[u])
        main = re.search(r'<main[^>]*>(.*?)</main>', html, re.S)
        body = main[1] if main else html
        body = re.sub(r'<(nav|header|footer|script|style|button|form|template|select)\b.*?</\1>', '', body, flags=re.S)
        for data in re.findall(r'<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S):
            obj = json.loads(data)
            for node in obj.get('@graph', [obj]) if isinstance(obj, dict) else obj:
                if node.get('@type') == 'FAQPage':
                    visible = clean(body)
                    for item in node['mainEntity']:
                        faq_items += 1
                        if any(clean(text) not in visible for text in (item['name'], item['acceptedAnswer']['text'])):
                            print('FAQ mismatch', u, item['name'])
        paragraphs = [clean(s) for s in re.findall(r'<p\b[^>]*>(.*?)</p>', body, re.S) if len(clean(s)) > 40]
        title = re.search(r'<title>(.*?)</title>', html, re.S)
        desc = re.search(r'name="description" content="([^"]*)"', html)
        hidden = h.noindex or 'noindex' in response.headers.get('X-Robots-Tag','')
        pages[u] = [status[u], u in paths, hidden, h.canonical, robots.can_fetch('*',base+u),
                    len(re.findall(r'<h1\b',html)), clean(title[1]) if title else '', desc[1] if desc else '', paragraphs]
        if u in paths and (hidden or h.canonical != u or not pages[u][4] or not desc or not title):
            print('SEO issue', u)
        if h.ads or pages[u][5] != 1 or re.search(r'<p>\s*</p>|lorem ipsum|\[\[operator\]\]', body, re.I):
            print('Review', u, pages[u][5], h.ads)
    freq = Counter(p for v in pages.values() for p in set(v[-1]))
    distinct = {u:set(p for p in v[-1] if freq[p] <= 3) for u,v in pages.items()}
    for a,b in combinations(sorted(pages), 2):
        if distinct[a] and distinct[b] and len(distinct[a]&distinct[b])/len(distinct[a]|distinct[b]) > .65:
            print('Similar', a,b)
    out = Path('reports/adsense-content')
    out.mkdir(parents=True, exist_ok=True)
    with (out/'page-audit.csv').open('w', newline='', encoding='utf8') as f:
        w = csv.writer(f)
        w.writerow('path status sitemap noindex canonical crawl h1 title description distinctParagraphs sample brokenLinks'.split())
        for u,v in sorted(pages.items()):
            bad = [x for x in links[u] if x in status and status[x]>=400]
            w.writerow([u,*v[:-1],len(distinct[u]),next((p for p in v[-1] if p in distinct[u]),''),' '.join(bad)])
    print('requests/html/sitemap/guides',len(status),len(pages),len(paths),sum(u.startswith('/guides/') for u in paths))
    print('missing', paths-pages.keys())
    print('FAQ items', faq_items, 'HTML outside sitemap', len(pages.keys()-paths))
    print('errors', [(u,s) for u,s in status.items() if s>=400])
    print('unprobed',set.union(*links.values())-status.keys())
    for i in (6,7):
        print('duplicates', i, [k for k,v in Counter(pages[u][i] for u in paths if u in pages).items() if v>1])


if __name__ == '__main__':
    site = PublicSite()
    try:
        site.setUp()
        with patch.dict(os.environ, PUBLIC_BASE_URL='https://shubhshare.online', SITE_BASE_URL='https://shubhshare.online',
                        SEO_PUBLIC_NOTICES='1', ADSENSE_PUBLISHER_ID='pub-1435470932355467', ADSENSE_VERIFICATION_ENABLED='1'), \
                patch.object(publishing, 'production_origin', return_value=True), \
                patch('requests.sessions.Session.request', side_effect=RuntimeError('offline')):
            audit(site)
    finally:
        site.doCleanups()
