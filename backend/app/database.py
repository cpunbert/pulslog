import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator, Optional

from app.schemas import EventIn, normalize_utc_iso

DB_PATH = os.getenv("DB_PATH", "./data/telemetry.db")


def ensure_db_dir() -> None:
    Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True)


@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:
    ensure_db_dir()
    conn = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=10.0)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA busy_timeout=5000;")
        yield conn
    finally:
        conn.close()


def init_db() -> None:
    with get_connection() as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                service TEXT NOT NULL,
                endpoint TEXT NOT NULL,
                method TEXT NOT NULL,
                status_code INTEGER NOT NULL,
                duration_ms REAL NOT NULL,
                trace_id TEXT NOT NULL,
                error_message TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_events_timestamp
                ON events(timestamp);

            CREATE INDEX IF NOT EXISTS idx_events_service_timestamp
                ON events(service, timestamp);
            """
        )
        conn.commit()


def count_all_events() -> int:
    with get_connection() as conn:
        row = conn.execute("SELECT COUNT(*) AS cnt FROM events").fetchone()
        return int(row["cnt"]) if row else 0


def insert_events(events: list[EventIn]) -> int:
    if not events:
        return 0
    rows = [
        (
            normalize_utc_iso(ev.timestamp),
            ev.service,
            ev.endpoint,
            ev.method,
            ev.status_code,
            float(ev.duration_ms),
            ev.trace_id,
            ev.error_message,
        )
        for ev in events
    ]
    with get_connection() as conn:
        conn.executemany(
            """
            INSERT INTO events (
                timestamp, service, endpoint, method,
                status_code, duration_ms, trace_id, error_message
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            rows,
        )
        conn.commit()
    return len(rows)


def fetch_events_slice(
    start_iso: str,
    end_iso: str,
    service: Optional[str] = None,
) -> list[dict]:
    """Zawęża zbiór po indeksowanym timestamp (i opcjonalnie service) w SQLite przed przekazaniem do Pandasa."""
    query = """
        SELECT timestamp, service, endpoint, method, status_code, duration_ms, trace_id, error_message
        FROM events
        WHERE timestamp >= ? AND timestamp <= ?
    """
    params: list[object] = [start_iso, end_iso]
    if service and service != "all":
        query += " AND service = ?"
        params.append(service)
    query += " ORDER BY timestamp ASC"

    with get_connection() as conn:
        rows = conn.execute(query, params).fetchall()
        return [dict(r) for r in rows]


def fetch_services() -> list[str]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT DISTINCT service FROM events ORDER BY service ASC"
        ).fetchall()
        return [str(r["service"]) for r in rows]


def fetch_logs(
    start_iso: str,
    end_iso: str,
    service: Optional[str] = None,
    status_filter: Optional[str] = None,
    endpoint_filter: Optional[str] = None,
    trace_id_filter: Optional[str] = None,
    page: int = 1,
    page_size: int = 25,
) -> tuple[int, list[dict]]:
    where_clauses = ["timestamp >= ?", "timestamp <= ?"]
    params: list[object] = [start_iso, end_iso]

    if service and service != "all":
        where_clauses.append("service = ?")
        params.append(service)

    if status_filter and status_filter != "all":
        if status_filter == "2xx":
            where_clauses.append("status_code >= 200 AND status_code < 300")
        elif status_filter == "4xx":
            where_clauses.append("status_code >= 400 AND status_code < 500")
        elif status_filter == "5xx":
            where_clauses.append("status_code >= 500 AND status_code < 600")
        elif status_filter.isdigit():
            where_clauses.append("status_code = ?")
            params.append(int(status_filter))

    if endpoint_filter:
        where_clauses.append("endpoint LIKE ?")
        params.append(f"%{endpoint_filter.strip()}%")

    if trace_id_filter:
        where_clauses.append("trace_id LIKE ?")
        params.append(f"%{trace_id_filter.strip()}%")

    where_sql = " AND ".join(where_clauses)
    offset = max(0, (page - 1) * page_size)

    with get_connection() as conn:
        total_row = conn.execute(
            f"SELECT COUNT(*) AS cnt FROM events WHERE {where_sql}",
            params,
        ).fetchone()
        total = int(total_row["cnt"]) if total_row else 0

        rows = conn.execute(
            f"""
            SELECT id, timestamp, service, endpoint, method,
                   status_code, duration_ms, trace_id, error_message
            FROM events
            WHERE {where_sql}
            ORDER BY timestamp DESC, id DESC
            LIMIT ? OFFSET ?
            """,
            [*params, page_size, offset],
        ).fetchall()

        return total, [dict(r) for r in rows]
