# SHUBH SHARE ko PythonAnywhere par kaise update karein

Yeh local release hai. Live site par kuch upload, submit ya activate nahi hua. Pehle [test report](docs/reports/TEST_REPORT.md) aur [AdSense setup](ADSENSE_SETUP_GUIDE.md) dekh lein. Windows ke commands PowerShell mein aur server ke commands PythonAnywhere ki Bash console mein chalayein.

## 1. Windows par bina live data ke check karein

```powershell
Set-Location -LiteralPath 'C:\Users\Pardeep\Desktop\Quick Share'
$python = '.\.venv\Scripts\python.exe'
& $python -V
& $python -m pip check
$env:PYTHON_DOTENV_DISABLED = '1'
& $python -B -m unittest discover -s tests -p 'test_*.py'
node --test tests/receive.cjs tests/transfer_crypto.cjs
node tests/privacy_choices.cjs
& $python -B scripts/preview_publishing.py --isolated --admin
```

- Is machine par Python 3.13.3 aur Node 22 use hue. Pip ka expected message `No broken requirements found.` hai. Python suite ka result `Ran 60 tests` aur `OK` hai. Mock mail failure ki warnings expected hain. Node mein 8 tests pass aur privacy denial ka success message aana chahiye.
- Preview apna temporary password maangta hai. Kam se kam 16 characters ka naya test password dein. Production ka password use na karein. Server `http://127.0.0.1:5002` par chalega. Admin ke bina test ke liye `--admin` hata dein. Browser mein Contact Us par sample text bhejein. Success ke baad SS reference milna chahiye. `/quickevent/admin/login` par username `admin` se login karke **Review support tickets** kholein. Ctrl+C se server band karein. Test data temporary hai.
- Is preview mein ads, mail, Google login aur public indexing band hain. Plain HTTP par secure transfers band rehna chahiye. HTTPS tests ke liye [browser commands](docs/reports/TEST_REPORT.md) use karein. Real account ki setting validate karne ke liye alag PowerShell window mein project folder se `.\.venv\Scripts\python.exe -B scripts/check_publishing.py` chala sakte hain. Ye secrets print nahi karta. `CHECK` ka matlab hai ki kuch settings review karni hain. Readiness check ka exit 1 valid hai jab configuration incomplete ho.

## 2. Backup aur rollback pehle taiyaar karein

Is review ka source backup `local/backups/adsense-review-20261218-164639` mein hai. 142 files ka SHA-256 manifest verify hua. Yeh source backup hai. Private .env, database, production uploads, credentials aur Drive files ismein nahi hain.

```powershell
$before = '.\local\backups\adsense-review-20261218-164639'
$items = Import-Csv -LiteralPath (Join-Path $before 'original.csv')
foreach ($item in $items) {
    $path = Join-Path $before $item.Name
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $item.Hash) { throw $item.Name }
}
"Verified $($items.Count) backup files"
```

Expected output `Verified 142 backup files` hai. Local rollback ke liye pehle [changed files](CHANGELOG.md) compare karein. Sirf is release ke source edits restore karein. Naye files aur later user edits alag rakhein. Live rollback ke liye server ka apna backup use karein.

Server par **Web** tab se existing source directory, Python version, virtualenv, WSGI file, static mappings aur private storage path note karein. Existing live code aur WSGI ka alag dated backup private directory mein rakhein. WSGI aur environment mein passwords ho sakte hain. Public archive mein kabhi na daalein. Existing database aur keys ka secure matching backup lein. SQLite ki running .db file ko akela copy karne ke bajay Python ka backup function use karein. Neeche ka command sirf tab chalayein jab aap existing project root mein hain aur storage path confirm hai.

