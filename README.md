# SHUBH SHARE

[Readiness report](docs/reports/ADSENSE_COMPLIANCE_REPORT.md) · [Local tests](docs/reports/TEST_REPORT.md) · [PythonAnywhere setup](PYTHONANYWHERE_DEPLOYMENT.md) · [AdSense settings](ADSENSE_SETUP_GUIDE.md)

[Design updates](docs/design/DESIGN_UPDATE_SUMMARY.md) | [Responsive redesign](docs/design/SHUBH-SHARE-Responsive-Redesign-Report.md) | [QR guide](docs/qr/QR_DEPLOYMENT_GUIDE.md) | [QR changes](docs/qr/QR_UPGRADE_SUMMARY.md)

## Website kaise chalayein

- **Public website** ke liye [Home](https://xpradeepz.pythonanywhere.com/), [Send](https://xpradeepz.pythonanywhere.com/send) aur [Receive](https://xpradeepz.pythonanywhere.com/receive) ek hi host par kholein. Alag local tunnel ke liye `Start_Public_QuickShare.bat` use karein aur dono devices par wahi configured HTTPS address kholein. Tunnel ke liye PC aur internet chalu rakhein.
- **Sirf apne PC par** chalane ke liye `Start_QuickShare.bat` kholein aur [localhost](http://localhost:5000/) par jayein.
- **Send, Receive aur transfer QR** ke liye public HTTPS link use karein. Agar ngrok pehli baar `Visit Site` dikhaye, to pehle upar wala domain verify karein. Python code update karne ke baad purana server band karke `Start_Public_QuickShare.bat` dobara chalayein aur naya QR banayein.
- **Google login** check karne ke liye `Check_Google_Login.bat` chalayein. [Setup guide](docs/GOOGLE_DRIVE_SETUP.md) mein Google Drive aur callback ki settings hain.

## Project mein kya kahan hai

| Jagah | Kaam |
| --- | --- |
| `app.py`, `start.ps1` | Flask app aur Windows startup |
| `config/` | File limits, URLs aur site settings |
| `templates/`, `static/` | HTML, CSS, JavaScript, images aur browser libraries |
| [Available Files](templates/components/available_files.html), [download code](static/js/receive.js) | Send aur Receive pages par × aur Download All |
| `quickevent*.py`, `google_drive.py`, `database.py`, `postgres.sql`, `security.py` | Events, login, storage aur database |
| `quickevent-android/` | [Android project](docs/ANDROID_SETUP.md) |
| `scripts/`, `tests/` | Maintenance aur automated tests |
| `docs/` | [QuickEvent setup](docs/QUICKEVENT_SETUP.md), [wedding guide](docs/WEDDING_DAY_GUIDE.md), [Cloudflare notes](docs/cloudflare/workers/README.md) aur [reports](docs/reports/) |
| `local/backups/`, `local/logs/` | Purane project snapshots aur server logs |
| `local/cache/`, `local/private/` | Purani Python cache aur local cookie file |
| `quickevent-storage/`, `uploads/` | Live event database aur temporary file transfers |

`.env`, `local/`, `quickevent-storage/` aur `uploads/` private rakhein. Project share karte waqt inhe ZIP ya Git mein shamil na karein. Settings ka example `.env.example` mein hai.
