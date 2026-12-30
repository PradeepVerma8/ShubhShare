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

    def test_ec2_home_verification_without_serving_ads(self):
        from pathlib import Path
        from database import connect
        from quickevent_accounts import start_session

        with connect() as db:
            db.execute("INSERT INTO organizers VALUES(?,?,?,?,?)",
                       ("editorial", "guide@local.invalid", "Guide test", "", 1))

        compose = (Path(__file__).resolve().parents[1] / 'compose.ec2.yml').read_text()
        defaults = dict(re.findall(r'\$\{(ADSENSE_\w+):-([^}]*)\}', compose))
        origin = 'https://shubhshare.online'
        with patch('database.db_url', return_value=None), \
                patch.dict(os.environ, defaults, SITE_BASE_URL=origin, APP_ENV='production'), \
                patch.dict(self.site.app.config, TESTING=False):
            client = self.site.client
            for signed_in in (False, True):
                if signed_in:
                    from flask import session
                    with self.site.app.test_request_context('/', base_url=origin):
                        start_session('editorial')
                        login = dict(session)
                    with client.session_transaction(base_url=origin) as state:
                        state.update(login)
                home = client.get('/', base_url=origin)
                self.assertEqual(home.status_code, 200)
                self.assertEqual('My events' in home.text, signed_in)
                self.assertEqual(home.text.count('name="google-adsense-account"'), 1)
                self.assertIn('<meta name="google-adsense-account" content="ca-pub-1435470932355467">',
                              home.text.split('</head>')[0])
                self.assertNotIn('adsbygoogle.js', home.text)
            seller = client.get('/ads.txt', base_url=origin)
            self.assertEqual((seller.status_code, seller.mimetype), (200, 'text/plain'))
            self.assertEqual(seller.text.strip(), 'google.com, pub-1435470932355467, DIRECT, f08c47fec0942fa0')
            for path in ('/send', '/receive', '/quickevent/dashboard', '/guides/compress-pdf', '/missing'):
                html = client.get(path, base_url=origin).text
                self.assertNotIn('google-adsense-account', html)
                self.assertNotIn('adsbygoogle.js', html)
            with patch.dict(os.environ, ADSENSE_VERIFICATION_ENABLED='0'):
                self.assertNotIn('google-adsense-account', client.get('/', base_url=origin).text)

    def test_home_guide_registry(self):
        from config.guides import SEO_GUIDES
        def links():
            html = self.site.client.get('/').text
            self.assertIn('data-section="guides"', html)
            return re.findall(r'href="/guides/([^"]+)"', html.split('id="helpful-guides"')[1].split('</section>')[0])
        featured = links()
        self.assertEqual(len(featured), 6)
        self.assertEqual(len(set(featured)), 6)
        for key in featured:
            self.assertIn(key, SEO_GUIDES)
            self.assertEqual(self.site.client.get('/guides/'+key).status_code, 200)
        with patch.dict(SEO_GUIDES[featured[0]], status='draft'):
            self.assertNotIn(featured[0], links())
            self.assertEqual(self.site.client.get('/guides/'+featured[0]).status_code, 404)

    def test_distinct_converter_help(self):
        for slug, detail in [('jpg-to-pdf', 'expense report'), ('png-to-pdf', '2,400 pixels'),
                             ('image-to-pdf', 'application form'), ('pdf-to-jpg', 'catalogue'),
                             ('pdf-to-png', 'four times'), ('image-compressor', '20,480 bytes'),
                             ('image-resizer', '1200')]:
            with self.subTest(slug=slug):
                self.assertIn(detail, self.site.client.get('/'+slug).text)
