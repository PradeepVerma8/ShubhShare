"""Offline only. Run with the test environment and Beautiful Soup 4."""
import csv
import itertools
import json
import os
import re
import sys
from pathlib import Path
from xml.etree import ElementTree

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "tests")]
from test_publishing import PublicSite

OUT = ROOT / "reports/content-quality"


def save(name, rows):
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / (name + ".csv")).open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=rows[0])
        writer.writeheader()
        writer.writerows(rows)


def norm(s):
    return " ".join(re.findall(r"\w+", s.lower()))


def shingles(s, mask=False):
    if mask:
        s = re.sub(r"\b(?:jpg|jpeg|webp|png|pdf)\b", "format", s)
    words = s.split()
    return set(zip(words, words[1:], words[2:]))


def score(a, b, mask=False):
    x, y = shingles(a, mask), shingles(b, mask)
    return round(len(x & y) / max(1, len(x | y)), 4)


def run(site, phase):
    get = lambda path: site.client.get(path, base_url="https://example.org")
    sitemap = {e.text for e in ElementTree.fromstring(get("/sitemap.xml").data).iter()
               if e.tag.endswith("}loc")}
    pages, inventory, changes = {}, [], []
    for slug, cfg in site.mod.SEO_TOOL_PAGES.items():
        if cfg["module"] not in ("passport", "converter"):
            continue
        path = "/" + slug
        url = "https://example.org" + path
        result = get(path)
        doc = BeautifulSoup(result.data, "html.parser", from_encoding="utf-8")
        help_box = doc.select_one("#route-help")
        quick = doc.select_one(".qs-steps")
        for number in quick.select("li > span:first-child"):
            number.decompose()
        def steps(ol):
            return [norm(li.get_text(" ", strip=True)) for li in ol.select("li")]
        duplicate = any(steps(quick) == steps(ol) for ol in help_box.select("ol"))
        example = help_box.select_one(".qs-help-example p")
        guidance = help_box.select_one("[data-output-check]")
        questions, answers = set(), set()
        for item in help_box.select("details"):
            q = item.summary.get_text(" ", strip=True)
            if q.endswith("?") and not item.select_one("[data-output-check]"):
                questions.add(norm(q))
                answers.update(norm(p.get_text()) for p in item.select("p"))
        sections = [norm(cfg["intro"]), *steps(quick), *questions, *answers]
        if example:
            sections.append(norm(example.get_text()))
        if guidance:
            sections.append(norm(guidance.get_text(" ", strip=True)))
        sections.extend(norm(li.get_text()) for li in help_box.select("ul li,ol li"))
        title = doc.title.get_text(strip=True)
        desc = doc.select_one('meta[name="description"]')["content"]
        pages[path] = (sections, questions, answers, title, desc)
        links = [a["href"] for a in help_box.select('a[href^="/"]')]
        checks = dict(http=result.status_code == 200, title=title == cfg["title"],
                      description=desc == cfg["description"],
                      heading=[h.get_text(strip=True) for h in doc.select("h1")] == [cfg["h1"]],
                      canonical=doc.select_one('link[rel="canonical"]')["href"] == url,
                      indexed="noindex" not in doc.select_one('meta[name="robots"]')["content"],
                      sitemap=url in sitemap, links=bool(links) and all(get(p).status_code == 200 for p in links),
                      alt=not doc.select("img:not([alt])"),
                      privacy=cfg["privacy"] in help_box.get_text(),
                      formats=cfg["formats"] in help_box.get_text(),
                      example=bool(example), one_list=not duplicate and len(doc.select(".qs-steps")) == 1,
                      specific=bool(guidance and cfg["check"][1] in guidance.get_text()),
                      troubleshooting=bool(re.search(r"\b(if|try|avoid|instead|otherwise)\b", " ".join(sections))))
        checks["schema"] = bool(doc.select('script[type="application/ld+json"]'))
        for script in doc.select('script[type="application/ld+json"]'):
            json.loads(script.string)
        failures = " ".join(k for k, v in checks.items() if not v)
        inventory.append(dict(path=path, module=cfg["module"], mode=cfg["mode"], title=title,
                              description=desc, h1=cfg["h1"], related=" ".join(links), failed=failures))
        changes.append(dict(path=path, example=cfg["example"][0], check=cfg.get("check", ("", ""))[0],
                            advice=cfg.get("check", ("", ""))[1]))
        if failures:
            print(path, failures)
    rows = []
    for a, b in itertools.combinations(pages, 2):
        x, q, r, t, d = pages[a]
        y, u, v, w, z = pages[b]
        left, right = " ".join(sorted(x)), " ".join(sorted(y))
        near = max((score(i, j) for i in x for j in y if i != j), default=0)
        rows.append(dict(first=a, second=b, similarity=score(left, right),
                         masked=score(left, right, True), near_section=near,
                         exact=" | ".join(sorted(set(x) & set(y))), faq_q=len(q & u),
                         faq_a=len(r & v), title=t == w, description=d == z))
    save("similarity-" + phase, rows)
    save("page-inventory" + ("-before" if phase == "before" else ""), inventory)
    if phase == "after":
        save("content-improvements", changes)
        aliases = []
        for base, parameter, module in [("/converter", "tool", "converter"), ("/passport", "tab", "passport")]:
            modes = {row["mode"] for row in inventory if row["module"] == module}
            for mode in [""] + sorted(modes):
                path = base + (f"?{parameter}={mode}" if mode else "")
                response = get(path)
                doc = BeautifulSoup(response.data, "html.parser", from_encoding="utf-8")
                assert response.status_code == 200 and doc.select_one("[data-output-check]")
                aliases.append(dict(path=path, canonical=doc.select_one('link[rel="canonical"]')["href"],
                                    robots=doc.select_one('meta[name="robots"]')["content"],
                                    sitemap="https://example.org" + path in sitemap))
        save("aliases", aliases)
        assert not any(row["failed"] for row in inventory)
        assert len(pages) == 29 and len({row["check"] for row in changes}) == 29
        assert not any(row["title"] or row["description"] for row in rows)


if __name__ == "__main__":
    phase = sys.argv[1] if len(sys.argv) > 1 else "after"
    assert phase in ("before", "after")
    site = PublicSite()
    try:
        site.setUp()
        os.environ["APP_ENV"] = "production"
        site.app.config["TESTING"] = False
        run(site, phase)
    finally:
        site.doCleanups()
