import hashlib
import time
import requests
from bs4 import BeautifulSoup

from assemble import assemble, merge_day
from db import (
    cleanup_old_schedules,
    get_cached_image,
    init_db,
    save_page_images,
    upsert_day_schedules,
)
from gemini_parser import parse_image_bytes

SCHEDULE_URL = "https://bemt.ru/%D1%80%D0%B0%D1%81%D0%BF%D0%B8%D1%81%D0%B0%D0%BD%D0%B8%D0%B5-%D0%B7%D0%B0%D0%BD%D1%8F%D1%82%D0%B8%D0%B9/"
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; BEMTScheduleBot/1.0)"}
GEMINI_SLEEP_SECONDS = 5
RETENTION_DAYS = 14


def fetch_image_urls() -> list[str]:
    resp = requests.get(SCHEDULE_URL, headers=HEADERS, timeout=20)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")
    box = soup.select_one("div.mg-card-box.padding-20") or soup

    urls = []
    for img in box.find_all("img"):
        src = (img.get("src") or "").strip()
        if "vkuserphoto.ru" in src:
            urls.append(src)
    return urls


def run() -> None:
    init_db()
    urls = fetch_image_urls()
    print(f"Найдено листов на сайте: {len(urls)}")
    if not urls:
        return

    items = []
    api_calls = 0

    for idx, url in enumerate(urls):
        img_resp = requests.get(url, headers=HEADERS, timeout=30)
        img_resp.raise_for_status()
        img_bytes = img_resp.content
        content_hash = hashlib.sha256(img_bytes).hexdigest()

        cached = get_cached_image(content_hash)
        if cached is not None:
            print(f"[{idx + 1}/{len(urls)}] Без изменений (кеш), пропускаю API")
            parsed = cached
        else:
            if api_calls > 0:
                time.sleep(GEMINI_SLEEP_SECONDS)
            mime = (
                "image/png"
                if img_resp.headers.get("Content-Type", "").startswith("image/png")
                else "image/jpeg"
            )
            print(f"[{idx + 1}/{len(urls)}] Новая/изменённая картинка -> отправляю в Gemini...")
            parsed = parse_image_bytes(img_bytes, mime_type=mime)
            api_calls += 1

        items.append({
            "position": idx,
            "image_url": url,
            "content_hash": content_hash,
            "parsed": parsed,
        })

    if api_calls > 0:
        save_page_images(items)
        docs, warnings = assemble([it["parsed"] for it in items])
        for w in warnings:
            print("[предупреждение]", w)

        merged = merge_day(docs)
        stats = upsert_day_schedules(merged)
        print(f"Готово! Запросов к Gemini: {api_calls}. БД: {stats}")
    else:
        print("Расписание не менялось. Запросов к Gemini: 0.")

    deleted = cleanup_old_schedules(days=RETENTION_DAYS)
    if deleted:
        print(f"Удалено устаревших записей (>{RETENTION_DAYS} дней): {deleted}")


if __name__ == "__main__":
    run()
