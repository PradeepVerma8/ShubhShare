"""Compose smoke test with ephemeral TLS, accounts, storage, project and internal network."""
from datetime import datetime,timedelta,timezone
from pathlib import Path
import os,secrets,shutil,subprocess,tempfile,re,sys
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.fernet import Fernet

ROOT=Path(__file__).resolve().parents[1]
def certs(path):
    path.mkdir()
    key=rsa.generate_private_key(public_exponent=65537,key_size=2048)
    name=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,'db')])
    now=datetime.now(timezone.utc)
    cert=(x509.CertificateBuilder().subject_name(name).issuer_name(name)
          .public_key(key.public_key()).serial_number(x509.random_serial_number())
          .not_valid_before(now-timedelta(minutes=10)).not_valid_after(now+timedelta(days=1))
          .add_extension(x509.SubjectAlternativeName([x509.DNSName('db')]),False)
          .add_extension(x509.BasicConstraints(ca=True,path_length=None),True).sign(key,hashes.SHA256()))
    for file in ['server.crt','ca.crt']:
        (path/file).write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    (path/'server.key').write_bytes(key.private_bytes(serialization.Encoding.PEM,
        serialization.PrivateFormat.TraditionalOpenSSL,serialization.NoEncryption()))

probe="""
import os,urllib.request,re
def get(path):
    print('Checking',path,flush=True)
    request=urllib.request.Request('http://127.0.0.1:8080'+path,headers={'Host':'audit.example.org','X-Forwarded-Proto':'https'})
    with urllib.request.urlopen(request,timeout=40) as r:
        assert r.status==200
        return r.read().decode()
assert 'ok' in get('/healthz')
assert os.environ['ADSENSE_ENABLED']=='0'
home=get('/')
for route in ['/','/cookies','/privacy-policy','/qr/one-time','/guides/transfer-phone-to-laptop','/send']:
    html=get(route)
    assert not any(x in html for x in ('adsbygoogle','guide-ad.js','googlesyndication.com'))
assert 'Advertising is off.' in get('/cookies')
assert 'qs-block-ads-consent' in get('/static/js/privacy-choices.js')
assert 'DIRECT' in get('/ads.txt')
assert 'google-adsense-account' in home
for url in re.findall(r'/static/(?:css|js)/home\\.[a-z0-9]+\\.(?:css|js)',home):
    assert len(get(url))>500
import psycopg
with psycopg.connect(os.environ['DATABASE_URL']) as db:
    assert db.execute("select ssl from pg_stat_ssl where pid=pg_backend_pid()").fetchone()[0]
print('health, pages, static assets, disabled serving, verification, disclosures, PostgreSQL TLS passed')
"""
def run(tmp):
    certs(tmp/'.ec2')
    (tmp/'scripts').mkdir()
    for f in ['ec2-hba.conf','scripts/ec2-db.sh']:
        (tmp/f).write_text((ROOT/f).read_text(),newline='\n')
    content=(ROOT/'compose.ec2.yml').read_text()
    # Use only a prebuilt local image, no host ports or external network.
    content=content.replace('shubhshare:ec2','shubh-audit:deep-dfe937e1').replace('restart: unless-stopped','restart: "no"')
    content=content.replace('networks: [private, outbound]','networks: [private]')
    content=re.sub('    ports: .*','',content)
    (tmp/'compose.yml').write_text(content)
    env={k:v for k,v in os.environ.items() if k.upper() in {'PATH','USERPROFILE','HOME','SYSTEMROOT','TEMP','TMP','LOCALAPPDATA','APPDATA','PROGRAMDATA','WINDIR','COMSPEC','PATHEXT','PROGRAMFILES','PROGRAMW6432','SYSTEMDRIVE'}}
    env.update({k:secrets.token_hex(32) for k in re.findall(r'\$\{([A-Z_]+):\?required',content)})
    env.update(PUBLIC_BASE_URL='https://audit.example.org',GOOGLE_CLIENT_ID='fixture.apps.googleusercontent.com',
               QUICKEVENT_TOKEN_ENCRYPTION_KEY=Fernet.generate_key().decode(),SEO_INDEXING_ENABLED='1',
               ADSENSE_PUBLISHER_ID=re.search(r'pub-\d{16}', (ROOT/'ads.txt').read_text()).group(),ADSENSE_VERIFICATION_ENABLED='1',ADSENSE_ADS_TXT_ENABLED='1')
    project='sscheck'+secrets.token_hex(6)
    cmd=['docker','compose','-p',project,'-f','compose.yml']
    def dc(*args,stdin=None):
        result=subprocess.run([*cmd,*args],cwd=tmp,env=env,capture_output=True,text=True,input=stdin,timeout=600)
        if result.returncode:
            print(result.stdout if args[0]=='exec' else '')
            print('failed',args[0],result.returncode)
            for line in result.stderr.splitlines()[-5:]:
                if not any(v in line for v in env.values() if len(v)>15) and '://' not in line:print(line[:150])
            raise RuntimeError('Compose command failed')
        return result.stdout
    dc('config','--quiet')
    try:
        dc('up','--no-build','-d','--wait','--wait-timeout','360')
        print(dc('exec','-T','app','python','-',stdin=probe))
    finally:
        try:
            logs=dc('logs','--no-color','--tail','100')
            print('startup exception markers',len(re.findall('Traceback|initialization failed|ERROR',logs)))
        finally:
            dc('down','--volumes')
            print('Removed isolated test project')
if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='ss-compose-') as d:run(Path(d))

