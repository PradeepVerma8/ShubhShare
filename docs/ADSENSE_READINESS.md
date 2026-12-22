# SHUBH SHARE · AdSense readiness

> Historical checklist. The mail, storage, expiry, indexing and guide descriptions below predate the current implementation. Use the [current report](reports/ADSENSE_COMPLIANCE_REPORT.md), [setup instructions](../ADSENSE_SETUP_GUIDE.md) and [deployment guide](../PYTHONANYWHERE_DEPLOYMENT.md) for this release.

Private owner checklist. Is file ko public assets mein mat rakhein. Changes local hain. Koi application submit nahi hui hai. Ads aur analytics abhi band hain. Google review ka result guarantee nahi hota.

## 1. Pages aur navigation

- [x] Public footer mein [About](http://127.0.0.1:5002/about), [Contact](http://127.0.0.1:5002/contact), [Privacy](http://127.0.0.1:5002/privacy-policy), [Cookies](http://127.0.0.1:5002/cookies), [Terms](http://127.0.0.1:5002/terms), [Report abuse](http://127.0.0.1:5002/report-abuse) aur [Data deletion](http://127.0.0.1:5002/data-deletion) hain. Footer ka Privacy choices link seedha /cookies#choices kholta hai.
- [x] Public information login ke bina milti hai. Adhoori business information publish nahi hoti. Bina review ke in saat pages ko noindex rakha hai aur sitemap mein nahi joda hai.
- [x] Guides mein test file se transfer, 100 KB compression, passport print sheet aur event invitations ke examples hain. QuickEvent sign-in ke paas Drive privacy aur disconnect instructions hain.
- [ ] Har statement actual hosting, owner practices aur support process ke saath verify karein. Photo permissions, bachchon ki images aur face matching ka legal review karayein. App mein organizer ka search toggle aur visitor ka optional selfie flow hai. Photo mein dikhne wale har person ki consent ka record app maintain nahi karta.

## 2. Owner se chahiye

Local private configuration mein sirf confirmed values bharein. Variable list .env.example mein hai. Password, OAuth token, private login ya bank details website copy mein kabhi na likhein.

| Setting | Kya confirm karna hai |
| --- | --- |
| SITE_OPERATOR, SITE_BASE_URL, POLICY_EFFECTIVE_DATE | Public operator naam, controlled HTTPS origin bina path ke, aur real effective date YYYY-MM-DD mein |
| CONTACT_EMAIL, REPORT_EMAIL | Monitored public inboxes. Dono ka kaam ek inbox karta hai to dono settings mein wahi address dein. |
| REPORT_REVIEW_PROCESS | Report ka review kaun karta hai, kya action hota hai aur galti ka appeal kaise karein |
| DELETION_PROCESS | Identity/ownership kaise verify hogi, kaun kya remove karega aur kya bacha rahega |
| SERVICE_PROVIDERS, RETENTION_DETAILS | Hosting, tunnel, database, email, logs, support mail, backups, analytics aur actual deletion schedule |
| PRICING_DETAILS, FACE_PERMISSION_PROCESS | Real fees ya free terms, photo permission, matching se opt out aur removal process |
| POLICIES_REVIEWED | Public English copy ko review karne ke baad hi 1 karein. Adhoori details par index gate band rahega. |

Report aur deletion ke liye confirmed email aur process zaroori hain. Mail link email client kholta hai. Koi ticket system, email delivery ya automatic account erasure claim nahi kiya gaya. English prose fields plain text hain. Inmein arbitrary HTML ya JavaScript add na karein.

## 3. Code audit

| Area | Verified behaviour |
| --- | --- |
| app.py and sender/receiver templates | Transfer server sanitized file name aur bytes temporary folder mein rakhta hai. 10 MB total file data per request aur shared 1 GB limit hai. File ki modified time se 60 seconds ka window hai. Browser full response ke baad save initiate karke receipt confirm karta hai. Disk par save verify nahi hota. Active stream ya downtime cleanup delay kar sakte hain. |
| Pairing and logs | File expiry pairing ko invalidate nahi karti. Current server process ke transfer map mein sender session reh sakta hai. Receiver disconnect sirf us browser ko unpair karta hai. File confirmation records aur receipts alag memory cleanup se nikalte hain. Pairing attempts ke liye five-minute window hai. New built-in logger raw path, secret query aur uploaded name ko omit karta hai. Existing historical logs, proxy/host logs aur backup schedules alag se check karein. |
| Browser tools | QuickScan, QuickQR, QuickConvert aur QuickPassport ka editing/encoding browser mein hota hai. Send action output ko /upload bhejta hai. OCR, face libraries aur models ke liye jsDelivr, unpkg aur Google Cloud Storage requests ho sakti hain. |
| QuickEvent | google_drive.py drive.file permission use karta hai. Organizer-specific Drive mein originals, covers, thumbnails aur manifests rehte hain. Database mein account, event, sharing, access aur file references rehte hain. OAuth tokens aur resumable payload encrypted hain. Organizer aur admin login 2 ghante ki inactivity ke baad expire hote hain. Active upload records ki inactivity cutoff 30 minutes hai. Cleanup worker timing aur uptime par depend karta hai. |
| Removal | Individual media deletion Drive files.delete use karti hai. Album/event removal catalog delete karta hai aur Drive copies reh sakti hain. Disconnect stored grant aur pending upload sessions hatata hai, photographer invitations revoke karta hai aur Google se revocation request karta hai. Account record alag hai. |
| Optional storage | Signed browser session, local theme, favorites, recent-tool preference aur resumable identifiers alag hain. Upload resume key mein file name, size aur modification time ho sakte hain. Face search current tab mein accessible thumbnails ko compare karta hai. Selfie search upload ya persistent face index nahi mila. |
| Analytics and ads | Default mein off. Approved origin par opted-in anonymous homepage ya guide visits hi GA4 ke liye eligible hain. No-referrer, private pages par no-store aur noindex hain. Sensitive URLs, query, session, personal gallery aur tools par advertising disabled hai. |

## 4. Hosting aur Google settings

- [ ] Current ngrok tunnel par first-visit warning aa sakti hai. Final owner-controlled HTTPS site par mobile incognito se landing, footer, policies, guide links, login aur downloads check karein. Live server is change ke liye restart nahi hua.
- [ ] Current local setup SQLite hai. Existing production mode mein database.py PostgreSQL URL aur psycopg driver maangta hai. Local environment mein driver nahi mila. Production choice ko backup aur migration plan ke saath resolve karein. Is kaam mein koi live migration nahi ki gayi.
- [ ] Proxy, WSGI host aur error monitoring mein query strings, invite tokens, file names aur raw media paths log na hon. Standalone security.py ki policies app.py mein automatically installed nahi hain. Hosting ke actual HTTPS, proxy headers aur logging ko test karein.
- [ ] Google OAuth mein final public homepage, privacy URL aur authorized callback ko same controlled domain ke saath configure karein. [OAuth policies](https://developers.google.com/identity/protocols/oauth2/policies) aur [Workspace data rules](https://developers.google.com/workspace/workspace-api-user-data-developer-policy) review karein.
- [ ] Owner approval ke baad final host par SEO_INDEXING_ENABLED=1 aur correct SITE_BASE_URL set karein. /robots.txt, /sitemap.xml, canonical URLs aur private noindex headers check karein. Crawler ko koi special private access na dein.
- [ ] Google account se real ADSENSE_PUBLISHER_ID copy karein. Valid pub- ya ca-pub- ke baad 16 digits chahiye. Sirf homepage par verification meta aata hai. Account se mili exact Google DIRECT line ADSENSE_ADS_TXT_RECORD mein paste karein. Existing root ads.txt records bhi preserve hote hain. Agar koi record nahi hai to route intentional 404 deta hai. [Site verification](https://support.google.com/adsense/answer/12169212?hl=en) aur [ads.txt](https://support.google.com/adsense/answer/12171612?hl=en) dekhein.
- [ ] Deploy ka separate decision lein. Uske baad verification, site review aur Google ke identity/payment tasks poore karein. [Program policies](https://support.google.com/adsense/answer/48182?hl=en), [Publisher Policies](https://support.google.com/publisherpolicies/answer/10502938?hl=en) aur [privacy disclosures](https://support.google.com/adsense/answer/1348695?hl=en) dobara check karein.

## 5. Approval ke baad bhi default ads off rakhein

- [ ] Auto ads off rakhein. Sirf manually reviewed long-form guides eligible hain. Allowlist config/publishing.py mein hai. Disabled switches, missing slot, unreviewed policies, HTTP, testing/debug, development, sessions, query strings, browser privacy signal ya absent CMP adapter ad loading ko block karte hain.
- [ ] [Google-certified CMP integrated with IAB TCF](https://support.google.com/adsense/answer/13554116?hl=en) ka actual vendor chunna aur integration verify karna baaki hai. Local choices recent tools aur optional analytics ke liye hain. Ye CMP ki jagah use nahi hote. EEA, UK aur Switzerland mein personalized ads ke liye certification check karein. Actual provider list, cookie durations aur opt-out links disclose karein.
- [ ] Provider-specific integration ke liye static/js/certified-cmp.js abhi intentionally absent hai. Reviewed bridge ko provider ki real TCF API aur window.quickShareCMP.open() plus subscribe(callback) expose karna hai. Callback mein status complete, tcfReady true aur googleAdsAllowed true sirf verified Google vendor, purposes, jurisdiction aur actual user choice ke baad aayein. Withdrawal aur consent change par turant fresh result emit karein. Never hardcode a positive decision. Guide ad code current page reload karke withdrawn permission apply karta hai.
- [ ] Analytics use karni ho to measurement ID aur retention separately verify karein. Enhanced measurement ke automatic events aur user-provided data collection ko review karein. Real accounts, user IDs, private URLs aur Workspace API data targeting mein kabhi use na karein.
- [ ] AdSense mein site Ready hone, provider test hone aur owner activation ke baad hi separate site, CMP aur manual switches set karein. Har allowed guide ka actual manual slot alag chahiye. [Placement rules](https://support.google.com/adsense/answer/1346295?hl=en) ke hisaab se controls aur ads mein separation verify karein. Live ads par test clicks na karein.

## 6. Local verification

Run in the project folder with PowerShell. The checker intentionally returns a nonzero exit status while owner facts are missing.

```powershell
.\.venv\Scripts\python.exe -B scripts\check_publishing.py
.\.venv\Scripts\python.exe -B -m unittest discover -s tests
node tests\privacy_choices.cjs
.\.venv\Scripts\python.exe -B scripts\preview_publishing.py
```

Preview [http://127.0.0.1:5002](http://127.0.0.1:5002) par disposable test storage use karta hai. Google login, ad requests aur real analytics preview mein disabled hain. Agar preview pehle se running hai to second copy start karne ki zaroorat nahi hai.

Public route tests homepage, directory, tools, guide links, footer, static resources, anchors, crawler directives, private screens, expired/rotated links aur transfer cleanup cover karte hain. Browser tests ne mobile menu, theme, privacy choices, two-browser dummy transfer, JPG/PNG target compression aur eight-copy PDF check kiya. Google OAuth aur Drive ke integration tests doubles use karte hain. Physical printing, actual customer inbox delivery, real CMP, live AdSense account, production crawl aur review result verify nahi hue.

