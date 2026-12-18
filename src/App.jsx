import { useEffect, useMemo, useState } from "react";
import "./App.css";

const API_BASE = "https://bpk-app.vercel.app";
const PROFILE_KEY = "bpk_user_profile";
const THEME_KEY = "bpk_theme";
const GLASS_KEY = "bpk_glass";
const DAY_LABELS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const MONTHS_RU = [
  "янв", "фев", "мар", "апр", "мая", "июн",
  "июл", "авг", "сен", "окт", "ноя", "дек",
];

function getTodayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

function getMonday(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() - (day - 1));
  return dt;
}

function addDays(dateObj, days) {
  const d = new Date(dateObj);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function toISO(dateObj) {
  return dateObj.toISOString().slice(0, 10);
}

function formatShort(dateObj) {
  return `${dateObj.getUTCDate()} ${MONTHS_RU[dateObj.getUTCMonth()]}`;
}

function formatPairBadge(lesson) {
  if (lesson.pairs && lesson.pairs.length > 0) {
    const p = lesson.pairs;
    if (p.length === 1) return { main: `${p[0]}`, sub: lesson.time || "пара" };
    const isRange = p.every((v, i) => i === 0 || v === p[i - 1] + 1);
    return {
      main: isRange ? `${p[0]}–${p[p.length - 1]}` : p.join(", "),
      sub: lesson.time || "пары",
    };
  }
  if (lesson.time) return { main: lesson.time, sub: "время" };
  return { main: "—", sub: "весь день" };
}

function formatTime(isoStr) {
  if (!isoStr) return "";
  return new Date(isoStr).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function loadProfile() {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
  } catch {
    return null;
  }
}

function loadTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function loadGlass() {
  return localStorage.getItem(GLASS_KEY) === "true";
}

const IconCalendar = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="3" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </svg>
);

const IconSettings = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

