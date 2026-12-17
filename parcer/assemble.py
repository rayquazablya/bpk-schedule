import difflib
import json
import os
import re

KNOWN_PATH = os.path.join(os.path.dirname(__file__), "known.json")
HOMOGLYPHS = str.maketrans({
    "І": "И", "і": "и", "I": "И",
    "A": "А", "B": "В", "C": "С", "E": "Е", "H": "Н", "K": "К",
    "M": "М", "O": "О", "P": "Р", "T": "Т", "X": "Х", "Y": "У",
    "a": "а", "c": "с", "e": "е", "o": "о", "p": "р", "x": "х", "y": "у",
})
INITIALS_RE = re.compile(r"^([А-ЯЁа-яё-]+)\s+([А-ЯЁа-яё])\.\s*([А-ЯЁа-яё])\.?$")


def _load_known_teachers() -> list[str]:
    if not os.path.isfile(KNOWN_PATH):
        return []
    with open(KNOWN_PATH, encoding="utf-8") as f:
        return json.load(f).get("teachers", [])


def _norm_key(s: str) -> str:
    return re.sub(r"\s+", " ", s.translate(HOMOGLYPHS)).strip().lower().replace("ё", "е")


def _build_teacher_matcher():
    known = _load_known_teachers()
    exact = {_norm_key(t): t for t in known}
    by_initials: dict[tuple[str, str, str], list[str]] = {}
    for t in known:
        parts = _norm_key(t).split()
        if len(parts) >= 3:
            k = (parts[0], parts[1][0], parts[2][0])
            by_initials.setdefault(k, []).append(t)

    def normalize(raw: str) -> str:
        cleaned = re.sub(r"\s+", " ", raw.translate(HOMOGLYPHS)).strip()
        if not cleaned:
            return cleaned
        nk = _norm_key(cleaned)
        if nk in exact:
            return exact[nk]
        m = INITIALS_RE.match(cleaned)
        if m:
            k = (m.group(1).lower().replace("ё", "е"), m.group(2).lower().replace("ё", "е"), m.group(3).lower().replace("ё", "е"))
            cands = by_initials.get(k, [])
            if len(cands) == 1:
                return cands[0]
        close = difflib.get_close_matches(nk, list(exact.keys()), n=1, cutoff=0.88)
        if close:
            return exact[close[0]]
        return cleaned

    return normalize


_normalize_teacher = _build_teacher_matcher()


def _key(lesson: dict) -> tuple:
    return (
        tuple(lesson.get("pairs") or []),
        lesson.get("subject"),
        tuple(lesson.get("teachers") or []),
        tuple(lesson.get("rooms") or []),
    )


def assemble(pages: list[dict]) -> tuple[list[dict], list[str]]:
    docs, warnings, cur = [], [], None
    for idx, p in enumerate(pages):
        if p.get("title"):
            cur = {"title": p["title"], "pages": [], "groups": []}
            docs.append(cur)
        elif cur is None:
            cur = {"title": None, "pages": [], "groups": []}
            docs.append(cur)
            warnings.append(f"лист {idx + 1}: нет заголовка документа (дата неизвестна)")
        cur["pages"].append(idx)
        if p.get("orphans"):
            if cur["groups"]:
                for l in p["orphans"]:
                    l["continued_from_previous_page"] = True
                cur["groups"][-1]["lessons"].extend(p["orphans"])
            else:
                warnings.append(f"лист {idx + 1}: строки без группы, а предыдущего листа нет")
        cur["groups"].extend(p.get("groups") or [])
    return docs, warnings


def merge_day(docs: list[dict]) -> list[dict]:
    merged, order = {}, []
    for di, d in enumerate(docs):
        date = (d["title"] or {}).get("date")
        doc_building = (d["title"] or {}).get("building")
        for g in d["groups"]:
            k = (g.get("group") or f"?{di}:{id(g)}", date)
            if k not in merged:
                merged[k] = {
                    "group": g.get("group"),
                    "date": date,
                    "start_pair": g.get("start_pair"),
                    "buildings": [],
                    "notes": [],
                    "lessons": [],
                    "sources": [],
                }
                order.append(k)
            m = merged[k]
            if di not in m["sources"]:
                m["sources"].append(di)
            for fld, val in (
                ("buildings", g.get("building") or doc_building),
                ("notes", g.get("note")),
            ):
                if val and val not in m[fld]:
                    m[fld].append(val)

            by_key = {_key(x): x for x in m["lessons"]}
            for l in g.get("lessons") or []:
                norm_l = {**l, "teachers": [_normalize_teacher(t) for t in (l.get("teachers") or [])]}
                lk = _key(norm_l)
                if lk not in by_key:
                    m["lessons"].append(norm_l)
                    by_key[lk] = norm_l
                elif not by_key[lk].get("corpus") and norm_l.get("corpus"):
                    by_key[lk]["corpus"] = norm_l["corpus"]

    for m in merged.values():
        seen = {}
        for l in m["lessons"]:
            for p in l.get("pairs") or []:
                if p in seen and seen[p] is not l and seen[p].get("subject") != l.get("subject"):
                    m["conflict"] = True
                seen[p] = l
        m["lessons"].sort(key=lambda l: min(l["pairs"]) if l.get("pairs") else 99)

    return [merged[k] for k in order]
