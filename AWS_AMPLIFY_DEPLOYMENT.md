# Shubh Share on AWS

This is a deployment plan and a set of local build inputs. No AWS account, database, live domain or Google grant was used for the checks. Obtain explicit owner approval before any push, paid provisioning, migration or deployment. Treat even the first connection of Amplify to GitHub as a possible live deployment.

The [route, module and template inventory](docs/reports/AWS_AUDIT.md) records the audited application surface.

## 1. Architecture and compatibility

Use the repository root. The earlier ShubhShare/ export is a separate local copy excluded from this rollout. The existing Gen 2 entry point defines one custom CDK stack. The generated email auth and guest-writable Todo examples remain unreferenced. Check existing CloudFormation stacks before applying this change. If either sample was previously deployed, removing it could destroy data. Stop for a separate retention and migration review.

```text
GitHub main -> GitHub Actions / OIDC -> ECR image tagged by Git SHA
           -> Amplify Hosting build -> resolve that SHA to its immutable digest
                                     -> ampx pipeline-deploy -> CDK -> ECS
                                     -> dist/static -> separate asset host
app DNS -> ACM HTTPS ALB -> Waitress / Flask / Jinja on ECS Fargate
                        -> private RDS PostgreSQL, private S3, Google Drive
Secrets Manager -> ECS execution role -> task environment
```

Flask remains the only public application origin. A regional HTTPS Application Load Balancer routes every path on SS_HOST to port 8080. Only 443 is open on the ALB. Other Host values receive 404. Use an HTTPS link everywhere. There is no HTTP listener. The task has a public IP for outbound access, with inbound access limited to the ALB group. Keep that group exclusive to the ALB. Waitress trusts one immediate proxy and its rightmost forwarded client address and scheme. The app validates Host and origins, retains Secure, HttpOnly and Lax cookies, checks form tokens, OAuth state, PKCE, invitation and receipt permissions, and does not add wildcard CORS. Health probes use /healthz without session or DB access. They indicate process readiness only.

