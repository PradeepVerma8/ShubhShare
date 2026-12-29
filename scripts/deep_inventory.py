"""Local-only public page and link inventory. No network requests."""
import csv
import os
import sys
from pathlib import Path
from html.parser import HTMLParser
from unittest.mock import patch
from urllib.parse import urljoin, urlsplit, unquote
from xml.etree import ElementTree

root = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(root), str(root / "tests")]
os.environ["PYTHON_DOTENV_DISABLED"] = "1"
from test_publishing import PublicSite
from config import publishing
from config.guides import SEO_GUIDES
from config.tools import directory

out = root / "docs/reports/deep-audit-final-fixes"


def save(name, header, rows):
    with (out / (name + ".csv")).open("w", newline="", encoding="utf-8-sig") as stream:
        writer = csv.writer(stream)
        writer.writerow(header.split())
        writer.writerows(rows)


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links, self.ids, self.canon = [], set(), []
        self.h1 = self.alt = 0
        self.title = self.description = self.robots = ""
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if "id" in a:
            self.ids.add(a["id"])
        if tag == "title":
            self.in_title = True
        if tag == "h1":
            self.h1 += 1
        if tag == "img" and "alt" not in a:
            self.alt += 1
        if tag == "meta" and a.get("name") in ("description", "robots"):
            setattr(self, a["name"], a.get("content", ""))
        if tag == "link" and a.get("rel") == "canonical":
            self.canon.append(urlsplit(a["href"]).path)
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


def audit(site):
    def get(path):
        return site.app.test_client().get(path, base_url="https://example.org")

    sitemap = {urlsplit(n.text).path for n in ElementTree.fromstring(get("/sitemap.xml").data).iter()
               if n.tag.endswith("}loc")}
    tools = {x["url"] for x in directory()}
    paths = sitemap | tools | {"/guides/" + s for s in SEO_GUIDES}
    pages, links, rows, reviews = {}, [], [], []

    def read(path):
        if path not in pages:
            response = get(path)
            page = Page()
            page.status = response.status_code
            if response.mimetype == "text/html":
                page.feed(response.text)
            response.close()
            pages[path] = page
        return pages[path]

    for path in sorted(paths):
        p = read(path)
        rows.append([path, p.status, path in sitemap, p.title, p.description, p.h1, p.alt,
                     len(p.canon), ",".join(p.canon), p.robots, path in tools])
        for href in sorted(set(p.links)):
            u = urlsplit(urljoin("https://example.org" + path, href))
            if u.hostname not in ("example.org", "shubhshare.online"):
                if u.hostname and ("ngrok" in u.hostname or u.hostname in ("localhost","127.0.0.1")):
                    links.append([path, "temporary host", "", "review"])
                continue
            dest = read(u.path + ("?" + u.query if u.query else ""))
            anchor = "missing" if u.fragment and unquote(u.fragment) not in dest.ids else ""
            links.append([path, u.path, dest.status, anchor])
    labels = {"compress-image-to-target-size":"Compress Image", "multiple-jpg-to-pdf":"Create PDF",
              "pdf-pages-to-images":"Convert to Images", "resize-images":"Resize Image",
              "compress-pdf":"Compress PDF","convert-jpg-png":"Convert Now"}
    for slug, guide in SEO_GUIDES.items():
        p = read("/guides/" + slug)
        label = labels.get(slug, "")
        if label:
            assert label in " ".join(guide["steps"])
        duplicates = [other for other, item in SEO_GUIDES.items()
                      if other != slug and set(guide["steps"]).intersection(item["steps"])]
        reviews.append([slug, guide["tool_url"], read(guide["tool_url"]).status,
                        guide["tool_url"] in p.links, len(guide["steps"]),
                        label, " ".join(duplicates), "Tool link and step checks. Full factual review pending."])
    save("guide-editorial-review", "slug tool status linked steps checkedLabel duplicateSteps scope", reviews)
    save("page-by-page-audit", "path HTTP sitemap title description h1 missingAlt canonicalCount canonical robots directory", rows)
    save("internal-link-audit", "source target HTTP anchor", links)
    print(len(rows), len(links), len(reviews), len(sitemap), len(tools))
    print("Broken links",sum(bool(a) or int(code or 999)>=400 for _,_,code,a in links))
    print("Bad pages", [r[0] for r in rows if r[1]!=200 or r[2] and r[8]!=r[0]])


if __name__ == "__main__":
    site = PublicSite()
    site.setUp()
    try:
        with patch.object(publishing, "production_origin", return_value=True), \
                patch.object(publishing, "notice", return_value=dict(publishing.notice(), ready=True)), \
                patch("requests.sessions.Session.request", side_effect=RuntimeError("Network blocked")):
            audit(site)
    finally:
        site.doCleanups()
