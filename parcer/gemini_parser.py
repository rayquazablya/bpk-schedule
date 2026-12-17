import os
import time
from typing import Optional
from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

load_dotenv()

MODELS = ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash")


class TitleInfo(BaseModel):
    date: Optional[str] = Field(
        default=None,
        description="Дата расписания в формате YYYY-MM-DD (например, 2026-12-18)."
    )
    building: Optional[str] = Field(
        default=None,
        description="Основной корпус из заголовка листа, если указан."
    )


class Lesson(BaseModel):
    pairs: list[int] = Field(
        default_factory=list,
        description="Номера пар как список целых чисел: '1,2' -> [1,2], '1-4' -> [1,2,3,4]. Пусто [], если практика без номера пары."
    )
    subject: str = Field(description="Название дисциплины точно как в таблице.")
    teachers: list[str] = Field(
        default_factory=list,
        description="Список преподавателей (разделённых по '/'). Пусто [], если не указано."
    )
    rooms: list[str] = Field(
        default_factory=list,
        description="Список аудиторий (разделённых по '/' или переносу). Сохраняй 'С/з', 'с/р', 'Ш/м', 'Д/з'. Пусто [], если не указано."
    )
    corpus: Optional[str] = Field(
        default=None,
        description="Значение из 5-й колонки 'кор' (например '1', '2', '3'), если она есть на листе, иначе null."
    )
    time: Optional[str] = Field(
        default=None,
        description="Время начала/прихода, если указано в строке или заголовке (например 'к 10:30', '08:30-10:00'), иначе null."
    )



class GroupSchedule(BaseModel):
    group: str = Field(description="Код группы, например 9ДССА-60 или 11ДЭО-56.")
    start_pair: Optional[int] = Field(
        default=None,
        description="С какой пары начинаются занятия ('с 3й пары' -> 3, 'со 2й пары' -> 2)."
    )
    building: Optional[str] = Field(
        default=None,
        description="Корпус из заголовка группы (например, 'Островского 97 (2й корпус)'), иначе null."
    )
    note: Optional[str] = Field(
        default=None,
        description="Полный текст примечания справа от кода группы, иначе null."
    )
    lessons: list[Lesson]


class PageSchedule(BaseModel):
    title: Optional[TitleInfo] = Field(
        default=None,
        description="Заголовок сверху листа. null, если это лист-продолжение без заголовка и даты."
    )
    orphans: list[Lesson] = Field(
        default_factory=list,
        description="Строки пар в самом верху листа до первого заголовка группы."
    )
    groups: list[GroupSchedule]


PROMPT = """Ты точно извлекаешь расписание занятий колледжа с изображения таблицы.
Правила:
- Перечисли ВСЕ группы и ВСЕ строки занятий сверху вниз в исходном порядке.
- Заголовки групп выделены персиковым цветом (например: '9ДССА-60', '9ДТМС-64 занятия со 2й пары на Островского 97 (2й корпус)').
- Если в таблице 5 колонок (последняя 'кор'), обязательно заполняй поле corpus для каждой строки.
- Диапазоны пар разворачивай: '1-4' -> [1, 2, 3, 4], '2,3' -> [2, 3].
- Для строк вроде 'Производственная практика' или 'Ликвидация задолженностей' без номера пары, преподавателя и аудитории оставляй pairs=[], teachers=[], rooms=[].
- Обозначения 'С/з', 'с/р', 'Ш/м' оставляй в rooms. Если рядом с преподавателем написано 'Д/з', перенеси 'Д/з' в rooms.
- Не путай похожие символы в кодах групп (О vs 0, З vs 3, Э vs 9).
- Если вместо номера пары указано время (например 'к 10:30', '09:00'), оставляй pairs=[] и записывай это значение в поле time."""


def parse_image_bytes(
    image_bytes: bytes,
    mime_type: str = "image/jpeg",
    models: tuple[str, ...] = MODELS,
    max_retries: int = 2,
) -> dict:
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("Не задана переменная окружения GEMINI_API_KEY (проверьте файл .env)")

    client = genai.Client(api_key=api_key)
    last_err = None

    for model in models:
        for attempt in range(max_retries):
            try:
                response = client.models.generate_content(
                    model=model,
                    contents=[
                        PROMPT,
                        types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                    ],
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_json_schema=PageSchedule.model_json_schema(),
                        temperature=0.0,
                    ),
                )
                return PageSchedule.model_validate_json(response.text).model_dump()
            except Exception as e:
                last_err = e
                msg = str(e)
                if "429" in msg or "503" in msg or "UNAVAILABLE" in msg:
                    wait = 15 * (attempt + 1)
                    print(f"[{model}] Временная ошибка ({'429' if '429' in msg else '503'}), жду {wait} сек...")
                    time.sleep(wait)
                    continue
                raise
        print(f"[{model}] Не ответила, пробую следующую модель...")

    raise last_err
