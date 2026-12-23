"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, MessageCircle, MoonStar, Palette } from "lucide-react";
import { appearanceKey, defaults, phaseFor, readAppearance, themes, type Appearance, type Phase, type Weather } from "@/lib/appearance";
import { createNorthScene } from "@/lib/northScene.js";

const pages: Record<string, [string, number]> = {
  "/today": ["Сегодня", 0], "/path": ["Мой путь", 1], "/journal": ["Дневник", 2],
  "/studio": ["Студия", 3], "/more": ["Ещё", 4], "/settings": ["Настройки", 0],
};
const titles = { light: "Light", premium: "Premium", live: "Live" };
const times = { auto: "По часам", dawn: "Утро", day: "День", dusk: "Вечер", night: "Ночь" };
const skies = { snow: "Снег", rain: "Дождь", clear: "Ясно" };

type Choice = {
  value: Appearance;
  change: (patch: Partial<Appearance>) => void;
  reduced: boolean;
  temporary: boolean;
};
const Context = createContext<Choice | null>(null);

function Landscape({ scene, phase, weather, motion }: {
  scene: number; phase: Phase; weather: Weather | "default"; motion: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const view = canvas.current;
    if (!view) return;
    const draw = createNorthScene(view, scene);
    if (!draw) return;
    draw(0, phase, weather);
    if (!motion) return;

    let visible = true;
    let handle = 0;
    let previous = 0;
    let time = 0;
    const frame = (stamp: number) => {
      if (stamp - previous >= 32) {
        if (previous) time += Math.min(100, stamp - previous) / 1000;
        previous = stamp;
        draw(time, phase, weather);
      }
      handle = requestAnimationFrame(frame);
    };
    const schedule = () => {
      cancelAnimationFrame(handle);
      previous = 0;
      if (visible && !document.hidden) handle = requestAnimationFrame(frame);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    observer.observe(view);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", schedule);
      cancelAnimationFrame(handle);
    };
  }, [scene, phase, weather, motion]);

  return <canvas ref={canvas} aria-hidden="true" className="north-scene" width="800" height="520" />;
}

function NorthHeader({ phase, moving }: { phase: Phase; moving: boolean }) {
  const path = usePathname();
  const page = pages[path];
  const { value } = useContext(Context)!;
  return (
    <header className={`north-header mx-auto max-w-md ${page ? "scenic" : ""}`}>
      {page && <Landscape key={path} scene={page[1]} phase={phase}
        weather={value.theme === "live" ? value.weather : "default"} motion={moving} />}
      <div className="north-bar">
        <Link href="/today" className="north-brand"><MoonStar size={19} aria-hidden />Невидимка</Link>
        <Link href="/mentor" aria-current={path === "/mentor" ? "page" : undefined}>
          <MessageCircle size={17} aria-hidden />Наставник
        </Link>
        <Link href="/settings" aria-label="Оформление" title="Оформление">
          <Palette size={20} aria-hidden />
        </Link>
      </div>
      {page && <div className="north-title">{page[0]}</div>}
      {page && value.theme === "live" && <div className="north-weather"><LiveSettings /></div>}
    </header>
  );
}

function LiveSettings() {
  const { value, change } = useContext(Context)!;
  return <>
    <select aria-label="Время суток" value={value.time}
      onChange={e => change({ time: e.target.value as Appearance["time"] })}>
      {Object.entries(times).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
    </select>
    <select aria-label="Погода" value={value.weather}
      onChange={e => change({ weather: e.target.value as Weather })}>
      {Object.entries(skies).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
    </select>
  </>;
}

export function AppearancePicker() {
  const choice = useContext(Context);
  if (!choice) return null;
  const { value, change, reduced, temporary } = choice;
  return (
    <section id="appearance" className="north-picker" aria-labelledby="appearance-title">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="appearance-title" className="text-lg font-semibold">Оформление</h2>
        <span className="text-sm text-brass">Север {titles[value.theme]}</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {themes.map(theme => {
          const selected = value.theme === theme;
          return (
            <button key={theme} type="button" className="north-sample" aria-pressed={selected}
              onClick={() => change({ theme })}>
              <Landscape scene={theme === "live" ? 3 : 0}
                phase={theme === "live" ? "dusk" : theme === "premium" ? "night" : "dawn"}
                weather={theme === "live" ? "snow" : "default"} motion={false} />
              {selected && <Check size={18} aria-hidden />}
              {titles[theme]}
            </button>
          );
        })}
      </div>
      {value.theme === "live" && <p className="mt-3 text-sm text-ink-dim">
        Время и погоду можно менять прямо на пейзаже. «По часам» следует времени устройства. Погоду вы выбираете вручную.
      </p>}
      <label className="mt-3 flex min-h-11 items-center justify-between gap-4 text-sm font-medium">
        Анимация пейзажей
        <input type="checkbox" className="h-5 w-5 accent-brass" checked={value.animate && !reduced}
          disabled={reduced} onChange={e => change({ animate: e.target.checked })} />
      </label>
      <p role="status" className="text-xs leading-relaxed text-ink-dim">
        {reduced && "Анимация отключена настройками устройства. "}
        {temporary ? "Браузер не разрешил сохранение. Выбор действует до перезагрузки." : "Выбор сохраняется на этом устройстве."}
      </p>
    </section>
  );
}

export function NorthAppearance({ children }: { children: ReactNode }) {
  // Mounted only after the client has finished connecting to the Mini App.
  const [key] = useState(() => appearanceKey(window.Telegram?.WebApp?.initDataUnsafe?.user?.id));
  const [value, setValue] = useState(() => {
    try { return readAppearance(localStorage.getItem(key)); } catch { return defaults; }
  });
  const [temporary, setTemporary] = useState(false);
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [hour, setHour] = useState(() => new Date().getHours());
  const root = useRef<HTMLDivElement>(null);
  const phase = phaseFor(value, hour);
  const moving = value.animate && !reduced;

  function change(patch: Partial<Appearance>) {
    const next = { ...value, ...patch };
    setValue(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setTemporary(false);
    } catch { setTemporary(true); }
  }

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    const sync = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setValue(readAppearance(event.newValue));
    };
    window.addEventListener("storage", sync);
    return () => {
      query.removeEventListener("change", update);
      window.removeEventListener("storage", sync);
    };
  }, [key]);

  useEffect(() => {
    if (value.theme !== "live" || value.time !== "auto") return;
    const refresh = () => setHour(new Date().getHours());
    refresh();
    const id = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [value.theme, value.time]);

  useEffect(() => {
    if (!root.current) return;
    const color = getComputedStyle(root.current).getPropertyValue("--base").trim().split(/\s+/)
      .map(channel => Number(channel).toString(16).padStart(2, "0")).join("");
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute("content", "#" + color);
    try {
      window.Telegram?.WebApp?.setBackgroundColor?.("#" + color);
      window.Telegram?.WebApp?.setHeaderColor?.("#" + color);
    } catch { /* Older Telegram clients keep their default chrome. */ }
  }, [value.theme, phase]);

  return (
    <Context.Provider value={{ value, change, reduced, temporary }}>
      <div ref={root} className="north-app" data-theme={value.theme} data-phase={phase} data-motion={moving}>
        <NorthHeader phase={phase} moving={moving} />
        {children}
      </div>
    </Context.Provider>
  );
}
