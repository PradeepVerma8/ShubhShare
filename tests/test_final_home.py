"""Use a synthetic storage root, even when testing production host names."""
import json
import os
import re
import unittest
import xml.etree.ElementTree as ET
from unittest.mock import patch
from urllib.parse import urlsplit

import test_publishing
from config import publishing


class FinalHome(unittest.TestCase):
    def setUp(self):
        self.site = test_publishing.PublicSite()
        self.addCleanup(self.site.doCleanups)
        self.site.setUp()

    def test_guest_instructions(self):
        policy = self.site.client.get('/privacy-policy').text
        self.assertIn("link-only", policy.lower())
        self.assertIn("PIN-protected", policy)
        self.assertNotIn("Guests need an invitation and the event PIN.", policy)
        self.assertIn("guest unlocks", self.site.client.get('/cookies').text)

    def test_public_origin(self):
        origin = 'https://shubhshare.online'
        with patch.dict(os.environ, SITE_BASE_URL=origin, SEO_INDEXING_ENABLED="1", APP_ENV="production"), \
                patch.dict(self.site.app.config, TESTING=False), \
                patch.object(publishing, "notice", return_value=dict(publishing.notice(), ready=True)):
            def get(path):
                return self.site.client.get(path, base_url=origin)
            self.assertIn(origin+'/sitemap.xml', get('/robots.txt').text)
            urls = [n.text for n in ET.fromstring(get('/sitemap.xml').data).findall('.//{*}loc')]
            self.assertIn(origin+'/', urls)
            self.assertIn(origin+'/image-converter', urls)
            self.assertIn(origin+'/guides/compress-image-to-target-size', urls)
            self.assertEqual(len(urls), len(set(urls)))
            print('Production origin URLs', len(urls))
            for url in urls:
                with self.subTest(url=url):
                    self.assertTrue(url.startswith(origin+'/'))
                    path = urlsplit(url).path
                    self.assertFalse(path.startswith(('/api/', '/quickevent/event/', '/download/', '/admin/')))
                    response = get(path)
                    self.assertEqual(response.status_code, 200)
                    self.assertNotIn('noindex', response.headers.get('X-Robots-Tag',''))
                    html = response.text
                    self.assertEqual(re.findall(r'<link rel="canonical" href="([^"]+)"', html), [url])
                    self.assertRegex(html, r'<title>[^<]+</title>')
                    self.assertRegex(html, r'<meta name="description" content="[^"]+"')
                    self.assertNotIn('adsbygoogle.js', html)
                    for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
                        json.loads(block)
        with patch.dict(os.environ, SEO_INDEXING_ENABLED="0"):
            self.assertNotIn('<loc>', self.site.client.get('/sitemap.xml').text)
            self.assertIn('noindex', self.site.client.get('/').headers['X-Robots-Tag'])
