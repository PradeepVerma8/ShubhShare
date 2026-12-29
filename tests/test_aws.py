"""No live AWS calls. The PostgreSQL integration check needs an isolated local cluster."""
import io
import os
import secrets
import unittest
from unittest.mock import patch, Mock

from werkzeug.test import Client
from werkzeug.wrappers import Response
import aws_server
import aws_store
import test_transfer
import test_publishing


class Deployment(unittest.TestCase):
    def test_reject_lambda(self):
        with patch.dict(os.environ, AWS_LAMBDA_FUNCTION_NAME="test"), self.assertRaises(RuntimeError):
            aws_server.application()

    def test_public_origin(self):
        site = test_publishing.PublicSite()
        self.addCleanup(site.doCleanups)
        site.setUp()
        from security import PublicOrigin
        client = Client(PublicOrigin(site.app, "example.org"), Response)
        self.assertEqual(client.get("/healthz").status_code, 200)
        self.assertEqual(client.get("/", headers={"Host":"wrong.example.org"}).status_code, 400)
        for path in ("/", "/static/images/favicon.svg", "/qr-generator", "/robots.txt",
                     "/sitemap.xml", "/contact"):
            with client.get(path, base_url="https://example.org") as result:
                self.assertEqual(result.status_code, 200, path)
        self.assertEqual(client.get("/quickevent/session", base_url="https://example.org").status_code, 401)
        self.assertNotEqual(client.get("/quickevent/admin/support", base_url="https://example.org").status_code, 200)

    def test_production_startup(self):
        from cryptography.fernet import Fernet
        from tempfile import TemporaryDirectory
        from flask import Flask
        import wsgi
        import sys
        from types import SimpleNamespace
        origin = "https://share.example.org"
        with TemporaryDirectory() as folder, patch.dict(os.environ, {
            "APP_ENV":"production", "SHUBH_HTTPS_ONLY":"1", "FLASK_DEBUG":"0",
            "SHUBH_SUPPORT_BACKEND":"postgres", "SHUBH_TRANSFER_BACKEND":"postgres",
            "SITE_BASE_URL":origin, "PUBLIC_BASE_URL":origin, "QUICKSHARE_PUBLIC_URL":origin,
            "QUICKEVENT_PUBLIC_URL":origin, "QUICKSHARE_TUNNEL_HOST":"",
            "GOOGLE_PUBLIC_REDIRECT_URI":origin+"/quickevent/google/callback",
            "GOOGLE_CLIENT_ID":"sample", "GOOGLE_CLIENT_SECRET":"sample",
            "QUICKEVENT_ADMIN_PASSWORD":secrets.token_hex(16), "FLASK_SECRET_KEY":secrets.token_hex(32),
            "SUPPORT_SECRET_KEY":secrets.token_hex(32),"SHUBH_TRANSFER_BUCKET":"unit-test",
            "QUICKEVENT_TOKEN_ENCRYPTION_KEY":Fernet.generate_key().decode(),
            "QUICKEVENT_STORAGE_DIR":folder, "SHUBH_TRANSFER_DIR":folder,
        }, clear=True), patch("database.db_url"), patch.object(wsgi,"load_dotenv"), patch(
            "aws_store.initialize") as initialize, patch.dict(sys.modules, app=SimpleNamespace(app=Flask(__name__))):
            target = aws_server.application()
            self.assertEqual(target.host, "share.example.org")
            initialize.assert_called_once()
            with patch.dict(os.environ, GOOGLE_PUBLIC_REDIRECT_URI=origin+"/wrong"), self.assertRaises(RuntimeError):
                aws_server.application()

    def test_database_tls_gate(self):
        from database import db_url
        with patch.dict(os.environ, APP_ENV="production", DATABASE_URL="sqlite:///unsafe"):
            with self.assertRaises(RuntimeError):
                db_url()
            with patch.dict(os.environ, DATABASE_URL="postgresql://db.invalid/example?sslmode=disable"):
                with self.assertRaises(RuntimeError):
                    db_url()

    def test_object_boundary(self):
        db, s3 = Mock(), Mock()
        with patch.dict(os.environ, SHUBH_TRANSFER_BUCKET="test"), patch("aws_store.client", return_value=s3):
            objects = aws_store.Objects(db)
            objects.write("private-name", 0, b"opaque")
            args = s3.put_object.call_args.kwargs
            self.assertRegex(args["Key"], "^sealed/[a-f0-9]{64}$")
            self.assertEqual(args["IfNoneMatch"], "*")
            self.assertNotIn("ACL", args)
            db.execute.return_value.fetchone.return_value = (args["Key"], 6)
            s3.get_object.return_value = {"Body": io.BytesIO(b"opaque")}
            self.assertEqual(objects.read("private-name", 0), b"opaque")
            s3.get_object.return_value = {"Body": io.BytesIO(b"short")}
            with self.assertRaises(OSError):
                objects.read("private-name", 0)
            objects.retire("private-name")
            s3.delete_objects.assert_not_called()

    @unittest.skipUnless(os.getenv("SS_LOCAL_PG_PORT"), "requires disposable loopback postgres")
    def test_postgres(self):
        import support
        from quickevent import init_quickevent_db
        port = int(os.environ["SS_LOCAL_PG_PORT"])
        url = f"postgresql://postgres@127.0.0.1:{port}/postgres"
        flow = test_transfer.TransferTest()
        self.addCleanup(flow.doCleanups)
        flow.setUp()
        import test_quickevent
        event = test_quickevent.QuickEventTest()
        self.addCleanup(event.doCleanups)
        event.setUp()
        schema = "aws_test_" + secrets.token_hex(8)
        with patch.dict(os.environ, DATABASE_URL=url, SHUBH_TRANSFER_BUCKET="test",
                        SHUBH_TRANSFER_BACKEND="postgres", SHUBH_SUPPORT_BACKEND="postgres",
                        APP_ENV="development", PGOPTIONS="", PGHOSTADDR="127.0.0.1"):
            # libpq treats an empty PGSERVICE as a request for a service named "".
            # patch.dict restores any original service after the loopback test.
            os.environ.pop("PGSERVICE", None)
            with aws_store.connection() as db:
                db.execute("CREATE SCHEMA " + schema)
            try:
                with patch.dict(os.environ, PGOPTIONS="-c search_path=" + schema), patch("aws_store.client") as client:
                    init_quickevent_db()
                    init_quickevent_db()
                    aws_store.initialize()
                    aws_store.initialize()
                    with support.queue() as db:
                        db.execute("INSERT INTO restrictions VALUES (?,?,?)", ("sample","ref",1))
                    with flow.app.test_request_context("/contact"):
                        from flask import session
                        session["support_csrf"] = secrets.token_hex(16)
                        fields = {"email":"synthetic@example.org"}
                        ref, created = support.accept("contact", fields, "synthetic-ticket")
                        self.assertTrue(created)
                        self.assertEqual(support.accept("contact", fields, "synthetic-ticket"), (ref,False))
                    organizer = event.login("alice")
                    event_id, album_id = event.create(organizer)
                    event.upload(organizer, event_id, album_id, "alice")
                    self.assertEqual(organizer.get("/quickevent/dashboard").status_code, 200)
                    self.assertEqual(organizer.get("/quickevent/event/" + event_id).status_code, 200)
                    flow.start()
                    flow.pair()
                    item = flow.part()
                    self.assertEqual(flow.upload(item).status_code, 200)
                    file = flow.status()["files"][0]
                    s3 = client.return_value
                    s3.get_object.return_value = {"Body": io.BytesIO(item[0])}
                    result = flow.get(file["url"])
                    self.assertEqual(result.data, item[0])
                    self.assertEqual(flow.get(file["url"], flow.stranger).status_code, 403)
                    flow.rec.auth["X-QuickShare-Confirm"] = "1"
                    ack = {"receipt": result.headers["X-QuickShare-Receipt"], "proof": item[2]}
                    self.assertEqual(flow.post(flow.rec, "/confirm-download", ack).status_code, 200)
                    s3.delete_objects.return_value = {}
                    aws_store.collect()
                    s3.delete_objects.assert_called_once()
                    flow.start()
                    copies = {}
                    def put(**kw):
                        copies[kw["Key"]] = kw["Body"]
                    s3.put_object.side_effect = put
                    s3.get_object.side_effect = lambda **kw: {"Body": io.BytesIO(copies[kw["Key"]])}
                    flow.test_parts_visibility_retention_and_cleanup()
            finally:
                with aws_store.connection() as db:
                    db.execute("DROP SCHEMA " + schema + " CASCADE")
