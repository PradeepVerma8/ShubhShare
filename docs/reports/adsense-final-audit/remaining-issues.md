# Release blockers and limitations

1. Production drift is unresolved. Earlier reported live behavior differed from the local starting state. Verify the deployed revision, origin, policy values, caches, seller record and HTML at the actual domain. Keep serving disabled. No certified CMP bridge, owner credentials or reviewed business facts were invented.
2. Performance was below the requested target in local runs. Recheck a representative build and inspect long tasks on a dedicated device before release.

## Coverage gaps

- Docker CLI was present but the Docker Desktop Linux engine pipe was unavailable. A clean EC2 build, actual PostgreSQL and Nginx checks are pending. The health assertion used the production middleware with a synthetic app. Three Python skips are excluded from pass counts.
- Google OAuth, Drive grants and mail delivery used local mocks or remained disabled. Confirm real account lifecycle, provider-side deletion, legal notices and support routing with the operator.
- The screen matrix used Chrome emulation. It measures overflow and console errors, without certifying every touch target, clipping case, translated paragraph or modal. Real cameras, physical printers, government photo acceptance and mobile Safari remain unverified.
- Network auditing used resource timing, DOM checks and an intercepted loader. It cannot prove absence of every possible outbound packet or undo prior requests. Confirm cross-tab withdrawal with the actual CMP, page restoration and any CDN or proxy injection.
- All guides received structural and topic checks. Complete editorial, legal and accessibility sign-off remain outstanding. The test fixture did not submit customer information or send external messages.