```bash
umask 077
python - <<'PY'
from datetime import datetime
from pathlib import Path
from contextlib import closing
from dotenv import load_dotenv
import os, sqlite3
assert Path('app.py').is_file()
load_dotenv('.env')
root = Path(os.getenv('QUICKEVENT_STORAGE_DIR') or 'quickevent-storage').resolve()
assert root.is_dir()
target = Path.home() / 'private-backups' / datetime.now().strftime('%Y%m%d-%H%M%S')
target.mkdir(parents=True, mode=0o700)
for name in ('quickevent.db', 'support.sqlite3'):
    path = root / name
    if not path.is_file():
        print(name, 'absent, verify storage settings')
        continue
    with closing(sqlite3.connect(path.as_uri()+'?mode=ro', uri=True)) as src, closing(sqlite3.connect(target / name)) as dst:
        src.backup(dst)
        assert dst.execute('PRAGMA quick_check').fetchone()[0] == 'ok'
        print(name, 'backup OK')
PY
```

Agar WSGI storage path alag set karta hai, pehle Bash mein wahi path set karein. PostgreSQL/MySQL ke liye apne existing managed backup ka use karein. Temporary transfers ko maintenance se pehle complete ya expire hone dein. Kisi active transfer ko delete ya restore na karein. Drive ko migrate karne ki zaroorat nahi hai.

## 3. Code aur hosting

181 files wala verified runtime package `local/SHUBH-SHARE-20261218-review.zip` hai. PowerShell mein `Get-FileHash -LiteralPath '.\local\SHUBH-SHARE-20261218-review.zip' -Algorithm SHA256` chalayein. Expected hash `7eefa92a7aa38db2885ee7036e0c1814153e335b8d793092a8fc6fa7e2dbb920` hai. Isko private staging folder mein extract karke live code se compare karein. Seedha live directory ke upar unzip na karein. Runtime ZIP mein Flask modules, templates, static assets, maintenance scripts, requirements, SQL aur blank .env.example hain. Tests, reports, credentials aur data alag rakhe gaye hain. Kisi maintenance script ko deployment ke dauran apne aap na chalayein.

1. Package ki file list check karein. Private files, .venv, credentials, local cache, logs, backups, uploaded documents aur quickevent-storage ko include na karein. Kisi live `ads.txt` ya verified CMP bridge ko bina review replace na karein.
2. **Files** tab se existing application folder mein sirf reviewed code update karein. Is release ke liye `app.py`, `quickevent.py`, `support.py`, `config/`, `templates/`, `static/` aur relevant `scripts/` chahiye. Agar live version purana hai to matching baaki backend modules, `postgres.sql` aur `requirements.txt` bhi compare karein. Windows ki .venv Linux par copy na karein. Existing source root badalne se default database aur transfer paths bhi badal sakte hain.
3. **Web → Virtualenv** mein current Linux environment rakhein. Bash mein usko activate karke project directory mein `python -m pip check` chalayein. Naya environment ho to pehle `python -m pip install -r requirements.txt` chalayein. Dependencies is release mein nahi badli. Supported Python version aur package availability match karein. PostgreSQL aur MySQL ke optional drivers alag hain. Existing backend hi rakhein.
4. WSGI agar pehle se sahi hai to use na badlein. Agar project folder `~/Quick Share` hai, basic WSGI import yeh hai. Alag folder ho to actual folder ka naam daalein.

```python
import sys
from pathlib import Path
project = Path.home() / "Quick Share"
sys.path.insert(0, str(project))
from app import app as application
```