The registered Flask map contains 127 rules in the local profile, with GET, HEAD, OPTIONS, POST and PUT. Keep the application hostname off Amplify Hosting. Amplify publishes a copy of public assets only at /static/* on its own hostname. An empty root there can return 404. The canonical app also serves its own matching assets for Jinja, service workers, offline tools, CSP and same-origin fetches. No Jinja source, generated client settings or secrets are published. No Amplify reverse proxy is in the cookie, auth or upload path. AWS documents [rewrites](https://docs.aws.amazon.com/amplify/latest/userguide/redirect-rewrite-examples.html) but the local checks cannot certify end-to-end POST, PUT, cookies, redirects, byte ranges or response headers through that service.

### Audit findings

| Code or path | Constraint and treatment |
| --- | --- |
| app.py, wsgi.py, security.py, config/, templates/, static/ | Factory validates permanent origins, callback, external storage paths, debug, TLS and PostgreSQL. Import initializes schema and registers routes. aws_server.py adds startup checks and calls the same factory. A single six-thread process retains the existing in-process rate windows. Deploy overlap can split counters. |
| quickevent.py, quickevent_workspace.py | 5 GiB video ceiling, raw streams, resumable requests, 10 MiB covers, upstream 64 KiB streaming, background thumbnail thread and stale upload cleanup. Waitress buffers incoming bodies, including to temporary disk. Use resumable uploads. Several concurrent large requests can exhaust 40 GiB, and long responses occupy threads. |
| quickevent_accounts.py, google_drive.py, config/quickevent_urls.py | Database sessions and OAuth attempts, encrypted tokens, organizer-specific Drive grants, Drive API and token refresh need reliable outbound HTTPS. Existing data needs original keys. |
| transfer.py, transfer_store.py | Legacy default batch 10 MiB plus framing, configurable 1–32 MiB. V2 accepts independently encrypted parts up to 4 MiB of plaintext each. An advisory lock coordinates publication, revocation, confirmation and cleanup. S3 latency inside that lock limits throughput. |
| support.py | Encrypted tickets, throttles, restrictions, reviews and 90-day redaction now have an optional PostgreSQL path. Existing support.sqlite3 remains local. Optional SMTP needs verified credentials. |
| database.py, postgres.sql | QuickEvent supports SQLite locally and psycopg with verify-full in production. Removed duplicate pin_attempts creation. Schema revisions 1 and 2, additive event columns, session initialization, admin seed and ownership triggers need review before first startup. |
| scripts/, tests/, local/, uploads/, quickevent-storage/ | Desktop launchers, import utilities, previews, local logs, databases and user files stay outside the image. Existing test fixtures use loopback, temporary storage, synthetic data and mocked Google calls. Android stays separate. |

[Lambda limits](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html) include a 6 MB synchronous request, a 15 minute duration, and a 200 MB streamed response ceiling. Binary event encoding increases request size. [HTTP API limits](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-quotas.html) include 10 MB payloads and 30 seconds integration time. Local SQLite, post-response daemon work, a global publication lock, slow uploads and private media streams cannot safely use that path unchanged. No API Gateway, Lambda adapter or second session origin is deployed. A test rejects standard Lambda startup. Splitting out endpoints would require new routing and security verification.

## 2. Services and prerequisites

Use one account and region for Amplify Gen 2, ECR, ECS, ALB, ACM, S3, Secrets Manager, CloudWatch Logs and RDS. Use a VPC with DNS enabled, an internet gateway, two public subnets in distinct AZs with internet routes, plus private DB subnets. Check ALB IP capacity. Use an existing private PostgreSQL endpoint or obtain separate approval to create one. Use an existing regional ACM certificate covering the chosen hostname. Validate it using your DNS provider. Route 53 is optional.

The CDK stack creates a cluster, one Linux x86-64 Fargate service, task roles, security groups and rules, HTTPS listener and target group, encrypted S3 bucket and log group. It adds a TCP 5432 inbound rule to the supplied DB group from the task group. It imports the VPC, certificate, database group, repository and secret. It does not provision a DB, publish DNS, change Google settings or migrate local data.

## 3. Configuration

Use a dedicated Secrets Manager JSON secret in the same region, with a complete ARN. Set these seven fields as strings in the AWS console. Keep them out of the repository, Amplify environment and GitHub variables.

| Field | Required value |
| --- | --- |
| DATABASE_URL | postgresql://APP_USER:URL_ENCODED_PASSWORD@RDS_HOST:5432/APP_DB?sslmode=verify-full |
| FLASK_SECRET_KEY | Independent random session signing key, at least 32 characters |
| SUPPORT_SECRET_KEY | Independent random ticket key, at least 32 characters |
| QUICKEVENT_TOKEN_ENCRYPTION_KEY | Persistent Fernet key, URL-safe base64 of 32 random bytes |
| QUICKEVENT_ADMIN_PASSWORD | Strong initial admin password of at least 16 characters. Existing account hashes do not rotate on restart. |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | Google web client credentials |

Use independent high-entropy keys for a fresh installation. A migration needs a separate plan for old key material, including any legacy fallback keys. Use the default Secrets Manager encryption key or explicitly grant scoped decryption on a customer-managed key. ECS reads the secret at startup using [JSON field injection](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-secrets-manager.html). Rotate with a coordinated replacement rollout and data re-encryption where needed. Never print the environment. For optional email add SMTP_USERNAME and SMTP_PASSWORD to the secret and set MAIL_ENABLED=1, SMTP_HOST and SMTP_PORT (465 or 587) in Amplify.

Set these non-secret Amplify build variables for main only.

| Variable | Example |
| --- | --- |
| SS_HOST | share.example.org |
| SS_VPC | vpc-0123456789abcdef0 |
| SS_AZS | us-east-1a,us-east-1b |
| SS_SUBNETS | subnet-0123456789abcdef0,subnet-0123456789abcdef1 (match AZ order, no spaces) |
| SS_DB_SG | sg-0123456789abcdef0 |
| SS_CERT_ARN | Full regional ACM certificate ARN |
| SS_SECRET_ARN | Complete secret ARN including the six-character suffix |
| SS_ECR_REPO | shubhshare |

AWS_BRANCH, AWS_APP_ID and AWS_COMMIT_ID are provided by Amplify. SS_IMAGE_DIGEST is resolved by the build. GitHub environment variables are AWS_REGION, SS_ECR_REPO and SS_BUILD_ROLE, the OIDC role ARN. Use a private immutable-tag ECR repository with scanning enabled. Keep rollback digests.

CDK sets APP_ENV=production, SHUBH_HTTPS_ONLY=1, FLASK_DEBUG=0, QUICKSHARE_TUNNEL_HOST empty, SITE_BASE_URL, PUBLIC_BASE_URL, QUICKSHARE_PUBLIC_URL and QUICKEVENT_PUBLIC_URL to the same https origin, GOOGLE_PUBLIC_REDIRECT_URI to the exact callback, QUICKEVENT_STORAGE_PROVIDER=google_drive, QUICKEVENT_STORAGE_MODE=cloud_only, SHUBH_SUPPORT_BACKEND=postgres, SHUBH_TRANSFER_BACKEND=postgres, SHUBH_TRANSFER_BUCKET from the stack, PGSSLROOTCERT=/etc/rds.pem, QUICKEVENT_STORAGE_DIR=/tmp/events and SHUBH_TRANSFER_DIR=/tmp/uploads. These paths are scratch space. The image disables dotenv loading. Leave OAUTHLIB_INSECURE_TRANSPORT unset.

See .env.example and the explicit allowlist in amplify/service.ts for transfer settings, operator email, verified policy facts, guide dates, social links, indexing, analytics, consent and ads. Keep publishing and email off until reviewed. Do not set development aliases such as QUICKSHARE_SECRET_KEY, QUICKSHARE_ADMIN_PASSWORD, GOOGLE_TOKEN_ENCRYPTION_KEY, GOOGLE_REDIRECT_URI, RENDER_EXTERNAL_URL or PYTHONANYWHERE_PUBLISHING in AWS.

## 4. Windows PowerShell checks

Use a clean checkout, Python 3.13, Node 22 LTS or compatible newer Node, npm, Chrome and Docker Desktop in Linux container mode. A separate test environment protects the existing virtual environment. Run from the repository root.

```powershell
Set-Location 'C:\Users\Pardeep\Desktop\Quick Share'
python -m venv local\aws-venv
$py = (Resolve-Path local\aws-venv\Scripts\python.exe).Path
& $py -m pip install -r requirements-aws.txt
& $py -m pip check
$env:PYTHON_DOTENV_DISABLED = '1'
$env:TEST_PYTHON = $py
$env:SHUBH_TRANSFER_DIR = "$PWD\local\test-uploads"
$env:QUICKEVENT_STORAGE_DIR = "$PWD\local\test-events"
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
& $py -B -m unittest discover -s tests
node tests/icons.cjs
node tests/paired_transfer.cjs
node tests/qr_readiness.cjs
npm.cmd ci --include=dev
npx.cmd --no-install tsc --noEmit -p amplify
npx.cmd --no-install tsx tests/aws-stack.ts
docker build --platform linux/amd64 -t shubhshare:check .
docker run --rm --mount "type=bind,source=$PWD\tests,target=/srv/share/tests,readonly" --mount "type=bind,source=$PWD\scripts,target=/srv/share/scripts,readonly" -e SHUBH_TRANSFER_DIR=/tmp/uploads -e QUICKEVENT_STORAGE_DIR=/tmp/events shubhshare:check python -m unittest discover -s tests
```

The optional database test requires an isolated disposable loopback PostgreSQL instance, an empty postgres database and permission to create and remove a random test schema. Set SS_LOCAL_PG_PORT to its port and PGPASSWORD securely for the test process. It ignores DATABASE_URL and uses 127.0.0.1. Never use a proxy to a shared database for this check. Without the port, it skips. Local development remains available through the existing launchers in a fresh terminal.

## 5. GitHub setup after approval

Create an empty private repository. Use a branch protection rule, review workflow changes, disable untrusted fork deployment and restrict the aws-production environment to protected main. Configure GitHub Actions variables and the AWS role before enabling builds. The checkout audited here had no tracked files or configured remote. Verify branch history if this changes. Use an explicit file list to avoid uploading the local export, storage, reports or unrelated projects.

```powershell
git status --short
git remote -v
git branch -m main
git add -- .github/workflows/image.yml .dockerignore .gitignore .env.example AGENTS.md AWS_AMPLIFY_DEPLOYMENT.md docs/reports/AWS_AUDIT.md Dockerfile amplify.yml amplify package.json package-lock.json requirements.txt requirements-production.txt requirements-aws.txt postgres.sql app.py database.py wsgi.py google_drive.py quickevent.py quickevent_accounts.py quickevent_workspace.py security.py support.py transfer.py transfer_store.py aws_server.py aws_store.py config static templates tests scripts
git diff --cached --check
git diff --cached --name-only
git check-ignore .env uploads/ quickevent-storage/ .venv/ node_modules/ local/ ShubhShare/
```

Review staged content locally and run your secret scanner. Stop for any unexpected output or private file. With approval, replace OWNER and REPO with the actual private GitHub names. If origin already exists, verify it and omit remote add. If the repository already has a different main branch, stop and merge through review instead of renaming over it.

```powershell
git commit -m "Prepare Shubh Share for Amplify Gen 2 and ECS Fargate"
git remote add origin https://github.com/OWNER/REPO.git
git push -u origin main
```

## 6. Amplify Console and deployment

1. After approval set up infrastructure prerequisites, cost alerts, database, IAM and the GitHub environment. Use a fresh staging account or isolated staging stack first.
2. Push the approved main commit. Confirm the Publish Flask image workflow built linux/amd64, ran the image tests and pushed a matching immutable Git SHA tag to ECR.
3. In Amplify Console choose Create new app, GitHub, authorize the repository, select main, use the repository root, and enable full-stack Gen 2 builds. Select the dedicated build service role. Use the committed amplify.yml, Node 22 or newer, npm and AWS CLI. Set the eight build variables before starting. Disable PR previews and automatic branch creation for this stack.
4. Enable automatic builds on main. Review and approve Save and deploy only after schema approval. npm uses the existing lockfile with missing nested packages restored. The build checks TypeScript and synthesizes a fixture. It waits up to roughly 15 minutes for the same SHA in ECR, then passes its digest to ampx pipeline-deploy. A missing image stops deployment. Wait for CloudFormation and ECS health. The public artifact is only dist/static. For later pushes both builds start in parallel. Rebuild the same revision if the image job ran late.
5. Get AliasTarget from the ShubhShare nested stack outputs. Point SS_HOST at this ALB using an alias A record or a subdomain CNAME. Keep the ACM validation records. Leave the Amplify hostname separate. Do not use /index.html SPA fallbacks or cache dynamic pages at a CDN.
6. Verify the release before allowing real traffic. Promote only after separate production approval. New Amplify branches create new infrastructure, so avoid sharing a staging DB, bucket, secrets or hostname with production.

## 7. IAM boundaries

Use temporary credentials. The GitHub role trusts token.actions.githubusercontent.com with aud sts.amazonaws.com and sub repo:OWNER/REPO:environment:aws-production. Configure the GitHub environment to permit only main. Grant ecr:GetAuthorizationToken on * and ecr:BatchCheckLayerAvailability, ecr:InitiateLayerUpload, ecr:UploadLayerPart, ecr:CompleteLayerUpload, ecr:PutImage and ecr:DescribeImages on the single repository. No secret, S3 or deployment rights are needed by GitHub.

Use a dedicated [Amplify Gen 2 deployment role](https://docs.amplify.aws/react/deploy-and-host/fullstack-branching/custom-pipelines/) and CDK bootstrap roles scoped to this account, region and app. Allow ecr:DescribeImages on the image repository. Permit stack deployment, asset publishing, stack output lookup and assuming the required CDK roles. Scope CloudFormation execution to the ECS, EC2 security group, ELBv2, logs, IAM task roles, S3 and bucket policy operations above. Limit iam:PassRole to ECS task roles and ECS service principals. Account administrators may need to bootstrap CDK and service-linked roles first. Review the generated template and role boundaries before deployment. Never give the build role runtime secret values.

The ECS execution role pulls ECR layers, writes one log group and retrieves the specified secret. The application task role only lists the sealed/ prefix and reads, writes or deletes objects there. No AWS access keys belong in the task. ALB access logs are off. Keep request bodies, paths, cookies, OAuth query strings and authorization headers out of application and proxy logging. Restrict CloudWatch access and alert on task replacement, target 5xx, storage cleanup warnings, DB capacity and unusual transfer costs.

## 8. Database and storage approval gate

Do not start the service against an existing DB without a snapshot, tested restore, DDL review and explicit authorization. The factory runs migrations on import. Use an encrypted, backup-enabled private PostgreSQL database, require TLS, verify the RDS hostname using the AWS CA bundle, and use a dedicated schema owner without superuser, replication or other databases' rights. The role must be able to create and alter its tables, indexes, trigger functions and sequences in its private schema. Restrict search_path and public schema creation. Do not apply postgres.sql manually ahead of schema_revisions. Verify revision 1 and 2 rows after startup. Use separate storage and an isolated DB for rehearsal.

QuickEvent, support and transfer metadata share a dedicated application database with separate tables and transaction locks. The app opens and closes psycopg connections per context. Six worker threads, a janitor, nested checks, thumbnails and brief two-task deployments need headroom. Monitor pg_stat_activity, set a tested role connection limit and avoid autoscaling until load-tested. No Lambda fan-out. The one-task profile has no warm standby. Rate limits in memory reset on replacement.

Only encrypted transfer bytes go to S3. Each authenticated request sends one bounded part or a limited legacy batch. The backend stores a random immutable key, length and ordinal, then checks authorization again before each read. Existing receipt, cancellation and restriction checks require server mediation. This build issues no public or presigned URLs. A direct browser multipart path for future larger individual requests would need a separate commit, validation and revocation protocol. QuickEvent media stays in the organizer's Drive. Task-local files are disposable. Do not put SQLite on a shared network mount.

The container sweeps transfers and committed S3 deletes approximately every ten seconds, stale event sessions every minute and abandoned PUTs older than an hour during hourly scans. Access expires independently of physical deletion. Failed deletes are retried. Monitor the ss1_garbage backlog and restrict this bucket to one installation. Avoid blanket expiration of live parts. During an outage cleanup waits for the worker to recover. No SQLite import, Drive migration or existing upload copy is performed. scripts/check_quickevent.py uses SQLite PRAGMA checks. Keep that script on local fixtures and use PostgreSQL-native validation in staging. Plan a separate reconciled migration including restrictions, ticket history, grants, keys and active rooms, or drain active rooms before cutover. Never replace live data with an old snapshot as a routine rollback.

## 9. Google configuration

In Google Cloud choose the approved project, enable Google Drive API, configure the consent audience, app domain, privacy and support links, and staging test users. In Google Auth Platform create or edit a Web application OAuth client. For SS_HOST=share.example.org set the authorized redirect URI to exactly https://share.example.org/quickevent/google/callback without a trailing slash. Use https://share.example.org as the JavaScript origin only if needed. Keep local callbacks on a separate development client. Request the existing https://www.googleapis.com/auth/drive.file scope. Complete required consent verification. Store the client fields in Secrets Manager and roll out refreshed tasks. Test start, consent, state rejection, session renewal, private upload, disconnect and revocation with a synthetic organizer. The current start path is /quickevent/google/connect.

## 10. Release verification

```powershell
$origin = 'https://share.example.org'
curl.exe -fsS "$origin/healthz"
curl.exe -sSI "$origin/"
curl.exe -sSI "$origin/static/images/favicon.svg"
curl.exe -fsS "$origin/robots.txt"
[xml](Invoke-WebRequest -UseBasicParsing "$origin/sitemap.xml").Content
curl.exe -sS -o NUL -w "%{http_code}" "$origin/quickevent/session"
```

Expect 200 for health, home and favicon, 401 for a signed-out session. Verify indexing follows policy flags. Check desktop, tablet and phone, both themes, icon names, CSRF rejection, cookies, QR downloads, SEO, Drive callbacks and logout. Exercise two-device pairing, multi-part uploads, unauthorized downloads, receipts, expiry, background cleanup and task replacement. Verify range requests, upload PUT, large videos, concurrent slow clients, browser redirects and revoked invitations on staging. Confirm private S3 access is denied anonymously, secrets never appear in output and a task replacement preserves authorized access. Check the Amplify asset URL separately. Local tests alone cannot certify these AWS behaviors.

## 11. Troubleshooting

- Missing SHA or image pull failure. Verify the region, ECR name, immutable tag, GitHub environment, OIDC trust, execution role and outbound connectivity.
- Unhealthy target. Check the port 8080 SG rule, /healthz probe, task stop reason, required JSON fields, secret ARN, RDS certificate chain, hostname and DDL permissions. Startup errors deliberately log only the error class.
- 400, redirect loop or callback mismatch. Verify DNS, ACM SAN, exact hostname and scheme. Keep only the ALB hop, with [default append behavior for forwarded client addresses](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/x-forwarded-headers.html).
- Upload stalls or 413. Check the per-route cap, ALB idle timeout, task temporary disk, Waitress body buffering, Drive quotas, S3 latency and lock contention. No automatic limit increases.
- Browser assets missing. Check the exact image digest, /static path, CSP and service worker version. Keep form pages on the canonical origin.

## 12. Rollback

Pause auto-builds and drain writes if schema or state is at risk. Use the ECS deployment circuit breaker on health failure. For an approved manual rollback revert the faulty commit on main, review the diff and push through the same pipeline, or redeploy a known-good retained image with compatible schema and secret versions. Verify the new digest, health, synthetic login and transfer, then resume. Code rollback cannot reverse DDL or restore deleted files. A database recovery requires separate approval, point-in-time restore to a separate host, reconciliation and a controlled endpoint switch.

## 13. Cost and cleanup

Illustrative US East (N. Virginia) 730-hour month before tax, usage tiers, discounts or credits. Check the [AWS calculator](https://calculator.aws/) in the actual region. No permanent free allocation is assumed.

| Resource | What to budget |
| --- | --- |
| [Fargate](https://aws.amazon.com/fargate/pricing/) | One task with 0.5 vCPU, 2 GiB and 20 GiB additional scratch space is about $23/month. Deployment overlap adds usage. |
| [ALB](https://aws.amazon.com/elasticloadbalancing/pricing/) | Roughly $16.43/month at $0.0225/hour plus LCUs, especially processed bytes. |
| [Public IPv4](https://aws.amazon.com/vpc/pricing/) | Two ALB IPs and one task IP at $0.005/hour each are about $10.95/month. This plan assumes existing public routes and no NAT gateway. |
| [RDS PostgreSQL](https://aws.amazon.com/rds/postgresql/pricing/) | Add instance hours, storage, IOPS, backups and any standby. Class, region and HA choice are pending. |
| [S3](https://aws.amazon.com/s3/pricing/) | Stored GB-months, PUT, GET, LIST, cross-region and internet data charges as applicable. |
| [Amplify Hosting](https://aws.amazon.com/amplify/pricing/) and GitHub Actions | Build minutes including ECR wait, hosting storage, delivery, runner minutes and retained artifacts. |
| [ECR](https://aws.amazon.com/ecr/pricing/) | Image storage, scanning options and eligible transfer fees. |
| [Secrets Manager](https://aws.amazon.com/secrets-manager/pricing/) and KMS | Secret-months, API reads, optional customer-managed keys. |
| [CloudWatch](https://aws.amazon.com/cloudwatch/pricing/) | Log ingestion and 14-day storage, queries, metrics and alarms. |
| DNS, TLS, outbound network | Domain registration, hosted zones, DNS queries, certificate type, Internet downloads, inter-AZ traffic and Google quotas. |

The first three rows total about $50/month before database and variable charges. Set budget alerts before provisioning. For removal disable GitHub and Amplify builds, point DNS away, drain transfers, back up approved state, then remove the branch backend and app with approval. Check ECS tasks, load balancer, network rules and IPs were removed. The bucket and logs are retained. Independently inventory retained images, snapshots, DB, secrets, keys, DNS, certificates, GitHub trust and roles. Delete only with explicit retention and owner approval. Check billing again after charges settle.
