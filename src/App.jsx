import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

const TG_BOT_URL = "https://t.me/schedule_bpk_bot";
const API_BASE = "https://bpk-app.vercel.app";
const SHOW_TEST_TOAST_BTN = false;
const PROFILE_KEY = "bpk_user_profile";
const THEME_KEY = "bpk_theme";
const GLASS_KEY = "bpk_glass";
const SEEN_NOTIFS_KEY = "bpk_seen_notifs";
const SEEN_TOASTS_KEY = "bpk_seen_toasts";
const DAY_LABELS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const MONTHS_RU = [
  "янв", "фев", "мар", "апр", "мая", "июн",
  "июл", "авг", "сен", "окт", "ноя", "дек",
];

function countPairs(lessons = []) {
  const uniquePairs = new Set();
  let extra = 0;

  for (const lesson of lessons) {
    if (Array.isArray(lesson.pairs) && lesson.pairs.length > 0) {
      for (const p of lesson.pairs) uniquePairs.add(p);
    } else {
      extra += 1;
    }
  }

  return uniquePairs.size + extra;
}

function pluralPairs(n) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return "пара";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "пары";
  return "пар";
}

function isExamText(day) {
  const notesText = Array.isArray(day?.notes) ? day.notes.join(" ") : day?.notes;
  return /экзамен/i.test(
    [
      notesText,
      day?.building,
      ...(day?.lessons || []).map((l) => {
        const lNotes = Array.isArray(l.notes) ? l.notes.join(" ") : l.notes;
        return `${l.subject || ""} ${lNotes || ""} ${l.type || ""}`;
      }),
    ]
      .filter(Boolean)
      .join(" ")
  );
}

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

function formatISODateShort(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return `${d} ${MONTHS_RU[m - 1]}`;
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

function getLessonSortKey(lesson) {
  const pairs = Array.isArray(lesson?.pairs) ? lesson.pairs : [];
  if (pairs.length > 0) {
    return pairs[0] * 100; // 1 пара = 100, 2 пара = 200, 3 = 300...
  }
  const timeStr = String(lesson?.time || "");
  const m = timeStr.match(/(\d{1,2})[:.](\d{2})/);
  if (m) {
    const mins = Number(m[1]) * 60 + Number(m[2]);
    // Всё, что раньше ~9:15 (например 8:30–9:15), ставим строго перед 1-й парой
    if (mins < 555) return -1000 + mins;
    // Остальное по времени (примерно относительно 1-й пары)
    return 100 + (mins - 555) * 0.5;
  }
  return 9999;
}

function sortLessons(lessons = []) {
  return [...lessons].sort((a, b) => getLessonSortKey(a) - getLessonSortKey(b));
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
    const params = new URLSearchParams(window.location.search);
    const urlRole = params.get("role");
    const urlTarget = params.get("target")?.trim();
    if ((urlRole === "student" || urlRole === "teacher") && urlTarget) {
      const next = { role: urlRole, target: urlTarget };
      localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
      return next;
    }
    return JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
  } catch {
    return null;
  }
}