function ScheduleSkeleton() {
  return (
    <div className="app has-footer">
      <div className="top-loader" />
      <header className="header">
        <div>
          <div className="skeleton sk-title" />
          <div className="skeleton sk-subtitle" />
        </div>
        <div className="skeleton sk-pill" />
      </header>
      <section className="surface card">
        <div className="week-nav">
          <div className="skeleton sk-btn" />
          <div className="skeleton sk-label" />
          <div className="skeleton sk-btn" />
        </div>
        <div className="days-strip">
          {DAY_LABELS.map((l) => (
            <div key={l} className="skeleton sk-day" />
          ))}
        </div>
      </section>
      <main className="schedule-area">
        <div className="lessons">
          {[0, 1, 2].map((i) => (
            <div key={i} className="surface lesson-card sk-card">
              <div className="skeleton sk-pair" />
              <div className="sk-lines">
                <div className="skeleton sk-line w-70" />
                <div className="skeleton sk-line w-45" />
                <div className="skeleton sk-line w-30" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

export default function App() {
  const todayISO = useMemo(() => getTodayISO(), []);
  const isInAppBrowser = useMemo(() => {
    const ua = navigator.userAgent || "";
    return (
      /Telegram|FBAN|FBAV|Instagram|VKClient|Line|MicroMessenger/i.test(ua) ||
      Boolean(window.TelegramWebviewProxy)
    );
  }, []);

  const [theme, setTheme] = useState(() => loadTheme());
  const [glass, setGlass] = useState(() => loadGlass());
  const [tab, setTab] = useState("schedule"); // 'schedule' | 'settings'
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState(null);
  const [scheduleByDate, setScheduleByDate] = useState({});
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [error, setError] = useState("");

  const [profile, setProfile] = useState(() => loadProfile());
  const [draftRole, setDraftRole] = useState(profile?.role || "student");
  const [draftSearch, setDraftSearch] = useState("");
  const [draftTarget, setDraftTarget] = useState(profile?.target || "");

  const [weekStart, setWeekStart] = useState(() => getMonday(todayISO));
  const [activeDate, setActiveDate] = useState(todayISO);
  const [slideDir, setSlideDir] = useState("none"); // 'left' | 'right' | 'none'

  const [installPrompt, setInstallPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    if (standalone) {
      setIsInstalled(true);
      return;
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
      setShowIosGuide(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      if (outcome === "accepted") setInstallPrompt(null);
      return;
    }
    setShowIosGuide((prev) => !prev);
  };

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);

    const metaTag = document.querySelector('meta[name="theme-color"]');
    if (metaTag) {
      metaTag.setAttribute("content", theme === "dark" ? "#0f1115" : "#f5f7fa");
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute("data-glass", String(glass));
    localStorage.setItem(GLASS_KEY, String(glass));
  }, [glass]);

  // 1. Загружаем списки групп, преподавателей и доступных дат
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetch(`${API_BASE}/api/meta`)
      .then((r) => {
        if (!r.ok) throw new Error("Не удалось загрузить расписание");
        return r.json();
      })
      .then((json) => {
        if (!active) return;
        setMeta(json);
        const dates = json.dates || [];
        if (dates.length > 0 && !dates.includes(todayISO)) {
          const latest = dates[dates.length - 1];
          setWeekStart(getMonday(latest));
          setActiveDate(latest);
        }
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [todayISO]);

  // 2. Загружаем расписание выбранной группы / преподавателя из Turso API
  useEffect(() => {
    if (!profile?.target) {
      setScheduleByDate({});
      return;
    }

    let active = true;
    setScheduleLoading(true);
    setError("");

    const params = new URLSearchParams({
      role: profile.role,
      target: profile.target,
    });

    fetch(`${API_BASE}/api/schedule?${params.toString()}`)
      .then((r) => {
        if (!r.ok) throw new Error("Не удалось загрузить расписание");
        return r.json();
      })
      .then((json) => {
        if (!active) return;
        const map = json.schedules || {};
        setScheduleByDate(map);
        const dates = Object.keys(map).sort();
        if (dates.length > 0 && !map[activeDate]) {
          const preferred = map[todayISO] ? todayISO : dates[dates.length - 1];
          setWeekStart(getMonday(preferred));
          setActiveDate(preferred);
        }
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setScheduleLoading(false));

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.role, profile?.target]);

  const draftOptions = useMemo(() => {
    if (!meta) return [];
    const list = draftRole === "student" ? meta.groups || [] : meta.teachers || [];
    const q = draftSearch.trim().toLowerCase();
    return q ? list.filter((item) => item.toLowerCase().includes(q)) : list;
  }, [meta, draftRole, draftSearch]);

  const handleRoleSwitch = (role) => {
    setDraftRole(role);
    setDraftSearch("");
    setDraftTarget("");
  };

  const handleContinue = () => {
    if (!draftTarget) return;
    const next = { role: draftRole, target: draftTarget };
    setProfile(next);
    setTab("schedule");
    localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  };

  const openProfileEditor = () => {
    setDraftRole(profile?.role || "student");
    setDraftTarget(profile?.target || "");
    setDraftSearch("");
    setProfile(null);
  };

  const weekDays = useMemo(
    () =>
      DAY_LABELS.map((label, i) => {
        const dt = addDays(weekStart, i);
        return { label, iso: toISO(dt), short: formatShort(dt) };
      }),
    [weekStart]
  );

  const shiftWeek = (deltaDays) => {
    setSlideDir(deltaDays > 0 ? "right" : "left");
    const nextMonday = addDays(weekStart, deltaDays);
    setWeekStart(nextMonday);
    const weekIsos = DAY_LABELS.map((_, i) => toISO(addDays(nextMonday, i)));
    if (weekIsos.includes(todayISO)) {
      setActiveDate(todayISO);
    } else {
      setActiveDate(weekIsos.find((iso) => scheduleByDate[iso]) || weekIsos[0]);
    }
  };

  const selectDay = (iso) => {
    if (iso === activeDate) return;
    setSlideDir(iso > activeDate ? "right" : "left");
    setActiveDate(iso);
  };

  if (loading) return <ScheduleSkeleton />;
  if (error) {
    return (
      <div className="app center">
        <div className="surface card">
          <p className="error-text">{error}</p>
          <button className="primary-btn" onClick={() => window.location.reload()}>
            Повторить
          </button>
        </div>
      </div>
    );
  }

  /* ---------- Стартовый экран ---------- */
  if (!profile) {
    return (
      <div className="app onboarding">
        <div className="surface card onboarding-card fade-in">
          <h1>Расписание БПК</h1>
          <p className="subtitle">Выберите роль, чтобы открыть расписание</p>

          <div className="segmented">
            <span
              className="seg-slider"
              style={{ transform: `translateX(${draftRole === "teacher" ? "100%" : "0%"})` }}
            />
            <button
              className={`seg-btn ${draftRole === "student" ? "active" : ""}`}
              onClick={() => handleRoleSwitch("student")}
            >
              Ученик
            </button>
            <button
              className={`seg-btn ${draftRole === "teacher" ? "active" : ""}`}
              onClick={() => handleRoleSwitch("teacher")}
            >
              Преподаватель
            </button>
          </div>

          <label className="field-label">
            {draftRole === "student" ? "Группа" : "Преподаватель"}
          </label>
          <input
            type="text"
            className="input"
            placeholder={
              draftRole === "student"
                ? "Поиск по группе"
                : "Поиск по фамилии"
            }
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
            onFocus={(e) => {
              setTimeout(() => e.target.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
            }}
          />

          <div className="option-list">
            {draftOptions.length === 0 ? (
              <div className="option-empty">Ничего не найдено</div>
            ) : (
              draftOptions.map((item) => (
                <button
                  key={item}
                  className={`option-item ${draftTarget === item ? "selected" : ""}`}
                  onClick={() => setDraftTarget(item)}
                >
                  {item}
                </button>
              ))
            )}
          </div>

          <button
            className="primary-btn"
            disabled={!draftTarget}
            onClick={handleContinue}
          >
            Продолжить
          </button>
        </div>
      </div>
    );
  }

  const currentDay = scheduleByDate[activeDate] || null;
  const activeDayIndex = weekDays.findIndex((d) => d.iso === activeDate);
  const weekRangeLabel = `${formatShort(weekStart)} — ${formatShort(addDays(weekStart, 5))}`;

  return (
    <>
      <div className="app has-footer">
        {tab === "schedule" && (
          <div className="fade-in">
            <header className="header">
              <div>
                <div className="logo-head">
                  <img src="/icon-512-without-background.png" alt="БПК" />
                  <h1>Расписание</h1>
                </div>
                <p className="subtitle">
                  {profile.role === "student" ? "Группа" : "Преподаватель"} ·{" "}
                  <span className="target-name">{profile.target}</span>
                </p>
              </div>
              <button className="ghost-btn" onClick={openProfileEditor}>
                Сменить
              </button>
            </header>

            <section className="surface card">
              <div className="week-nav">
                <button onClick={() => shiftWeek(-7)} className="icon-nav-btn" aria-label="Предыдущая неделя">
                  ‹
                </button>
                <span key={weekRangeLabel} className={`week-label anim-slide-${slideDir}`}>
                  {weekRangeLabel}
                </span>
                <button onClick={() => shiftWeek(7)} className="icon-nav-btn" aria-label="Следующая неделя">
                  ›
                </button>
              </div>

              <div className="days-strip">
                <span
                  className="day-slider"
                  style={{
                    transform: `translateX(${Math.max(activeDayIndex, 0) * 100}%)`,
                    opacity: activeDayIndex === -1 ? 0 : 1,
                  }}
                />
                {weekDays.map((d) => {
                  const hasData = Boolean(scheduleByDate[d.iso]);
                  const isActive = d.iso === activeDate;
                  const isToday = d.iso === todayISO;
                  return (
                    <button
                      key={d.iso}
                      onClick={() => selectDay(d.iso)}
                      className={[
                        "day-btn",
                        isActive ? "active" : "",
                        hasData ? "has-data" : "",
                        isToday ? "today" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <span className="day-name">{d.label}</span>
                      <span className="day-date">{d.short.split(" ")[0]}</span>
                      <span className="day-indicator">
                        {hasData && <span className="dot" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <main key={activeDate} className={`schedule-area anim-slide-${slideDir}`}>
              {scheduleLoading ? (
                <div className="lessons">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="surface lesson-card sk-card">
                      <div className="skeleton sk-pair" />
                      <div className="sk-lines">
                        <div className="skeleton sk-line w-70" />
                        <div className="skeleton sk-line w-45" />
                        <div className="skeleton sk-line w-30" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : !currentDay ? (
                <div className="surface card empty">
                  На <strong>{activeDate}</strong> расписания пока нет.
                </div>
              ) : (
                <>
                  <div className="day-meta">
                    <div className="badges">
                      {currentDay.building && <span className="badge">{currentDay.building}</span>}
                      {currentDay.start_pair && (
                        <span className="badge">с {currentDay.start_pair}-й пары</span>
                      )}
                      {currentDay.is_changed && (
                        <span className="badge changed">
                          Обновлено
                          {currentDay.changed_at ? ` · ${formatTime(currentDay.changed_at)}` : ""}
                        </span>
                      )}
                      {currentDay.has_conflict && (
                        <span className="badge conflict">Накладка на сайте</span>
                      )}
                    </div>
                  </div>

                  <div className="lessons">
                    {currentDay.lessons.map((lesson, idx) => {
                      const badge = formatPairBadge(lesson);
                      return (
                        <article key={idx} className="surface lesson-card">
                          <div className="pair-num">
                            <span className="pair-main">{badge.main}</span>
                            <span className="pair-sub">{badge.sub}</span>
                          </div>
                          <div className="lesson-body">
                            <h3 className="subject">{lesson.subject}</h3>
                            {profile.role === "student" && lesson.teachers?.length > 0 && (
                              <p className="teacher">{lesson.teachers.join(" / ")}</p>
                            )}
                            {profile.role === "teacher" && lesson.group && (
                              <p className="teacher">{lesson.group}</p>
                            )}
                            {(lesson.rooms?.length > 0 || lesson.corpus) && (
                              <div className="lesson-tags">
                                {lesson.rooms?.length > 0 && (
                                  <span className="tag">{lesson.rooms.join(" / ")}</span>
                                )}
                                {lesson.corpus && (
                                  <span className="tag accent">{lesson.corpus} корп.</span>
                                )}
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}
            </main>
          </div>
        )}

        {tab === "settings" && (
          <section className="fade-in">
            <header className="header">
              <div>
                <h1>Настройки</h1>
                <p className="subtitle">Внешний вид, профиль и приложение</p>
              </div>
            </header>

            <div className="surface card stack">
              <div>
                <p className="field-label">Тема</p>
                <div className="segmented compact">
                  <span
                    className="seg-slider"
                    style={{ transform: `translateX(${theme === "dark" ? "100%" : "0%"})` }}
                  />
                  <button
                    className={`seg-btn ${theme === "light" ? "active" : ""}`}
                    onClick={() => setTheme("light")}
                  >
                    Светлая
                  </button>
                  <button
                    className={`seg-btn ${theme === "dark" ? "active" : ""}`}
                    onClick={() => setTheme("dark")}
                  >
                    Тёмная
                  </button>
                </div>
              </div>

              <div className="divider" />

              <div className="info-row">
                <div>
                  <h3>Эффект стекла</h3>
                  <p className="muted-sm">Полупрозрачные карточки и размытие фона</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={glass}
                  className={`switch ${glass ? "on" : ""}`}
                  onClick={() => setGlass((v) => !v)}
                >
                  <span className="switch-thumb" />
                </button>
              </div>

              <div className="divider" />

              <div className="info-row">
                <div>
                  <h3>{profile.target}</h3>
                  <p className="muted-sm">
                    {profile.role === "student" ? "Выбрана группа" : "Выбран преподаватель"}
                  </p>
                </div>
                <button className="ghost-btn" onClick={openProfileEditor}>
                  Изменить
                </button>
              </div>

              <div className="divider" />

              <div className="setting-row">
                <button
                  type="button"
                  className="primary-btn"
                  onClick={handleInstallApp}
                  disabled={isInstalled}
                >
                  {isInstalled ? "Уже на главном экране" : "Добавить на главный экран"}
                </button>

                {showIosGuide && !isInstalled && (
                  <p className="install-hint">
                    {isInAppBrowser ? (
                      <>
                        Встроенный браузер Telegram не умеет добавлять сайты на рабочий стол.
                        Нажмите меню <b>⋮</b> вверху → <b>«Открыть в…»</b> (Chrome или Safari),
                        и там нажмите «Добавить на главный экран».
                      </>
                    ) : (
                      <>
                        В Safari на iPhone: нажмите <b>«Поделиться»</b> внизу экрана →{" "}
                        <b>«На экран „Домой“»</b>.
                        <br />
                        В Chrome на Android: меню <b>⋮</b> → <b>«Добавить на гл. экран»</b>.
                      </>
                    )}
                  </p>
                )}
              </div>

              <div className="divider" />

              <div className="info-row">
                <div>
                  <h3>Сделано студией <a href="https://ray-code.space/" target="_blank" rel="noopener noreferrer">Ray-Code</a></h3>
                  <p className="muted-sm">
                    Сайт не имеет официального отношения к колледжу и сделан энтузиастами. Расписание берётся с официального сайта и может быть неточным.
                  </p>
                </div>
              </div>

              <div className="divider" />

              <div className="info-row">
                <div>
                  <h3>Нашли ошибку?</h3>
                  <p className="muted-sm">
                    Обратитесь к разработчику в <a href="https://t.me/rayquazablya" target="_blank" rel="noopener noreferrer">Telegram</a>
                  </p>
                </div>
              </div>

              <div className="divider" />

              <div className="info-row">
                <div>
                  <p className="muted-sm">
                    Release v1.0.0
                  </p>
                </div>
              </div>
              
            </div>
          </section>
        )}
      </div>

      {/* Нижняя навигация на 2 вкладки */}
      <nav className="bottom-nav surface" aria-label="Основная навигация">
        <span
          className="nav-slider"
          style={{ transform: `translateX(${tab === "settings" ? "100%" : "0%"})` }}
        />
        <button
          className={`bottom-nav-btn ${tab === "schedule" ? "active" : ""}`}
          onClick={() => setTab("schedule")}
        >
          <IconCalendar />
          <span>Расписание</span>
        </button>
        <button
          className={`bottom-nav-btn ${tab === "settings" ? "active" : ""}`}
          onClick={() => setTab("settings")}
        >
          <IconSettings />
          <span>Настройки</span>
        </button>
      </nav>
    </>
  );
}
