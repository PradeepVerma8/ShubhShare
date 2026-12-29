# Isolated publication audit

The local fixture should remain noindex. An empty preview sitemap is consistent with the publication gates. The benchmark URL uses loopback, so Lighthouse SEO 66 is expected. Production Lighthouse SEO and Search Console status are unverified.

In tests/test_final_home.py the Flask client requests the actual production hostname using a patched environment with production mode and notice readiness. Requests are handled entirely in process against the fixture. No remote deployment or indexing request occurs. See seo-test.log for the 100 unique URLs, including the homepage, Image Converter and guide coverage. Checked status, domain, canonical, title, description, inline JSON-LD parsing, excluded paths and absence of an ad loader. Disabled indexing separately produced no sitemap entries and a noindex header.

The existing test_publishing, test_readiness and test_seo_manager suites cover link resolution, aliases, metadata, publication settings, private robots rules and ownership options. Keep the review gate and verification settings. Mocked readiness does not establish that production notices have been reviewed.
