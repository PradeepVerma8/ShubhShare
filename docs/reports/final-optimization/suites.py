import subprocess
from pathlib import Path
import sys
import os

root=Path(__file__).resolve().parent
suites=sys.argv[1:] or """icons home_dock ads_network privacy_choices compression_states pdf_inputs
local_tools paired_transfer passport_compression discovery navigation image_outputs qr_hosted_outputs
qr_baseline qr_readiness qr_studio scanner gallery drive_album event_consent event_layout workflow_accessibility
workspace_flows tool_presets pdf_presets pdf_compression receive live""".split()
for name in suites:
    folder=Path('reports/final-deps/artifacts',name).resolve()
    folder.mkdir(exist_ok=True,parents=True)
    env=dict(os.environ,PYTHON_DOTENV_DISABLED='1',TEST_SHOTS=str(folder),TEST_QR_DIR=str(folder),
             NODE_PATH=str(Path('reports/final-deps/node_modules').resolve()))
    with (root/(name+'.log')).open('wb') as log:
        code=subprocess.run(['node','tests/'+name+'.cjs'],env=env,stdout=log,stderr=subprocess.STDOUT).returncode
    with (root/'suites.csv').open('a') as ledger:
        print(name,'PASSED' if code==0 else 'FAILED',sep=',',file=ledger)
    print(name,code,flush=True)
