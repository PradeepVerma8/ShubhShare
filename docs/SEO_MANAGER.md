# ShubhShare SEO Manager

Super Admin se sign in karein aur **SEO Manager** kholein. Seedha path `/quickevent/admin/seo` hai. Organizer login se SEO permissions nahi milti. Page edit karne ke baad **Save** karein. Khaali fields original content use karti hain. **Reset page** saare page overrides hata kar defaults dikhata hai. Kisi purane version par lautne ke liye Page SEO ya Robots.txt Manager ke History button ka use karein. Global SEO History se poora settings snapshot restore hota hai.

## Indexing diagnosis

Pehle live check mein sitemap HTTP 200 ke saath zero entries, robots.txt mein sitemap missing aur home HTML aur HTTP headers mein noindex mila. App ka `public_indexing()` production origin aur `SEO_INDEXING_ENABLED` dono test karta hai. Isi result se XML entries, robots declaration, canonical, JSON-LD aur index directives decide hote hain. Purane EC2 Compose mein indexing flag container mein forward nahi hota tha. Is configuration se local checks mein problem reproduce hoti hai. Live environment aur deployed revision independently confirm nahi hue. Nginx template host aur HTTPS scheme forward karta hai. Usmein alag robots directive nahi mila.

Production origin exact HTTPS host hona chahiye. Staging, local, preview aur ngrok ko production ki tarah configure na karein. Disabled deployments par existing intentional empty XML aur noindex preserve hote hain. Enabled production par invalid ya zero-entry XML ke liye 503 milta hai. Public sitemap aur robots response no-store hain. XML serialization cache URL, date aur settings revision par based hai. Manual regenerate current worker ka cache clear karta hai. Last generation us worker ke cached XML ka hai.

## Feature guide

| # | Dashboard | Kya karta hai |
|---|---|---|
| 01 | Sitemap Manager | Public route registry, absolute HTTPS XML, guide lastmod, exclusions, validation, preview, regeneration, download |
| 02 | Robots.txt Manager | Protected defaults, extra Disallow paths, preview, local path tester aur revision restore |
| 03 | Page SEO | Search, filters, pagination, per-page overrides, reset, preview aur history |
| 04 | Page SEO | Initial HTML mein admin values, phir original metadata, phir heading aur content fallback. Character counts aur snippet preview |
| 05 | Keyword Manager | Focus aur comma-separated keywords, suggestions, conflicts aur selected period mein matching Search Console query data |
| 06 | Schema Manager | JSON-LD opt-out, scan preview, required-field aur visible FAQ checks. WebSite, WebPage, WebApplication, Article, BreadcrumbList, FAQPage aur verified Organization |
| 07 | Canonical Manager | Default self URL, same-site override, private URLs aur chains reject. Alternate URLs sitemap se bahar |
| 08 | SEO Overview / Technical SEO | Signed-out rendered HTML, last scan, internal health, affected pages, issues aur guidance |
| 09 | Broken Links | Local public page responses, routes, static files, redirects, invalid paths aur loops. External sites aur private sessions fetch nahi hote |
| 10 | Image SEO | Public static images ki alt quality, context suggestion aur approved branding/guide image paths ka edit. Decorative alt="" preserve hota hai |
| 11 | Internal Linking | Original related links, opt-in automatic suggestions, pin order, exclude aur disable. Comma-separated paths dein, jaise /split-pdf, /compress-pdf |
| 12 | Search Console | Separate OAuth, matching property, inspection, sitemap status aur confirmed submission |
| 13 | Ranking Tracker | 7/28/90 days, current aur previous period, totals, queries, pages, countries, devices, daily clicks, trend aur CSV |
| 14 | Social Preview | WhatsApp, Facebook, LinkedIn, X ke approximate cards. Actual platform crop/cache vary kar sakte hain |

**Run scan** background mein server-rendered HTML padhta hai. Page scores ke nine checks HTTP status, title, description, canonical, index preference, robots, schema, images aur internal links hain. Har check ka barabar weight hai. Internal score Google ranking ya indexing percentage nahi hai. Preview par missing production tags dikh sakte hain. Scan complete hone ke baad settings badlein to rescan karein. Rendered DOM mein baad mein client JS se add hone wale links inspect nahi hote. Schema checks local hain, Google Rich Results certification nahi. Source pages aur static assets ka route check hota hai. Private data, authenticated routes, external destinations aur dynamic user inputs ka crawler nahi hai.

