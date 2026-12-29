# Optimization record

27 December 2026 | SHUBH SHARE | [Local evidence](../reports/deep-20261227-1647/)

| Stage | Evidence and intervention | Mobile | Desktop | Disposition |
|---|---|---|---|---|
| Historical | Five cold audits per profile from speed-20261227/after | 61 | 63 | Preserved |
| Fresh baseline | One fresh cold audit per device. Mobile TTFB reached 1,641 ms | 35 | 62 | Kept in ledger |
| Minimal control | Same browser and fixture with a heading | 96 | 100 | Diagnostic only |
| Public menu cache | app.py, templates/components/ui.html and templates/components/site_nav.html reuse static links by template identity and visible registry keys | 60 | 62 | Retained for CPU savings. No established score improvement |
| Follow-up | Trace review and repeated browser comparisons | - | - | No further code changes justified |

The earlier profile showed repeated Jinja work. Flask now caches two sets of public registry links using the existing shared icon macro. The transfer subset remains separate. Active-page state, guest URL generation, privacy options, cookies, metadata, sessions and HTTP caching stay request-specific. The first draft omitted 35 whitespace bytes. The final markup restored those bytes before browser verification. No asset rebuild was required.

Seven batches of 40 compressed HTTPS test-client GETs gave median process CPU 500.00 to 453.12 ms, a 9.4% reduction. Profiled call counts dropped from 622,521 to 467,001. Peak working sets were 65.50 and 65.08 MiB. The decompressed homepage had identical SHA-256 and 136,828 bytes. See [before](../reports/deep-20261227-1647/base-cpu.txt) and [after](../reports/deep-20261227-1647/final-cpu.txt). Profiling elapsed time includes system waits. The gzip sweep in before-cpu.txt found level 4 saved about 0.47 ms but added 595 bytes versus level 5. Compression stayed unchanged. SEO configuration already uses request-local reuse. Cross-request caching of live metadata or private responses was excluded.

## Rollback

From the repository root, first run `git apply --check reports/deep-20261227-1647/rollback.patch`. If it succeeds, run `git apply reports/deep-20261227-1647/rollback.patch`. This reverse patch is already oriented for rollback. It restores only the three source changes. If a later edit causes a conflict, inspect the patch against the original files in snapshot.zip before applying. The patch passed a working-tree check and byte-for-byte restoration in a scratch repository. Keep the snapshot local. It includes pre-existing uncommitted project files and excludes environment files. No deployment, Git push or staging was performed.
