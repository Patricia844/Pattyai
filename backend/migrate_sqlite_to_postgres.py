import argparse
import os
import sqlite3
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

database_url = os.getenv("DATABASE_URL", "")
if not database_url.startswith(("postgres://", "postgresql://")):
    raise SystemExit("Set DATABASE_URL to a PostgreSQL connection string before migrating.")

import psycopg

from backend.main import initialize_database


TABLES = {
    "users": ("id", "name", "email", "password_salt", "password_hash", "created_at"),
    "articles": (
        "id", "external_id", "category", "title", "excerpt", "source", "url",
        "published_at", "fetched_at",
    ),
    "sessions": ("token", "user_id", "expires_at"),
    "tasks": ("id", "user_id", "title", "category", "done"),
    "reflections": ("id", "user_id", "entry", "created_at"),
    "ai_outputs": (
        "id", "article_id", "mode", "content", "is_ai_generated", "created_at",
    ),
    "goals": ("id", "user_id", "title", "target", "progress", "deadline", "created_at"),
    "article_reads": ("id", "user_id", "article_id", "read_at"),
    "bookmarks": ("user_id", "article_id", "created_at"),
}

SERIAL_TABLES = ("users", "articles", "tasks", "reflections", "ai_outputs", "goals", "article_reads")


def migrate(source_path: Path) -> None:
    if not source_path.exists():
        raise SystemExit(f"SQLite database not found: {source_path}")

    initialize_database()
    source = sqlite3.connect(source_path)
    source.row_factory = sqlite3.Row
    try:
        with psycopg.connect(database_url.replace("postgres://", "postgresql://", 1)) as target:
            for table in TABLES:
                row = target.execute(f"SELECT COUNT(*) FROM {table}").fetchone()
                if row[0]:
                    raise SystemExit(
                        f"PostgreSQL table '{table}' is not empty. Migrate into a fresh database."
                    )

            for table, columns in TABLES.items():
                column_sql = ", ".join(columns)
                placeholders = ", ".join(["%s"] * len(columns))
                rows = source.execute(
                    f"SELECT {column_sql} FROM {table}"
                ).fetchall()
                values = [tuple(row[column] for column in columns) for row in rows]
                if table == "tasks":
                    done_index = columns.index("done")
                    values = [
                        (*row[:done_index], bool(row[done_index]), *row[done_index + 1:])
                        for row in values
                    ]
                elif table == "ai_outputs":
                    ai_index = columns.index("is_ai_generated")
                    values = [
                        (*row[:ai_index], bool(row[ai_index]), *row[ai_index + 1:])
                        for row in values
                    ]

                if values:
                    with target.cursor() as cursor:
                        cursor.executemany(
                            f"INSERT INTO {table} ({column_sql}) VALUES ({placeholders})",
                            values,
                        )
                print(f"{table}: copied {len(values)} rows")

            for table in SERIAL_TABLES:
                target.execute(
                    f"""
                    SELECT setval(
                        pg_get_serial_sequence('{table}', 'id'),
                        COALESCE(MAX(id), 1),
                        COUNT(*) > 0
                    )
                    FROM {table}
                    """
                )
    finally:
        source.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Copy PattyAI SQLite data into an empty PostgreSQL database.")
    parser.add_argument(
        "--sqlite-path",
        type=Path,
        default=Path(__file__).with_name("pattyai.db"),
    )
    args = parser.parse_args()
    migrate(args.sqlite_path)
