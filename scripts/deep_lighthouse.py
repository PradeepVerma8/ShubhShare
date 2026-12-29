"""Local only. Run with before, after or pages and the path to Lighthouse CLI."""
import json, logging, os, subprocess, sys, threading, tempfile, shutil, gzip
from pathlib import Path
from unittest.mock import patch
from werkzeug.serving import make_server
ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT),str(ROOT/'tests')]
os.environ['PYTHON_DOTENV_DISABLED']='1'
from test_publishing import PublicSite
OUT=ROOT/'docs/reports/deep-audit-final-fixes'
def main():
 stage,cli=sys.argv[1:]
 pages=['all-tools','guides','guides/transfer-phone-to-laptop','image-compressor','image-converter','compress-pdf','qr-code-generator','passport-size-photo-maker','document-scanner','quickevent']
 site=PublicSite()
 site.setUp()
 from config import publishing
 logging.getLogger('werkzeug').setLevel(logging.ERROR)
 # Apply the public indexing rules to the entire isolated HTTPS fixture.
 with patch.object(publishing,'production_origin',return_value=True),patch.object(publishing,'notice',return_value=dict(publishing.notice(),ready=True)):
  server=make_server('127.0.0.1',0,site.app,ssl_context='adhoc',threaded=True)
  threading.Thread(target=server.serve_forever,daemon=True).start()
  origin=f'https://127.0.0.1:{server.server_port}/'
  tasks=[(p,'mobile',1) for p in pages] if stage=='pages' else [('',d,i+1) for i in range(5 if stage=='after' else 2) for d in ['mobile','desktop']]
  try:
   for path,device,i in tasks:
    name=f'{stage}-{path.replace("/","-") or "home"}-{device}-{i}'
    out=OUT/'lighthouse-reports'/name
    if out.with_suffix('.report.html').exists() and out.with_suffix('.report.json').exists(): continue
    with tempfile.TemporaryDirectory() as tmp:
     args=['node',cli,origin+path,'--quiet','--output=json','--output=html','--output-path='+str(Path(tmp)/name),'--chrome-flags=--headless --ignore-certificate-errors --disable-background-networking --proxy-server=http://127.0.0.1:1']
     if device=='desktop':args+=['--preset=desktop']
     if not path:args+=['--save-assets']
     run=subprocess.run(args,cwd=tmp,timeout=420)
     if run.returncode:
      print(name,'failed',run.returncode,flush=True)
      continue
     for f in Path(tmp).glob(name+'*'):
      if 'trace.json' in f.name or 'devtoolslog.json' in f.name:
       with f.open('rb') as src,gzip.open(OUT/'performance-traces'/(f.name+'.gz'),'wb') as dst:shutil.copyfileobj(src,dst)
      elif '.report.' in f.name:shutil.copyfile(f,out.parent/f.name)
     report=json.loads(out.with_suffix('.report.json').read_text(encoding='utf8'))
     print(name,[c['score'] for c in report['categories'].values()],report['audits']['total-blocking-time'].get('displayValue'),flush=True)
  finally:
   server.shutdown()
   site.doCleanups()
if __name__=='__main__':main()

