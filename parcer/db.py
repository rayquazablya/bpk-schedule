import json
import sqlite3
from datetime import datetime, timedelta, timezone

DB_PATH = "schedule.db"


def get_conn(db_path: str = DB_PATH) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: str = DB_PATH) -> None:
    with get_conn(db_path) as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS page_images (
                position INTEGER PRIMARY KEY,
                image_url TEXT NOT NULL,
                content_hash TEXT NOT NULL,
                date TEXT,
                parsed_json TEXT NOT NULL,
                parsed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS schedules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                group_code TEXT NOT NULL,
                date TEXT NOT NULL,
                building TEXT,
                lessons_json TEXT NOT NULL,
                is_changed INTEGER NOT NULL DEFAULT 0,
                has_conflict INTEGER NOT NULL DEFAULT 0,
                changed_at TEXT,
                updated_at TEXT NOT NULL,
                UNIQUE(group_code, date)
            );
        """)
        for col in (
            "is_changed INTEGER NOT NULL DEFAULT 0",
            "has_conflict INTEGER NOT NULL DEFAULT 0",
            "changed_at TEXT",
        ):
            try:
                conn.execute(f"ALTER TABLE schedules ADD COLUMN {col}")
            except sqlite3.OperationalError:
                pass


def get_cached_image(content_hash: str, db_path: str = DB_PATH) -> dict | None:
    with get_conn(db_path) as conn:
        row = conn.execute(
            "SELECT parsed_json FROM page_images WHERE content_hash = ? LIMIT 1",
            (content_hash,),
        ).fetchone()
    return json.loads(row["parsed_json"]) if row else None


def save_page_images(items: list[dict], db_path: str = DB_PATH) -> None:
    now = datetime.now(timezone.utc).isoformat()
    with get_conn(db_path) as conn:
        conn.execute("DELETE FROM page_images")
        conn.executemany(
            """INSERT INTO page_images (position, image_url, content_hash, date, parsed_json, parsed_at)
               VALUES (?, ?, ?, ?, ?, ?)""",
            [
                (
                    it["position"],
                    it["image_url"],
                    it["content_hash"],
                    (it["parsed"].get("title") or {}).get("date"),
                    json.dumps(it["parsed"], ensure_ascii=False),
                    now,
                )
                for it in items
            ],
        )


def upsert_day_schedules(merged_groups: list[dict], db_path: str = DB_PATH) -> dict:
    """Сохраняет расписание дня. Возвращает статистику: added / changed / unchanged."""
    now = datetime.now(timezone.utc).isoformat()
    stats = {"added": 0, "changed": 0, "unchanged": 0}

    with get_conn(db_path) as conn:
        for g in merged_groups:
            group_code = g.get("group")
            date = g.get("date")
            if not group_code or not date:
                continue

            building = ", ".join(g.get("buildings") or []) or None
            has_conflict = 1 if g.get("conflict") else 0
            new_json = json.dumps(
                {
                    "start_pair": g.get("start_pair"),
                    "notes": g.get("notes", []),
                    "lessons": g.get("lessons", []),
                },
                ensure_ascii=False,
                sort_keys=True,
            )

            existing = conn.execute(
                "SELECT lessons_json FROM schedules WHERE group_code = ? AND date = ?",
                (group_code, date),
            ).fetchone()

            if existing is None:
                conn.execute(
                    """INSERT INTO schedules
                       (group_code, date, building, lessons_json, is_changed, has_conflict, changed_at, updated_at)
                       VALUES (?, ?, ?, ?, 0, ?, NULL, ?)""",
                    (group_code, date, building, new_json, has_conflict, now),
                )
                stats["added"] += 1
            elif existing["lessons_json"] != new_json:
                conn.execute(
                    """UPDATE schedules
                       SET building = ?, lessons_json = ?, is_changed = 1,
                           has_conflict = ?, changed_at = ?, updated_at = ?
                       WHERE group_code = ? AND date = ?""",
                    (building, new_json, has_conflict, now, now, group_code, date),
                )
                stats["changed"] += 1
            else:
                stats["unchanged"] += 1

    return stats


def cleanup_old_schedules(days: int = 14, db_path: str = DB_PATH) -> int:
    """Удаляет из базы расписание старше указанного числа дней."""
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    with get_conn(db_path) as conn:
        cur = conn.execute("DELETE FROM schedules WHERE date < ?", (cutoff,))
        return cur.rowcount