5. **Web → Static files** mein sirf `/static/` ko project ke static folder se map karein. Root, uploads, config, .env, database, admin, `/ads.txt`, `/robots.txt`, `/sw.js` ya `/sitemap.xml` ko map na karein. Static mapping par caching headers host control karega. HTTPS enforce karein. App ko HTTPS request sahi dikhni chahiye. Arbitrary forwarded headers ko trust na karein.
6. [PythonAnywhere Flask setup](https://help.pythonanywhere.com/pages/Flask/) aur [private environment settings](https://help.pythonanywhere.com/pages/EnvironmentVariables) dekh sakte hain. SQLite shared filesystem par multiple writers ke saath risk hai. [Hosting guidance](https://help.pythonanywhere.com/pages/MySiteIsSlow/) ke hisaab se low-volume SQLite install par single worker rakhein aur locks, storage aur backups check karein. Support queue SQLite hi use karti hai. Scale badhane se pehle database architecture review karein. Free hosting se Google APIs aur SMTP connectivity alag check karein.

## 4. Private configuration

Existing .env ko overwrite na karein. FLASK_SECRET_KEY ya SUPPORT_SECRET_KEY change karne se purane support tickets aur moderation references inaccessible ho sakte hain. Existing secrets ko exactly preserve karein. Project ki .env.example sirf reference hai. Private values console output, repository, support request ya screenshots mein na daalein. Working OAuth callbacks aur encryption keys bilkul same rakhein. Production URLs tabhi set karein jab yehi registered host hai.

```dotenv
SITE_BASE_URL=https://xpradeepz.pythonanywhere.com
QUICKSHARE_PUBLIC_URL=https://xpradeepz.pythonanywhere.com
QUICKEVENT_PUBLIC_URL=https://xpradeepz.pythonanywhere.com
GOOGLE_PUBLIC_REDIRECT_URI=https://xpradeepz.pythonanywhere.com/quickevent/google/callback
SHUBH_HTTPS_ONLY=1
FLASK_DEBUG=0
SHUBH_TRANSFER_LIMIT_MB=10
SHUBH_TRANSFER_MINUTES=5
SHUBH_TRANSFER_STORAGE_MB=128
PYTHONANYWHERE_PUBLISHING=0
MAIL_ENABLED=0
POLICIES_REVIEWED=0
SEO_INDEXING_ENABLED=0
ADSENSE_ENABLED=0
ADSENSE_AUTO_ADS_ENABLED=0
ADSENSE_MANUAL_ENABLED=0
ADSENSE_SITE_READY=0
ADSENSE_VERIFICATION_ENABLED=0
ADSENSE_ADS_TXT_ENABLED=0
CERTIFIED_CMP_VERIFIED=0
```

| Setting | Kya karna hai |
| --- | --- |
| `FLASK_SECRET_KEY`, fallback `QUICKSHARE_SECRET_KEY` | Existing stable secret preserve karein. Agar file-based `quickevent-storage/flask_secret.key` use hoti hai to wohi key rakhein. Naye install par independent random secret kam se kam 32 characters ka rakhein. |
| `QUICKEVENT_STORAGE_DIR`, `SUPPORT_SECRET_KEY` | Existing private storage directory aur independent ticket key rakhein. Pehli baar tickets banne se pehle key set karein. Fallback Flask secret hai. Bina migration ke key badalne se purane tickets aur restrictions ka access toot sakta hai. |
| `QUICKEVENT_ADMIN_PASSWORD`, fallback `QUICKSHARE_ADMIN_PASSWORD` | Naye admin ke liye strong unique secret. Username `admin` hai. Existing admin ka password setting change karke reset nahi hota. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `QUICKEVENT_TOKEN_ENCRYPTION_KEY`, fallback `GOOGLE_TOKEN_ENCRYPTION_KEY` | Original OAuth client aur Fernet key restore karein. Local `GOOGLE_REDIRECT_URI` aur public callback ko alag rakhein. Google Cloud mein public redirect ka exact HTTPS match aur privacy URL confirm karein. Purane tunnel ka `QUICKSHARE_TUNNEL_HOST` PythonAnywhere par use na karein. |
| `APP_ENV`, `DATABASE_URL`, `SHUBH_TRANSFER_BACKEND` | Existing SQLite site par APP_ENV ko production mein switch na karein. Existing production profile ko PostgreSQL, psycopg aur verified TLS chahiye. Backend sqlite default hai. Configured MySQL transfers ko SQLite par switch na karein. |
| `SUPPORT_EMAIL`, fallback `CONTACT_EMAIL`, `REPORT_EMAIL` | Real monitored address hi daalein. Blank hone par bhi database ticket banta hai. Alert chahiye to `SMTP_HOST`, `SMTP_PORT` (587 STARTTLS ya 465 TLS), `SMTP_USERNAME`, `SMTP_PASSWORD`, `MAIL_ENABLED=1` set karein. Sirf admin alert jata hai. Replies manually karein. |
| `SITE_OPERATOR`, `POLICY_EFFECTIVE_DATE`, `REPORT_REVIEW_PROCESS`, `DELETION_PROCESS`, `SERVICE_PROVIDERS`, `RETENTION_DETAILS`, `PRICING_DETAILS`, `FACE_PERMISSION_PROCESS` | Actual public English details aur real YYYY-MM-DD date dein. Review ke baad hi `POLICIES_REVIEWED=1`. Indexing ready ho to `SEO_INDEXING_ENABLED=1`. `GUIDE_PUBLICATION_DATES` mein confirmed first dates ka JSON map optional hai. |
| `PYTHONANYWHERE_PUBLISHING`, `GA4_MEASUREMENT_ID` | Existing PythonAnywhere HTTPS profile par optional integrations ke liye hi publishing flag 1 karein. Existing production profile ka gate alag hai. Analytics ID blank rakhein jab tak consent aur disclosures ready na hon. |
| `ADSENSE_PUBLISHER_ID`, `ADSENSE_CLIENT_ID`, `ADSENSE_ADS_TXT_RECORD`, `ADSENSE_TRANSFER_GUIDE_SLOT`, `ADSENSE_COMPRESSION_GUIDE_SLOT` | Blank rakhein jab tak [account setup](ADSENSE_SETUP_GUIDE.md) complete na ho. Verification ke liye real ID alag set kar sakte hain. |

## 5. Reload, testing aur rollback

- Manual migration command nahi hai. Existing app startup apne schema checks karta hai. First queue operation par private `support.sqlite3` banti hai ya version 2 ke indexes add hote hain. Existing rows ko migrate ya erase karne ki zaroorat nahi. Purane closed tickets ki existing 90-day redaction policy apply hoti hai.
- Server par `python -B scripts/check_publishing.py` chalayein. Missing facts ka output review karein. **Web → Reload** sirf owner ki marzi se karein. Uske baad clean signed-out browser mein pages check karein. Contact aur complaint ke liye harmless test request ko admin queue mein verify karein. Kisi real complaint par experiment na karein.
- Existing sender ka default 10 MiB per batch hai. Hosting cap, total storage aur encryption overhead check karein. Expiry access check turant hota hai, disk cleanup traffic aur worker par depend karta hai. WSGI local background worker nahi chalata. Existing scheduler available ho to project root se `python scripts/cleanup_transfers.py --once` expired transfers ke liye hai. Live data par is command ko release test ke roop mein na chalayein.
- Private windows se event invitation, PIN, hidden album aur disabled downloads check karein. OAuth aur Drive ke liye authorized test account se harmless event banayein. Logs mein paths, invitation parameters aur tokens ko private rakhein. Galti par ads aur analytics off karke backed-up source, previous settings aur WSGI restore karein, phir Web reload karein. Database ko purani copy se replace na karein. Usse naye records kho sakte hain. Support restrictions aur encryption keys ko saath preserve karein.
- Windows par reload ke baad public checks ke liye neeche wale commands hain. Ye sirf GET requests hain.

```powershell
$origin = 'https://xpradeepz.pythonanywhere.com'
(Invoke-WebRequest -UseBasicParsing "$origin/contact").Content.Contains('ticket_token')
(Invoke-WebRequest -UseBasicParsing "$origin/report-abuse").Content.Contains('ticket_token')
(Invoke-WebRequest -UseBasicParsing "$origin/robots.txt").Content
([xml](Invoke-WebRequest -UseBasicParsing "$origin/sitemap.xml").Content).urlset.url.Count
curl.exe -sS -o NUL -w "%{http_code} %{content_type}" "$origin/ads.txt"
```

Dono forms ka expected result `True` hai. Final HTTPS domain par indexing on hone ke baad robots mein sitemap ka link check karein. Is build mein policy review se pehle 80 public URLs hain aur review ke baad 89, jinmein 32 guides hain. Indexing off ya temporary tunnel par sitemap khaali rahega. Seller record ke bina 404, valid file ke saath 200 aur text/plain expected hai.
