"""Crawl public HTML and assets offline using the synthetic publishing fixture."""
import csv
import json
import os
import sys
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote
from unittest.mock import patch
from xml.etree import ElementTree

from production_seo_adsense_audit import BeautifulSoup, PublicSite, config

ORIGIN = "https://shubhshare.online"
GUIDE = "/guides/compress-pdf"


def crawl(client, folder):
    def get(path):
        return client.get(path, base_url=ORIGIN)

    urls = [n.text for n in ElementTree.fromstring(get("/sitemap.xml").data).findall(".//{*}loc")]
    assert ORIGIN + GUIDE in urls and all(u.startswith(ORIGIN + "/") for u in urls)
    indexed = {urlsplit(u).path for u in urls}
    pending = indexed | {"/", "/guides", "/all-tools", "/robots.txt", "/ads.txt"}
    seen, ids, edges, errors = {}, {}, set(), []
    unique = {"title": {}, "description": {}}
    while pending:
        path = pending.pop()
        if path in seen:
            continue
        response = get(path)
        status = seen[path] = response.status_code
        if status in (401, 403) and path not in indexed:
            continue
        if status != 200 and (path in indexed or status not in (301,302,303,307,308)):
            errors.append([path, status])
        links = [response.location] if response.location else []
        if status == 200 and not response.data:
            errors.append([path, "empty"])
        if status == 200 and response.mimetype == "text/html":
            doc = BeautifulSoup(response.data, "html.parser")
            ids[path] = {tag["id"] for tag in doc.select("[id]")}
            links += [tag[attr] for attr in ("href", "src", "poster", "action")
                      for tag in doc.select(f"[{attr}]") if tag.name != "use"]
            if path in indexed:
                for key, selector, attr in (("title","title",None), ("description",'meta[name="description"]',"content")):
                    tags = doc.select(selector)
                    value = (tags[0].get(attr) if attr else tags[0].text.strip()) if len(tags)==1 else ""
                    if not value or value in unique[key]:
                        errors.append([path, key, unique[key].get(value)])
                    unique[key][value] = path
                for selector in ("h1", 'meta[name="viewport"]', 'meta[property="og:title"]', 'link[rel="canonical"]'):
                    if len(doc.select(selector)) != 1:
                        errors.append([path, selector])
                if not doc.find("link", rel="canonical", href=ORIGIN + path):
                    errors.append([path, "canonical"])
                if doc.select('img:not([alt])'):
                    errors.append([path, "alt"])
                if "noindex" in str(doc.select('meta[name="robots"]')) or "adsbygoogle" in response.text:
                    errors.append([path, "index/ad"])
                for script in doc.select('script[type="application/ld+json"]'):
                    json.loads(script.string)
        for link in links:
            dest = urlsplit(urljoin(ORIGIN + path, link))
            if dest.hostname != "shubhshare.online":
                continue
            target = dest.path or "/"
            edges.add((path, target, unquote(dest.fragment)))
            pending.add(target)
        response.close()
    for path in ("/compress-pdf", "/guides"):
        if (path, GUIDE, "") not in edges:
            errors.append([path, "guide link"])
    with (folder/"BROKEN-LINK-REPORT.csv").open("w", newline="", encoding="utf8") as out:
        writer = csv.writer(out)
        writer.writerow(["source", "target", "fragment", "http", "result"])
        for src, target, fragment in sorted(edges):
            missing = fragment and target in ids and fragment not in ids[target]
            if missing:
                errors.append([src, target, fragment])
            code = seen[target]
            writer.writerow([src,target,fragment,code,"FAIL" if missing or code>=404 else "PASS" if code==200 else "REVIEW"])
    result = dict(indexed=sorted(indexed), statuses=seen, errors=errors, links=len(edges))
    (folder/"crawl.json").write_text(json.dumps(result, indent=2), encoding="utf8")
    print(len(indexed), len(seen), len(edges), len(errors), errors[:12])
    return bool(errors)


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    site = PublicSite()
    try:
        site.setUp()
        settings = dict(config("production"), SITE_BASE_URL=ORIGIN, ADSENSE_PUBLISHER_ID="pub-1435470932355467")
        with patch.dict(os.environ, settings), patch("database.db_url", return_value=None), patch.dict(
                site.app.config, TESTING=False, DEBUG=False, SESSION_COOKIE_SECURE=True):
            sys.exit(crawl(site.app.test_client(), folder))
    finally:
        site.doCleanups()

