# Local verification in Windows PowerShell

Run from the repository root with the project virtual environment and Chrome installed. Use a fresh report directory or archive prior metrics before repeating a series. The fixture listens on loopback only. Stop it with Ctrl+C before starting another revision.

```powershell
$d = 'docs/reports/final-optimization'
npm.cmd install --prefix reports/final-deps lighthouse@13.9.1 playwright-core@1.66.1 --no-audit --no-fund
.venv/Scripts/python.exe -m pip install --target reports/final-deps waitress zxing-cpp pymupdf
node scripts/build_home.cjs --check
.venv/Scripts/python.exe -m unittest discover -s tests
node tests/icons.cjs
node tests/home_dock.cjs
.venv/Scripts/python.exe "$d/suites.py"
.venv/Scripts/python.exe "$d/suites.py" passport_stability
$env:TEST_QR_DIR = (New-Item -ItemType Directory (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))).FullName
$env:PYTHONPATH = (Resolve-Path reports/final-deps).Path
node tests/qr_unicode.cjs
.venv/Scripts/python.exe tests/decode_qr.py
$env:TEST_PORTRAIT = (Resolve-Path local/cache/shubh-qa-1797703945002/synthetic.jpg).Path
.venv/Scripts/python.exe "$d/suites.py" passport_vision
.venv/Scripts/python.exe "$d/server.py"
```

For the isolated WebRTC diagnostic only, set `$env:TEST_LOCAL_PEERS='1'`, run `.venv/Scripts/python.exe "$d/suites.py" live` and clear it with `Remove-Item Env:TEST_LOCAL_PEERS`. This allows Chrome to use local IP candidates on the fixture. Keep the normal browser configuration for real use. Inspect suites.csv for each process exit result.

In a second PowerShell terminal use a new run label.

```powershell
$d = 'docs/reports/final-optimization'
node "$d/bench.cjs" repeat
node "$d/visual.cjs" repeat
.venv/Scripts/python.exe "$d/traces.py"
```

# Ubuntu EC2 with Docker Compose

For an existing installation only. These commands were not executed. Review the full pending diff, regenerate bundles locally and stage reviewed runtime files in the existing application directory. Verify database and volume backups, existing .env.ec2 and .ec2 permissions first. Run in that directory with the existing project name and healthy db service. Keep the current Compose configuration for rollback.

```bash
set -e
ec2compose() { sudo docker compose --env-file .env.ec2 -f compose.ec2.yml "$@"; }
ec2compose config -q
ec2compose ps
sudo docker image tag "$(ec2compose images -q app)" shubhshare:pre-home-update
ec2compose build app
ec2compose up -d --no-deps --no-build --wait app
curl -fsS http://127.0.0.1:8080/healthz
curl -fsSI https://shubhshare.online/
curl -fsS https://shubhshare.online/robots.txt
```

Rollback the application in the same shell. This does not roll back database migrations. No migration or Nginx edit is required for these homepage changes.

```bash
sudo docker image tag shubhshare:pre-home-update shubhshare:ec2
ec2compose up -d --no-deps --no-build --force-recreate --wait app
curl -fsS http://127.0.0.1:8080/healthz
```
