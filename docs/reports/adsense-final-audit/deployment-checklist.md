# EC2 deployment runbook

Only run after the remaining local checks and operator review. Use the existing EC2 project directory and protected .env.ec2. Never publish configuration output or commit secrets. Separate the pre-existing dirty worktree changes before staging a release. Check the file inventory in README.md, include the new QR template and confirm that Dockerfile.ec2 copies config, templates, static and ads.txt.

```sh
git status --short
git diff --stat
git diff --check
dc() { sudo docker compose --env-file .env.ec2 -f compose.ec2.yml "$@"; }
dc config --quiet
sudo docker image tag shubhshare:ec2 shubhshare:pre-audit
dc build --no-cache app
```

Before updating, verify a restorable database backup and save a protected copy of the previous release and environment. Tag the prior image only on an existing installation. Preserve the existing database, OAuth, encryption, support and transfer configuration. Verify SITE_BASE_URL through the configured Compose origin and confirm SEO_INDEXING_ENABLED. Review SITE_OPERATOR, POLICY_EFFECTIVE_DATE, REPORT_REVIEW_PROCESS, DELETION_PROCESS, SERVICE_PROVIDERS, RETENTION_DETAILS, PRICING_DETAILS, FACE_PERMISSION_PROCESS and support addresses before setting POLICIES_REVIEWED.

Leave ADSENSE_ENABLED, ADSENSE_AUTO_ADS_ENABLED, ADSENSE_SITE_READY, ADSENSE_MANUAL_ENABLED and CERTIFIED_CMP_VERIFIED off. For ownership only, set ADSENSE_PUBLISHER_ID to the verified seller and ADSENSE_VERIFICATION_ENABLED for the homepage meta option. ADSENSE_ADS_TXT_ENABLED and ADSENSE_ADS_TXT_RECORD are optional. Verify the bundled record independently. ADSENSE_TRANSFER_GUIDE_SLOT and ADSENSE_COMPRESSION_GUIDE_SLOT are optional individual units. Only enable serving after provider integration, external review and staging verification. No production change was run.

```sh
dc up -d --no-deps --no-build app
dc ps
curl -fsS http://127.0.0.1:8080/healthz
sudo nginx -t
curl -fsS https://shubhshare.online/healthz
curl -fsS https://shubhshare.online/robots.txt
curl -fsS https://shubhshare.online/sitemap.xml | grep -c '<loc>'
curl -fsS https://shubhshare.online/ads.txt | grep -c '^google.com,'
curl -fsS https://shubhshare.online/qr/one-time | grep -F 'Choose who can reveal'
```

Confirm the database service is healthy before using --no-deps. Compare URLs and disclosures with the release. Verify consent in a clean browser with ad endpoints intercepted, including mobile and back/forward navigation. If checks fail, restore the previous protected configuration and Compose file and run the following from that release.

```sh
sudo docker image tag shubhshare:pre-audit shubhshare:ec2
dc up -d --no-deps --no-build --force-recreate app
curl -fsS http://127.0.0.1:8080/healthz
```

No database migration is introduced. Keep existing volumes. Recheck public HTTPS and authentication boundaries after rollback.
