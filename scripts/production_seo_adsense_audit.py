"""Read-only publishing audit. Run with the project Python and installed Chrome.
Test dependencies: python -m pip install --target local/cache/seo-audit playwright beautifulsoup4
"""
import argparse
import csv
import hashlib
import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urljoin, urlsplit, unquote

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "local/cache/seo-audit"), str(ROOT), str(ROOT / "tests")]
sys.dont_write_bytecode = True
from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright
from test_publishing import PublicSite
from config import publishing

ORIGIN = "https://production.example.test"
AGENTS = ("Googlebot", "Mediapartners-Google", "Google-Display-Ads-Bot")
AD = re.compile(r"googlesyndication|doubleclick|googleadservices|googletagmanager|google-analytics|adsbygoogle|/guide-ad\.js", re.I)
PRIVATE = "noindex,nofollow,noarchive"
QR = ROOT / "static/js/quickqr.js"


def config(mode):
    prod = mode == "production"
    return dict(APP_ENV=mode, SITE_BASE_URL=ORIGIN, SEO_INDEXING_ENABLED=str(int(prod)),
                POLICIES_REVIEWED="1", POLICY_EFFECTIVE_DATE="2025-01-01",
                SITE_OPERATOR="Synthetic operator", REPORT_REVIEW_PROCESS="Fixture review",
                DELETION_PROCESS="Fixture deletion", SERVICE_PROVIDERS="Fixture service",
                RETENTION_DETAILS="Temporary", PRICING_DETAILS="Fixture pricing",
                FACE_PERMISSION_PROCESS="Fixture permission", ADSENSE_ENABLED="0",
                ADSENSE_MANUAL_ENABLED="0", ADSENSE_ADS_TXT_ENABLED="1",
                ADSENSE_VERIFICATION_ENABLED="1", ADSENSE_PUBLISHER_ID="")


def permitted(body, agent, path):
    # Google uses the most specific matching group, then longest rule, allow on ties.
    groups, names, rules = [], [], []
    for line in body.splitlines():
        key, _, value = line.partition("#")[0].partition(":")
        key, value = key.strip().lower(), value.strip()
        if key == "user-agent":
            if rules:
                groups.append((names, rules))
                names, rules = [], []
            names.append(value.lower())
        elif key in ("allow", "disallow") and value:
            rules.append((value, key == "allow"))
    groups.append((names, rules))
    exact = agent.lower()
    # Google special-case ad crawlers ignore the global group.
    if not any(exact in group for group, _ in groups):
        if agent == "Mediapartners-Google":
            return True
        exact = "*"
    matches = [(0, True)]
    for group, entries in groups:
        if exact in group:
            for pattern, allow in entries:
                regex = re.escape(pattern.rstrip("$")).replace(r"\*", ".*")
                if re.match(regex + ("$" if pattern.endswith("$") else ""), path):
                    matches.append((len(pattern.encode()), allow))
    return max(matches)[1]


def sample(url):
    try:
        raw = subprocess.check_output(["curl.exe", "-fsS", "--max-time", "15", "-i", url],
                                      stderr=subprocess.DEVNULL).decode("utf8", "replace")
        return dict(status=int(re.findall(r"^HTTP/\S+ (\d+)", raw, re.M)[-1]),
                    headers=re.findall(r"(?im)^x-robots-tag:\s*([^\r\n]+)", raw),
                    meta=re.findall(r'<meta name="robots" content="([^"]+)"', raw))
    except (OSError, subprocess.SubprocessError, IndexError):
        return {"status": "NOT TESTED"}


def category(path, eligible):
    if path in eligible:
        return "public"
    if path.startswith(("/quickevent/google", "/quickevent/admin")):
        return "authentication"
    if "/api/" in path or path.startswith("/quickevent/session"):
        return "API"
    if path.startswith(("/send", "/receive", "/pair", "/connect", "/transfer/", "/download/", "/upload")):
        return "transfer"
    if path.startswith("/quickevent/"):
        return "private"
    return "excluded"