Naye tools ko existing `SEO_TOOL_PAGES` ya public QR registry mein, guides ko `SEO_GUIDES` mein proper slug, template content, metadata aur verified updated date ke saath publish karein. Existing route registration deployment par hota hai. Generic Flask routes ko auto-public nahi banaya gaya. Category anchors apne parent /all-tools ka hissa hain. Independent public category pages registry se aate hain.

## Local aur EC2 migration

Application startup mein `init_quickevent_db()` do additive tables banata hai. `seo_documents` mein current config, encrypted grant, scan aur reports hain. `seo_revisions` mein public settings ke versioned snapshots hain. Existing rows aur auth tables par SEO migration koi destructive operation nahi chalata. Local configured SQLite installation mein repo root se explicit migration ka option hai.

```powershell
.\.venv\Scripts\python.exe -B -c "from dotenv import load_dotenv; load_dotenv('.env'); import database; from config.seo_store import migrate; db=database.connect(); migrate(db); db.commit(); db.close()"
```

## Google setup

1. Google Cloud mein alag project mein Search Console API enable karein. OAuth consent screen aur Web application client banayein. Testing mode mein authorized owner ko test user add karein. Drive client aur token key reuse na karein.
2. Exact authorized redirect URI `https://shubhshare.online/quickevent/admin/seo/callback` register karein. Search Console mein Domain property `sc-domain:shubhshare.online` ya URL-prefix property `https://shubhshare.online/` verify karein.
3. Server ki protected .env.ec2 mein `SEO_GSC_CLIENT_ID`, `SEO_GSC_CLIENT_SECRET` aur independent `SEO_GSC_TOKEN_KEY` set karein. Fernet key trusted private shell mein ek baar generate karein. Key ko secret manager mein save karein. Source control, screenshots aur shared logs mein na daalein.

```sh
ec2compose exec -T app python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'
```

