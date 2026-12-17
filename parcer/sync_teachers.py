import json
import os
import re
import requests
from bs4 import BeautifulSoup

TEACHERS_URL = "https://bemt.ru/%d0%bf%d0%b5%d0%b4%d0%b0%d0%b3%d0%be%d0%b3%d0%b8%d1%87%d0%b5%d1%81%d0%ba%d0%b8%d0%b9-%d1%81%d0%be%d1%81%d1%82%d0%b0%d0%b2/"
KNOWN_PATH = os.path.join(os.path.dirname(__file__), "known.json")
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; BEMTScheduleBot/1.0)"}

HOMOGLYPHS = str.maketrans({
    "І": "И", "і": "и", "I": "И",
    "A": "А", "B": "В", "C": "С", "E": "Е", "H": "Н", "K": "К",
    "M": "М", "O": "О", "P": "Р", "T": "Т", "X": "Х", "Y": "У",
    "a": "а", "c": "с", "e": "е", "o": "о", "p": "р", "x": "х", "y": "у",
})


def clean_name(name: str) -> str:
    return re.sub(r"\s+", " ", name.translate(HOMOGLYPHS)).strip()


def sync():
    resp = requests.get(TEACHERS_URL, headers=HEADERS, timeout=20)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")

    teachers = []
    for table in soup.find_all("table"):
        for tr in table.find_all("tr"):
            cols = [c.get_text(" ", strip=True) for c in tr.find_all(["td", "th"])]
            if len(cols) >= 2 and re.fullmatch(r"\d+", cols[0].strip()):
                fio = clean_name(cols[1])
                # Берём только строки вида "Фамилия Имя Отчество"
                if len(fio.split()) >= 2 and not re.search(r"\d", fio):
                    teachers.append(fio)

    teachers = sorted(set(teachers))
    known = {"teachers": [], "subjects": []}
    if os.path.isfile(KNOWN_PATH):
        with open(KNOWN_PATH, encoding="utf-8") as f:
            known = json.load(f)
    known["teachers"] = teachers

    with open(KNOWN_PATH, "w", encoding="utf-8") as f:
        json.dump(known, f, ensure_ascii=False, indent=2)
    print(f"Сохранено преподавателей: {len(teachers)} -> {KNOWN_PATH}")


if __name__ == "__main__":
    sync()