def audit(site, mode, browser, report):
    prod = mode == "production"
    app, mod = site.app, site.mod
    rows, failures = [], []
    result = report[mode] = dict(rows=rows, failures=failures, checks=0, ads={}, crawlers={},
                                 config=dict(origin=ORIGIN, APP_ENV=os.environ["APP_ENV"],
                                             debug=app.debug, testing=app.testing,
                                             indexing=mod.indexing_enabled(), ads=publishing.manual_configured(),
                                             notices=publishing.notice()["ready"], storage="temporary SQLite"))
    def check(ok, label, row=None):
        result["checks"] += 1
        if not ok:
            failures.append((row["path"] + " " if row else "") + label)
            if row:
                row["issues"].append(label)

    def get(path):
        return app.test_client().get(path, base_url=ORIGIN)

    with app.test_request_context("/", base_url=ORIGIN):
        check(mod.public_indexing() == prod and publishing.notice()["ready"], "environment gate")
    routes = {r.rule for r in app.url_map.iter_rules() if "GET" in r.methods and not r.arguments}
    guides = {"/guides/" + slug for slug in mod.SEO_GUIDES}
    eligible = {"/", "/quickevent"} | guides | {"/"+s for s in (*mod.SEO_TOOL_PAGES, *mod.SEO_INFO_PAGES)}
    eligible.update(r.rule for r in app.url_map.iter_rules() if r.endpoint.startswith(("seo_tool_", "seo_info_")))
    expected = {ORIGIN + p for p in eligible} if prod else set()
    sitemap = get("/sitemap.xml")
    check((sitemap.status_code, sitemap.mimetype) == (200, "application/xml"), "XML response")
    try:
        tree = ET.fromstring(sitemap.data)
        ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
        check(tree.tag == ns+"urlset", "XML root")
        locs = [n.findtext(ns+"loc") or "" for n in tree.findall(ns+"url")]
    except ET.ParseError:
        check(False, "invalid XML")
        locs = []
    actual = set(locs)
    check(len(locs) == len(actual), "duplicate loc")
    check(actual == expected, "sitemap set mismatch")
    robots = get("/robots.txt")
    check((robots.status_code, robots.mimetype) == (200, "text/plain"), "robots response")
    refs = re.findall(r"(?im)^Sitemap:\s*(\S+)", robots.text)
    check(refs == ([ORIGIN+"/sitemap.xml"] if prod else []), "sitemap reference")
    result["references"] = refs
    tools = {t[k] for t in mod.TOOLS.values() for k in ("route", "public_url", "directory_url")}
    pending = routes | eligible | tools | {"/quickevent/event/audit", "/quickevent/media/audit",
                                         "/quickevent/api/audit", "/download/audit", "/transfer/audit"}
    seen, ids, assets, links, documents = {}, {}, set(), set(), {}
    titles, descriptions = {}, {}
    while pending:
        path = pending.pop()
        if path in seen:
            continue
        response = get(path)
        kind = category(path, eligible)
        public = kind == "public"
        headers = response.headers.getlist("X-Robots-Tag")
        row = dict(url=ORIGIN+path, path=path, environment=mode, category=kind, status=response.status_code,
                   title="", description="", h1=0, robots=[], headers=headers, canonical=[],
                   eligible=public and prod, included=ORIGIN+path in actual, verification=False, issues=[])
        rows.append(row)
        seen[path] = row
        if public:
            check(response.status_code == 200 and response.mimetype == "text/html", "public status", row)
        check(response.status_code < 500, "server error", row)
        if kind in ("authentication", "API", "transfer", "private"):
            check(headers == ["noindex, nofollow, noarchive"], "private header", row)
        if response.mimetype != "text/html" or response.status_code != 200:
            continue
        soup = BeautifulSoup(response.data, "html.parser", from_encoding="utf-8")
        ids[path] = {tag["id"] for tag in soup.select("[id]")}
        def values(selector, attr):
            return [t.get(attr, "") for t in soup.select(selector)]
        row.update(title=soup.title.get_text(strip=True) if soup.title else "",
                   description=next(iter(values('meta[name="description"]', "content")), ""),
                   h1=len(soup.select("h1")), robots=values('meta[name="robots"]', "content"),
                   canonical=values('link[rel~="canonical"]', "href"),
                   verification=bool(soup.select('meta[name="google-adsense-account"]')))
        check(not row["verification"] and not AD.search(response.text), "unexpected ad code", row)
        if not public:
            if kind != "excluded":
                check(not row["canonical"] and row["robots"] == [PRIVATE], "private metadata", row)
            continue
        documents[path] = response
        check(len(soup.select("title")) == 1 and bool(row["title"]), "title", row)
        check(len(soup.select('meta[name="description"]')) == 1 and row["description"].strip(), "description", row)
        for key, index in (("title", titles), ("description", descriptions)):
            check(row[key] not in index, "duplicate "+key, row)
            index[row[key]] = path
        check(row["h1"] == 1 and soup.h1.get_text(strip=True), "heading", row)
        check(any("width=device-width" in v for v in values('meta[name="viewport"]', "content")), "viewport", row)
        policy = "index,follow" if prod else "noindex,nofollow"
        check(row["robots"] == [policy] and headers == [policy.replace(",", ", ")], "robots mismatch", row)
        check(row["canonical"] == ([ORIGIN+path] if prod else []), "canonical", row)
        check(row["included"] == prod, "sitemap membership", row)
        for tag in soup.select('script[type="application/ld+json"]'):
            try:
                obj = json.loads(tag.string or "")
                graph = obj.get("@graph", [obj])
                check(obj.get("@context") == "https://schema.org" and graph and
                      all(item.get("@type") for item in graph), "schema structure", row)
            except (ValueError, AttributeError):
                check(False, "invalid JSON-LD", row)
        for href in values("a[href],link[href]", "href")+values("script[src],img[src],source[src]", "src"):
            u = urlsplit(urljoin(ORIGIN+path, href))
            if u.netloc != urlsplit(ORIGIN).netloc:
                continue
            target = u.path or "/"
            if target.startswith("/static/"):
                assets.add(target)
            else:
                if u.query and target+"?"+u.query in tools:
                    target += "?"+u.query
                pending.add(target)
            links.add((path, target, unquote(u.fragment)))
    broken, redirects = [], {}
    for path in assets:
        r = get(path)
        check(r.status_code == 200 and r.mimetype != "text/html", "asset "+path)
        if r.status_code != 200:
            broken.append(path)
        r.close()
    for source, dest, anchor in sorted(links):
        if dest in assets:
            continue
        status = seen[dest]["status"]
        target = dest
        if status in (301, 302, 303, 307, 308):
            chain = []
            while status in (301, 302, 303, 307, 308) and len(chain) < 6:
                chain.append(status)
                u = urlsplit(urljoin(ORIGIN+target, get(target).location))
                if u.netloc != urlsplit(ORIGIN).netloc:
                    status = 200 if u.hostname == "accounts.google.com" and dest == "/quickevent/google/connect" else 403
                    break
                target = u.path
                status = get(target).status_code
            redirects[dest] = chain
            check(len(chain) == 1, "redirect chain "+dest, seen[source])
        ok = status == 200 and (not anchor or anchor in ids.get(target, set()))
        if not ok:
            broken.append([source, dest, anchor])
        check(ok, "broken link "+dest+"#"+anchor, seen[source])
    result.update(broken=broken, redirects=redirects, links=len(links), assets=len(assets))
    protected = ("/pair", "/send", "/receive", "/upload", "/uploads/a", "/transfer/a",
                 "/download/a", "/quickevent/event/a/unlock", "/quickevent/admin/login",
                 "/quickevent/dashboard", "/quickevent/google/callback", "/quickevent/media/a",
                 "/quickevent/api/a", "/quickevent/photographer", "/api/a")
    for agent in AGENTS:
        blocked = sorted(p for p in eligible | assets | {"/ads.txt"} if not permitted(robots.text, agent, p))
        allowed = [p for p in protected if permitted(robots.text, agent, p)]
        result["crawlers"][agent] = dict(blockedPublic=blocked, allowedPrivate=allowed)
        check(not blocked, agent+" public access")
        check(not allowed, agent+" private exclusions")
    result["sitemap"] = dict(discovered=len(rows), eligible=len(expected), total=len(locs),
        missing=sorted(expected-actual), unexpected=sorted(actual-expected),
        duplicates=[u for u,n in Counter(locs).items() if n>1], guides=len(actual & {ORIGIN+p for p in guides}),
        broken=[u for u in actual if seen.get(urlsplit(u).path, {}).get("status") != 200],
        private=[u for u in actual if category(urlsplit(u).path, eligible) in ("private","authentication","API","transfer")],
        noindex=[u for u in actual if "noindex" in str(seen.get(urlsplit(u).path,{}).get("robots"))])
    for path in ["/?utm_source=audit", "/guides?gclid=audit", "/?token=audit", "/converter?token=audit"]:
        r = get(path)
        clean = path.partition("?")[0]
        canonical = BeautifulSoup(r.text, "html.parser").select('link[rel~="canonical"]')
        check([c["href"] for c in canonical] == ([ORIGIN+clean] if prod and "token=" not in path else []),
              "query canonical "+clean)
    # Virtual HTTPS requests are served by Flask; never forward a browser request.
    cache = {}
    scenarios = {"missing":"", "valid":"pub-9876543210987654", "invalid":"pub-invalid"}
    for scenario, publisher in scenarios.items():
        with patch.dict(os.environ, ADSENSE_PUBLISHER_ID=publisher):
            home, seller = get("/"), get("/ads.txt")
            active = scenario == "valid"
            tags = BeautifulSoup(home.text, "html.parser").select('head meta[name="google-adsense-account"]')
            verify = [tag.get("content") for tag in tags]
            check(verify == (["ca-"+publisher] if prod and active else []), scenario+" verification")
            check(seller.mimetype == "text/plain" and seller.status_code == (200 if active else 404)
                  and seller.text == (f"google.com, {publisher}, DIRECT, f08c47fec0942fa0\n" if active else ""),
                  scenario+" seller")
            check(home.status_code == 200 and not AD.search(home.text) and not publishing.manual_configured(),
                  scenario+" serving disabled")
            context = browser.new_context(service_workers="block", viewport={"width":1366,"height":850})
            page = context.new_page()
            errors, requests = [], []
            page.on("pageerror", lambda e: errors.append(type(e).__name__))
            page.on("console", lambda m: errors.append("console") if m.type=="error" else None)
            client = app.test_client()
            def intercept(route):
                u = urlsplit(route.request.url)
                if AD.search(route.request.url):
                    requests.append(u.hostname)
                    return route.abort()
                if u.netloc != urlsplit(ORIGIN).netloc:
                    return route.fulfill(status=200, body="", content_type="application/javascript")
                path = u.path
                if path.startswith("/static/"):
                    if path not in cache:
                        file = get(path)
                        cache[path] = file.status_code, file.content_type, file.data
                        file.close()
                    status, mime, body = cache[path]
                    return route.fulfill(status=status, content_type=mime, body=body)
                req = route.request
                forwarded = {k:v for k,v in req.headers.items()
                             if k.startswith("x-") or k in ("content-type","origin","sec-fetch-site")}
                r = client.open(path, query_string=u.query, base_url=ORIGIN,
                                method=req.method, headers=forwarded, data=req.post_data_buffer)
                route.fulfill(status=r.status_code, content_type=r.content_type, body=r.data,
                              headers={k:v for k,v in r.headers if k.lower() in ("content-security-policy","referrer-policy")
                                       or k.lower().startswith("x-transfer-")})
            context.route("**/*", intercept)
            visits = sorted(documents) if scenario=="missing" else ["/", "/all-tools", "/guides/transfer-phone-to-laptop"]
            visits += ["/send", "/quickevent/admin/login", "/qr-generator"]
            for i, path in enumerate(visits):
                if i % 25 == 0:
                    print(mode, scenario, i, "/", len(visits), flush=True)
                errors.clear()
                page.goto(ORIGIN+path, timeout=30000)
                page.wait_for_timeout(60)
                check(not errors, "browser "+scenario+" "+",".join(errors[:3]), seen[path])
            if scenario == "missing":
                page.set_viewport_size({"width":390,"height":844})
                page.goto(ORIGIN+"/cookies")
                page.evaluate("()=>{let f=document.getElementById('privacy-controls'); f.elements.recent.checked=true; f.requestSubmit()}")
                page.reload()
                check(page.eval_on_selector("#privacy-controls", "f=>f.elements.recent.checked"), "consent persistence")
                page.evaluate("document.getElementById('decline-optional').click()")
                page.reload()
                check(page.evaluate("['recent','analytics','block-ads','block-personalization'].map(k=>localStorage.getItem('qs-'+k+'-consent')).join()")== "no,no,yes,yes", "consent withdrawal")
            context.close()
            check(not requests, scenario+" network")
            result["ads"][scenario] = dict(verification=len(tags), seller=seller.status_code,
                                           mime=seller.mimetype, browserPages=len(visits), adAttempts=len(requests))
    rows.sort(key=lambda row:row["path"])
    result["canonicalCount"] = sum(bool(r["canonical"]) for r in rows if r["category"]=="public")
    result["conflicts"] = sum(len(set(r["headers"]))>1 for r in rows)
    result["indexable"] = sum(r["robots"]==["index,follow"] for r in rows if r["category"]=="public")
    print(mode, result["checks"], "checks,", len(failures), "failures", failures[:6], flush=True)


