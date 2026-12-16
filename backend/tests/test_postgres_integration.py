import os
import sqlite3
import sys
import tempfile
import unittest
import uuid
from contextlib import closing
from unittest.mock import patch

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
from werkzeug.security import generate_password_hash

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app import create_app
from data.postgres_store import PostgresStore
from data.store import Store
from migrate_to_postgres import TABLES, migrate


@unittest.skipUnless(os.environ.get("WAYSAFE_TEST_DATABASE_URL"), "isolated PostgreSQL test database not configured")
class PostgresIntegration(unittest.TestCase):
    def setUp(self):
        self.base_url = os.environ["WAYSAFE_TEST_DATABASE_URL"]
        self.schema = "waysafe_test_" + uuid.uuid4().hex
        with psycopg.connect(self.base_url) as conn:
            conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(self.schema)))
        self.addCleanup(self.drop_schema)
        self.url = make_conninfo(self.base_url, options=f"-csearch_path={self.schema}")
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = os.path.join(self.temp.name, "source.db")
        self.source = Store(self.path, seed=True)
        uid = self.source.add_user("synthetic@example.test", generate_password_hash("test-password"))
        self.rid = self.source.add_report("pothole", 3, "synthetic", 13.5, 80.5, "old-photo.jpg", uid)
        self.source.log(self.rid, "created", "synthetic@example.test")
        self.source.set_status(self.rid, "verified", None, "admin@example.test")

    def drop_schema(self):
        with psycopg.connect(self.base_url) as conn:
            conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(self.schema)))

    def test_migration_preserves_rows_ids_and_continues_sequences(self):
        counts = migrate(self.path, self.url)
        with closing(sqlite3.connect(self.path)) as src, psycopg.connect(self.url) as dst:
            for table, columns in TABLES.items():
                names = ", ".join(columns)
                expected = src.execute(f"SELECT {names} FROM {table} ORDER BY id").fetchall()
                actual = dst.execute(sql.SQL("SELECT {} FROM {} ORDER BY id").format(
                    sql.SQL(", ").join(map(sql.Identifier, columns)), sql.Identifier(table))).fetchall()
                self.assertEqual(actual, expected)
                self.assertEqual(counts[table], len(expected))
        store = PostgresStore(self.url, seed=False)
        self.assertGreater(store.add_user("another@example.test", "hash"), 2)
        self.assertGreater(store.add_report("other", 2, "new", 13.6, 80.6, None, None), self.rid)
        with self.assertRaisesRegex(ValueError, "already has"):
            migrate(self.path, self.url)
        self.assertEqual(store.report(self.rid)["photo"], "old-photo.jpg")

    def test_migration_failure_rolls_back_tables(self):
        with closing(sqlite3.connect(self.path)) as src:
            with src:
                src.execute("UPDATE reports SET severity='invalid' WHERE id=?", (self.rid,))
        with self.assertRaises(psycopg.Error):
            migrate(self.path, self.url)
        with psycopg.connect(self.url) as conn:
            self.assertIsNone(conn.execute("SELECT to_regclass('users')").fetchone()[0])

    def test_empty_database_initializes_and_seeds_only_once(self):
        first = PostgresStore(self.url, seed=True)
        reports = first.all_reports()
        self.assertTrue(reports)
        self.assertIsNotNone(first.user("admin@waysafe.local"))
        second = PostgresStore(self.url, seed=True)
        self.assertEqual(second.all_reports(), reports)

    def test_application_login_report_and_atomic_moderation(self):
        migrate(self.path, self.url)
        with patch("config.DATABASE_URL", self.url), patch("config.PHOTO_STORAGE", "local"):
            app = create_app(seed=False)
        client = app.test_client()
        login = client.post("/api/login", json={"email": "synthetic@example.test", "password": "test-password"})
        self.assertEqual(login.status_code, 200)
        headers = {"Authorization": "Bearer " + login.get_json()["token"]}
        result = client.post("/api/reports", headers=headers, json={
            "category": "construction", "severity": 3, "lat": 13.8, "lon": 80.8})
        self.assertEqual(result.status_code, 201)
        rid = result.get_json()["id"]
        store = PostgresStore(self.url, seed=False)
        self.assertEqual(store.report(rid)["status"], "pending")
        with psycopg.connect(self.url) as conn:
            conn.execute("""CREATE FUNCTION reject_history() RETURNS trigger LANGUAGE plpgsql
                            AS $$ BEGIN RAISE EXCEPTION 'synthetic audit failure'; END $$""")
            conn.execute("""CREATE TRIGGER reject_history BEFORE INSERT ON history
                            FOR EACH ROW EXECUTE FUNCTION reject_history()""")
        with self.assertRaises(psycopg.Error):
            store.set_status(rid, "verified", None, "admin@example.test")
        self.assertEqual(store.report(rid)["status"], "pending")
        self.assertEqual(len(store.history(rid)), 1)
        with psycopg.connect(self.url) as conn:
            conn.execute("DROP TRIGGER reject_history ON history")
        store.set_status(rid, "verified", None, "admin@example.test")
        self.assertEqual(store.report(rid)["status"], "verified")
        self.assertEqual(len(store.history(rid)), 2)


if __name__ == "__main__":
    unittest.main()
