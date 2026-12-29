# SHUBH SHARE project structure

The deployable Flask source lives at the repository root. Preserve filenames used by the Docker copy lists, release builder, WSGI imports, CLI scripts and tests. The nested ShubhShare tree is outside the tracked Flask source. Do not edit that copy to update the running application.

| Location | Responsibility and dependencies |
|---|---|
| app.py, wsgi.py | Flask assembly, public route registration, template context, response policy and production validation |
| ec2_server.py, aws_server.py, aws_store.py | Deployment-specific factories, persistence and maintenance jobs |
| database.py, postgres.sql, security.py | Database adapters, production SQL, request protections |
| transfer.py, transfer_store.py, transfer_live.py, multiscan.py | Transfer routes, persistence, live and multi-device workflows |
| quickevent*.py, google_drive.py | Event ownership, albums, sessions, Google authorization, Drive operations and recovery |
| qr_api.py, qr_store.py, qr_validation.py, support.py | QR endpoints, persistence, validators and support forms |
| config/ | Tool and guide catalogs, publishing, transfer settings, SEO configuration, sitemap and admin services |
| templates/ | Route templates, transfer screens and shared Jinja components. components/ui.html owns shared SVG macros |
| static/js/, static/css/ | First-party scripts and styles. js/transfer/ contains transfer modules |
| static/vendor/, static/images/, static/quickevent/ | Vendor runtimes, brand media, fonts and license notices |
| static/sw.js, static/manifest.webmanifest | Offline allowlist and app installation |
| scripts/ | Build, release, maintenance, audit and migration commands |
| tests/ | Python unittest suites, isolated loopback HTTPS server, Chrome and Node tests |
| amplify/, quickevent-android/ | Separate hosting code and Android pairing prototype |
| docs/ | Operational instructions, benchmarks and test reports |

## Shared code

- The converter, passport, scanner and QR templates include components/workspace_head.html. It loads the common SEO head, early theme script and base stylesheet. Page-specific styles remain in each template in their original order.
- The guide and directory sections of seo_landing.html share one category icon and tone map. Keep UI macro calls and translated label spans intact.
- Tool scripts keep their helpers in their existing scope. This avoids new network requests, namespace changes and script ordering dependencies.
- The homepage uses components/home_assets.html and two content-hashed assets. Edit the source lists in scripts/build_home.cjs only when changing bundle membership. Run node scripts/build_home.cjs after changing any input and verify with node scripts/build_home.cjs --check. Include the generated files in the same release.
- The page registry is built from configuration. Sitemap and admin code can share a single registry within an operation. Keep publication settings, request state and user content out of process-wide caches.

## Operational boundaries

Keep credentials, uploads, private galleries, database files, local caches, test downloads and backups outside static and release artifacts. Keep migration history and maintenance commands. Runtime storage paths depend on deployment configuration. Use isolated fixtures for testing. Do not publish the local workspace wholesale.

## Final verification tooling

- scripts/run_node_suites.py discovers tests/*.cjs, runs each in a new process and writes a separate directory for every round and suite. results.jsonl records every exit status and duration. Screenshots, downloads and logs use distinct locations under the system temporary directory. It never retries a failed suite.
- scripts/check_postgres.py accepts a PostgreSQL binary directory. It creates a disposable SCRAM-authenticated cluster bound to 127.0.0.1 on a free port. The support and transfer tests use the postgres database with isolated schemas. Drive recovery and Drive storage tests get separate empty databases. Production connection variables are removed for this subprocess. The helper checks remaining connections and stops the cluster.
- app.py owns the single-entry per-worker cache of public tool cards. Its inputs are the Jinja templates components/home_tools.html and components/ui.html plus the startup tool catalog. Restart workers to pick up catalog changes. Keep account, language preferences, CSRF, analytics and request-specific data outside the cached fragment. The complete homepage is still rendered per request.
- tests/test_home_assets.py verifies reuse and response privacy. tests/local_tools.cjs covers disposal of PDF workers on the page-count rejection path. tests/transfer_browser.cjs listens for Chrome page-load events and loader IDs with the original deadline.

No public assets, Android code, route modules or deployment files moved. The inventory checked first-party code, template references, public assets and release entry points. No identical files or empty directories were found within the scanned templates, static, config, scripts and tests trees, excluding Python caches. Dynamic and vendor resources were retained. The largest application scripts remain the passport, QR and converter tools. Keeping page-specific helpers within those scripts avoids extra network requests. Generated homepage files remain next to their source directories for compatibility with the existing builder, relative URLs and release copy lists.