def run():
    report = dict(time=datetime.now().isoformat(), qr=hashlib.sha256(QR.read_bytes()).hexdigest(),
                  localhost=sample("http://127.0.0.1:5000/"),
                  tunnel=sample(os.getenv("PUBLIC_BASE_URL", "https://shubhshare.online").rstrip("/") + "/"))
    site = PublicSite()
    try:
        site.setUp()
        # Keep the fixture's SQLite connection even for production request handlers.
        with patch("database.db_url", return_value=None), sync_playwright() as driver:
            browser = driver.chromium.launch(channel="chrome", args=["--disable-background-networking",
                                                                    "--host-resolver-rules=MAP * ~NOTFOUND"])
            for mode in ("development", "production"):
                with patch.dict(os.environ, config(mode)), patch.dict(site.app.config, TESTING=False, DEBUG=False,
                                                                     SESSION_COOKIE_SECURE=True):
                    audit(site, mode, browser, report)
            browser.close()
    finally:
        site.doCleanups()
    report["suites"] = {}
    for name in ("privacy_choices", "unittest"):
        cmd = ([sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests"] if name=="unittest"
               else ["node", "tests/privacy_choices.cjs"])
        proc = subprocess.run(cmd, cwd=ROOT, capture_output=True, timeout=600)
        count = re.search(rb"Ran (\d+) tests", proc.stderr)
        skipped = re.search(rb"skipped=(\d+)", proc.stderr)
        report["suites"][name] = dict(exit=proc.returncode, count=int(count[1]) if count else 1,
                                      skipped=int(skipped[1]) if skipped else 0)
        if name == "unittest" and (not count or int(count[1]) == 0):
            report["suites"][name]["exit"] = 1
    return report


MODES = ("development", "production")


def totals(data):
    suites = data["suites"]
    failed = sum(len(data[m]["failures"]) for m in MODES) + sum(s["exit"] != 0 for s in suites.values())
    count = sum(data[m]["checks"] for m in MODES) + len(suites)
    prod = data["production"]
    sm = prod["sitemap"]
    skipped = sum(s.get("skipped", 0) for s in suites.values())
    skipped += sum(data[key]["status"] != 200 for key in ("localhost", "tunnel"))
    return {"Tests": count, "PASS": count-failed, "FAILED": failed, "Skipped": skipped,
            "Indexable": prod["indexable"], "Canonicals": prod["canonicalCount"],
            "Sitemap URLs": sm["total"], "Missing": len(sm["missing"]), "Guides": sm["guides"],
            "Conflicting headers": prod["conflicts"], "Broken links": len(prod["broken"]),
            "Private sitemap URLs": len(sm["private"])}


def write_reports(folder, before, after):
    def rows(data):
        return {(mode, r["path"]): r for mode in MODES for r in data[mode]["rows"]}

    def status(row):
        if not row:
            return "NOT TESTED"
        return "FAILED" if row["issues"] else "PASS"

    original, final = rows(before), rows(after)
    with (folder/"urls.csv").open("w", encoding="utf-8-sig", newline="") as out:
        writer = csv.writer(out)
        writer.writerow(["URL","Environment","Category","HTTP status","Title","Meta description","H1",
                         "Robots meta","All X-Robots-Tag headers","Canonical","Sitemap eligible",
                         "Sitemap included","Verification (no ID)","Before","After","Remaining issue"])
        for key in sorted(original.keys() | final.keys()):
            row = final.get(key) or original[key]
            writer.writerow([row[k] for k in ("url","environment","category","status","title","description",
                             "h1","robots","headers","canonical","eligible","included","verification")] +
                            [status(original.get(key)), status(final.get(key)), ", ".join(row["issues"])])
    with (folder/"sitemap-report.csv").open("w", encoding="utf-8-sig", newline="") as out:
        writer = csv.writer(out)
        writer.writerow(["Stage","Environment","URL","Expected","Included","Duplicate","Status","Canonical","Robots"])
        for stage, data in (("before",before), ("after",after)):
            for mode in MODES:
                sm = data[mode]["sitemap"]
                listed = {r["url"]:r for r in data[mode]["rows"]}
                for url in sorted(listed.keys() | set(sm["unexpected"])):
                    r = listed.get(url, {})
                    writer.writerow([stage,mode,url,r.get("eligible",False),r.get("included",True),
                                     url in sm["duplicates"],r.get("status","NOT TESTED"),
                                     r.get("canonical"),r.get("robots")])
    old, new = totals(before), totals(after)
    summary = ["# SHUBH SHARE audit", "", "Local production SEO test hua. Live Google verification aur deployment nahi hua.",
               "SQLite temporary tha. Production PostgreSQL startup test nahi hua.",
               "Har suite ek check hai. Python suite ke individual tests alag se neeche diye hain.", "",
               "| Check | Before | After |","|---|---:|---:|"]
    summary.extend(f"| {k} | {old[k]} | {new[k]} |" for k in old)
    ads = ["# AdSense readiness", "", "Real account verification and CMP certification NOT TESTED.",
           "Keep ADSENSE_ENABLED=0. Ownership needs ADSENSE_PUBLISHER_ID, ADSENSE_VERIFICATION_ENABLED=1 and ADSENSE_ADS_TXT_ENABLED=1.",
           "", "| Stage | Mode | Scenario | Homepage tags | ads.txt | MIME | Ad attempts |",
           "|---|---|---|---:|---:|---|---:|"]
    for title, data in (("Before",before),("After",after)):
        summary += ["", "### "+title, f"Localhost GET {data['localhost']}", f"\nTunnel GET {data['tunnel']}"]
        for mode in MODES:
            d = data[mode]
            summary.append(f"\n{mode} mein {d['sitemap']['discovered']} URLs, {d['links']} links aur {d['assets']} assets check kiye.")
            summary.extend("- FAILED "+s for s in d["failures"])
            for key, a in d["ads"].items():
                ads.append(f"| {title} | {mode} | {key} | {a['verification']} | {a['seller']} | {a['mime']} | {a['adAttempts']} |")
        for name, suite in data["suites"].items():
            summary.append(f"- {name} ({suite['count']}) "+("FAILED" if suite["exit"] else "PASS"))
    issue = "Mediapartners-Google private exclusions"
    if issue in before["production"]["failures"] and issue not in after["production"]["failures"]:
        summary += ["", "FIXED AND VERIFIED — Mediapartners-Google wildcard group ignore karta hai. Ab uske liye bhi private paths disallow hain."]
    summary += ["", "## Production crawler checks", "",
                "| Crawler | Private samples allowed before | Private samples allowed after | Public paths blocked after |",
                "|---|---:|---:|---:|"]
    for agent, checks in after["production"]["crawlers"].items():
        prev = before["production"]["crawlers"][agent]
        summary.append(f"| {agent} | {len(prev['allowedPrivate'])} | {len(checks['allowedPrivate'])} | {len(checks['blockedPublic'])} |")
    summary += ["", "## Canonical examples"]
    for r in after["production"]["rows"]:
        if r["path"] in ("/","/quickevent","/compress-pdf","/guides/transfer-phone-to-laptop"):
            summary.extend("- "+u for u in r["canonical"])
    if after["localhost"].get("headers") != after["tunnel"].get("headers"):
        summary += ["", "EXTERNAL ISSUE — Tunnel aur localhost ke robots headers alag hain. Hosting settings change nahi ki gayi."]
    if (folder/"regression.csv").exists():
        with (folder/"regression.csv").open(encoding="utf-8-sig") as stream:
            summary += ["", "## Extra browser suites", "Ye results upar ke audit count se alag hain.", ""]
            for row in csv.DictReader(stream):
                summary.append("- "+row["Suite"]+" — "+("PASS" if row["ExitCode"]=="0" else "FAILED"))
    summary += ["", "Local aur tunnel ke headers JSON mein hain.",
                "[Google crawler rules](https://developers.google.com/crawling/docs/crawlers-fetchers/google-special-case-crawlers)",
                "", r"Dobara chalayein — .venv\Scripts\python.exe -B scripts\production_seo_adsense_audit.py"]
    (folder/"summary.md").write_text("\n".join(summary)+"\n", encoding="utf8")
    ads.append("\nBrowser consent persistence and withdrawal — "+("FAILED" if any(
        "consent" in f for m in MODES for f in after[m]["failures"]) else "PASS"))
    ads.append("\nOffline privacy and TCF checks — "+("FAILED" if after["suites"]["privacy_choices"]["exit"] else "PASS"))
    ads += ["", "Advertising Policy is part of /cookies#advertising-policy. The browser intercepts external requests.",
            "Synthetic IDs are restricted to isolated test processes. No external verification or ad delivery was attempted.",
            "Before personalized advertising in applicable regions, verify the actual Google-certified CMP and IAB TCF integration.",
            "Manual placement allowlist in config/publishing.py"] + ["- /guides/"+s for s in publishing.MANUAL_GUIDES]
    (folder/"adsense-report.md").write_text("\n".join(ads)+"\n", encoding="utf8")
    print(new, folder)
    return int(bool(new["FAILED"] or new["Skipped"] or old["Skipped"]))


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--before", type=Path, help="Compare with an existing before.json")
    cli.add_argument("--baseline-only", action="store_true")
    args = cli.parse_args()
    folder = ROOT / "reports/seo-adsense" / datetime.now().strftime("%Y%m%d-%H%M%S")
    folder.mkdir(parents=True)
    print(folder, flush=True)
    os.chdir(ROOT)
    os.environ.update(PYTHON_DOTENV_DISABLED="1", DATABASE_URL="", MAIL_ENABLED="0",
                      APP_ENV="development", SHUBH_TRANSFER_BACKEND="sqlite", ADSENSE_ENABLED="0")
    before = json.loads(args.before.read_text(encoding="utf8")) if args.before else run()
    (folder/"before.json").write_text(json.dumps(before, indent=2), encoding="utf8")
    if args.baseline_only:
        sys.exit(int(bool(totals(before)["FAILED"])))
    after = run()
    (folder/"after.json").write_text(json.dumps(after, indent=2), encoding="utf8")
    sys.exit(write_reports(folder, before, after))

