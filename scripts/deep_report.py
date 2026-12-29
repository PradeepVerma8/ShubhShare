"""Summarize local fixture evidence without copying application logs."""
from pathlib import Path
import csv
import json
import re
import statistics
import tempfile

root = Path(__file__).resolve().parents[1]
d = root / 'docs/reports/deep-audit-final-fixes'
tmp = Path(tempfile.gettempdir())


def log(key, ext='log'):
    path = tmp / f'deep-{key}.{ext}'
    if not path.exists():
        return ''
    raw = path.read_bytes()
    return raw.decode('utf-16' if raw.startswith(b'\xff\xfe') else 'utf-8-sig', errors='replace')


def report(name, body):
    (d / (name + '.md')).write_text('# ' + name.replace('-', ' ').capitalize() + '\n\n' + body.strip() + '\n', encoding='utf8')


def table(head, rows):
    return '\n'.join([' | '.join(head), ' | '.join(['---'] * len(head)), *(' | '.join(map(str, row)) for row in rows)])


statuses = {name: int(code) for name, code in re.findall(r'^([a-z_]+) (\d+)', log('runs','txt'), re.M)}
with (d / 'tool-functional-test-results.csv').open('w', newline='', encoding='utf8') as f:
    w = csv.writer(f)
    w.writerow(['local suite','exit code','result'])
    for key, code in statuses.items():
        w.writerow([key, code, 'FAILED' if code else 'passed'])

tests = []
for name in ('python','qrpy'):
    tests.extend(re.findall(r'^(?:Ran \d+ tests.*|OK.*|FAILED .*|FAIL: \w+|ERROR: \w+)', log(name), re.M))
report('automated-test-results', 'Python discovery followed by isolated QR tests\n\n' +
       '\n\n'.join(tests or ['No completed summary available.']) +
       f'\n\nNode runner recorded {len(statuses)} completed suites and {sum(x != 0 for x in statuses.values())} nonzero exits. See tool-functional-test-results.csv. Suite counts do not measure independent user journeys. The separate search CSV records 120 query checks.')
metrics = []
for stage in ['before','after']:
    for device in ['mobile','desktop']:
        values = []
        for file in sorted((d / 'lighthouse-reports').glob(f'{stage}-home-{device}-*.report.json')):
            data = json.loads(file.read_text(encoding='utf8'))
            if data.get('runtimeError'):
                continue
            audits = data['audits']
            values.append([round(data['categories']['performance']['score']*100),
                           round(audits['total-blocking-time']['numericValue']),
                           round(audits['largest-contentful-paint']['numericValue']),
                           round(audits['cumulative-layout-shift']['numericValue'],3)])
        if values:
            scores, tbt, lcp, cls = zip(*values)
            metrics.append([stage,device,len(values),min(scores),statistics.median(scores),max(scores),
                            statistics.median(tbt),statistics.median(lcp),statistics.median(cls)])
report('performance-before-after', table('Stage Device Runs Minimum Median Maximum TBT-ms LCP-ms CLS'.split(), metrics) +
       '\n\nTBT, LCP and CLS use the median. Local Lighthouse used the repository fixture with simulated public metadata. System load varied during collection and the baseline overlapped implementation. Treat the measurements as diagnostic. High blocking time warrants a quiet-machine trace before making performance claims.')
files = '''app.py
config/guides.py
qr_validation.py
static/js/home-classic.js
static/js/tool-search.js
static/js/quickconvert.js
static/js/qr-core.js
static/js/qr-hosted.js
static/js/qr-form.js
static/js/qr-print.js
templates/components/home_assets.html
templates/components/tool_assets.html
templates/components/policy_content.html
templates/components/seo_tool_content.html
templates/converter.html
templates/home.html
templates/how_it_works.html
templates/seo_landing.html
tests/test_qr_platform.py
tests/deep.cjs
tests/deep_qr.cjs
tests/deep_search.cjs
tests/deep_settings.cjs
tests/qr_studio.cjs
tests/public_browser.cjs
tests/compression_states.cjs
tests/scanner.cjs
scripts/deep_inventory.py
scripts/deep_report.py
scripts/deep_lighthouse.py'''.splitlines()
if (root/'scripts/deep_container.py').exists():
    files.append('scripts/deep_container.py')
for manifest in ['home','tool']:
    content=(root/f'templates/components/{manifest}_assets.html').read_text(encoding='utf8')
    files.extend('static/'+p for p in re.findall(r'js/(?:home|tools-converter)\.[0-9a-f]+\.js', content))
files.extend(str(p.relative_to(root).as_posix()) for p in d.rglob('*') if p.is_file())
files.append('docs/reports/deep-audit-final-fixes/modified-files.md')
report('modified-files', 'Task source files, generated bundles and evidence. The workspace already contained unrelated edits.\n\n' +
       '\n'.join('- `'+f+'`' for f in sorted(set(files))))
print(tests, statuses, metrics)
