# SHUBH SHARE · Local QA · 23 December 2026

## Scope aur inventory

Flask/Jinja, JavaScript aur CSS ke existing project mein changes kiye. QuickEvent organizer sessions, Google Drive permissions, QR access checks, transfer encryption aur expiry policy rakhi hain. Local HTTPS fixture mein temporary data use hua. Production deploy, real login, live file upload aur permanent data changes nahi kiye.

| Inventory | Diya gaya baseline | Local registry |
|---|---:|---:|
| Directory entries | 63 | 63 |
| Guides | 32 | 32 |
| Homepage shortcuts | 61 | 61 |

Counts aur sampled workflows verify hue. Har button ki har possible state ka proof nahi hai.

## Changes

- Storage failure par receiver ko session ke andar error milta hai. Retry aur cancellation stale error hata dete hain. New pairing par purani displayed receipts hide hoti hain. Active files aur acknowledgements server par safe rehte hain. Last update time bhi dikhta hai.
- Homepage par category filters, Favorites aur 9 popular shortcuts hain. Desktop par 3 columns, mobile par 2 aur 350 px se neeche 1 column hai. Purane Documents, Utilities aur Photography filters bhi rakhe hain.
- Hindi, English aur Hinglish queries, QR Scanner aur File Transfer ranking, IT Support filtering aur KB preset links dono search pages par update hue. Koi automatic upload nahi hota.
- Original dimensions default hain. Smaller dimensions ke liye explicit selection chahiye. Encoded bytes se warning aur size comparison nikalte hain. PDF raster rounding, page counts, singular/plural, task labels aur duplicate output names fix kiye. ZIP aur preview mein same filenames hain.
- Gallery import par camera status, 12 Hindi QR descriptions, QR language switch, expiry countdown, new code action, private message ke bina preview aur signed-out dashboard/analytics prompt update kiye.
- Transparent passport output ke liye PNG select hota hai. QuickEvent mein organizer aur guest headings clear ki hain.

## Local verification

- Initial Python discovery mein 112 tests mein se 110 pass aur 2 skip hue. Transfer changes ke baad 31 transfer tests pass hue. In counts ko add nahi karna hai.
- Simulated ENOSPC mein 44-byte payload par 507, staging cleanup, receiver error, retry aur error clearing check kiye. Independent browser contexts mein single/multiple files, automatic downloads, reconnect, cancellation aur resend pass hue.
- Original 512 × 600 PNG ki output 10,172 bytes rahi. 1 KB par warning aur 10 KB aur 50 KB par target meet hua. 432 × 576 pt PDF ka 150 DPI output 900 × 1200 px mila.
- PDF merge, split, ZIP, compression, image formats, alpha, camera fixture, gallery import, English OCR aur print sheets check kiye. Passport JPG/PNG, PDF dimensions aur ZIP ke 8 portraits reopen kiye. Synthetic portrait se background removal, colors, face crop aur WebGL fallback test kiya.
- Independent QR decoder ne 36 payloads match kiye. Hosted QR fixture mein one-time preview, reveal, smart form, IT support, QR Doctor, Safety aur Print Studio test hue.
- Directory test mein pehle signed-out Analytics aur Dashboard par 401 aur site-footer.js par ERR_NO_BUFFER_SPACE mila. Sign-in prompt fix ke baad standalone rerun mein 63 entries, 58 workspaces aur 2 distinct launch links 11 widths (320–1920 px) par pass hue. Browser buffer error repeat nahi hua. Uska root cause confirm nahi hua.
- Chrome viewport emulation mein 320, 360, 390, 412, 768, 1024, 1366 aur 1440 px cover hue. Desktop, tablet aur phone ke 1366, 768 aur 390 px screenshots light/dark mein compare kiye. Missing badge backgrounds correct karke dobara compare kiya. Icons, search, favorites, recent tools, Back aur keyboard navigation check kiye. Navigation suite mein 15 pages, 10 widths aur dono themes cover hue.
- Pehle QR export aur portrait tests mein fixture inputs missing the. Temporary export directory aur generated synthetic portrait ke saath reruns pass hue. Search aur navigation failures fix karke relevant tests rerun kiye. Passport search mein main tool first aur related shortcuts rakhne ke liye conflicting single-result assertion update kiya.
- Physical Android/iPhone, actual camera, live Google Drive, live hosting quota, production 507, har translated message aur har device orientation unverified hain. Full Python suite final edits ke baad repeat nahi hui.

## HTTP 507 aur safe rollout

Production root cause confirm nahi hua. Repository ke EC2 Compose profile mein 128 MiB default temporary quota aur 2 GiB free reserve hai. Agar reserve se kam free space hai to chhoti encrypted file bhi reject ho sakti hai. Local test se is mechanism ka proof mila. Live server ke liye logs aur volume readings chahiye.

1. Active hosting profile verify karein. EC2 Compose par [EC2 guide](../../EC2_DEPLOYMENT.md) ka 507 diagnostic block chalayein. App volume aur /tmp ke free bytes aur inodes, UID 10001 permissions, used quota, reserve aur log reason compare karein. Actual hosting alag ho to EC2 commands apply na karein.
2. Disk low ho to backing volume aur filesystem expand karein. Quota full ho to expiry worker aur confirmed transfers ka cleanup verify karein. Space verify karne ke baad hi SHUBH_TRANSFER_STORAGE_MB badhayein. Reserve disable na karein. Active uploads ya volumes manually delete na karein.
3. Release se pehle existing uncommitted work samet reviewed snapshot banayein. Previous image tag aur config save karein. Quiet window mein active transfers drain karke encrypted DB aur uploads backup lein, restore test karein. Secrets aur encryption keys preserve karein.
4. Staging mein same config par 44-byte TXT, multiple files, retry, download confirmation, QR aur organizer permissions verify karein. Approved release par EC2 guide ka build aur up --wait sequence use karein. Health aur 507 logs monitor karein.
5. Rollback ke liye writes pause karke previous image aur matching configuration same persistent volumes ke saath start karein. Is change mein schema migration nahi hai. Database ko purane snapshot se overwrite karne se naye records kho sakte hain. Restore sirf verified recovery plan se karein.

## Is task mein edit ki gayi files

- Backend aur docs — EC2_DEPLOYMENT.md, app.py, config/tools.py, transfer.py, docs/reports/SHUBH_SHARE_QA_2026-12-23.md
- CSS — static/css/home-classic.css
- static/js/ — hindi.js, home-classic.js, qr-directory.js, qr-hosted.js, quickconvert.js, quickpassport.js, quickqr.js, scanner.js, tool-search.js, transfer/session.js
- templates/ — components/home_tools.html, converter.html, home.html, qr_generator.html, qr_studio.html, quickevent.html, transfer/screen.html
- tests/ — discovery.cjs, icons.cjs, qr_studio.cjs, targets.cjs, test_transfer.py, workflow_accessibility.cjs, workspace_flows.cjs

Pehle se modified aur is task mein untouched files — static/css/platform.css, static/css/transfer.css, static/css/workspace.css, static/js/navigation.js, static/js/qr-local.js, static/js/quickevent-upload.js, static/js/transfer/scan.js, templates/components/tool_intro.html, templates/passport.html, tests/ocr.cjs, tests/paired_transfer.cjs, tests/scanner.cjs.
