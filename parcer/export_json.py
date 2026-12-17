import json
import os
import sqlite3

DB_PATH = os.path.join(os.path.dirname(__file__), "schedule.db")
OUT_PATH = os.path.join(os.path.dirname(__file__), "..", "frontend", "public", "schedule-data.json")


def export():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        """SELECT group_code, date, building, lessons_json,
                  is_changed, has_conflict, changed_at, updated_at
           FROM schedules
           ORDER BY date, group_code"""
    ).fetchall()
    conn.close()

    groups = sorted({r["group_code"] for r in rows})
    dates = sorted({r["date"] for r in rows})
    teachers_set = set()
    records = []

    for r in rows:
        data = json.loads(r["lessons_json"])
        lessons = data.get("lessons", [])
        for l in lessons:
            for t in l.get("teachers") or []:
                if t.strip():
                    teachers_set.add(t.strip())
        records.append({
            "group": r["group_code"],
            "date": r["date"],
            "building": r["building"],
            "start_pair": data.get("start_pair"),
            "notes": data.get("notes", []),
            "lessons": lessons,
            "is_changed": bool(r["is_changed"]),
            "has_conflict": bool(r["has_conflict"]),
            "changed_at": r["changed_at"],
            "updated_at": r["updated_at"],
        })

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(
            {
                "groups": groups,
                "teachers": sorted(teachers_set),
                "dates": dates,
                "schedules": records,
            },
            f,
            ensure_ascii=False,
        )
    print(f"Готово! Групп: {len(groups)}, преподов: {len(teachers_set)}, дат: {len(dates)}")


if __name__ == "__main__":
    export()