function loadStringArray(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStringArray(key, arr) {
  try {
    localStorage.setItem(key, JSON.stringify(arr.slice(-100)));
  } catch {
    // ignore storage quota errors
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

/* ---------- Резиновое затухание как у Apple ---------- */
function rubberBand(val, min, max, factor = 0.22) {
  if (val < min) {
    const diff = min - val;
    return min - (diff * factor) / (1 + diff * 0.7);
  }
  if (val > max) {
    const diff = val - max;
    return max + (diff * factor) / (1 + diff * 0.7);
  }
  return val;
}

/* ---------- Хук: Apple-растяжение кнопок за пальцем (для стеклянной темы) ---------- */
function useGlassButtonStretch(enabled) {
  useEffect(() => {
    if (!enabled) return;

    let activeEl = null;
    let pointerId = null;
    let startX = 0;
    let startY = 0;

    const resetEl = (el) => {
      if (!el) return;
      el.classList.remove("glass-pressed");
      el.style.removeProperty("--gx");
      el.style.removeProperty("--gy");
      el.style.removeProperty("--gsx");
      el.style.removeProperty("--gsy");
      el.style.removeProperty("--px");
      el.style.removeProperty("--py");
    };

    const onPointerDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const target = e.target.closest?.("button, .notif-card:not(.static)");
      if (!target || target.disabled) return;
      if (
        target.closest(".segmented, .bottom-nav, .option-list") ||
        target.classList.contains("switch") ||
        target.classList.contains("day-btn")
      ) {
        return;
      }

      if (activeEl) resetEl(activeEl);
      activeEl = target;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;

      const rect = target.getBoundingClientRect();
      const px = rect.width ? ((e.clientX - rect.left) / rect.width) * 100 : 50;
      const py = rect.height ? ((e.clientY - rect.top) / rect.height) * 100 : 50;
      target.style.setProperty("--px", `${Math.max(0, Math.min(100, px))}%`);
      target.style.setProperty("--py", `${Math.max(0, Math.min(100, py))}%`);
      target.style.setProperty("--gx", "0px");
      target.style.setProperty("--gy", "0px");
      target.style.setProperty("--gsx", "1.04");
      target.style.setProperty("--gsy", "1.04");
      target.classList.add("glass-pressed");
    };

    const onPointerMove = (e) => {
      if (!activeEl || e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      const tx = 14 * Math.tanh(dx / 65);
      const ty = 14 * Math.tanh(dy / 65);

      const gsx = 1.04 + Math.min(0.08, Math.abs(tx) / 140) - Math.min(0.03, Math.abs(ty) / 220);
      const gsy = 1.04 + Math.min(0.08, Math.abs(ty) / 140) - Math.min(0.03, Math.abs(tx) / 220);

      activeEl.style.setProperty("--gx", `${tx.toFixed(2)}px`);
      activeEl.style.setProperty("--gy", `${ty.toFixed(2)}px`);
      activeEl.style.setProperty("--gsx", gsx.toFixed(3));
      activeEl.style.setProperty("--gsy", gsy.toFixed(3));

      const rect = activeEl.getBoundingClientRect();
      const px = rect.width ? ((e.clientX - rect.left) / rect.width) * 100 : 50;
      const py = rect.height ? ((e.clientY - rect.top) / rect.height) * 100 : 50;
      activeEl.style.setProperty("--px", `${Math.max(0, Math.min(100, px))}%`);
      activeEl.style.setProperty("--py", `${Math.max(0, Math.min(100, py))}%`);
    };

    const onPointerUp = (e) => {
      if (!activeEl || e.pointerId !== pointerId) return;
      const el = activeEl;
      activeEl = null;
      pointerId = null;
      resetEl(el);
    };

    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    return () => {
      if (activeEl) resetEl(activeEl);
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [enabled]);
}

/* ---------- Хук: перетягивание ползунка (bottom-nav / segmented) пальцем ---------- */
function useDraggablePill({ count, activeIndex, onSelect }) {
  const [drag, setDrag] = useState(null); // { pct, stretchX } | null
  const stRef = useRef({
    active: false,
    moved: false,
    pointerId: null,
    startX: 0,
    lastX: 0,
    lastT: 0,
    innerLeft: 0,
    slotW: 1,
  });
  const suppressClickRef = useRef(false);

  const calcPct = (clientX) => {
    const { innerLeft, slotW } = stRef.current;
    return (clientX - innerLeft) / slotW - 0.5;
  };

    const trackProps = {
      onPointerDown: (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        const el = e.currentTarget;
        const rect = el.getBoundingClientRect();
        const styles = window.getComputedStyle(el);
        const padL = parseFloat(styles.paddingLeft) || 0;
        const padR = parseFloat(styles.paddingRight) || 0;
        const innerWidth = Math.max(1, rect.width - padL - padR);
  
        stRef.current = {
          active: true,
          moved: false,
          pointerId: e.pointerId,
          startX: e.clientX,
          lastX: e.clientX,
          lastT: performance.now(),
          innerLeft: rect.left + padL,
          slotW: innerWidth / count,
        };
        suppressClickRef.current = false;
      },
      onPointerMove: (e) => {
        const st = stRef.current;
        if (!st.active || e.pointerId !== st.pointerId) return;
  
        const dxFromStart = Math.abs(e.clientX - st.startX);
        if (!st.moved) {
          if (dxFromStart <= 5) return;
          st.moved = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }
  
        const now = performance.now();
        const dt = Math.max(8, now - st.lastT);
        const vx = Math.abs(e.clientX - st.lastX) / dt; // px/ms
        st.lastX = e.clientX;
        st.lastT = now;
  
        const raw = calcPct(e.clientX);
        const pct = rubberBand(raw, 0, count - 1, 0.2);
        const stretchX = 1 + Math.min(0.14, vx * 0.11);
  
        setDrag({ pct, stretchX });
      },
      onPointerUp: (e) => {
        const st = stRef.current;
        if (!st.active || e.pointerId !== st.pointerId) return;
        st.active = false;
  
        if (st.moved) {
          const raw = calcPct(e.clientX);
          const nextIndex = Math.max(0, Math.min(count - 1, Math.round(raw)));
          setDrag(null);
          suppressClickRef.current = true;
          setTimeout(() => {
            suppressClickRef.current = false;
          }, 60);
          if (nextIndex !== activeIndex) {
            onSelect(nextIndex);
          }
        }
        st.moved = false;
      },
      onPointerCancel: () => {
        stRef.current.active = false;
        stRef.current.moved = false;
        setDrag(null);
      },
      onClickCapture: (e) => {
        if (suppressClickRef.current) {
          e.preventDefault();
          e.stopPropagation();
          suppressClickRef.current = false;
        }
      },
    };


  const isDragging = drag !== null;
  const sliderProps = {
    className: isDragging ? "is-dragging" : "",
    style: {
      transform: `translateX(${(isDragging ? drag.pct : activeIndex) * 100}%)`,
      ...(isDragging
        ? {
            transition: "none",
            "--pill-sx": drag.stretchX.toFixed(3),
          }
        : {}),
    },
  };

  return { trackProps, sliderProps, isDragging };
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

const IconBell = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </svg>
);

const IconAlert = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="8" x2="12" y2="12" />
    <line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
);

const IconSpark = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>
);

const IconClose = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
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

  // Активируем Apple-растяжение кнопок только при включённой стеклянной теме
  useGlassButtonStretch(glass);

  // Единая растягивающаяся панель уведомлений и новостей
  const [appNews, setAppNews] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [dragProgress, setDragProgress] = useState(null); // null когда не тянем, иначе 0..1
  const dragStartRef = useRef({
    y: 0,
    lastY: 0,
    t: 0,
    active: false,
    pending: false,
    mode: "open",
    startedAtBottom: false,
  });
  const barRef = useRef(null);
  const barScrollRef = useRef(null);
  const daySwipeRef = useRef(null);

  const [seenNotifs, setSeenNotifs] = useState(() => loadStringArray(SEEN_NOTIFS_KEY));
  const [activeToast, setActiveToast] = useState(null);
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimerRef = useRef(null);
  const [toastDragY, setToastDragY] = useState(null);
  const toastDragRef = useRef({ active: false, pointerId: null, y: 0, t: 0 });

  const handleRoleSwitch = (role) => {
    setDraftRole(role);
    setDraftSearch("");
    setDraftTarget("");
  };

  // Перетягиваемые ползунки для segmented (роль, тема) и bottom-nav
  const roleDrag = useDraggablePill({
    count: 2,
    activeIndex: draftRole === "teacher" ? 1 : 0,
    onSelect: (idx) => handleRoleSwitch(idx === 1 ? "teacher" : "student"),
  });

  const themeDrag = useDraggablePill({
    count: 2,
    activeIndex: theme === "dark" ? 1 : 0,
    onSelect: (idx) => setTheme(idx === 1 ? "dark" : "light"),
  });

  const navDrag = useDraggablePill({
    count: 2,
    activeIndex: tab === "settings" ? 1 : 0,
    onSelect: (idx) => setTab(idx === 1 ? "settings" : "schedule"),
  });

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

  // 2. Загружаем новости приложения из public/news.json
  useEffect(() => {
    let active = true;
    fetch(`${import.meta.env.BASE_URL}news.json`)
      .then((r) => (r.ok ? r.json() : []))
      .then((json) => {
        if (active && Array.isArray(json)) setAppNews(json);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // 3. Загружаем расписание выбранной группы / преподавателя из Turso API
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

  // Актуальные уведомления: и появление нового расписания, и его изменения
  const scheduleUpdates = useMemo(() => {
    if (!profile?.target) return [];
    return Object.values(scheduleByDate)
      .filter((day) => day && (day.is_changed || day.date >= todayISO))
      .sort((a, b) => {
        const ta = a.changed_at || a.date || "";
        const tb = b.changed_at || b.date || "";
        return tb.localeCompare(ta);
      })
      .map((day) => {
        const dateLabel = formatISODateShort(day.date);
        const count = countPairs(day.lessons || []);
        const pairsText = `${count} ${pluralPairs(count)}`;
        const examSuffix = isExamText(day) ? " · ЭКЗАМЕН" : "";

        if (day.is_changed) {
          const timeStr = day.changed_at ? ` в ${formatTime(day.changed_at)}` : "";
          return {
            id: `sch:${profile.role}:${profile.target}:${day.date}:chg:${day.changed_at || "1"}`,
            date: day.date,
            isNew: false,
            title: `Обновилось расписание на ${dateLabel}`,
            subtitle: `Изменено${timeStr} · ${pairsText}${examSuffix}`,
            hasConflict: Boolean(day.has_conflict),
          };
        }

        return {
          id: `sch:${profile.role}:${profile.target}:${day.date}:new`,
          date: day.date,
          isNew: true,
          title: `Появилось расписание на ${dateLabel}`,
          subtitle: `${pairsText}${examSuffix}`,
          hasConflict: Boolean(day.has_conflict),
        };
      });
  }, [scheduleByDate, profile?.role, profile?.target, todayISO]);

  const normalizedNews = useMemo(
    () =>
      appNews.map((item, idx) => ({
        ...item,
        notifId: `news:${item.id || idx}`,
      })),
    [appNews]
  );

  const allNotifIds = useMemo(
    () => [
      ...scheduleUpdates.map((u) => u.id),
      ...normalizedNews.map((n) => n.notifId),
    ],
    [scheduleUpdates, normalizedNews]
  );

  const unreadCount = useMemo(
    () => allNotifIds.filter((id) => !seenNotifs.includes(id)).length,
    [allNotifIds, seenNotifs]
  );

  const barTitle = useMemo(() => {
    if (scheduleUpdates.length > 0) {
      const rest = allNotifIds.length - 1;
      return rest > 0 ? (
        <>
          {scheduleUpdates[0].title}
          <span className="notif-bar-title-rest"> · и ещё {rest}</span>
        </>
      ) : (
        scheduleUpdates[0].title
      );
    }
    if (normalizedNews.length > 0) {
      const rest = normalizedNews.length - 1;
      return rest > 0 ? (
        <>
          {normalizedNews[0].title}
          <span className="notif-bar-title-rest"> · и ещё {rest}</span>
        </>
      ) : (
        normalizedNews[0].title
      );
    }
    return "Потяните вниз для уведомлений";
  }, [scheduleUpdates, normalizedNews, allNotifIds.length]);

  const dismissToast = () => {
    setToastVisible(false);
    setToastDragY(null);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  };

  const showToast = (toastObj, durationMs = 6200) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastDragY(null);
    setActiveToast(toastObj);
    setToastVisible(false);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setToastVisible(true));
    });
    if (durationMs > 0) {
      toastTimerRef.current = setTimeout(() => setToastVisible(false), durationMs);
    }
  };

  const handleToastPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest?.("button, a")) return;
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    toastDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      y: e.clientY,
      t: performance.now(),
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setToastDragY(0);
  };

  const handleToastPointerMove = (e) => {
    const st = toastDragRef.current;
    if (!st.active || e.pointerId !== st.pointerId) return;
    const dy = e.clientY - st.y;
    // Вверх едет 1-в-1 за пальцем, вниз — с резиновым сопротивлением
    const offset = dy < 0 ? dy : 18 * Math.tanh(dy / 55);
    setToastDragY(offset);
  };

  const handleToastPointerEnd = (e) => {
    const st = toastDragRef.current;
    if (!st.active || e.pointerId !== st.pointerId) return;
    st.active = false;

    const dy = e.clientY - st.y;
    const dt = Math.max(1, performance.now() - st.t);
    const velocity = Math.abs(dy) / dt; // px/ms

    if (dy <= -40 || (dy <= -18 && velocity > 0.35)) {
      dismissToast();
    } else {
      setToastDragY(null);
      toastTimerRef.current = setTimeout(() => setToastVisible(false), 4000);
    }
  };

  const handleToastPointerCancel = () => {
    toastDragRef.current.active = false;
    setToastDragY(null);
    toastTimerRef.current = setTimeout(() => setToastVisible(false), 4000);
  };

  const triggerTestToast = () => {
    const sampleDate = Object.keys(scheduleByDate).sort().pop() || todayISO;
    showToast(
      {
        id: `test:${Date.now()}`,
        date: sampleDate,
        title: `Обновилось расписание на ${formatISODateShort(sampleDate)}`,
        subtitle: "Тестовое уведомление · Изменено в 20:45 · 4 пары",
        hasConflict: false,
      },
      7000
    );
  };

  useEffect(() => {
    if (!profile || scheduleUpdates.length === 0) return;
    const latest = scheduleUpdates[0];
    const seenToasts = loadStringArray(SEEN_TOASTS_KEY);
    if (seenToasts.includes(latest.id)) return;

    saveStringArray(SEEN_TOASTS_KEY, [...seenToasts, latest.id]);
    showToast(latest, 6200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, scheduleUpdates]);

  const markAllSeen = () => {
    if (allNotifIds.length > 0) {
      const merged = Array.from(new Set([...seenNotifs, ...allNotifIds]));
      setSeenNotifs(merged);
      saveStringArray(SEEN_NOTIFS_KEY, merged);
    }
  };

  const openNotifPanel = () => {
    dismissToast();
    setNotifOpen(true);
    setDragProgress(null);
    markAllSeen();
  };

  const closeNotifPanel = () => {
    setNotifOpen(false);
    setDragProgress(null);
  };

  const isAtBottom = () => {
    const scroller = barScrollRef.current;
    if (!scroller) return true;
    return scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
  };

  // ---------- Перетягивание самого блока .notif-bar (мышь) ----------
  const handleBarPointerDown = (e) => {
    if (e.pointerType === "touch") return;
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest?.("button, a")) return;

    if (notifOpen) {
      if (!isAtBottom()) return;
      dragStartRef.current = {
        y: e.clientY,
        lastY: e.clientY,
        t: Date.now(),
        active: true,
        pending: false,
        mode: "close",
        startedAtBottom: true,
      };
      setDragProgress(1);
    } else {
      dragStartRef.current = {
        y: e.clientY,
        lastY: e.clientY,
        t: Date.now(),
        active: true,
        pending: false,
        mode: "open",
        startedAtBottom: false,
      };
      setDragProgress(0);
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleBarPointerMove = (e) => {
    if (e.pointerType === "touch") return;
    const st = dragStartRef.current;
    if (!st.active) return;
    const maxDrag = Math.max(1, window.innerHeight - 56);
    const delta = e.clientY - st.y;
    st.lastY = e.clientY;

    if (st.mode === "open") {
      const adjusted = Math.max(0, delta - 10);
      setDragProgress(Math.min(1, adjusted / maxDrag));
    } else {
      const adjusted = Math.min(0, delta + 30) * 0.85;
      setDragProgress(Math.max(0, 1 + adjusted / maxDrag));
    }
  };

  const handleBarPointerEnd = (e) => {
    if (e.pointerType === "touch") return;
    const st = dragStartRef.current;
    if (!st.active) return;
    const delta = e.clientY - st.y;
    const dt = Math.max(1, Date.now() - st.t);
    const velocity = Math.abs(delta) / dt;
    st.active = false;
    st.pending = false;

    if (st.mode === "open") {
      if (delta >= 90 || (delta >= 35 && velocity > 0.45)) {
        openNotifPanel();
      } else {
        setDragProgress(null);
      }
    } else {
      const closeThreshold = window.innerHeight * 0.5;
      if (delta <= -closeThreshold) {
        closeNotifPanel();
      } else {
        setDragProgress(null);
      }
    }
  };

  const handleBarPointerCancel = (e) => {
    if (e.pointerType === "touch") return;
    dragStartRef.current.active = false;
    dragStartRef.current.pending = false;
    setDragProgress(null);
  };

  // ---------- Перетягивание самого блока .notif-bar (тач, без pointercancel) ----------
  const openNotifPanelRef = useRef(openNotifPanel);
  const closeNotifPanelRef = useRef(closeNotifPanel);
  openNotifPanelRef.current = openNotifPanel;
  closeNotifPanelRef.current = closeNotifPanel;

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;

    const onTouchStart = (e) => {
      if (e.touches.length !== 1) return;
      if (e.target.closest?.("button, a")) return;
      const y = e.touches[0].clientY;

      dragStartRef.current = {
        y,
        lastY: y,
        t: Date.now(),
        active: false,
        pending: true,
        mode: notifOpen ? "close" : "open",
        startedAtBottom: notifOpen ? isAtBottom() : false,
      };
    };

    const onTouchMove = (e) => {
      const st = dragStartRef.current;
      if ((!st.pending && !st.active) || e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      const delta = y - st.y;
      st.lastY = y;

      if (st.pending) {
        if (st.mode === "open") {
          if (delta > 8) {
            st.pending = false;
            st.active = true;
          } else if (delta < -8) {
            st.pending = false;
            return;
          } else {
            return;
          }
        } else {
          if (delta < -8 && st.startedAtBottom) {
            st.pending = false;
            st.active = true;
          } else if (delta > 8) {
            st.pending = false;
            return;
          } else {
            return;
          }
        }
      }

      if (e.cancelable) e.preventDefault();
      const maxDrag = Math.max(1, window.innerHeight - 56);

      if (st.mode === "open") {
        const adjusted = Math.max(0, delta - 10);
        setDragProgress(Math.min(1, adjusted / maxDrag));
      } else {
        const adjusted = Math.min(0, delta + 30) * 0.85;
        setDragProgress(Math.max(0, 1 + adjusted / maxDrag));
      }
    };

    const onTouchEnd = (e) => {
      const st = dragStartRef.current;
      if (!st.active) {
        st.pending = false;
        return;
      }
      const endY = e.changedTouches?.[0]?.clientY ?? st.lastY;
      const delta = endY - st.y;
      const dt = Math.max(1, Date.now() - st.t);
      const velocity = Math.abs(delta) / dt;
      st.active = false;
      st.pending = false;

      if (st.mode === "open") {
        if (delta >= 90 || (delta >= 35 && velocity > 0.45)) {
          openNotifPanelRef.current();
        } else {
          setDragProgress(null);
        }
      } else {
        const closeThreshold = window.innerHeight * 0.5;
        if (delta <= -closeThreshold) {
          closeNotifPanelRef.current();
        } else {
          setDragProgress(null);
        }
      }
    };

    const onTouchCancel = () => {
      dragStartRef.current.active = false;
      dragStartRef.current.pending = false;
      setDragProgress(null);
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [notifOpen, loading, error, profile]);

  const jumpToDate = (dateIso) => {
    closeNotifPanel();
    dismissToast();
    setTab("schedule");
    setSlideDir(dateIso > activeDate ? "right" : "left");
    setWeekStart(getMonday(dateIso));
    setActiveDate(dateIso);
  };

  // Прогресс морфинга самого блока .notif-bar (0 = свёрнут, 1 = на весь экран)
  const isDragging = dragProgress !== null;
  const p = isDragging ? dragProgress : notifOpen ? 1 : 0;

  const barStyle = isDragging
    ? {
        top: `0px`,
        width: `calc(min(100% - 32px, 648px) + (100% - min(100% - 32px, 648px)) * ${p})`,
        height: `calc(56px + (100dvh - 56px) * ${p})`,
        transition: "none",
      }
    : undefined;

  const summaryOpacity = Math.max(0, 1 - p * 5.5);
  const contentOpacity = Math.max(0, Math.min(1, (p - 0.16) / 0.6));

  useEffect(() => {
    if (!notifOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") closeNotifPanel();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [notifOpen]);

  const draftOptions = useMemo(() => {
    if (!meta) return [];
    const list = draftRole === "student" ? meta.groups || [] : meta.teachers || [];
    const q = draftSearch.trim().toLowerCase();
    return q ? list.filter((item) => item.toLowerCase().includes(q)) : list;
  }, [meta, draftRole, draftSearch]);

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

  // ---------- Свайп влево/вправо для переключения дня недели ----------
  const stepDay = (dir) => {
    const [y, m, d] = activeDate.split("-").map(Number);
    const cur = new Date(Date.UTC(y, m - 1, d));
    const next = addDays(cur, dir);
    if (next.getUTCDay() === 0) {
      next.setUTCDate(next.getUTCDate() + dir);
    }
    const nextIso = toISO(next);
    setSlideDir(dir > 0 ? "right" : "left");
    setWeekStart(getMonday(nextIso));
    setActiveDate(nextIso);
  };

  const handleDaySwipeStart = (e) => {
    if (notifOpen || e.touches.length !== 1) {
      daySwipeRef.current = null;
      return;
    }
    daySwipeRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      t: Date.now(),
    };
  };

  const handleDaySwipeEnd = (e) => {
    const st = daySwipeRef.current;
    daySwipeRef.current = null;
    if (!st || notifOpen) return;

    const touch = e.changedTouches?.[0];
    if (!touch) return;

    const dx = touch.clientX - st.x;
    const dy = touch.clientY - st.y;
    const dt = Date.now() - st.t;

    if (dt < 700 && Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      stepDay(dx < 0 ? 1 : -1);
    }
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
        <div className="surface card onboarding-card">
          <h1>Расписание БПК</h1>
          <p className="subtitle">Выберите роль, чтобы открыть расписание</p>

          <div
            className={`segmented ${roleDrag.isDragging ? "is-dragging" : ""}`}
            {...roleDrag.trackProps}
          >
            <span
              className={`seg-slider ${roleDrag.sliderProps.className}`}
              style={roleDrag.sliderProps.style}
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

  const SELF_STUDY_RE = /(?:^|[\s(/,])с\s*[./]\s*р\.?(?:$|[\s)/,])|самостоятельн/i;

  function isSelfStudyLesson(lesson) {
    const text = `${lesson?.room || ""} ${lesson?.note || ""} ${lesson?.subject || ""}`;
    return SELF_STUDY_RE.test(text);
  }
  
  function getFirstPairNumber(pairStr) {
    const s = String(pairStr || "");
    // Игнорируем строки времени вроде "8.30-9.15" или "8:30-9:15"
    if (/[:.]/.test(s)) return null;
    const m = s.match(/\d+/);
    return m ? Number(m[0]) : null;
  }
  
  function getEffectiveStartPair(day) {
    const lessons = Array.isArray(day?.lessons) ? day.lessons : [];
    if (!lessons.length) return day?.start_pair ?? null;
  
    const onsiteNums = lessons
      .filter((l) => !isSelfStudyLesson(l))
      .map((l) => getFirstPairNumber(l.pair))
      .filter((n) => n !== null && n >= 1);
  
    if (onsiteNums.length > 0) {
      const first = Math.min(...onsiteNums);
      return first > 1 ? first : null;
    }
  
    return null;
  }

  const START_PAIR_NOTE_RE = /^(?:занятия\s+)?с[о]?\s*\d+\s*(?:-?[йя])?\s*пар[ыа]?$/i;

  const currentDay = scheduleByDate[activeDate] || null;
  const effectiveStartPair = getEffectiveStartPair(currentDay);
  const currentDayIsExam = currentDay ? isExamText(currentDay) : false;
  const currentDayNotes = (() => {
    const raw = Array.isArray(currentDay?.notes)
      ? currentDay.notes
      : typeof currentDay?.notes === "string"
      ? currentDay.notes.split(/\s*·\s*|\s*,\s*/)
      : [];
    return raw
      .map((n) => String(n || "").trim())
      .filter((n) => {
        if (!n) return false;
        if (/^экзамен$/i.test(n)) return false;
        if (effectiveStartPair && START_PAIR_NOTE_RE.test(n)) return false;
        return true;
      })
      .join(" · ");
  })();


  const activeDayIndex = weekDays.findIndex((d) => d.iso === activeDate);
  const weekRangeLabel = `${formatShort(weekStart)} — ${formatShort(addDays(weekStart, 5))}`;

  return (
    <>
      {/* Одноразовое всплывающее уведомление сверху */}
      {activeToast && (
        <div
          className={`notif-toast surface ${toastVisible ? "show" : ""} ${
            toastDragY !== null ? "dragging" : ""
          }`}
          style={
            toastDragY !== null
              ? {
                  "--toast-drag-y": `${toastDragY}px`,
                  opacity: Math.max(0.25, 1 - Math.max(0, -toastDragY) / 140),
                  width: `calc(min(100% - 24px, 440px) + ${Math.min(90, Math.max(0, -toastDragY) * 1.1)}px)`,
                  maxWidth: "calc(100% - 12px)",
                }
              : undefined
          }
          role="status"
          aria-live="polite"
          onPointerDown={handleToastPointerDown}
          onPointerMove={handleToastPointerMove}
          onPointerUp={handleToastPointerEnd}
          onPointerCancel={handleToastPointerCancel}
        >
          <div className="notif-toast-body">
            <p className="notif-toast-title">{activeToast.title}</p>
            <p className="notif-toast-sub">{activeToast.subtitle}</p>
          </div>
          <div className="notif-circle-icon accent" aria-hidden="true">
            <IconBell />
          </div>
          <div className="notif-toast-actions">
            <button
              type="button"
              className="notif-pill-btn"
              onClick={() => jumpToDate(activeToast.date)}
            >
              Открыть
            </button>
            <button
              type="button"
              className="notif-pill-btn subtle"
              onClick={dismissToast}
            >
              Скрыть
            </button>
          </div>
        </div>
      )}

      {/* ЕДИНЫЙ блок .notif-bar, который сам растягивается вниз */}
      <div
        ref={barRef}
        className={`notif-bar surface ${notifOpen ? "expanded" : ""} ${isDragging ? "dragging" : ""}`}
        style={barStyle}
        role="region"
        aria-label="Уведомления и новости"
        onPointerDown={handleBarPointerDown}
        onPointerMove={handleBarPointerMove}
        onPointerUp={handleBarPointerEnd}
        onPointerCancel={handleBarPointerCancel}
      >
        {/* Свёрнутая строка сверху */}
        <div
          className="notif-bar-summary"
          style={{
            opacity: summaryOpacity,
            pointerEvents: notifOpen ? "none" : "auto",
          }}
        >
          <span className="notif-bar-icon">
            <IconBell />
          </span>
          <span className="notif-bar-text">{barTitle}</span>
          {unreadCount > 0 && <span className="notif-unread-dot" />}
        </div>

        {/* Раскрывающееся содержимое внутри ЭТОГО ЖЕ блока */}
        <div
          className="notif-bar-content"
          ref={barScrollRef}
          style={{
            opacity: contentOpacity,
            pointerEvents: notifOpen ? "auto" : "none",
          }}
        >
          <div className="notif-drawer-inner">
            <section className="notif-section">
              <h2 className="notif-section-title">Актуальное</h2>
              {scheduleUpdates.length === 0 ? (
                <div className="surface notif-empty">
                  Пока нет новых изменений в расписании для{" "}
                  <strong>{profile.target}</strong>.
                </div>
              ) : (
                <div className="notif-list">
                  {scheduleUpdates.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="surface notif-card"
                      onClick={() => jumpToDate(item.date)}
                    >
                      <div className="notif-card-content">
                        <div className="notif-card-title-row">
                          <span className="notif-card-title">{item.title}</span>
                        </div>
                        <p className="notif-card-text">
                          {item.subtitle}
                          {item.hasConflict ? " · Есть накладка на сайте" : ""}
                        </p>
                      </div>
                      <span
                        className={`notif-circle-icon ${
                          item.hasConflict ? "warning" : "accent"
                        }`}
                      >
                        {item.hasConflict ? <IconAlert /> : <IconCalendar />}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="notif-section">
              <h2 className="notif-section-title">Новости приложения</h2>
              {normalizedNews.length === 0 ? (
                <div className="surface notif-empty">Новостей пока нет.</div>
              ) : (
                <div className="notif-list">
                  {normalizedNews.map((item) => (
                    <article
                      key={item.notifId}
                      className={`surface notif-card static ${
                        item.important ? "important" : ""
                      }`}
                    >
                      <div className="notif-card-content">
                        {item.date && (
                          <span className="notif-card-date">
                            {formatISODateShort(item.date)}
                          </span>
                        )}
                        <div className="notif-card-title-row">
                          <span className="notif-card-title">{item.title}</span>
                        </div>
                        <p className="notif-card-text">{item.text}</p>
                      </div>
                      {item.important && (
                        <span
                          className={`notif-circle-icon ${
                            item.important ? "accent" : ""
                          }`}
                        >
                          {item.important ? <IconAlert /> : <IconSpark />}
                        </span>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>

        {/* Хвостик для перетягивания — едет по нижнему краю блока */}
        <span
          className="notif-bar-handle"
          style={{ opacity: notifOpen ? 0 : 0.22 }}
          aria-hidden="true"
        />

        {/* Плавающая кнопка «Закрыть» внутри растянутого блока */}
        <button
          type="button"
          className="notif-close-btn surface"
          style={{
            opacity: p > 0.7 ? (p - 0.7) / 0.3 : 0,
            pointerEvents: notifOpen ? "auto" : "none",
          }}
          onClick={closeNotifPanel}
        >
          <IconClose />
          <span>Закрыть</span>
        </button>
      </div>

      <div className="app has-footer">
        {/* Пустое место под фиксированной полоской, чтобы контент не прыгал */}
        <div className="notif-bar-spacer" aria-hidden="true" />

        {tab === "schedule" && (
          <div
            className="fade-in"
            onTouchStart={handleDaySwipeStart}
            onTouchEnd={handleDaySwipeEnd}
          >
            <header className="header">
              <div>
                <div className="logo-head">
                  <img src="/icon-512-without-background.png" alt="БПК" loading="lazy" />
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
                      {currentDayIsExam && <span className="badge exam">ЭКЗАМЕН</span>}
                      {currentDay.building && <span className="badge">{currentDay.building}</span>}
                      {effectiveStartPair && (
                        <span className="badge">с {effectiveStartPair}-й пары</span>
                      )}
                      {currentDayNotes && !/^экзамен$/i.test(currentDayNotes) && (
                        <span className="badge">{currentDayNotes}</span>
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
                    {sortLessons(currentDay.lessons).map((lesson, idx) => {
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
                <div
                  className={`segmented compact ${themeDrag.isDragging ? "is-dragging" : ""}`}
                  {...themeDrag.trackProps}
                >
                  <span
                    className={`seg-slider ${themeDrag.sliderProps.className}`}
                    style={themeDrag.sliderProps.style}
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

              <div className="info-row new-func">
                <div>
                  <h3>Уведомления в Telegram</h3>
                  <p className="muted-sm">
                    Бот пришлёт новое расписание, когда оно изменится
                  </p>
                </div>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => window.open(TG_BOT_URL, "_blank", "noopener,noreferrer")}
                >
                  Открыть
                </button>
              </div>

              <div className="divider" />

              <div className="setting-row">
                <h3>Добавьте приложение на главный экран телефона</h3>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={handleInstallApp}
                  disabled={isInstalled}
                >
                  {isInstalled ? "Уже на гл. экране" : "Добавить"}
                </button>
              </div>

              {showIosGuide && !isInstalled && (
                  <p className="install-hint fade-in">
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
                        <br /><br />
                        В Chrome на Android: меню <b>⋮</b> → <b>«Добавить на гл. экран»</b>.
                      </>
                    )}
                  </p>
              )}

              {SHOW_TEST_TOAST_BTN && (
                <>
                  <div className="divider" />
                  <div className="info-row">
                    <div>
                      <h3>Тест уведомления</h3>
                      <p className="muted-sm">Временная кнопка для проверки вёрстки</p>
                    </div>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={triggerTestToast}
                    >
                      Показать
                    </button>
                  </div>
                </>
              )}

              <div className="divider" />

              <div className="info-row">
                <div>
                  <h3>
                    Сделано студией{" "}
                    <a href="https://ray-code.space/" target="_blank" rel="noopener noreferrer">
                      Ray-Code
                    </a>
                  </h3>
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
                    Обратитесь к разработчику в{" "}
                    <a href="https://t.me/rayquazablya" target="_blank" rel="noopener noreferrer">
                      Telegram
                    </a>
                  </p>
                </div>
              </div>

              <div className="divider" />

              <div className="info-row">
                <div>
                  <p className="muted-sm">Release v2.0.0</p>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Нижняя навигация на 2 вкладки */}
      <nav
        className={`bottom-nav surface ${navDrag.isDragging ? "is-dragging" : ""}`}
        aria-label="Основная навигация"
        {...navDrag.trackProps}
      >
        <span
          className={`nav-slider ${navDrag.sliderProps.className}`}
          style={navDrag.sliderProps.style}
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