4. **Connect read-only** se `https://www.googleapis.com/auth/webmasters.readonly` access dein. **Load properties** aur **Select** karein. Ranking Tracker mein period choose karke Refresh karein. Data absent ho to No Data dikhega. Report teen din ka lag aur top 500 rows per dimension, query/date ke liye 5,000 rows tak use karta hai. Totals Google property ke hain. Page table sirf eligible URLs ki hai. Keywords site-wide matching queries hain. Credentials ya ranking numbers seed nahi hote.
5. URL Inspection se Google ke available coverage, canonical aur last crawl fields check karein. Request indexing manually Search Console mein karein. Normal tools ke liye Indexing API use nahi hoti.
6. Sitemap submit karne ke liye hi **Authorize submission** se `https://www.googleapis.com/auth/webmasters` consent dein. Property dobara select karein, phir **Submit sitemap** confirm karein. Google permissions aur property status ke basis par request reject ho sakti hai. Disconnect se local grant aur cached reports clear hote hain. Google account ki third-party connections mein access revoke karein. Zarurat par read-only reconnect karein.
7. Official references [OAuth web server](https://developers.google.com/identity/protocols/oauth2/web-server), [Search Analytics](https://developers.google.com/webmaster-tools/v1/searchanalytics/query), [URL Inspection](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect), [Sitemap submission](https://developers.google.com/webmaster-tools/v1/sitemaps/submit).

## EC2 deployment runbook

Ye commands existing EC2 installation ke repo root mein review ke baad operator ke liye hain. Is implementation ne production par koi command nahi chalayi. Existing .env.ec2 aur .ec2 credentials preserve karein. Fresh installer existing system par dobara na chalayein. Pehle current app aur DB ka backup lein. Existing transfer sessions drain karein aur maintenance window use karein.

```sh
set -eu
umask 077
ec2compose() { sudo docker compose --env-file .env.ec2 -f compose.ec2.yml "$@"; }
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup="$HOME/shubh-backup-$stamp"
mkdir -m 700 "$backup"
git rev-parse HEAD > "$backup/revision"
sudo docker tag "$(sudo docker inspect -f '{{.Image}}' "$(ec2compose ps -q app)")" "shubhshare-app:before-$stamp"
sudo tar -czf - .env.ec2 .ec2 compose.ec2.yml > "$backup/config.tgz"
ec2compose exec -T -u postgres db pg_dump -Fc -d share > "$backup/share.dump"
ec2compose exec -T -u postgres db pg_restore --list < "$backup/share.dump" > "$backup/contents.txt"
test -s "$backup/contents.txt"
printf '%s\n' "$backup"
```

Backup ko encrypt karke restricted off-host storage mein bhi rakhein. Current reviewed source package ko staging par test karne ke baad existing checkout mein install karein. Secrets ko overwrite na karein. `sudoedit .env.ec2` mein existing lines ko update karein, duplicate keys na banayein.

- `PUBLIC_BASE_URL=https://shubhshare.online`, `SEO_INDEXING_ENABLED=1` reviewed public production par. Compose se `SITE_BASE_URL`, `APP_ENV=production`, `SHUBH_HTTPS_ONLY=1` aur origin bindings set hote hain. Old environment mein explicit opt-in zaroori hai.
- Existing `DATABASE_URL`, TLS, session keys, Google Drive, admin, SMTP aur support values unchanged rakhein. Google Search Console optional variables upar hain.
- Policy pages ke liye verified `SITE_OPERATOR`, `POLICY_EFFECTIVE_DATE` (YYYY-MM-DD), `REPORT_REVIEW_PROCESS`, `DELETION_PROCESS`, `SERVICE_PROVIDERS`, `RETENTION_DETAILS`, `PRICING_DETAILS`, `FACE_PERMISSION_PROCESS` dein. `SUPPORT_EMAIL` aur `REPORT_EMAIL` real inbox hone chahiye. Actual owner review ke baad hi `POLICIES_REVIEWED=1` karein. Optional `GUIDE_PUBLICATION_DATES` JSON slug/date map hai.
- HTTPS proxy ka Host aur X-Forwarded-Proto verify karein. Existing nginx.ec2.conf template production host aur HTTPS forward karta hai. DNS change ki zaroorat nahi.

```sh
ec2compose config -q
ec2compose build app
ec2compose run --rm --no-deps -T app python -c 'import database; from config.seo_store import migrate; db=database.connect(); migrate(db); db.commit(); db.close()'
ec2compose up -d --no-deps --wait --wait-timeout 180 app
ec2compose ps
ec2compose exec -T -u postgres db psql -d share -c '\dt seo_*'
```

## Post-deployment verification

```sh
base=https://shubhshare.online
curl -fsSI "$base/" | grep -iE 'HTTP/|x-robots-tag|cache-control'
curl -fsS "$base/" | grep -E 'rel="canonical"|name="robots"|application/ld\+json'
curl -fsS "$base/robots.txt" | grep -Fx 'Sitemap: https://shubhshare.online/sitemap.xml'
curl -fsS "$base/sitemap.xml" | python3 -c 'import sys,xml.etree.ElementTree as E; urls=[e.text for e in E.parse(sys.stdin).findall(".//{*}loc")]; assert urls and len(urls)==len(set(urls)); assert all(u.startswith("https://shubhshare.online/") and "?" not in u for u in urls); print(len(urls), "URLs")'
curl -sSI "$base/quickevent/admin/seo" | grep -iE 'HTTP/|x-robots-tag|cache-control'
curl -sSI "$base/send" | grep -iE 'HTTP/|x-robots-tag'
```

Signed-out admin request ko SEO data nahi milna chahiye. Public homepage par one canonical aur index,follow verify karein. Private pages par noindex rahe. Admin se scan run karke desktop aur mobile check karein. CDN ho to purane responses invalidate karein. Sitemap submit karna separate owner action hai.

## Rollback

Single settings mistake ke liye SEO History restore ya Settings backup import karein. Full rollback mein purani app image aur matching Compose configuration use karein. Existing backup path aur stamp use karein. Agar current shell badal gaya hai to upar wala ec2compose function dobara define karein.

```sh
test -s "$backup/config.tgz"
sudo docker image inspect "shubhshare-app:before-$stamp" >/dev/null
mkdir -p "$backup/review"
sudo tar -xzf "$backup/config.tgz" -C "$backup/review" compose.ec2.yml
printf 'services:\n  app:\n    image: shubhshare-app:before-%s\n' "$stamp" > "$backup/rollback.yml"
sudo docker compose --project-directory "$PWD" --env-file .env.ec2 -f "$backup/review/compose.ec2.yml" -f "$backup/rollback.yml" up -d --no-deps --no-build --wait app
```

Old app extra SEO tables ignore karti hai. Normal rollback mein tables drop ya DB overwrite na karein. Agar database recovery alag se zaroori ho, writes freeze karke dump ko **new isolated database** mein verify karein. Current production records se reconciliation ke bina cutover na karein.

```sh
recovery="share_restore_$(date -u +%Y%m%d%H%M%S)"
ec2compose exec -T -u postgres db createdb -O share "$recovery"
ec2compose exec -T -u postgres db pg_restore --exit-on-error --single-transaction --no-owner --no-acl --role=share -d "$recovery" < "$backup/share.dump"

```


## Final default production robots.txt

Ye exact public production output hai jab indexing enabled hai aur owner ne additional rules nahi save kiye. Private restrictions aur Mediapartners-Google preserve hain.

```text
User-agent: *
User-agent: Mediapartners-Google
Allow: /static/
Allow: /ads.txt
Disallow: /api/
Disallow: /admin/
Disallow: /auth/
Disallow: /uploads/
Disallow: /send
Disallow: /transfer/
Disallow: /receive
Disallow: /pair
Disallow: /connect
Disallow: /download/
Disallow: /upload
Disallow: /confirm-download
Disallow: /file-status
Disallow: /disconnect
Disallow: /quickevent/event/
Disallow: /quickevent/events/
Disallow: /quickevent/logout
Disallow: /quickevent/admin
Disallow: /quickevent/dashboard
Disallow: /quickevent/google/
Disallow: /quickevent/photographer
Disallow: /quickevent/manage/
Disallow: /quickevent/media/
Disallow: /quickevent/session
Disallow: /quickevent/api/
Disallow: /q/
Disallow: /qr/api/
Disallow: /qr/dashboard
Disallow: /qr/analytics
Disallow: /qr/access
Allow: /

Sitemap: https://shubhshare.online/sitemap.xml
```

## File inventory

### Nayi files

- `config/seo_manager.py`, `config/seo_store.py`, `config/seo_scan.py`, `config/seo_google.py`, `config/seo_robots.txt`
- `templates/seo_manager.html`, `static/css/seo-manager.css`, `static/js/seo-manager.js`
- `tests/test_seo_manager.py`, `tests/seo_manager.cjs`, `docs/SEO_MANAGER.md`

### Modified files

- `app.py`, `config/seo_config.py`, `database.py`, `quickevent.py`
- `templates/components/seo_head.html`, `templates/components/site_footer.html`, `templates/how_it_works.html`, `templates/quickevent_admin.html`, `templates/quickevent_admin_login.html`
- `tests/transfer_server.py`
- `.dockerignore`, `.env.example`, `.env.ec2.example`, `compose.ec2.yml`, `Dockerfile`, `Dockerfile.ec2`

Pehle se uncommitted mobile homepage, transfer aur launcher edits alag hain. Unhe revert nahi kiya. Secrets aur live deployment unchanged hain.

## Local verification report

- Baseline 139 tests mein 136 passed, 3 skipped. Final `python -m unittest discover -s tests` mein 150 tests, 147 passed, 3 skipped, 0 failures aur 0 errors. 11 naye SEO regression tests hain.
- Isolated HTTPS production-style fixture par 100 public candidates mein se 91 URLs policy review pending hone par include hue. Review-ready fixture mein 100 unique URLs include hue. Dono mein 32 published guides aur one exact home canonical tha. 100 signed-out responses ke final local scan mein unexpected issues nahi mile. Local checks Google ranking ka proof nahi hain.
- Development/staging noindex, private route exclusion, empty override database, new guide, generated XML, policy gate, title/description fallback, canonical, schema, invalid links, missing alt, encrypted OAuth grant, API failure handling, owner access, CSRF, restore aur cache invalidation test hue.
- `node tests/seo_manager.cjs` mein administrator login, background scan, 16 sections at 360/768/1440 px in both themes, title persistence, keyword editing, XML regenerate, /send robots block, social previews aur revision controls pass hue. Dashboard aur editor screenshots visually compare kiye.
- `node tests/icons.cjs`, `node tests/discovery.cjs`, `node tests/guide_checks.cjs`, `node tests/local_tools.cjs`, `node tests/qr_baseline.cjs`, `node tests/qr_readiness.cjs` aur `node tests/transfer_browser.cjs` passed. Search, categories, recent/favorites, Hindi labels, mobile navigation, QR generation and decoding, PDF, image, passport export, pairing and transfers cover hue. Backend tests mein QuickEvent, Drive, authentication aur support fixtures cover hue. Real camera, personal Google Drive, live ads aur third-party permissions test nahi kiye.
- Compose configuration `docker compose --env-file .env.ec2.example -f compose.ec2.yml config -q` pass hui. Docker Desktop engine available nahi tha. Linux image, real PostgreSQL, EC2, AWS, DNS aur actual proxy environment verify nahi kiye. Production par koi deploy nahi hua.
- Search Console ke tests offline mocked API responses aur error handling ke liye hain. Real consent, property access, submission, indexing, rankings aur platform-specific social rendering owner setup ke baad verify honge. Live site par pehle 0 sitemap entries the. Local result se live fix assume na karein.

