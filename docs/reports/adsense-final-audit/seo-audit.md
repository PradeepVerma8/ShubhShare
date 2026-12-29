# Local SEO crawl

149 Flask rules include parameterized and non-GET routes. The sitemap contained 100 locations with production origin and policy readiness mocked in a temporary local application. The default development response correctly had an empty sitemap. These configurations do not measure production SEO improvement.

The final crawl returned 111 routes including 108 HTML responses, robots.txt, sitemap.xml and ads.txt. Of these, 100 were classified as indexable. The canonical column uses the fixture origin https://example.org. Duplicate title count 0, duplicate description count 0. Exceptions for canonical, description, image alt, single H1 or unresolved links on indexable pages were none. All 32 guide pages were parsed.

The link pass followed ordinary same-origin anchors and checked local asset paths. OAuth, mutating actions and arbitrary query strings were excluded. This does not validate every fragment, schema property or social preview. The baseline includes an extra /healthz probe that returns 404 on bare Flask. The deployed PublicOrigin wrapper handles that endpoint in tests/test_aws.py. Do not expose private records to expand the sitemap.
