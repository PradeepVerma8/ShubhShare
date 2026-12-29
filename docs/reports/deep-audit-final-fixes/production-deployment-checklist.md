# Deployment checklist

1. Resolve outstanding failures and review the task manifest against the pre-existing dirty workspace. Keep unrelated local changes separate.
2. Run node scripts/build_home.cjs --check, Python discovery, local browser checks and the isolated Compose smoke test on the release candidate.
3. Back up the current EC2 image digest, configuration and database with the operator's approved process. Keep existing persistent volumes and secrets. Review Dockerfile.ec2 and compose.ec2.yml. No schema migration is required by these edits.
4. After explicit deployment approval, deploy the reviewed image via the existing EC2 workflow. Verify /healthz, the asset manifest, login redirects, protected routes, both guide and tool URLs, production canonicals, robots, sitemap, consent and disabled advertising. Do not enable indexing on test hosts.
