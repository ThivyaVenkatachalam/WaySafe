"""Copy a stopped WAYSAFE SQLite database to a new PostgreSQL schema."""
import argparse
import os
import sqlite3
from contextlib import closing
from pathlib import Path

import psycopg
from psycopg import sql

from data.postgres_store import create_tables

TABLES = {
    "users": ("id", "email", "pw", "role"),
    "reports": ("id", "category", "severity", "description", "lat", "lon", "photo", "status",
                "created_at", "updated_at", "valid_until", "user_id", "confirmations", "is_sample"),
    "history": ("id", "report_id", "ts", "action", "actor", "note"),
}


def migrate(source, database_url):
    path = Path(source).resolve(strict=True)
    if not path.is_file():
        raise ValueError("SQLite source must be a file")
    if not database_url:
        raise ValueError("WAYSAFE_DATABASE_URL is required")
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as src:
        src.execute("BEGIN")
        if src.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise ValueError("SQLite integrity check failed")
        for table, columns in TABLES.items():
            actual = tuple(row[1] for row in src.execute(f'PRAGMA table_info("{table}")'))
            if actual != columns:
                raise ValueError(f"Unexpected SQLite schema for {table}; migration stopped")
        with psycopg.connect(database_url) as dst:
            dst.execute("SELECT pg_advisory_xact_lock(781643518)")
            for table in TABLES:
                if dst.execute("SELECT to_regclass(%s)", (table,)).fetchone()[0] is not None:
                    raise ValueError(f"Target already has a {table} relation; use a new empty schema")
            create_tables(dst)
            counts = {}
            for table, columns in TABLES.items():
                names = sql.SQL(", ").join(map(sql.Identifier, columns))
                insert = sql.SQL("INSERT INTO {} ({}) VALUES ({})").format(
                    sql.Identifier(table), names, sql.SQL(", ").join(sql.Placeholder() for _ in columns))
                rows = src.execute(f'SELECT {", ".join(columns)} FROM "{table}"')
                count = 0
                with dst.cursor() as cur:
                    while batch := rows.fetchmany(500):
                        cur.executemany(insert, batch)
                        count += len(batch)
                counts[table] = count
                dst.execute(sql.SQL("SELECT setval(pg_get_serial_sequence(%s, 'id'), "
                                    "GREATEST(COALESCE(MAX(id), 0), 1), COALESCE(MAX(id) > 0, false)) FROM {}").format(
                                        sql.Identifier(table)), (table,))
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, help="path to a backed-up, stopped SQLite database")
    parser.add_argument("--confirm-copy", action="store_true", help="confirm copying database contents to WAYSAFE_DATABASE_URL")
    args = parser.parse_args()
    if not args.confirm_copy:
        parser.error("--confirm-copy is required; review the migration instructions first")
    counts = migrate(args.source, os.environ.get("WAYSAFE_DATABASE_URL", ""))
    print("Copied rows: " + ", ".join(f"{table}={count}" for table, count in counts.items()))
    print("Local photos were not copied. Keep the existing uploads directory available.")


if __name__ == "__main__":
    main()
