FROM python:3.13-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHON_DOTENV_DISABLED=1
WORKDIR /srv/share
COPY requirements*.txt ./
RUN pip install --no-cache-dir --only-binary=:all: -r requirements-aws.txt \
 && pip check \
 && python -c "from urllib.request import urlretrieve; urlretrieve('https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem','/etc/rds.pem')"
COPY app.py aws_server.py aws_store.py database.py google_drive.py quickevent*.py qr_*.py security.py support.py multiscan.py transfer.py transfer_store.py transfer_live.py wsgi.py postgres.sql ./
COPY config/*.py config/seo_robots.txt ./config/
COPY ads.txt ./
COPY templates/ ./templates/
COPY static/ ./static/
USER 10001:10001
EXPOSE 8080
CMD ["python", "-B", "aws_server.py"]
