# Technical SEO audit

27 December 2026 · SHUBH SHARE

## Indexing decisions

| Environment | Finding | Result |
|---|---|---|
| Local isolated HTTPS | Homepage Lighthouse SEO was 66 before and 66 after. In both sets of five mobile and five desktop audits, `is-crawlable` reported the robots meta and the X-Robots-Tag HTTP header. | PASSED for privacy. FAILED for a 90-point local score. |
| Production-equivalent loopback | Homepage SEO was **100 → 100**. Chrome resolved the production hostname to a local ephemeral HTTPS port. The app used its production publication checks with testing and debug off, an isolated database, indexing enabled and synthetic policy readiness. | PASSED |
| Public deployment | The live sitemap contained 91 distinct HTTPS URLs on the intended host. Each responded directly with 200 and a self-canonical URL. | PASSED for sampled crawlability. UNVERIFIED for actual Google indexing. |
| Staging | Keep access control, indexing disabled and the production hostname gate. No publicly accessible staging environment was created. | SKIPPED |

The local SEO loss came from an intentional publishing rule. The environment still sends that rule on protected pages. The indexable homepage checks are recorded in the [before report](../reports/speed-20261227/before/indexable.report.html) and [after report](../reports/speed-20261227/after/indexable.report.html). These were SEO-only Lighthouse runs. They do not measure live performance or search rankings.

## Crawl and structured data

**PASSED** The [candidate inventory](../reports/speed-20261227/indexable-pages.csv) covers all 100 sitemap entries with their rendered titles, descriptions, H1s, schema types and internal link counts. Before and after, parsed XML contained 100 distinct canonical HTTPS locations, all public, all immediate 200s. Every URL had an incoming link from the set. Titles and descriptions were unique across pages. Each page supplied one title, one H1, language, mobile viewport, canonical, matching Open Graph URL and alt attributes on its images. The audit checked link labels for text, alt, title or accessible names, and checked for empty or JavaScript destinations. Local fragment targets were checked on their own pages. No unreviewed content was published.

**FIXED** The opening subsection of `/how-it-works` skipped from H1 to H3. It now uses H2 with the same typography. Rechecking all 100 pages found zero heading-level jumps. On `/converter` and `/passport`, the route's selected metadata now runs once. Breadcrumb JSON-LD uses the resolved base URL passed to the graph builder. The URLs, titles, descriptions, H1 text, internal destinations and graphs agreed with the snapshot across all 100 URLs. The private-page guard, canonical override rules and configuration store remain in place.

**PASSED** All JSON-LD blocks parsed. The set includes 100 WebSite, 99 BreadcrumbList, 53 WebApplication, 32 Article, 15 WebPage and 75 FAQPage nodes. Breadcrumbs have consecutive positions, in-scope targets and the correct last URL. Emitted FAQ questions and answers appeared in the HTML body text. Sitemap dates, when supplied, matched the page's dateModified value. There are no fabricated organization details, prices, ratings or reviews. Organization data remains conditional on the existing setting and reviewed operator details. Rich result eligibility and search-engine rendering are **UNVERIFIED**.

**PASSED** The 21 additional internal destinations outside the sitemap are working utility, workspace, private or sign-in links. The local check requested the 20 non-OAuth destinations and got 200 on all 20. OAuth initiation was **SKIPPED**. No login or user session was used against production. No private history, gallery session, admin route, callback, upload, tokenized download, QR dashboard, private QR destination, API path or arbitrary query URL is in the public candidate sitemap. Tests check application access and ownership independently of crawler directives.

## Live site and release gates

**PASSED** A read-only HTTP crawl followed the [live sitemap](https://shubhshare.online/sitemap.xml) and checked the [live robots file](https://shubhshare.online/robots.txt). All 91 pages were eligible under the tested Googlebot rules and had indexable headers and markup. Each had a title, a description, one H1, image alt coverage, language and viewport metadata. No redirect was followed. All 45 distinct local script and stylesheet references examined were allowed. The [per-URL record](../reports/speed-20261227/live-sitemap.csv) is separate from the local fixture. This checks HTTP and HTML, without rendering ads or measuring production Lighthouse scores.

**UNVERIFIED** The production-equivalent audit includes nine URLs absent from the live sitemap — `/about`, `/contact`, `/cookies`, `/copyright`, `/data-deletion`, `/disclaimer`, `/privacy-policy`, `/report-abuse` and `/terms`. Real publication approval and administrator choices were not inspected. The fixture treated policy review as complete. Do not change that flag just to reach 100 URLs.

For production, verify that `PUBLIC_BASE_URL` or its `SITE_BASE_URL` fallback resolves to `https://shubhshare.online`, that HTTPS and Host reach Flask correctly, `APP_ENV=production`, testing and debug are off, and `SEO_INDEXING_ENABLED=1` is intentional. Review the policy gate and owner overrides first. Keep clean public canonicals for supported presets and private/noindex handling for sensitive queries. Validate headers and server-rendered metadata on public and protected samples after an authorized release. Submit the live sitemap through the owner's Search Console and use URL inspection to verify selected canonicals and indexing. No external submission was performed.

## Additional audit results

**EXTERNAL LIMITATION** The baseline image-converter audit also reported a robots.txt fetch timeout. The file parsed in the separate crawler tests. The other protected tool pages generally scored 63 with the same intentional crawlability restriction. The final image-converter check no longer reported that timeout. The local scores do not establish any failure in the live robots file. The first-party [audit ledger](../reports/speed-20261227/lighthouse-diagnostics.csv) records the failures and the [route metrics](../reports/speed-20261227/lighthouse-metrics.csv) identify the failed SEO audit IDs per run.
