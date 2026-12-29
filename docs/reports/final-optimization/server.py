import sys, os
sys.path[:0]=['reports/final-deps','tests','.']
os.environ['PYTHON_DOTENV_DISABLED']='1'
from test_publishing import PublicSite
from waitress import serve
site=PublicSite()
site.setUp()
site.app.config.update(TESTING=False,TEMPLATES_AUTO_RELOAD=False)
serve(site.app,host='127.0.0.1',port=5187,threads=3)
